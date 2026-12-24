import {writeReport} from './report.mjs'
import {chromium} from 'playwright-core'
import {spawn} from 'node:child_process'
import {rmdir,unlink,mkdtemp} from 'node:fs/promises'
import os from 'node:os'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {generate,MiB,crossing} from './fixture.mjs'
import {serve} from '../lab/serve.mjs'
const smoke=process.argv.includes('--smoke')
const indexOnly=process.argv.includes('--index-only')
const dir=await mkdtemp(resolve(process.env.LM_TMP||os.tmpdir(),'lm001-'))
const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.LM_BROWSER||'chrome',headless:true})
const cdp=await browser.newBrowserCDPSession()
const page=await browser.newPage()
const report={date:new Date(),browser:browser.version(),os:[os.type(),os.release()],cpu:os.cpus()[0].model,ram:os.totalmem(),node:process.version,errors:[],runs:[],memory:[]}
page.on('pageerror',e=>report.errors.push(String(e)))
page.on('console',m=>{if(['warning','error'].includes(m.type())) report.errors.push(m.text())})
const file=smoke?'smoke.json':indexOnly?'index-only.json':'results.json'
const save=()=>writeReport(report,file,process.env.LM_REPORT)
let phase='idle',sampler,interval
const fixtures=[]
let keys
try{
 await page.goto(url)
 await page.evaluate(()=>{
   window.lags=[]
   let t=performance.now()
   setInterval(()=>{const n=performance.now();lags.push(Math.max(0,n-t-20));t=n},20)
 })
 if(process.platform==='win32'){
   sampler=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',
     'while (($line=[Console]::ReadLine()) -ne $null){$p=Get-Process -Id ([int[]]($line.Split(","))) -ErrorAction SilentlyContinue; [Console]::WriteLine("$($p.Count),$(($p|Measure-Object PrivateMemorySize64 -Sum).Sum),$(($p|Measure-Object WorkingSet64 -Sum).Sum)") }'],{windowsHide:true})
   let busy=false
   sampler.stdout.setEncoding('utf8').on('data',s=>{
     const a=s.trim().split(',').map(Number)
     if(a.length===3) report.memory.push([Date.now(),phase,...a])
     busy=false
   })
   interval=setInterval(async()=>{
     if(busy)return
     busy=true
     const info=await cdp.send('SystemInfo.getProcessInfo').catch(()=>null)
     if(info&&sampler.stdin.writable) sampler.stdin.write(info.processInfo.map(p=>p.id).join(',')+'\n')
   },250)
 }
 await page.waitForTimeout(4200)
 await page.evaluate(()=>{
   window.inputLag=[]
   addEventListener('keydown',e=>inputLag.push(performance.now()-e.timeStamp))
 })
 keys=setInterval(()=>page.keyboard.press('Shift').catch(()=>{}),300)
 const run=(op,args={})=>page.evaluate(([o,a])=>lab.run(o,a),[op,args])
 let lastIndexId=-1
 const load=async list=>{
   await page.locator('#close').click()
   await page.locator('#files').setInputFiles(list.map(f=>f.path))
   const r=await page.evaluate(()=>window.ready)
   assert.ok(r.id>lastIndexId,'stale file-selection result')
   lastIndexId=r.id
   return r
 }
 const check=async(f,source=0)=>{
   const lat=[]
   const samples=f.samples.slice()
   for(let i=samples.length-1;i>0;i--){
     const j=(i*7919+731)%(i+1)
     ;[samples[i],samples[j]]=[samples[j],samples[i]]
   }
   for(const {row,start,text} of samples){
     const r=await run('get',{source,row})
     assert.equal(r.start,start)
     assert.equal(r.text,text)
     lat.push(r.ms)
   }
   return lat
 }
 const marker=async name=>{
   phase=name
   console.log(new Date().toISOString(),phase)
   await page.evaluate(()=>{lags=[];inputLag=[]})
 }
 const finish=async r=>{
   const lag=await page.evaluate(()=>lags.slice())
   report.runs.push({phase,...r,lag,inputLag:await page.evaluate(()=>inputLag.slice())})
   console.log('ms',r.ms,'peak',r.peak,'hits',r.hits)
   await save()
 }
 const make=async n=>{
   phase='generate-'+n
   console.log(phase)
   const f=await generate(dir,n)
   fixtures.push(f)
   return f
 }
 const small=await make(smoke?8:100)
 phase='warmup'
 await load([small])
 if(smoke){
   const repeated=await load([small])
   assert.equal(repeated.stats[0].rows,small.mib*4096)
   await page.locator('#row').fill('4096')
   await page.locator('#get').click()
   await page.waitForFunction(()=>document.querySelector('#out').textContent.startsWith('Byte 1048576\nEVENT 00001'))
   await page.locator('#search').click()
   await page.waitForFunction(()=>document.querySelector('#status').textContent.endsWith('occurrences'))
   if(process.env.LM_SCREENSHOT) await page.screenshot({path:process.env.LM_SCREENSHOT})
 }
 await run('search',{query:'WARN'})
 await page.waitForTimeout(1000)
 console.log('memory',report.memory.at(-1))
 const sizes=smoke?[8]:[100,1024,5120,10240]
 for(const n of sizes){
   const f=n===small.mib?small:await make(n)
   for(let rep=1;rep<=(smoke&&!indexOnly?1:2);rep++){
     const key=n+'-'+rep+'-'
     await marker(key+'index')
     const r=await load([f])
     assert.equal(r.stats[0].rows,n*4096)
     assert.equal(r.total,n*MiB)
     await finish(r)
     await marker(key+'get')
     await finish({lat:await check(f)})
     if(indexOnly) continue
     if(rep===1&&n===(smoke?8:1024)){
       for(const size of [.25,1,4,8,16]){
         await marker(key+'raw-'+size)
         await finish(await run('raw',{chunk:size*MiB}))
       }
     }
     for(const [name,query,expected] of [['absent','MISSING_VALUE',0],['rare','UNIQUE_FINAL',1],['frequent','WARN',n*256],['dense','EVENT',n*4096],['split',crossing,1]]){
       await marker(key+name)
       const result=await run('search',{query})
       assert.equal(result.hits,expected)
       if(name==='split') assert.equal(result.first,4*MiB-7)
       if(name==='rare') assert.equal(result.first,n*MiB-32)
       await finish(result)
     }
   }
   if(n===5120){await page.locator('#close').click();await unlink(f.path);fixtures.pop()}
 }
 if(!indexOnly){
 const last=fixtures.at(-1)
 const extra=await make(smoke?12:64)
 const list=[last,small,extra]
 await marker('multi-index')
 const multi=await load(list)
 assert.deepEqual(multi.stats.map(x=>x.rows),list.map(f=>f.mib*4096))
 await finish(multi)
 await marker('multi-get')
 for(const [i,f] of list.entries()) await check(f,i)
 await marker('multi-search')
 const across=await run('search',{query:'UNIQUE_FINAL'})
 assert.equal(across.hits,3)
 await finish(across)
 await marker('cancel')
 const times=await page.evaluate(async()=>{
   const times=[]
   for(let i=0;i<12;i++){
     const task=lab.run(i%2?'index':'search',{query:'EVENT'})
     await new Promise(r=>setTimeout(r,5+i*3))
     const stop=await lab.run('cancel')
     if((await task).superseded) times.push(stop.ms)
   }
   return times
 })
 await finish({times})
 if(!smoke) assert.equal(times.length,12)
 await marker('replace')
 const replaced=await page.evaluate(async()=>{
   const old=lab.run('search',{query:'EVENT'})
   await new Promise(r=>setTimeout(r,5))
   const result=await lab.run('search',{query:'UNIQUE_FINAL'})
   return {...result,old:await old}
 })
 assert.equal(replaced.hits,3)
 if(!smoke) assert.ok(replaced.old.superseded)
 await finish(replaced)
 await page.locator('#close').click()
 await marker('reopen')
 await finish(await load([small]))
 await check(small)
 }
 await page.locator('#close').click()
 phase='closed'
 await page.waitForTimeout(2000)
 assert.deepEqual(report.errors,[])
 report.complete=true
}finally{
 clearInterval(interval)
 clearInterval(keys)
 sampler?.stdin.end()
 await browser.close()
 server.close()
 await save()
 for(const f of new Set(fixtures)) await unlink(f.path)
 await rmdir(dir)
}
