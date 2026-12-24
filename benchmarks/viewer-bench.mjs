import {writeReport} from './report.mjs'
import {chromium} from 'playwright-core'
import {sampleMemory} from './memory.mjs'
import os from 'node:os'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {readFile,unlink,mkdtemp,rmdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {generate,crossing} from './fixture.mjs'

const existing=process.env.LM_FIXTURES
const dir=existing||await mkdtemp(resolve(os.tmpdir(),'meridian-viewer-'))
const created=[]
async function fixture(n){
  if(!existing){
    const f=await generate(dir,n)
    created.push(f.path)
    return f
  }
  const path=resolve(dir,n+'.log')
  return {...JSON.parse(await readFile(path+'.json','utf8')),path}
}
const browser=await chromium.launch({channel:process.env.LM_BROWSER||'chrome'})
const page=await browser.newPage()
const report={date:new Date(),cpu:os.cpus()[0].model,ram:os.totalmem(),os:os.release(),browser:browser.version(),errors:[],runs:[],memory:[]}
const save=()=>writeReport(report,'viewer-results.json',process.env.LM_REPORT)
page.on('pageerror',e=>report.errors.push(String(e)))
page.on('console',e=>{if(['warning','error'].includes(e.type()))report.errors.push(e.text())})
let phase='idle',stopSampling,keys
const start=name=>{phase=name;console.log(new Date().toISOString(),name)}
async function finish(data){
  const stats=await page.evaluate(()=>{
    const out={delays:window.delays,keys:window.keys}
    window.delays=[]
    window.keys=[]
    return out
  })
  report.runs.push({phase,...data,...stats})
  console.log(phase,JSON.stringify(data).slice(0,175))
  await save()
}
const click=id=>page.locator('#'+id).click()
const wait=(fn,arg)=>page.waitForFunction(fn,arg,{timeout:600000})
async function load(f,name){
  start(name)
  await page.locator('#files').setInputFiles(f.path)
  await wait(()=>window.metrics.indexMs && window.metrics.previewMs)
  const data=await page.evaluate(()=>({...window.metrics,count:document.querySelector('#linecount').textContent}))
  assert.equal(data.count,(f.mib*4096).toLocaleString('en-US')+' lines')
  await finish(data)
}
async function lookup(f){
  start(f.mib+'-retrieve')
  const times=[]
  const samples=[...f.samples]
  for(let i=samples.length-1;i>0;i--){
    const j=(i*7919+731)%(i+1)
    ;[samples[i],samples[j]]=[samples[j],samples[i]]
  }
  for(const {row,text,start} of samples){
    const result=await page.evaluate(async row=>{
      const begin=performance.now()
      document.querySelector('#jump').click()
      document.querySelector('#number').value=row+1
      document.querySelector('#goto').requestSubmit()
      while(!document.querySelector('#line'+row+'.selected')){
        if(performance.now()-begin>10000)throw Error('Seek timeout '+row)
        await new Promise(requestAnimationFrame)
      }
      await new Promise(requestAnimationFrame)
      return {ms:performance.now()-begin,text:document.querySelector('#detail').textContent,pos:document.querySelector('#position').textContent}
    },row)
    assert.equal(result.text,text)
    assert.equal(result.pos,'Line '+(row+1).toLocaleString('en-US')+'  ·  Byte '+start.toLocaleString('en-US'))
    times.push(result.ms)
  }
  await finish({times})
}
async function search(f,term,expected,row){
  start(f.mib+'-'+term)
  await page.evaluate(n=>{window.expected=n.toLocaleString('en-US')},expected)
  await page.locator('#query').fill(term)
  await page.locator('#query').press('Enter')
  await wait(()=>window.searchMs && document.querySelector('#hits').textContent==='1 / '+window.expected,undefined)
  await wait(row=>document.querySelector('#line'+row+'.selected'),row)
  const ms=await page.evaluate(()=>window.searchMs)
  await finish({ms,expected,row})
  await click('reset')
}
try{
  const small=await fixture(100)
  const large=process.argv.includes('--quick')?null:await fixture(10240)
  await page.goto(pathToFileURL(resolve('Log-Meridian.html')).href)
  await wait(()=>document.querySelector('.row'))
  await click('clear')
  await page.evaluate(()=>{
    const el=id=>document.getElementById(id)
    window.delays=[];window.keys=[]
    let last=performance.now(),at,query
    setInterval(()=>{const t=performance.now();delays.push(Math.max(0,t-last-20));last=t},20)
    addEventListener('keydown',e=>{if(e.key==='Shift')keys.push(performance.now()-e.timeStamp)})
    el('files').addEventListener('change',()=>{
      at=performance.now()
      window.metrics={}
    },true)
    el('search').addEventListener('submit',()=>{query=performance.now();window.searchMs=0},true)
    new MutationObserver(()=>{
      if(at && el('status').textContent.startsWith('Indexed')&&!metrics.indexMs) metrics.indexMs=performance.now()-at
      if(at && el('grid').childElementCount&&!metrics.started){
        metrics.started=true
        requestAnimationFrame(()=>requestAnimationFrame(()=>metrics.previewMs=performance.now()-at))
      }
      if(query&&el('stop').hidden&&!window.searchMs)window.searchMs=performance.now()-query
    }).observe(document.body,{subtree:true,childList:true,attributes:true})
  })
  stopSampling=await sampleMemory(browser,report,()=>phase)
  await page.waitForTimeout(4500)
  keys=setInterval(()=>page.keyboard.press('Shift').catch(e=>{if(browser.isConnected())report.errors.push(String(e))}),300)
  await finish({})
  for(const f of [small,large].filter(Boolean)){
    await load(f,f.mib+'-index')
    await lookup(f)
    for(const [term,n,row] of [['UNIQUE_FINAL',1,f.mib*4096-1],['EVENT',f.mib*4096,0],[crossing,1,16383]]){
      await search(f,term,n,row)
    }
    await click('clear')
  }
  for(let i=1;i<=12;i++){
    await load(small,'cycle-'+i)
    await click('clear')
    phase='closed-'+i
    await page.waitForTimeout(650)
  }
  phase='rest'
  await page.waitForTimeout(5000)
  assert.deepEqual(report.errors,[])
  report.complete=true
}finally{
  stopSampling?.()
  clearInterval(keys)
  await browser.close()
  await save()
  for(const file of created)await unlink(file)
  if(!existing)await rmdir(dir)
}
