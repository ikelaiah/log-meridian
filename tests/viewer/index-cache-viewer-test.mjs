import {chromium} from 'playwright-core'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'

const browser=await chromium.launch({channel:process.env.LM_BROWSER||'chrome'})
const page=await browser.newPage({viewport:{width:1440,height:900}})
const errors=[]
page.on('pageerror',e=>errors.push(String(e)))
page.on('console',e=>{if(['warning','error'].includes(e.type()))errors.push(e.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
const press=key=>page.keyboard.press(key)
const click=id=>page.locator('#'+id).click()
const wait=fn=>page.waitForFunction(fn,null,{timeout:15000})
const load=entries=>page.locator('#files').setInputFiles(entries.map(([name,body])=>({name,mimeType:'text/plain',buffer:Buffer.from(body)})))
const snap=async label=>{
  if(process.env.LM_SHOTS) await page.screenshot({path:resolve(process.env.LM_SHOTS,label+'.png')})
}
const logs=[['local.log','first-record\n'+'ordinary text\n'.repeat(18000)+'tail-record\n'],
  ['second.csv','date,time,message\n04/05/2024,00:00:02,"paid\nby card"\n04/05/2024,00:00:04,done']]
async function cache(action='keys'){
  return page.evaluate(action=>new Promise((resolve,reject)=>{
    const request=indexedDB.open('log-meridian-workspaces-v1')
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{
      const db=request.result
      const tx=db.transaction('workspaces','readwrite')
      const store=tx.objectStore('workspaces')
      const keys=store.getAllKeys()
      const key=['indexes','Case']
      if(action==='corrupt'){
        const r=store.get(key)
        r.onsuccess=()=>{
          const data=r.result
          data[0].checksum='bad'
          store.put(data,key)
        }
      }
      tx.onabort=()=>reject(tx.error)
      tx.oncomplete=()=>resolve(keys.result)
      db.close()
    }
  }),action)
}
async function save(name='Case',include=true){
  await click('workspaces')
  assert.equal(await page.locator('#keepIndexes').isChecked(),false)
  await page.locator('#workspaceName').fill(name)
  if(include)await click('keepIndexes')
  await click('storeWorkspace')
  await wait(()=>document.querySelector('#sessionStatus').textContent.includes('Saved in this browser'))
  await press('Escape')
}
async function shelf(){
  await click('workspaces')
  await click('restoreTab')
  await click('browseWorkspaces')
  await wait(()=>!document.querySelector('#localShelf').hidden)
}
async function review(){
  await shelf()
  await page.getByRole('button',{name:'Review',exact:true}).first().click()
  await wait(()=>!document.querySelector('#reviewWorkspace').hidden)
  assert.equal(await page.locator('#reuseIndexes').isChecked(),true)
}
async function link(files=logs){
  await page.locator('#linkedFiles').setInputFiles(files.map(([name,s])=>({name,mimeType:'text/plain',buffer:Buffer.from(s)})).reverse())
  await wait(()=>!document.querySelector('#restoreWorkspace').disabled)
}
const restored=()=>wait(()=>!document.querySelector('#sessions').open&&document.querySelector('#line1.selected'))
try{
  await page.goto(pathToFileURL(resolve('Log-Meridian.html')).href)
  await wait(()=>document.querySelector('#line6.selected'))
  await load(logs)
  await wait(()=>document.querySelector('#status').textContent.startsWith('Indexed')&&document.querySelector('#line0.selected'))
  await click('bookmark')
  await page.locator('.source button:first-child').nth(1).click()
  await click('line1')
  await click('annotate')
  await page.locator('#noteText').fill('Grouped evidence')
  await click('saveNote')
  await click('workspaces')
  await page.locator('#workspaceName').fill('Case')
  await click('keepIndexes')
  const pending=page.waitForEvent('download')
  await click('downloadWorkspace')
  const json=JSON.parse(await readFile(await (await pending).path(),'utf8'))
  assert.equal(json.version,1)
  assert.doesNotMatch(JSON.stringify(json),/checksum|directory|indexes|tail-record|first-record|local\.log/)
  assert.deepEqual(await page.evaluate(async()=>await indexedDB.databases()),[])
  await snap('index-save')
  await page.evaluate(()=>{
    document.querySelector('#storeWorkspace').click()
    document.querySelector('#cancelSession').click()
  })
  await wait(()=>document.querySelector('#sessionStatus').textContent.includes('Cancelled'))
  await press('Escape')
  await save()
  assert.deepEqual(await cache(),['Case',['indexes','Case']])
  // Simulate a storage failure after the JSON put but before the index put.
  // Both records from the previous save must survive unchanged.
  await page.evaluate(()=>{
    const original=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(value,key){
      if(Array.isArray(key)&&key[0]==='indexes'){
        IDBObjectStore.prototype.put=original
        throw new DOMException('Simulated storage quota','QuotaExceededError')
      }
      return original.call(this,value,key)
    }
  })
  await click('workspaces')
  await click('keepIndexes')
  await click('keepNotes')
  page.once('dialog',d=>d.accept())
  await click('storeWorkspace')
  await wait(()=>document.querySelector('#sessionStatus.danger'))
  await press('Escape')
  await click('advanced')
  await click('queryToolsToggle')
  await click('clearScratch')
  await wait(()=>document.querySelector('#storageStatus').textContent.startsWith('Cleared 0'))
  await press('Escape')
  assert.deepEqual(await cache(),['Case',['indexes','Case']])
  await page.reload()
  await wait(()=>document.querySelector('#line6.selected'))
  await review()
  const changed=logs[0][1].slice(0,75000)+'X'+logs[0][1].slice(75001)
  await link([[logs[0][0],changed],logs[1]])
  await click('restoreWorkspace')
  await wait(()=>document.querySelector('#sessionStatus').textContent.includes('content changed'))
  assert.ok(await page.locator('#line6.selected').count())
  await link()
  await snap('index-restore')
  await page.evaluate(()=>{
    document.querySelector('#restoreWorkspace').click()
    document.querySelector('#cancelSession').click()
  })
  await wait(()=>document.querySelector('#sessionStatus').textContent.includes('Cancelled'))
  assert.ok(await page.locator('#line6.selected').count())
  await click('restoreWorkspace')
  await restored()
  assert.match(await page.locator('#notice').textContent(),/Reused 2 of 2/)
  assert.match(await page.locator('#detail').textContent(),/paid\nby card/)
  assert.equal(await page.locator('#bookmarks .annotation').textContent(),'Grouped evidence')
  await cache('corrupt')
  await review()
  await link()
  await click('restoreWorkspace')
  await restored()
  assert.match(await page.locator('#notice').textContent(),/Reused 1 of 2.*Rebuilt/)
  await review()
  await link()
  await click('reuseIndexes')
  await click('restoreWorkspace')
  await restored()
  assert.ok(await page.locator('#notice').isHidden())
  await shelf()
  page.once('dialog',d=>d.accept())
  await page.getByRole('button',{name:'Clear indexes',exact:true}).click()
  await wait(()=>document.querySelector('#sessionStatus').textContent.includes('indexes cleared'))
  assert.deepEqual(await cache(),['Case'])
  await press('Escape')
  page.once('dialog',d=>d.accept())
  await save()
  await save('Other')
  await shelf()
  for(const width of [320,768,1440]){
    await page.setViewportSize({width,height:790})
    assert.ok(await page.locator('#sessions .sessionBody').evaluate(el=>el.scrollWidth<=el.clientWidth))
  }
  page.once('dialog',d=>d.accept())
  await click('clearIndexes')
  await wait(()=>document.querySelector('#sessionStatus').textContent.includes('indexes cleared'))
  assert.deepEqual(await cache(),['Case','Other'])
  await press('Escape')
  page.once('dialog',d=>d.accept())
  await save()
  page.once('dialog',d=>d.accept())
  await save('Case',false)
  assert.deepEqual(await cache(),['Case','Other'])
  page.once('dialog',d=>d.accept())
  await save()
  await shelf()
  page.once('dialog',d=>d.accept())
  await page.getByRole('button',{name:'Delete',exact:true}).first().click()
  await wait(()=>document.querySelector('#sessionStatus').textContent.includes('save deleted'))
  assert.deepEqual(await cache(),['Other'])
  await press('Escape')
  // Reuse the same File objects to model an unchanged modification time.
  await page.evaluate(entries=>{
    const originals=entries.map(([name,text])=>new File([text],name,{lastModified:10}))
    window.attachLogs=id=>{
      const files=new DataTransfer()
      for(const file of originals)files.items.add(file)
      const el=document.getElementById(id)
      el.files=files.files
      el.dispatchEvent(new Event('change',{bubbles:true}))
    }
  },logs)
  await click('clear')
  await page.evaluate(()=>window.attachLogs('files'))
  await wait(()=>document.querySelector('#status').textContent.startsWith('Indexed')&&document.querySelector('#line0.selected'))
  await click('workspaces')
  assert.ok(await page.locator('#sampleOption').isHidden())
  await page.locator('#workspaceName').fill('Fast')
  await click('keepIndexes')
  assert.equal(await page.locator('#sampleIndexes').isChecked(),false)
  await click('sampleIndexes')
  await click('storeWorkspace')
  await wait(()=>document.querySelector('#sessionStatus').textContent.includes('fast indexes'))
  await press('Escape')
  await shelf()
  await page.getByRole('button',{name:'Review',exact:true}).first().click()
  await wait(()=>!document.querySelector('#reviewWorkspace').hidden)
  assert.equal(await page.locator('#reuseIndexes').isChecked(),false)
  assert.match(await page.locator('#cacheInfo').textContent(),/immutable/)
  await click('reuseIndexes')
  await page.evaluate(()=>window.attachLogs('linkedFiles'))
  await wait(()=>!document.querySelector('#restoreWorkspace').disabled||document.querySelector('#sessionStatus.danger'))
  assert.equal(await page.locator('#restoreWorkspace').isDisabled(),false,await page.locator('#sessionStatus').textContent())
  await click('restoreWorkspace')
  await wait(()=>!document.querySelector('#sessions').open&&document.querySelector('#line0.selected'))
  assert.match(await page.locator('#notice').textContent(),/Reused 2 of 2.*Fast checks only/)
  await click('workspaces')
  await page.locator('#workspaceName').fill('Full')
  await click('keepIndexes')
  await click('storeWorkspace')
  await wait(()=>document.querySelector('#sessionStatus.danger'))
  assert.match(await page.locator('#sessionStatus').textContent(),/rebuild fast indexes/)
  assert.deepEqual(errors,[])
  console.log('Index reuse checks passed',browser.version())
}finally{
  await browser.close()
}
