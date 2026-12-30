import {offlineViewer} from './offline-viewer.mjs'
import {writeReport} from './report.mjs'
import {chromium} from 'playwright-core'
import {sampleMemory} from './memory.mjs'
import {mixedKinds,structuredFixture} from './structured-fixture.mjs'
import {readFile,stat,unlink,mkdtemp,rmdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import os from 'node:os'
import assert from 'node:assert/strict'

const existing=process.env.LM_FIXTURES
const dir=existing||await mkdtemp(resolve(os.tmpdir(),'meridian-structured-'))
const trace=process.argv.includes('--trace')
const scale=process.argv.includes('--scale')
const release=process.argv.includes('--release')
const mixed=process.argv.includes('--mixed')
const analysis=mixed||release||scale||process.argv.includes('--analysis')
const timeline=analysis||trace||process.argv.includes('--timeline')
const quick=process.argv.includes('--quick')
const ladder=(mixed||release)&&process.argv.includes('--ladder')
const intermediate=mixed&&process.argv.includes('--intermediate')
const sampled=process.argv.includes('--sampled')
const tenOnly=ladder&&process.argv.includes('--ten-only')
const repeat5=ladder&&process.argv.includes('--io')&&process.argv.includes('--indexes')&&process.argv.includes('--repeat-5g')
const csvOnly=process.argv.includes('--csv-only')
const created=[]
const browser=await chromium.launch(process.env.LM_EXECUTABLE?{executablePath:process.env.LM_EXECUTABLE}:{channel:process.env.LM_BROWSER||'chrome'})
const intercept=process.argv.includes('--offline-https')
const page=await browser.newPage({offline:true,serviceWorkers:'block'})
const io=process.argv.includes('--io')
const report={origin:intercept?'offline intercepted HTTPS':'file',date:new Date(),build:process.env.LM_BUILD,io,browser:browser.version(),cpu:os.cpus()[0].model,ram:os.totalmem(),os:os.release(),memory:[],errors:[],runs:[]}
const fileName=ladder?'performance-local.json':
  mixed?(intermediate?'mixed-intermediate.json':quick?'mixed-quick.json':'mixed-results.json'):
  quick?'structured-quick.json':release?'release-results.json':scale?'scale-results.json':analysis?'analysis-results.json':trace?'trace-results.json':timeline?'time-results.json':csvOnly?'csv-results.json':'structured-results.json'
const save=()=>writeReport(report,fileName,process.env.LM_REPORT)
page.on('pageerror',e=>report.errors.push(String(e)))
page.on('console',e=>{if(['warning','error'].includes(e.type()))report.errors.push(e.text())})
let phase='idle',stop
// Count requested source bytes in the isolated benchmark only. Blob reads
// of the in-memory directory and unrelated export blobs are excluded.
if(io)await page.addInitScript(()=>{
  function counters(){
    const slice=File.prototype.slice
    let bytes=0
    self.sourceBytes=()=>bytes
    File.prototype.slice=function(...args){
      const part=slice.apply(this,args)
      bytes+=part.size
      return part
    }
  }
  const create=URL.createObjectURL
  URL.createObjectURL=function(blob){
    if(blob.type==='text/javascript')blob=new Blob(['('+counters.toString()+')();\n',blob],{type:blob.type})
    return create.call(URL,blob)
  }
})
const click=id=>page.locator('#'+id).click()
const wait=fn=>page.waitForFunction(fn,null,{timeout:scale||process.argv.includes('--whole-trace')?2400000:600000})
function start(name){phase=name;console.log(new Date().toISOString(),name)}
async function file(mib,csv){
  if(existing){
    const path=resolve(dir,mib+(mixed?'.mixed.log':csv?'.csv':'.jsonl'))
    assert.equal((await stat(path)).size,mib*1048576)
    return path
  }
  const path=await structuredFixture(dir,mib,csv,mixed)
  created.push(path)
  return path
}
// Save, dismiss and reload the actual editor state before executing the query.
// Opening a parser editor reads a preview, excluded from the library timings.
async function measureLibrary(kind,mib){
  const key=kind+' '+mib
  const open=async()=>{
    await click(kind+'Library')
    await wait(()=>document.querySelector('#browserLibrary').open&&!document.querySelector('#libraryBody').inert)
  }
  const counter=()=>page.workers()[0].evaluate(()=>self.sourceBytes())
  const before=await counter()
  const begin=performance.now()
  await open()
  await page.locator('#entryName').fill(key)
  await click('storeEntry')
  await wait(()=>document.querySelector('#libraryStatus').textContent.includes('Saved in this browser')||
    document.querySelector('#libraryStatus.danger'))
  assert.equal(await page.locator('#libraryStatus.danger').count(),0)
  const saveMs=performance.now()-begin
  await page.keyboard.press('Escape')
  if(kind==='query')await click('resetQuery')
  else await page.locator('#format').selectOption('raw')
  const at=performance.now()
  await open()
  await page.getByRole('button',{name:'Load '+key,exact:true}).click()
  const loadMs=performance.now()-at
  assert.equal(await page.locator('#'+kind+'Name').inputValue(),key)
  if(kind==='profile')assert.equal(await page.locator('#format').inputValue(),mixed?'mixed':'jsonl')
  else assert.equal(await page.locator('#rules>div').count(),3)
  const sourceBytes=await counter()-before
  assert.equal(sourceBytes,0)
  return {saveMs,loadMs,sourceBytes}
}
async function measureQuery(mib,broad,restored=false){
  const all=broad==='all'
  start(mib+(restored?'-cached-compound':all?'-all':broad?'-regex':'-compound'))
  await click('advanced')
  await click('resetQuery')
  const prefix='B'+String(mib-1).padStart(5,'0')+'-'
  const filters=all?[]:mixed?[['logFormat','regex','^(xml|iis|syslog)$']]:[['@Severity','regex','^WARN$']]
  if(!broad){
    if(mixed)filters.push(['','contains',prefix],['@Request ID','exists',''])
    else filters.push(['@Request ID','contains',prefix],['@Duration','>=','100'])
  }
  for(const [i,[field,op,value]] of filters.entries()){
    if(i)await click('addRule')
    const row=page.locator('#rules>div').nth(i)
    await row.locator('input').first().fill(field)
    await row.locator('select').selectOption(op)
    if(value)await row.locator('input').last().fill(value)
  }
  const library=!broad&&!restored&&process.argv.includes('--libraries')?await measureLibrary('query',mib):undefined
  await page.evaluate(()=>{
    const begin=performance.now()
    let last=begin
    const timer=setInterval(()=>{
      const now=performance.now()
      observed.lag.push(Math.max(0,now-last-20))
      last=now
    },20)
    window.observed={lag:[]}
    const watcher=new MutationObserver(()=>{
      if(!observed.first&&document.querySelector('#firstHit button'))observed.first=performance.now()-begin
      if(!document.querySelector('#output').hidden||document.querySelector('#cancelQuery').hidden){
        observed.ms=performance.now()-begin
        clearInterval(timer)
        watcher.disconnect()
      }
    })
    watcher.observe(document.querySelector('#analysisBody'),{childList:true,subtree:true,attributes:true})
    document.querySelector('#runQuery').click()
  })
  await wait(()=>window.observed?.ms)
  const data=await page.evaluate(()=>{
    const {ms,first,lag}=observed
    lag.sort((a,b)=>a-b)
    return {ms,first,timerSamples:lag.length,timerP95:lag[Math.ceil(.95*lag.length)-1],
      status:document.querySelector('#analysisStatus').textContent,
      stats:Array.from(document.querySelectorAll('#report tr:last-child td'),x=>x.textContent)}
  })
  if(io){
    data.requestedBytes=await page.workers().at(-1).evaluate(()=>self.sourceBytes())
    assert.ok(Number.isSafeInteger(data.requestedBytes))
  }
  if(library)data.library=library
  const expected=mixed?(all?mib*4096-1:broad?mib*2048-1:1536):all?mib*4096:broad?mib*256:83
  assert.ok(data.status.startsWith(expected.toLocaleString('en-US')+' matched'),data.status)
  if(all){
    assert.equal(data.stats[4],(mib*(mixed?512:1366)).toLocaleString('en-US'))
    assert.equal(data.stats[6],mixed?'123 ms':'3891 ms')
  }
  if(!broad){
    assert.equal(data.stats[4],mixed?'512':'83')
    assert.equal(data.stats[6],mixed?'123 ms':'3888 ms')
    await click('nextPage')
    await wait(()=>document.querySelector('#range').textContent.startsWith('41–'))
    await page.locator('#results button').first().click()
    await page.waitForSelector('#line'+((mib-1)*4096+(mixed?105:2064))+'.selected')
  }else await page.keyboard.press('Escape')
  console.log(data)
  return data
}
// Begin with the large source at row zero. Only the second pass can find
// its distant request ID via the transaction carried by the CSV bridge.
async function measureWholeTrace(mib){
  start(mib+'-trace-setup')
  const target=mib*4096-4
  const key='B'+String(mib-1).padStart(5,'0')+'-4092'
  const tx='T-MERIDIAN-414'
  const time='2026-05-04T12:34:56Z'
  await click('jump')
  await page.locator('#number').fill('1')
  await page.locator('#number').press('Enter')
  await page.waitForSelector('#line0.selected')
  await page.locator('#files').setInputFiles([
    {name:'checkout.jsonl',mimeType:'text/plain',buffer:Buffer.from(JSON.stringify({ts:time,transaction:tx})+'\n{"transaction":"unrelated"}')},
    {name:'bridge.csv',mimeType:'text/csv',buffer:Buffer.from('ts,transaction,requestId\n'+time+','+tx+','+key+'\n'+time+',other,other')}
  ])
  await wait(()=>document.querySelectorAll('.source').length===3&&document.querySelector('#status').textContent.startsWith('Indexed'))
  await page.locator('.source button:first-child').nth(1).click()
  await click('timeline')
  await wait(()=>!document.querySelector('#trace').disabled)
  await click('trace')
  assert.match(await page.locator('#traceReport').innerText(),/^2 rows/)
  const bytes=()=>page.workers()[0].evaluate(()=>self.sourceBytes())
  const before=await bytes()
  start(mib+'-whole-trace')
  const at=performance.now()
  await click('traceFiles')
  await wait(()=>document.querySelector('#stopScan').hidden)
  const ms=performance.now()-at
  const requestedBytes=await bytes()-before
  const coverage=await page.locator('#coverage').innerText()
  const report=await page.locator('#traceReport').innerText()
  assert.match(coverage,/Whole-file trace · 2 passes · 2 keys checked across 3 parsed sources/)
  assert.doesNotMatch(coverage,/Partial|limit reached/)
  assert.match(report,/^3 rows · 3 sources · 1 inferred/)
  const hit=page.locator('#events button').filter({hasText:'Via 2 ID matches'})
  assert.ok((await hit.innerText()).includes(key))
  assert.match(await hit.innerText(),/bridge.csv row 2/)
  await hit.click()
  await page.waitForSelector('#line'+target+'.selected')
  assert.ok((await page.locator('#detail').textContent()).includes(key))
  const result={ms,requestedBytes,coverage,report,target}
  console.log('Whole-file trace',result)
  return result
}
async function measureTrace(mib){
  start(mib+'-trace')
  const id='B'+String(mib-1).padStart(5,'0')+'-3096'
  const time='2026-05-04T12:34:56.100Z'
  const csv='event_time,request_id,payment_ref\n'+time+','+id+',TX-42\n'+time+',other,TX-55'
  await page.locator('#files').setInputFiles([
    {name:'payment.csv',mimeType:'text/csv',buffer:Buffer.from(csv)},
    {name:'ledger.log',mimeType:'text/plain',buffer:Buffer.from(time+' INFO transaction=TX-42')}
  ])
  await wait(()=>document.querySelector('#status').textContent.startsWith('Indexed'))
  await page.locator('.source button').first().click()
  await page.waitForSelector('#line'+(mib*4096-1000)+'.selected')
  await click('timeline')
  await wait(()=>document.querySelector('#placed').textContent.endsWith('· 1,003'))
  const result=await page.evaluate(async()=>{
    const el=id=>document.getElementById(id)
    const begin=performance.now()
    el('trace').click()
    await new Promise(requestAnimationFrame)
    await new Promise(requestAnimationFrame)
    return {ms:performance.now()-begin,count:el('placed').textContent,
      verified:document.querySelectorAll('#events .linkProof').length-1,
      inferred:document.querySelectorAll('#events .tentative').length}
  })
  assert.equal(result.count,'Chronological · 3')
  assert.equal(result.verified,1)
  assert.equal(result.inferred,1)
  await page.locator('#linkBy').selectOption('0')
  start(mib+'-scan')
  const begin=performance.now()
  await click('expandTrace')
  await wait(()=>document.querySelector('#coverage').textContent.startsWith('Exact key scan finished'))
  result.scanMs=performance.now()-begin
  result.exact=await page.locator('#events button').count()
  assert.equal(result.exact,2)
  assert.ok((await page.locator('#events').innerText()).includes(id))
  await page.locator('#events button').first().click()
  await page.waitForSelector('#line'+(mib*4096-1000)+'.selected')
  console.log(result)
  return result
}
async function measureFind(mib,restored=false){
  start(mib+(restored?'-cached-find':'-find'))
  const before=await page.workers()[0].evaluate(()=>self.sourceBytes())
  const id='B'+String(mib-1).padStart(5,'0')+'-4095'
  await page.locator('#query').fill(id)
  const t=performance.now()
  await page.locator('#query').press('Enter')
  await wait(()=>document.querySelector('#hits').textContent==='1 / 1')
  await page.waitForSelector('#line'+(mib*4096-1)+'.selected')
  assert.ok((await page.locator('#detail').textContent()).includes(id))
  const ms=performance.now()-t
  const requestedBytes=await page.workers()[0].evaluate(()=>self.sourceBytes())-before
  await click('reset')
  return {ms,requestedBytes}
}
async function measureReport(mib){
  start(mib+'-report')
  const rows=[2,mib*2048,mib*4096-1]
  for(const row of rows){
    await page.evaluate(row=>{
      document.getElementById('jump').click()
      document.getElementById('number').value=row+1
      document.getElementById('goto').requestSubmit()
    },row)
    await page.waitForSelector('#line'+row+'.selected')
    await click('bookmark')
  }
  await click('annotate')
  await page.locator('#noteText').fill('Reviewed reference EXAMPLE-17')
  await click('saveNote')
  await click('openReport')
  const counter=()=>page.workers()[0].evaluate(()=>self.sourceBytes())
  const before=await counter()
  const at=performance.now()
  await click('prepareReport')
  await wait(()=>!document.querySelector('#downloadReport').disabled)
  const previewMs=performance.now()-at
  const requestedBytes=await counter()-before
  const paper=page.locator('.paperReport')
  assert.equal(await paper.locator('dl').count(),3)
  assert.doesNotMatch(await paper.textContent(),/EXAMPLE-17|B\d{5}-\d{4}/)
  await click('reportNotes')
  await click('reportExcerpts')
  await page.locator('#reportMask').fill('EXAMPLE-17')
  const output={previewMs,requestedBytes}
  for(const format of ['html','md']){
    if(format==='md')await click('viewMD')
    const pending=page.waitForEvent('download')
    const start=performance.now()
    await click('downloadReport')
    const path=await (await pending).path()
    const ms=performance.now()-start
    const text=await readFile(path,'utf8')
    assert.ok(text.includes('Reviewed reference [redacted]'))
    assert.ok(!text.includes('EXAMPLE-17'))
    for(const row of rows){
      const id='B'+String(Math.floor(row/4096)).padStart(5,'0')+'-'+String(row%4096).padStart(4,'0')
      assert.ok(text.includes(id)&&text.includes('Byte '+row*256))
    }
    output[format]={ms,bytes:Buffer.byteLength(text)}
  }
  assert.equal(await counter(),before+requestedBytes)
  await page.keyboard.press('Escape')
  await page.waitForSelector('#line'+rows.at(-1)+'.selected')
  return output
}
async function measureWorkspace(path,mib){
  start(mib+'-save')
  await click('annotate')
  await page.locator('#noteText').fill('Evidence marker')
  await click('saveNote')
  await click('workspaces')
  await page.locator('#workspaceName').fill('Benchmark')
  const download=page.waitForEvent('download')
  const at=performance.now()
  await click('downloadWorkspace')
  const saved=await (await download).path()
  const saveMs=performance.now()-at
  const json=await readFile(saved,'utf8')
  const id='B'+String(mib-1).padStart(5,'0')+'-4095'
  assert.equal(JSON.parse(json).sources[0].name,'')
  assert.ok(!json.includes(id))
  await page.keyboard.press('Escape')
  await click('clear')
  await click('workspaces')
  await page.locator('#workspaceFile').setInputFiles(saved)
  await wait(()=>!document.querySelector('#reviewWorkspace').hidden)
  const linking=performance.now()
  await page.locator('#linkedFiles').setInputFiles(path)
  await wait(()=>!document.querySelector('#restoreWorkspace').disabled)
  const linkMs=performance.now()-linking
  start(mib+'-restore')
  const rebuilding=performance.now()
  await click('restoreWorkspace')
  await wait(()=>!document.querySelector('#sessions').open||document.querySelector('#sessionStatus.danger'))
  assert.equal(await page.locator('#sessions').isVisible(),false,await page.locator('#sessionStatus').textContent())
  await page.waitForSelector('#line'+(mib*4096-1)+'.selected')
  const restoreMs=performance.now()-rebuilding
  assert.ok((await page.locator('#detail').textContent()).includes(id))
  assert.equal(await page.locator('#bookmarks .annotation').textContent(),'Evidence marker')
  return {bytes:Buffer.byteLength(json),saveMs,linkMs,restoreMs}
}
async function selectFile(selector,path,mib,prefix){
  if(prefix)await page.evaluate(({selector,size})=>{
    document.querySelector(selector).addEventListener('change',event=>{
      const input=event.target,file=input.files[0]
      const transfer=new DataTransfer()
      transfer.items.add(new File([file.slice(0,size)],file.name,{lastModified:file.lastModified}))
      input.files=transfer.files
    },{once:true,capture:true})
  },{selector,size:mib*1048576})
  await page.locator(selector).setInputFiles(path)
}
async function measureIndexes(path,mib,prefix){
  start(mib+'-cache-save')
  await click('annotate')
  await page.locator('#noteText').fill('Retain this marker')
  await click('saveNote')
  await click('workspaces')
  await page.locator('#workspaceName').fill('Benchmark')
  await click('keepIndexes')
  if(sampled)await click('sampleIndexes')
  await page.evaluate(()=>{
    const status=document.getElementById('sessionStatus')
    const observer=new MutationObserver(()=>{
      if(status.textContent.startsWith('Writing browser save'))window.writeStarted=performance.now()
      if(status.textContent.includes('Saved in this browser')){
        window.writeMs=performance.now()-window.writeStarted
        observer.disconnect()
      }
    })
    observer.observe(status,{childList:true})
  })
  const begin=performance.now()
  await click('storeWorkspace')
  await wait(()=>document.querySelector('#sessionStatus.danger')||
    document.querySelector('#sessionStatus').textContent.includes('Saved in this browser'))
  const saveMs=performance.now()-begin
  const status=await page.locator('#sessionStatus').textContent()
  assert.match(status,/indexes/)
  const writeMs=await page.evaluate(()=>window.writeMs)
  assert.ok(Number.isFinite(writeMs))
  console.log('Browser save',mib,{saveMs,writeMs})
  const bytes=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const db=indexedDB.open('log-meridian-workspaces-v1')
    db.onerror=()=>reject(db.error)
    db.onsuccess=()=>{
      const req=db.result.transaction('workspaces').objectStore('workspaces').get(['indexes','Benchmark'])
      req.onerror=()=>reject(req.error)
      req.onsuccess=()=>resolve(req.result.reduce((n,i)=>n+i.data.size+new Blob([i.meta,i.checksum]).size,0))
      db.result.close()
    }
  }))
  await page.reload()
  await wait(()=>document.querySelector('#line6.selected'))
  await click('clear')
  await click('workspaces')
  await click('browseWorkspaces')
  await page.getByRole('button',{name:'Review',exact:true}).click()
  await wait(()=>!document.querySelector('#reviewWorkspace').hidden)
  assert.equal(await page.locator('#reuseIndexes').isChecked(),!sampled)
  if(sampled)await click('reuseIndexes')
  const linking=performance.now()
  await selectFile('#linkedFiles',path,mib,prefix)
  await wait(()=>!document.querySelector('#restoreWorkspace').disabled)
  const linkMs=performance.now()-linking
  start(mib+'-reuse')
  const at=performance.now()
  await click('restoreWorkspace')
  await wait(()=>!document.querySelector('#sessions').open||document.querySelector('#sessionStatus.danger'))
  assert.equal(await page.locator('#sessions').isVisible(),false,await page.locator('#sessionStatus').textContent())
  await page.waitForSelector('#line'+(mib*4096-1)+'.selected')
  const restoreMs=performance.now()-at
  assert.match(await page.locator('#notice').textContent(),/Reused 1 of 1/)
  assert.equal(await page.locator('#bookmarks .annotation').textContent(),'Retain this marker')
  assert.ok((await page.locator('#detail').textContent()).includes('B'+String(mib-1).padStart(5,'0')+'-4095'))
  const readBytes=await page.workers()[0].evaluate(()=>self.sourceBytes())
  if(sampled)assert.ok(readBytes>0&&readBytes<8*1048576)
  else assert.ok(readBytes>=mib*1048576)
  const compound=await measureQuery(mib,false,true)
  const find=await measureFind(mib,true)
  await click('workspaces')
  await click('restoreTab')
  await click('browseWorkspaces')
  page.once('dialog',d=>d.accept())
  await click('clearWorkspaces')
  await wait(()=>document.querySelector('#localList').textContent.includes('No browser saves'))
  await page.keyboard.press('Escape')
  return {bytes,saveMs,writeMs,linkMs,restoreMs,sampled,readBytes,compound,find}
}
async function measure(path,mib,mode,prefix=false){
  const csv=mode==='csv'
  start(mib+'-'+mode)
  await page.evaluate(()=>{
    window.begin=()=>{
      const at=performance.now()
      window.timing={}
      let first=false
      const observer=new MutationObserver(()=>{
        if(!first&&document.querySelector('.row')){
          first=true
          requestAnimationFrame(()=>requestAnimationFrame(()=>timing.preview=performance.now()-at))
        }
        if(document.querySelector('#status').textContent.startsWith('Indexed')){
          timing.ms=performance.now()-at
          observer.disconnect()
        }
      })
      observer.observe(document.querySelector('#workspace').parentNode,{subtree:true,childList:true})
    }
  })
  if(mode==='raw'){
    await click('parser')
    await page.locator('#format').selectOption('raw')
    await page.evaluate(()=>document.querySelector('#apply').addEventListener('click',begin,{once:true,capture:true}))
    await click('apply')
  }else{
    // Use a file-backed prefix without a second copy of the large fixture.
    await page.evaluate(()=>document.querySelector('#files').addEventListener('change',begin,{once:true,capture:true}))
    await selectFile('#files',path,mib,prefix)
  }
  await wait(()=>window.timing?.ms&&timing.preview)
  const data=await page.evaluate(()=>({...timing,parser:document.querySelector('#parser').textContent,count:document.querySelector('#linecount').textContent}))
  assert.equal(data.count,(mib*4096).toLocaleString('en-US')+(csv?' records':' lines'))
  assert.ok(data.parser.includes(mixed?'Mixed lines':csv?'CSV':mode==='raw'?'Raw lines':'JSON Lines'))
  const run={mib,mode,prefix,...data,latencies:[]}
  report.runs.push(run)
  console.log(data)
  await save()
  start(phase+'-seek')
  // The first page can be rendered before indexing completes. Read the
  // live worker counter now so index reads are excluded from seek totals.
  const counter=()=>page.workers()[0].evaluate(()=>self.sourceBytes())
  const before=io?await counter():0
  const rows=new Set([1,4095,4096,mib*4096-1])
  for(const boundary of [2048,4096])if(boundary<mib)for(let j=-1;j<=1;j++)rows.add(boundary*4096+j)
  let seed=731
  for(let i=0;i<64;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    rows.add(1+Math.floor(seed/2**32*(mib*4096-1)))
  }
  for(const row of rows){
    const value=await page.evaluate(async row=>{
      const el=id=>document.getElementById(id)
      const begin=performance.now()
      el('jump').click()
      el('number').value=row+1
      el('goto').requestSubmit()
      while(!el('line'+row)?.classList.contains('selected')){
        if(performance.now()-begin>15000)throw Error('Timeout retrieving '+row)
        await new Promise(requestAnimationFrame)
      }
      await new Promise(requestAnimationFrame)
      return {ms:performance.now()-begin,raw:el('detail').textContent,fields:el('values').textContent,format:el('values').querySelector('div:first-child span:last-child')?.textContent,pos:el('position').textContent}
    },row)
    const id='B'+String(Math.floor(row/4096)).padStart(5,'0')+'-'+String(row%4096).padStart(4,'0')
    assert.ok(value.raw.includes(id),id+' missing from row '+row)
    assert.ok(value.pos.endsWith('Byte '+(row*256).toLocaleString('en-US')))
    if(mode!=='raw'){
      assert.ok(value.fields.includes(id))
      if(mixed)assert.equal(value.format,mixedKinds[row%8],'Record format at row '+row)
      else assert.ok(value.fields.includes(csv?'request_id':'context.requestId'))
    }
    run.latencies.push(value.ms)
  }
  if(io)run.seekBytes=await counter()-before
  await save()
  if(analysis){
    if(mib===100||scale){
      run.broad=await measureQuery(mib,true)
      await save()
      run.all=await measureQuery(mib,'all')
      await save()
    }
    run.compound=await measureQuery(mib,false)
    if(ladder&&io){
      run.find=await measureFind(mib)
      if(process.argv.includes('--whole-trace')){
        await save()
        run.traceFiles=await measureWholeTrace(mib)
      }
      if(process.argv.includes('--libraries')){
        await click('parser')
        run.profileLibrary=await measureLibrary('profile',mib)
        await page.keyboard.press('Escape')
      }
      if(process.argv.includes('--indexes')){
        await save()
        run.cache=await measureIndexes(path,mib,prefix)
        assert.equal(run.cache.compound.requestedBytes,run.compound.requestedBytes)
        assert.equal(run.cache.find.requestedBytes,run.find.requestedBytes)
      }
      if(process.argv.includes('--report'))run.report=await measureReport(mib)
      if(!prefix&&process.argv.includes('--workspace'))run.workspace=await measureWorkspace(path,mib)
    }
    await save()
    return
  }
  if(timeline){
    start(mib+'-timeline')
    run.timeline=await page.evaluate(async rows=>{
      const el=id=>document.getElementById(id)
      async function time(id,expected){
        const start=performance.now()
        el(id).click()
        while(!el('placed').textContent.endsWith('· '+expected)){
          if(performance.now()-start>15000)throw Error(el('timeStatus').textContent+' '+el('placed').textContent)
          await new Promise(requestAnimationFrame)
        }
        await new Promise(requestAnimationFrame)
        return performance.now()-start
      }
      const open=await time('timeline','500')
      const unresolved=el('unplaced').textContent
      const samples=[]
      for(const start of [1,Math.floor(rows/2)+1,rows-999]){
        document.querySelector('#lanes button').click()
        el('dateOrder').value='DMY'
        el('zone').value='UTC'
        el('startAt').value=start
        const ms=await time('applyTime','1,000')
        samples.push({start,ms,axis:el('axis').textContent})
      }
      document.querySelector('#events button').click()
      return {open,unresolved,samples}
    },mib*4096)
    assert.equal(run.timeline.unresolved,'Unplaced · 500')
    for(const sample of run.timeline.samples)assert.equal(sample.axis,'UTC   2026-05-04T12:34:56Z')
    await page.waitForSelector('#line'+(mib*4096-1000)+'.selected')
    console.log(run.timeline)
    if(trace)run.trace=await measureTrace(mib)
    await save()
    return
  }
  if(csv||mode==='jsonl'&&mib===10240){
    start(mib+'-'+mode+'-search')
    const query=csv?'line ""two""':'B10239-4095'
    await page.locator('#query').fill(query)
    const t=performance.now()
    await page.locator('#query').press('Enter')
    await wait(()=>document.querySelector('#stop').hidden)
    run.searchMs=performance.now()-t
    run.matches=await page.locator('#hits').innerText()
    assert.equal(run.matches,'1 / '+(csv?mib*4096-1:1).toLocaleString('en-US'))
    if(csv)await click('prev')
    await wait(()=>document.querySelector('.selected')?.id==='line'+(Number(document.querySelector('#linecount').textContent.split(' ')[0].replaceAll(',',''))-1))
    await click('reset')
    await save()
  }
}
try{
  const small=csvOnly||intermediate||repeat5||tenOnly?null:await file(100,false)
  const csv=timeline?null:await file(quick?16:1024,true)
  const large=quick||csvOnly||intermediate?null:await file(10240,false)
  const extra=[]
  if(intermediate)for(const mib of [1024,5120])extra.push({mib,path:await file(mib,false)})
  const viewer=resolve(process.env.LM_VIEWER||'Log-Meridian.html')
  if(intercept)await offlineViewer(page,viewer,report.errors)
  else await page.goto(pathToFileURL(viewer).href)
  await wait(()=>document.querySelector('.row'))
  await click('clear')
  stop=await sampleMemory(browser,report,()=>phase)
  await page.waitForTimeout(4500)
  if(small){
    await measure(small,100,mixed?'mixed':'jsonl')
    if(!timeline)await measure(small,100,'raw')
    await click('clear')
  }
  for(let i=0;csv&&i<(csvOnly?3:1);i++){
    await measure(csv,quick?16:1024,'csv')
    await click('clear')
  }
  for(const {mib,path} of extra){
    await measure(path,mib,mixed?'mixed':'jsonl')
    await click('clear')
  }
  if(large&&repeat5){
    await measure(large,5120,mixed?'mixed':'jsonl',true)
    await click('clear')
  }else if(large){
    if(ladder&&!tenOnly)for(const mib of [1024,5120]){
      await measure(large,mib,mixed?'mixed':'jsonl',true)
      await click('clear')
    }
    await measure(large,10240,mixed?'mixed':'jsonl')
    if(!timeline)await measure(large,10240,'raw')
    await click('clear')
  }
  start('closed')
  await page.waitForTimeout(5000)
  assert.deepEqual(report.errors,[])
  report.complete=true
}finally{
  stop?.()
  await browser.close()
  await save()
  for(const path of created)await unlink(path)
  if(!existing)await rmdir(dir)
}
