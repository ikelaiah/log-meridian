// Independent verification. Input is the synthetic 10 GiB fixture from fixture.mjs.
import {writeReport} from './report.mjs'
import {chromium} from 'playwright-core'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {stat} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {serve} from '../lab/serve.mjs'
import {MiB} from './fixture.mjs'
const source=resolve(process.argv[2])
assert.equal((await stat(source)).size,10240*MiB)
const browser=await chromium.launch({channel:process.env.LM_BROWSER||'chrome'})
const report={date:new Date(),browser:browser.version(),errors:[],sweep:[],viewer:[]}
const save=()=>writeReport(report,'viewer-replay.json',process.env.LM_REPLAY)
const {server,url}=await serve()
try{
  const page=await browser.newPage()
  page.on('pageerror',e=>report.errors.push(String(e)))
  page.on('console',m=>{if(['error','warning'].includes(m.type()))report.errors.push(m.text())})
  async function prepare(){
    await page.evaluate(()=>{
      const holder=document.createElement('input')
      holder.type='file'
      holder.id='fixture'
      holder.hidden=true
      document.body.append(holder)
    })
    await page.locator('#fixture').setInputFiles(source)
  }
  // Isolate the validated Index.feed implementation in the original lab.
  await page.goto(url)
  await prepare()
  await page.evaluate(async()=>{
    const part=document.querySelector('#fixture').files[0].slice(0,100*1048576)
    await lab.select([new File([part],'100.log')])
    await lab.run('index')
  })
  let seed=1223
  for(let pass=0;pass<5;pass++){
    const chunks=[0.25,1,4,8,16]
    while(chunks.length){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      const [chunk]=chunks.splice(Math.floor(seed/2**32*chunks.length),1)
      const result=await page.evaluate(chunk=>lab.run('index',{chunk}),chunk*MiB)
      assert.equal(result.stats[0].rows,409600)
      report.sweep.push({pass,chunk,ms:result.ms})
    }
    await save()
  }
  await page.goto(pathToFileURL(resolve('Log-Meridian.html')).href)
  await page.locator('#clear').click()
  await prepare()
  await page.evaluate(()=>{
    window.pick=mib=>{
      const raw=document.querySelector('#fixture').files[0]
      const file=mib===10240?raw:new File([raw.slice(0,mib*1048576-32),'UNIQUE_FINAL'.padEnd(32,'.')],mib+'.log')
      const data=new DataTransfer()
      data.items.add(file)
      const input=document.querySelector('#files')
      input.files=data.files
      input.dispatchEvent(new Event('change'))
    }
  })
  const click=id=>page.locator('#'+id).click()
  await page.evaluate(()=>window.pick(10240))
  await page.waitForFunction(()=>document.querySelector('.row'))
  await click('pause')
  const paused=await page.locator('#status').innerText()
  assert.match(paused,/Paused/)
  await page.waitForTimeout(500)
  assert.equal(await page.locator('#status').innerText(),paused)
  await click('pause')
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Indexing'))
  await page.locator('#query').fill('MISSING_VALUE')
  await page.locator('#query').press('Enter')
  await click('stop')
  await page.waitForTimeout(200)
  assert.equal(await page.locator('#hits').innerText(),'Cancelled')
  await click('clear')
  report.pauseCancel=true
  for(const mib of [100,1024,5120,10240]){
    const result=await page.evaluate(async mib=>{
      const el=id=>document.getElementById(id)
      const start=performance.now()
      let previewMs=0,ms=0,scheduled=false
      window.pick(mib)
      while(!ms||!previewMs){
        if(performance.now()-start>600000)throw Error('Timed out indexing '+mib)
        if(!scheduled&&el('grid').childElementCount){
          scheduled=true
          requestAnimationFrame(()=>requestAnimationFrame(()=>previewMs=performance.now()-start))
        }
        if(!ms&&el('status').textContent.startsWith('Indexed'))ms=performance.now()-start
        await new Promise(requestAnimationFrame)
      }
      return {mib,ms,previewMs,count:el('linecount').textContent}
    },mib)
    assert.equal(result.count,(mib*4096).toLocaleString('en-US')+' lines')
    await page.locator('#grid').focus()
    await page.keyboard.press('End')
    await page.waitForFunction(()=>document.querySelector('#detail').textContent.endsWith('UNIQUE_FINAL'.padEnd(32,'.')))
    if(mib===10240){
      await page.keyboard.press('Home')
      await page.waitForFunction(()=>document.querySelector('#line0.selected'))
      await page.locator('#query').fill('EVENT')
      const start=performance.now()
      await page.locator('#query').press('Enter')
      await page.waitForFunction(()=>document.querySelector('#hits').textContent==='1 / 41,943,040',null,{timeout:600000})
      report.denseMs=performance.now()-start
      const seek=performance.now()
      await click('prev')
      await page.waitForFunction(()=>document.querySelector('#line41943039.selected')&&document.querySelector('#detail mark')?.textContent==='EVENT')
      report.lastHitMs=performance.now()-seek
      await click('next')
      await page.waitForFunction(()=>document.querySelector('#line0.selected'))
      report.wrapped=true
    }
    console.log(result)
    report.viewer.push(result)
    await save()
    await click('clear')
  }
  assert.deepEqual(report.errors,[])
  report.complete=true
}finally{
  await browser.close()
  server.close()
  await save()
}
