import test from 'node:test'
import assert from 'node:assert/strict'
import {address,compareClocks,keys,reconstruct} from '../dist/correlation.js'
import {analyse,parse,profile} from '../dist/parser.js'
import {scanKey} from '../dist/scan-keys.js'

const tx='Transaction ID',req='Request ID',corr='Correlation ID'
const key=(role,value)=>({role,value,field:'ref',manual:false})
const row=(id,n,ms,...keys)=>({id,row:n,ns:ms===null?undefined:BigInt(ms)*1000000n,keys})
const clock={field:'ts',time:'',order:'',zone:'',fold:'',unit:'',shift:0}

test('mapped roles take precedence and never silently join prefixes or missing IDs',()=>{
  const p=profile('jsonl')
  p.mappings={requestId:'Ignore',vendor:'Shared value'}
  const parsed=parse('{"requestId":"foo","vendor":"hello","ts":"date","context":{"request_id":"Q"},"transaction":null,"session":"-"}',p)
  assert.deepEqual(keys(parsed,{profile:p}),[
    {role:'Shared value',value:'hello',field:'vendor',manual:true},
    {role:req,value:'Q',field:'context.request_id',manual:false}
  ])
  assert.deepEqual(keys(parse('request_id=A request_id=B',profile()),{profile:profile()}),[])
  assert.deepEqual(keys(parse('transaction='+'a'.repeat(161),profile()),{profile:profile()}),[])
})

test('one verified edge, two inferred bridges, one session and one nearby event',()=>{
  const seed=row(1,0,0,key(tx,'A'),key('Session ID','S'))
  const payment=row(2,0,10,key(tx,'A'),key(corr,'C'))
  const worker=row(3,0,null,key(corr,'C'),key(req,'Q'))
  const ledger=row(4,0,12,key(req,'Q'))
  const session=row(2,1,30,key('Session ID','S'),key(req,'Z'))
  const other=row(5,0,1)
  const negatives=[row(1,4,9,key(req,'Z')),row(2,2,2,key(tx,'a')),row(2,3,2,key(corr,'A')),
    row(3,3,1,key(tx,'B'),key(corr,'C')),row(4,4,null,key(tx,'AB'))]
  const links=reconstruct([seed,payment,worker,ledger,session,other,...negatives],seed,undefined,1)
  assert.equal(links.size,6)
  assert.equal(links.get(address(payment)).kind,'Verified ID')
  assert.equal(links.get(address(worker)).parent,payment)
  assert.equal(links.get(address(ledger)).parent,worker)
  for(const item of [worker,ledger,session,other])assert.equal(links.get(address(item)).kind,'Inferred')
  assert.equal(reconstruct([seed,payment,session,other],seed,seed.keys[0],0).size,2)
})

test('a transaction constraint survives an intermediate row with no transaction field',()=>{
  const events=[row(1,0,0,key(req,'R')),row(2,0,0,key(req,'R'),key(tx,'A'),key(corr,'X')),
    row(3,0,0,key(corr,'X'),key(req,'Y')),row(4,0,0,key(req,'Y'),key(tx,'B'))]
  assert.equal(reconstruct(events,events[0],undefined,0).size,3)
})
test('context-only and very common identifiers cannot bridge unrelated records',()=>{
  const a=row(1,0,0,key('Shared value','9'))
  const b=row(2,0,0,key('Shared value','9'),key(tx,'X'))
  const c=row(3,0,0,key(tx,'X'))
  assert.equal(reconstruct([a,b,c],a,undefined,0).size,2)
  const many=Array.from({length:101},(_,i)=>row(1,i,0,key(req,'reused')))
  many[1].keys.push(key(tx,'X'))
  const result=reconstruct([...many,c],many[0],undefined,0)
  assert.equal(result.size,101)
  assert.equal(result.get('1/1').kind,'Inferred')
})

function pairs(count,delay,step=100000){
  return Array.from({length:count},(_,i)=>[
    row(1,i,i*step,key(req,'q'+i)),row(2,i,i*step+delay(i),key(req,'q'+i))
  ]).flat()
}
test('robust trend recovers 50 ppm despite a 30 second outlier',()=>{
  const events=pairs(21,i=>200+i*5+(i===7?30000:0))
  const r=compareClocks(events,1,2,req)
  assert.equal(r.anchors.length,21)
  assert.equal(r.trend.ppm,50)
  assert.equal(r.trend.change,100)
  assert.equal(r.trend.mad,0)
  assert.equal(r.trend.signal,true)
  assert.equal(compareClocks(pairs(21,i=>300-i*5),1,2,req).trend.ppm,-50)
})
test('constant offset, noisy delays and short spans do not establish drift',()=>{
  const stable=compareClocks(pairs(12,()=>-125),1,2,req)
  assert.equal(stable.offset,-125)
  assert.equal(stable.trend.signal,false)
  assert.equal(compareClocks(pairs(21,i=>[10,-50,0,50,-10][i%5]),1,2,req).trend.signal,false)
  assert.equal(compareClocks(pairs(12,i=>i,1000),1,2,req).trend,undefined)
  assert.equal(compareClocks(pairs(4,i=>i),1,2,req).trend,undefined)
})
test('exclude duplicate, untimed and conflicting anchors',()=>{
  const events=pairs(4,()=>5)
  events.push(row(2,8,null,key(req,'q0')))
  events[2].ns=undefined
  events[4].keys.push(key(tx,'A'))
  events[5].keys.push(key(tx,'B'))
  const result=compareClocks(events,1,2,req)
  assert.equal(result.rejected,3)
  assert.equal(result.anchors.length,1)
  assert.equal(result.offset,5)
})

async function scan(body,format,match,chunk=7,alive=()=>true){
  const data=new TextEncoder().encode(body)
  const p=profile(format)
  if(format==='delimited')p.header=true
  const a=analyse(data,'example',true,p)
  const events=[]
  const skipped=await scanKey(new Blob([data]),5,a,clock,match,events,alive,()=>{},chunk)
  return {events,skipped}
}
test('exact scan replays split UTF-8, escaped JSON, oversized rows and unterminated last lines',async()=>{
  const body=['{"requestId":"ABCD"}','{"message":"ABC"}','{"requestId":"A\\u0042C"}','x'.repeat(20000),
    '{"requestId":"ABC","label":"東京"}'].join('\r\n')
  const r=await scan(body,'jsonl',key(req,'ABC'),127)
  assert.deepEqual(r.events.map(e=>e.row),[2,4])
  assert.equal(r.skipped,1)
  assert.match(r.events[1].preview,/東京/)
})
test('scan cursors move across misses, prefix collisions, escaped keys and chunk boundaries',async()=>{
  const rows=Array.from({length:300},(_,i)=>i%17===0?'{"requestId":"ABC"}':
    i%13===0?'{"requestId":"AB\\u0043"}':i%3?'{"requestId":"ABABCA"}':'{}')
  const expected=rows.flatMap((_,i)=>i%17===0||i%13===0?[i]:[])
  for(const size of [2,37,256,8192]){
    const r=await scan(rows.join('\n'),'jsonl',key(req,'ABC'),size)
    assert.deepEqual(r.events.map(e=>e.row),expected)
  }
})
test('grouped scans return logical rows for multiline CSV and JSON',async()=>{
  const csv=await scan('request_id,msg\r\n"q""7","a\nb"\r\nq2,x','delimited',key(req,'q"7'))
  assert.deepEqual(csv.events.map(e=>e.row),[1])
  const json=await scan('{\n"requestId":"東京"\n}\n{"requestId":"y"}','json',key(req,'東京'))
  assert.deepEqual(json.events.map(e=>e.row),[0])
})
test('cancel before parsing and stop at 10,000 retained matches',async()=>{
  const short=await scan('transaction=x','text',key(tx,'x'),100,()=>false)
  assert.equal(short.events.length,0)
  const many=await scan('transaction=x\n'.repeat(10002),'text',key(tx,'x'),32768)
  assert.equal(many.events.length,10000)
})
