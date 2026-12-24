import assert from 'node:assert/strict'
import {compileQuery} from './dist/query.js'
import {parse,profile} from './dist/parser.js'
import {interpret} from './dist/time.js'

// Compare the analysis hot path with a full, evidence-producing interpretation.
// Pre-generate the JSON so input formatting is outside the timed sections.
const clock={field:'ts',time:'',zone:'',order:'',unit:'',fold:'',shift:0}
const analysis={fields:[],headers:[],profile:profile('jsonl')}
const query={rules:[],ignoreCase:false,any:false,from:'',to:'',split:''}
const start=Date.UTC(2025,0,1)
const lines=Array.from({length:25000},(_,i)=>JSON.stringify({
  ts:new Date(start+i).toISOString().replace('Z','123456Z'),msg:'event '+i
}))
const full=(text,row)=>interpret(parse(text,analysis.profile,[],row),clock).ns
const check=compileQuery(query).forSource({analysis,clock})
function scan(text,row){
  const event=check(text,row)
  return BigInt(event.time)*1000000n+BigInt(event.subMs)
}
function measure(fn,length){
  const t=performance.now()
  for(let i=0;i<length;i++)assert.equal(fn(lines[i],i),BigInt(start+i)*1000000n+123456n)
  return performance.now()-t
}
for(const fn of [full,scan])measure(fn,500)
console.log({node:process.version,rows:lines.length,fullMs:measure(full,lines.length),queryMs:measure(scan,lines.length)})

if(process.argv.includes('--browser')){
  const {chromium}=await import('playwright-core')
  const {resolve}=await import('node:path')
  const {pathToFileURL}=await import('node:url')
  const {writeFile}=await import('node:fs/promises')
  const browser=await chromium.launch({channel:process.env.LM_BROWSER||'chrome'})
  const buffer=Buffer.from(lines.join('\n')+'\n')
  const report={date:new Date(),browser:browser.version(),bytes:buffer.length,rows:lines.length,runs:[]}
  const errors=[]
  async function run(html,version){
    const page=await browser.newPage()
    page.on('pageerror',e=>errors.push(String(e)))
    try{
      await page.goto(pathToFileURL(resolve(html)).href)
      await page.waitForSelector('.row')
      await page.click('#clear')
      await page.locator('#files').setInputFiles({name:'unique.jsonl',mimeType:'text/plain',buffer})
      await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Indexed'))
      await page.click('#advanced')
      const data=await page.evaluate(async()=>{
        const begin=performance.now()
        document.querySelector('#runQuery').click()
        while(document.querySelector('#output').hidden){
          if(performance.now()-begin>120000||document.querySelector('#cancelQuery').hidden)
            throw Error(document.querySelector('#analysisStatus').textContent)
          await new Promise(requestAnimationFrame)
        }
        return {ms:performance.now()-begin,status:document.querySelector('#analysisStatus').textContent,
          unplaced:Array.from(document.querySelectorAll('#report p'),p=>p.textContent).find(s=>s.includes('unplaced'))}
      })
      assert.match(data.status,/^25,000 matched/)
      assert.match(data.unplaced,/^0 unplaced/)
      report.runs.push({version,...data})
    }finally{await page.close()}
  }
  try{
    const baseline=process.env.LM_BASELINE
    for(let i=0;i<3;i++){
      if(baseline&&i%2===0)await run(baseline,'baseline')
      await run('Log-Meridian.html','current')
      if(baseline&&i%2)await run(baseline,'baseline')
    }
    assert.deepEqual(errors,[])
    console.log(report.runs.map(r=>[r.version,r.ms]))
    await writeFile(process.env.LM_REPORT||'timestamp-results.json',JSON.stringify(report,null,2))
  }finally{await browser.close()}
}
