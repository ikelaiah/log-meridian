import {writeReport} from './report.mjs'
import {chromium} from 'playwright-core'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {mkdtemp,rmdir,unlink,statfs} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {structuredFixture} from './structured-fixture.mjs'
import {sampleMemory} from './memory.mjs'
import assert from 'node:assert/strict'

const quick=process.argv.includes('--quick')
const existing=process.env.LM_FIXTURES
const folder=existing||await mkdtemp(resolve(tmpdir(),'meridian-order-'))
const max=quick?100:10240
const report={date:new Date(),memory:[],errors:[],runs:[]}
let browser,phase='idle',stop,path
const save=()=>writeReport(report,quick?'order-quick.json':'order-results.json',process.env.LM_REPORT)
try{
  path=existing?resolve(folder,max+'.jsonl'):await structuredFixture(folder,max)
  const disk=await statfs(tmpdir())
  if(disk.bavail*disk.bsize<(quick?1:4)*2**30)throw Error('Insufficient space for the browser scratch index')
  browser=await chromium.launch({channel:process.env.LM_BROWSER||'chrome'})
  report.browser=browser.version()
  const page=await browser.newPage()
  page.on('pageerror',e=>report.errors.push(String(e)))
  page.on('request',r=>{if(/^https?:/.test(r.url()))report.errors.push(r.url())})
  await page.goto(pathToFileURL(resolve('Log-Meridian.html')).href)
  await page.waitForSelector('.row')
  await page.click('#clear')
  // Keep a handle to one real file. Smaller sizes share the same bytes via Blob slices.
  await page.evaluate(()=>{
    const input=document.createElement('input')
    input.type='file';input.id='fixture';input.hidden=true
    document.body.append(input)
  })
  await page.locator('#fixture').setInputFiles(path)
  stop=await sampleMemory(browser,report,()=>phase)
  await page.waitForTimeout(4000)
  for(const mib of quick?[100]:[100,1024,5120,10240]){
    phase=mib+'-index'
    const rows=mib*4096
    const run=await page.evaluate(async mib=>{
      const fixture=document.querySelector('#fixture').files[0]
      const bytes=mib*1048576
      const file=bytes===fixture.size?fixture:new File([fixture.slice(0,bytes)],mib+'.jsonl')
      const transfer=new DataTransfer()
      transfer.items.add(file)
      const input=document.querySelector('#files')
      input.files=transfer.files
      const begin=performance.now()
      input.dispatchEvent(new Event('change'))
      let preview
      while(!document.querySelector('#status').textContent.startsWith('Indexed')){
        if(document.querySelector('#status').textContent.includes('error'))throw Error('Indexing failed')
        if(!preview&&document.querySelector('.row')){
          await new Promise(requestAnimationFrame)
          preview=performance.now()-begin
        }
        if(performance.now()-begin>900000)throw Error('Index timeout')
        await new Promise(requestAnimationFrame)
      }
      return {mib,preview,indexMs:performance.now()-begin,rows:document.querySelector('#linecount').textContent}
    },mib)
    assert.equal(run.rows,rows.toLocaleString('en-US')+' lines')
    report.runs.push(run)
    console.log(phase,run)
    await save()
    if(mib===max){
      phase=mib+'-sort'
      await page.click('#advanced')
      await page.selectOption('#order','utc')
      await page.check('#disk')
      const start=performance.now()
      await page.click('#runQuery')
      await page.waitForFunction(()=>document.querySelector('#cancelQuery').hidden,null,{timeout:2400000})
      run.sortMs=performance.now()-start
      run.status=await page.locator('#analysisStatus').innerText()
      console.log(phase,run.status,run.sortMs)
      await save()
      assert.match(run.status,/UTC order.*temporary index/)
      run.usage=(await page.evaluate(()=>navigator.storage.estimate())).usage
      phase=mib+'-pages'
      run.pages=[]
      for(const rank of [0,40,511,262142,Math.floor(rows/4),rows/2-17,rows/2,rows-40,rows-1]){
        if(rank>=rows)continue
        const pageCheck=await page.evaluate(async rank=>{
          const input=document.querySelector('#resultNumber')
          input.value=rank+1
          const start=performance.now()
          input.form.requestSubmit()
          while(document.querySelector('#goResult').disabled){
            if(performance.now()-start>30000)throw Error('Page timeout')
            await new Promise(requestAnimationFrame)
          }
          const records=Array.from(document.querySelectorAll('#results button'),e=>e.textContent)
          return {ms:performance.now()-start,records}
        },rank)
        assert.equal(pageCheck.records.length,Math.min(40,rows-rank))
        // Even rows have identical recorded UTC. Odd rows have an unresolved ambiguous date.
        for(const [i,text] of pageCheck.records.entries()){
          const n=rank+i
          const row=n<rows/2?n*2:(n-rows/2)*2+1
          assert.ok(text.includes('B'+String(Math.floor(row/4096)).padStart(5,'0')+'-'+String(row%4096).padStart(4,'0')))
          assert.equal(text.includes('Unplaced'),row%2===1)
        }
        run.pages.push({rank,ms:pageCheck.ms,verified:pageCheck.records.length})
      }
      console.log(run.pages)
      await page.locator('#results button').first().click()
      await page.waitForSelector('#line'+(rows-1)+'.selected')
      await page.waitForFunction(async()=>!(await indexedDB.databases()).some(db=>db.name?.startsWith('log-meridian-time-v1-')))
      run.cleaned=true
      await save()
    }
    await page.click('#clear')
  }
  phase='closed'
  await page.waitForTimeout(4000)
  assert.deepEqual(report.errors,[])
  report.complete=true
}finally{
  try{
    stop?.()
    await browser?.close()
    await save()
  }finally{
    if(!existing){
      if(path)await unlink(path)
      await rmdir(folder)
    }
  }
}
