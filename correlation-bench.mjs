import {compareClocks,reconstruct,address,keys} from './dist/correlation.js'
import {parse,profile} from './dist/parser.js'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

// Ground truth is independent of log field spelling or output ordering.
const clockRuns=[]
let state=4021
function random(){
  state=(1664525*state+1013904223)>>>0
  return state/4294967296
}
const linked=[]
for(let i=0;i<250;i++){
  const events=[
    ['text','INFO request_id=R'+i],
    ['jsonl',JSON.stringify({requestId:'R'+i,txn:'T'+i})],
    ['delimited','T'+i+',C'+i],
    ['text','ERROR activity=C'+i],
    ['text','INFO session=R'+i],
    ['jsonl',JSON.stringify({requestId:'r'+i,msg:'R'+i})]
  ]
  for(const [id,[format,text]] of events.entries()){
    const p=profile(format)
    const fields=parse(text,p,['payment_ref','correlation_id'])
    linked.push({id,row:i,keys:keys(fields,{profile:p})})
  }
}
let correct=0,extra=0,missed=0
const start=performance.now()
for(const seed of linked.filter(e=>e.id===0)){
  const result=reconstruct(linked,seed,undefined,0)
  result.delete(address(seed))
  for(const id of [1,2,3]){
    if(result.delete(id+'/'+seed.row))correct++
    else missed++
  }
  extra+=result.size
}
const traceMs=performance.now()-start
for(const ppm of [-50,-10,0,10,50]){
  const errors=[]
  let flagged=0
  for(let trial=0;trial<20;trial++){
    const pairs=[]
    for(let i=0;i<61;i++){
      const elapsed=i*60000
      const jitter=Math.round((random()-0.5)*6)
      const delta=250+elapsed*ppm/1e6+jitter+(i===17?30000:0)
      for(const id of [1,2])pairs.push({id,row:i,ns:BigInt(Math.round((elapsed+(id===1?0:delta))*1e6)),
        keys:[{role:'Request ID',value:'R'+i}]})
    }
    const {trend}=compareClocks(pairs,1,2,'Request ID')
    if(trend.signal)flagged++
    errors.push(Math.abs(trend.ppm-ppm))
  }
  clockRuns.push({ppm,trials:errors.length,flagged,meanAbsoluteErrorPpm:errors.reduce((a,b)=>a+b)/errors.length})
}
const report={node:process.version,seed:4021,records:linked.length,traces:250,correct,extra,missed,traceMs,clockRuns}
console.log(report)
assert.equal(correct,750)
assert.equal(extra+missed,0)
await writeFile(process.env.LM_REPORT||'correlation-results.json',JSON.stringify(report,null,2))
