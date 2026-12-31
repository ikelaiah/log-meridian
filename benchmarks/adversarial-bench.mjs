import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import os from 'node:os'
import {createRequire} from 'node:module'
import {chromium} from 'playwright-core'
import {profile} from '../dist/parser.js'
import {offlineViewer} from './offline-viewer.mjs'
import {capture,measure} from './adversarial-worker.mjs'
import {fixture,digest,primary,cases as all,mixedCase,clocks} from './adversarial-fixture.mjs'
import {sampleGroups,verifyClocks} from './adversarial-clocks.mjs'
import {verify} from './adversarial-check.mjs'
import {writeReport} from './report.mjs'
import {sampleMemory} from './memory.mjs'

const args=process.argv.slice(2),env=process.env
const flags=new Map()
for(let i=0;i<args.length;i++){
  const key=args[i]
  assert.ok(!flags.has(key),'Repeated option '+key)
  if(key==='--case'||key==='--repeat'){
    assert.ok(args[i+1]&&!args[i+1].startsWith('--'),'Missing value for '+key)
    flags.set(key,args[++i])
  }else{
    assert.ok(['--primary','--secondary','--all','--ten-only','--intermediate','--quick','--pilot','--diagnostics'].includes(key),'Unknown option '+key)
    flags.set(key,true)
  }
}
for(const group of [['--case','--primary','--all','--secondary'],['--ten-only','--intermediate','--pilot','--quick']])
  assert.ok(group.filter(k=>flags.has(k)).length<=1,'Choose only one of '+group.join(', '))
const cases=flags.has('--case')?[flags.get('--case')]:flags.has('--all')?all:
  flags.has('--secondary')?all.filter(name=>!primary.includes(name)):primary
const repeat=Number(flags.get('--repeat')??1)
assert.ok(Number.isSafeInteger(repeat)&&repeat>0&&cases.every(n=>all.includes(n)))
const sizes=flags.has('--ten-only')?[10240]:flags.has('--intermediate')?[1024,5120]:
  flags.has('--pilot')?[100]:flags.has('--quick')?[16]:[16,100,10240]
const viewer=resolve(env.LM_VIEWER||'Log-Meridian.html')
const report={diagnostics:args.includes('--diagnostics'),date:new Date(),commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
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
    const key=mib+':'+({mapped4:'alias4',ignored:'alias4','json-map':'jsonl'}[name]||name)
    if(hashes.has(key))assert.equal(hashes.get(key),sha256)
    hashes.set(key,sha256)
    browser=await chromium.launch(env.LM_EXECUTABLE?{executablePath:env.LM_EXECUTABLE}:{channel:env.LM_BROWSER||'chrome'})
    report.browser=browser.version()
    stop=await sampleMemory(browser,report,()=>name+' '+mib+' '+iteration)
    const page=await browser.newPage({offline:true,serviceWorkers:'block'})
    page.on('pageerror',e=>report.errors.push(String(e)))
    await page.addInitScript(capture,report.diagnostics)
    await offlineViewer(page,viewer,report.errors)
    await page.waitForSelector('#line6.selected')
    await page.evaluate(()=>{
      const input=document.createElement('input')
      input.type='file';input.multiple=true;input.id='bench'
      document.body.append(input)
    })
    await page.locator('#bench').setInputFiles(paths)
    const main=profile(mixedCase(name)?'mixed':'jsonl')
    if(name==='ignored')main.mappings={requestId:'Ignore'}
    if(name==='json-map')main.mappings={'context.requestId':'Request ID'}
    if(name==='mapped4')main.mappings={requestId:'Ignore',wireRef:'Request ID'}
    const profiles=[main,profile('jsonl'),{...profile('delimited'),header:true}]
    if(clocks.includes(name)){
      // Capture the query Blob from the demo form before launching independent jobs.
      await page.evaluate(()=>{
        document.querySelector('#advanced').click()
        window.captureQuery=true
        document.querySelector('#filters').requestSubmit()
        if(!window.queryURL)throw Error('Query worker unavailable')
      })
      const result=await page.evaluate(measure,{profiles,groups:sampleGroups(mib*4096)})
      verifyClocks(name,mib*4096,result)
      assert.deepEqual(report.errors,[])
      Object.assign(record,result,{status:'passed'})
      console.log(result.policies.map(p=>[p.policy,...p.queries.map(q=>q.ms)]))
      return
    }
    const result=await page.evaluate(measure,{profiles,cancel:report.diagnostics})
    verify(name,mib*4096,result)
    if(report.diagnostics)assert.deepEqual(result.restart,[1,0])
    if(result.evidence.length>128){
      record.linked=result.evidence.length
      result.evidence=[...result.evidence.slice(0,3),result.evidence.at(-1)]
    }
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
    try{await browser?.close()}
    finally{
      await rm(dir,{recursive:true,force:true})
      await writeReport(report,'adversarial.json',env.LM_REPORT)
    }
  }
}
for(const mib of sizes)for(let i=1;i<=repeat;i++)
  for(const name of i%2?cases:[...cases].reverse())await run(name,mib,i)
