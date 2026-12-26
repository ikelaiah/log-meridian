import {analyse,parse,profile,type Profile} from './parser.js'
import {keys,reconstruct,address,compareClocks} from './correlation.js'
import {scanRecords} from './scan-keys.js'
import {interpret,type Clock} from './time.js'
import type {TimelineEvent} from './protocol.js'

export type SampleSource={name:string,file:File,profile:Profile,clock:Clock}

/** Build the three fictional logs shared by the viewer and walkthrough. */
export function sampleSources():SampleSource[]{
  const checkout:string[]=[],gateway=['event_time,priority,payment_ref,activity,request_id,description'],ledger:string[]=[]
  // Simultaneous observations independent of either transaction.
  for(let i=0;i<5;i++){
    const ms=Date.UTC(2025,0,1)-120000+i*20000
    const requestId='SYNC-'+(i+1)
    checkout.push(JSON.stringify({timestamp:new Date(ms).toISOString(),level:'INFO',requestId,message:'Clock check'}))
    gateway.push('31/12/2024 '+new Date(ms-4800).toISOString().slice(11,23)+',INFO,,,'+requestId+',Clock check')
    ledger.push((ms+12400)+' | INFO | request='+requestId+' | Clock check')
  }
  checkout.push(
    '{"timestamp":"2025-01-01T00:00:00.000Z","level":"INFO","transaction":"TX-88492","requestId":"REQ-73C","message":"Submitting payment"}',
    '{"timestamp":"2025-01-01T00:00:05.310Z","level":"ERROR","transaction":"TX-88492","requestId":"REQ-73C","status":502,"message":"HTTP 502 at checkout"}',
    '{"timestamp":"2025-01-01T00:01:00.000Z","level":"INFO","transaction":"TX-88493","message":"Payment accepted"}')
  gateway.push('31/12/2024 23:59:55.280,INFO,TX-88492,AC-991,,Authorisation started',
    '01/01/2025 00:00:00.450,ERROR,TX-88492,AC-991,,Ledger operation failed',
    '01/01/2025 00:00:55.180,INFO,TX-88493,AC-992,,Authorised')
  ledger.push('1735689612550 | INFO | operation=AC-991 | Acquiring ledger lock',
    '1735689617550 | ERROR | operation=AC-991 | Lock timeout\n    Resource: account_173\n    Waited: 5000 ms\n    Action: transaction rolled back',
    '1735689672350 | INFO | operation=AC-992 | Payment recorded')
  const clock:Clock={field:'timestamp',time:'',order:'',unit:'',fold:'',zone:'',shift:0}
  return [
    {name:'Checkout',file:new File([checkout.join('\n')],'checkout.jsonl'),profile:profile('jsonl'),clock},
    {name:'Gateway',file:new File([gateway.join('\r\n')],'gateway.csv'),profile:{...profile('delimited'),header:true},
      clock:{...clock,field:'event_time',order:'DMY',zone:'UTC'}},
    {name:'Ledger',file:new File([ledger.join('\n')],'ledger.log'),
      profile:{...profile('trace'),mappings:{operation:'Correlation ID'}},clock:{...clock,unit:'ms'}}
  ]
}

/** Only the small built-in fixtures enter this path. Other files stay in the worker. */
export async function paymentCase(){
  const sources=sampleSources()
  const events:(TimelineEvent & {title:string})[]=[]
  for(const [id,s] of sources.entries()){
    const a=analyse(new Uint8Array(await s.file.slice(0,65536).arrayBuffer()),s.file.name,true,s.profile)
    await scanRecords(s.file,a,'',()=>true,()=>{},(preview,row)=>{
      const parsed=parse(preview,s.profile,a.headers,row)
      const time=interpret(parsed,s.clock)
      if(time.ns===undefined)throw Error('Unable to place '+s.file.name+' row '+(row+1))
      const message=parsed.fields.find(f=>f.name==='message'||f.name==='description')?.value??''
      const title=id===2?message.split('\n')[0].split(' | ').at(-1)!:message
      events.push({id,row,preview,keys:keys(parsed,a),...time,title})
    },65536)
  }
  const seed=events.find(e=>e.id===0&&e.keys.some(k=>k.value==='TX-88492'))!
  const links=reconstruct(events,seed,undefined,0)
  const trace=events.filter(e=>links.has(address(e)))
  const comparisons=[1,2].map(id=>compareClocks(events,0,id,'Request ID'))
  const shifts=[0,...comparisons.map(c=>{
    if(c.offset===undefined||c.anchors.length<5)throw Error('Missing independent clock observations')
    return -c.offset
  })]
  return {sources,trace,links,comparisons,shifts}
}
