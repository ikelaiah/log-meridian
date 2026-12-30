import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import os from 'node:os'
import {createRequire} from 'node:module'
import {chromium} from 'playwright-core'
import {profile} from '../dist/parser.js'
import {capture,measure} from './adversarial-worker.mjs'
import {fixture,digest,primary} from './adversarial-fixture.mjs'
import {verify} from './adversarial-check.mjs'
import {writeReport} from './report.mjs'
import {sampleMemory} from './memory.mjs'

const args=process.argv.slice(2),env=process.env
const option=k=>args.includes(k)?args[args.indexOf(k)+1]:undefined
const cases=args.includes('--case')?[option('--case')]:primary
const repeat=Number(option('--repeat')??1)
assert.ok(Number.isSafeInteger(repeat)&&repeat>0&&cases.every(n=>primary.includes(n)))
const sizes=args.includes('--ten-only')?[10240]:args.includes('--intermediate')?[1024,5120]:
  args.includes('--pilot')?[100]:args.includes('--quick')?[16]:[16,100,10240]
const viewer=resolve(env.LM_VIEWER||'Log-Meridian.html')
const report={date:new Date(),commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  viewer:await digest(viewer),build:env.LM_BUILD,node:process.version,playwright:createRequire(import.meta.url)('playwright-core/package.json').version,
  cpu:os.cpus()[0].model,ram:os.totalmem(),free:os.freemem(),os:os.type()+' '+os.release(),
  origin:'offline intercepted HTTPS',cache:'uncontrolled after hashing',memory:[],errors:[],runs:[]}
const hashes=new Map()
async function run(name,mib,iteration){
  const record={name,mib,iteration,date:new Date(),status:'incomplete'}
  report.runs.push(record)
  console.log(record.date,name,mib,iteration)
  const dir=await mkdtemp(resolve(env.LM_FIXTURES||os.tmpdir(),'lm-trace-'))
  let browser,stop
  try{
    const {paths,sha256}=await fixture(dir,mib,name)
    record.sha256=sha256
    const key=mib+':'+(name==='mapped4'?'alias4':name)
    if(hashes.has(key))assert.equal(hashes.get(key),sha256)
    hashes.set(key,sha256)
    browser=await chromium.launch(env.LM_EXECUTABLE?{executablePath:env.LM_EXECUTABLE}:{channel:env.LM_BROWSER||'chrome'})
    report.browser=browser.version()
    stop=await sampleMemory(browser,report,()=>name+' '+mib+' '+iteration)
    const page=await browser.newPage({offline:true,serviceWorkers:'block'})
    const url='https://demo.invalid/log-meridian/'
    let loaded=false
    await page.route('**/*',route=>{
      if(!loaded&&route.request().url()===url){
        loaded=true
        return route.fulfill({path:viewer,contentType:'text/html'})
      }
      report.errors.push(route.request().url())
      return route.abort()
    })
    page.on('pageerror',e=>report.errors.push(String(e)))
    await page.addInitScript(capture)
    await page.goto(url)
    await page.waitForSelector('#line6.selected')
    await page.evaluate(()=>{
      const input=document.createElement('input')
      input.type='file';input.multiple=true;input.id='bench'
      document.body.append(input)
    })
    await page.locator('#bench').setInputFiles(paths)
    const main=profile('mixed')
    if(name==='mapped4')main.mappings={requestId:'Ignore',wireRef:'Request ID'}
    const profiles=[main,profile('jsonl'),{...profile('delimited'),header:true}]
    const result=await page.evaluate(measure,{profiles,rows:mib*4096})
    verify(name,mib*4096,result)
    assert.deepEqual(report.errors,[])
    const {samples,indexMs,traceMs}=result
    Object.assign(record,result,{indexMiBs:mib*1000/indexMs,totalMs:indexMs+traceMs,
      traceBytes:samples.slice(1).reduce((n,s)=>n+Object.values(s.reads).reduce((v,r)=>v+r.bytes,0),0),status:'passed'})
    console.log({indexMs,traceMs,traceBytes:record.traceBytes})
  }catch(error){
    record.error=String(error)
    throw error
  }finally{
    stop?.()
    await browser?.close()
    await rm(dir,{recursive:true,force:true})
    await writeReport(report,'adversarial.json',env.LM_REPORT)
  }
}
for(const mib of sizes)for(let i=1;i<=repeat;i++)
  for(const name of i%2?cases:[...cases].reverse())await run(name,mib,i)
