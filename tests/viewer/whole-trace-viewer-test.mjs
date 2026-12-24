import {chromium} from 'playwright-core'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

const browser=await chromium.launch({channel:process.env.LM_BROWSER||'chrome'})
const page=await browser.newPage({offline:true,viewport:{width:1440,height:950}})
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('console',m=>{if(['warning','error'].includes(m.type()))errors.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
const click=id=>page.locator('#'+id).click()
const wait=fn=>page.waitForFunction(fn,null,{timeout:15000})
const text=id=>page.locator('#'+id).innerText()
const finish=()=>wait(()=>document.querySelector('#coverage').textContent.startsWith('Whole-file trace'))
const snap=async name=>{if(process.env.LM_SHOTS)await page.screenshot({path:resolve(process.env.LM_SHOTS,name+'.png')})}
try{
  await page.goto(pathToFileURL(resolve('Log-Meridian.html')).href)
  await wait(()=>document.querySelector('#line9.selected'))
  const id='T-414'
  const time='2026-01-02T03:04:05Z'
  const filler=(JSON.stringify({ts:time,requestId:'other'})+'\n').repeat(1200)
  const entries=[
    ['checkout.jsonl',JSON.stringify({ts:time,transaction:id})+'\n{"transaction":"other"}'],
    ['ledger.jsonl',filler+'{"requestId":"Q","transaction":"conflict"}\n{"requestId":"Q","msg":"remote evidence"}'],
    ['worker.csv','ts,activityId,requestId\n'+time+',C,Q\n'+time+',X,other'],
    ['gateway.jsonl',filler+JSON.stringify({ts:time,transaction:id,traceId:'C'})],
    ['raw.log','raw evidence\ntransaction=T-414']
  ]
  await page.locator('#files').setInputFiles(entries.map(([name,body])=>({name,buffer:Buffer.from(body),mimeType:'text/plain'})))
  await wait(()=>document.querySelectorAll('.source').length===5&&document.querySelector('#status').textContent.startsWith('Indexed'))
  await page.locator('.source button:first-child').last().click()
  await click('parser')
  await page.locator('#format').selectOption('raw')
  await click('apply')
  await page.locator('.source button:first-child').first().click()
  await click('timeline')
  await wait(()=>!document.querySelector('#trace').disabled)
  await click('trace')
  assert.equal(await text('placed'),'Chronological · 1')
  await page.evaluate(()=>{
    document.querySelector('#traceFiles').click()
    document.querySelector('#stopScan').click()
  })
  assert.match(await text('traceReport'),/cancelled/)
  await click('traceFiles')
  await finish()
  assert.match(await text('coverage'),/3 passes.*4 parsed sources.*1 conflicting.*1 raw/)
  assert.equal(await text('placed'),'Chronological · 3')
  assert.equal(await text('unplaced'),'Unplaced · 1')
  assert.match(await text('events'),/Verified ID.*Transaction ID = T-414/)
  assert.match(await text('events'),/Inferred.*Via 2 ID matches.*gateway.jsonl row 1,201/)
  await page.locator('#traceDetails summary').click()
  assert.match(await text('traceSources'),/ledger.jsonl.*3\/3 passes completed/)
  assert.match(await text('traceSources'),/raw.log.*excluded/)
  await snap('trace')
  for(const width of [320,768,1440]){
    await page.setViewportSize({width,height:900})
    assert.ok(await page.locator('#timeBody').evaluate(el=>el.scrollWidth<=el.clientWidth),'Timeline overflow at '+width)
  }
  await click('inferred')
  assert.equal(await text('placed'),'Chronological · 2')
  assert.equal(await text('unplaced'),'Unplaced · 0')
  await click('inferred')
  await click('trace')
  await wait(()=>!document.querySelector('#trace').disabled)
  assert.ok(await page.locator('#traceDetails').isHidden())
  await click('trace')
  await page.locator('#linkBy').selectOption('0')
  await click('traceFiles')
  await finish()
  await click('unplaced')
  assert.match(await text('events'),/Via 3 ID matches.*Request ID = Q.*worker.csv row 2/)
  await page.locator('#events button').first().click()
  await wait(()=>document.querySelector('#line1201.selected')&&document.querySelector('#filename').innerText==='ledger.jsonl')
  assert.match(await text('detail'),/remote evidence/)
  assert.deepEqual(errors,[])
  console.log('Whole-file trace checks passed',browser.version())
}finally{await browser.close()}
