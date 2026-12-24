// Repeat indexing without rewriting the entire 10 GiB dataset.
// Pass only the 10 GiB synthetic file created by fixture.mjs.
import {writeReport} from './report.mjs'
import {chromium} from 'playwright-core'
import {stat} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {serve} from '../lab/serve.mjs'
const input=resolve(process.argv[2])
assert.equal((await stat(input)).size,10240*1048576)
const browser=await chromium.launch({channel:process.env.LM_BROWSER||'chrome'})
const {server,url}=await serve()
const report={browser:browser.version(),date:new Date(),results:[]}
try {
  const page=await browser.newPage()
  await page.goto(url)
  // Use a separate input so the lab's automatic scan does not start.
  await page.evaluate(()=>{
    const file=document.createElement('input')
    file.type='file'
    file.id='fixture'
    document.body.append(file)
  })
  await page.locator('#fixture').setInputFiles(input)
  let last=0
  for(const mib of [100,1024,5120,10240]){
    const result=await page.evaluate(async mib=>{
      const source=document.querySelector('#fixture').files[0]
      const size=mib*1048576
      // Shorter fixtures differ from the prefix only in the final 32 bytes.
      const file=size===source.size?source:new File([
        source.slice(0,size-32),'UNIQUE_FINAL'.padEnd(32,'.')
      ],mib+'.log')
      await lab.select([file])
      const scan=await lab.run('index')
      const last=await lab.run('get',{row:scan.stats[0].rows-1})
      return {mib,...scan,last}
    },mib)
    assert.ok(result.id>last)
    last=result.id
    assert.equal(result.total,mib*1048576)
    assert.equal(result.stats[0].rows,mib*4096)
    assert.ok(result.last.text.endsWith('UNIQUE_FINAL'.padEnd(32,'.')))
    console.log(mib,result.ms,result.visibleMs)
    report.results.push(result)
    await writeReport(report,'replay.json',process.env.LM_REPLAY)
  }
} finally {
  await browser.close()
  server.close()
}
