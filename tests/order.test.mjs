import assert from 'node:assert/strict'
import test from 'node:test'
import {TimeOrder} from '../dist/order.js'
import {Metrics} from '../dist/metrics.js'

function memoryStore(){
  const blocks=[]
  return {put:async(first,data)=>{for(const [i,b] of data.entries())blocks[first+i]=b},
    get:async keys=>keys.map(k=>blocks[k]),close(){blocks.length=0}}
}
for(const count of [0,1,31,32,33,101,2049])test('ordered result rank and exact locations for '+count+' rows',async()=>{
  const index=new TimeOrder(async()=>memoryStore(),32,7)
  const rows=[]
  for(let i=0;i<count;i++){
    const row={source:i%3,row:2**32+i,offset:2**35+i*258,length:i%2?16384:257,
      time:i%5?(i*37%17)-9:undefined,subMs:i%5?i*171%9:0}
    rows.push(row)
    index.add(row.source,row.row,row.offset,row.length,row.time,row.subMs)
    if(i%17===0)await index.drain()
  }
  await index.finish()
  rows.sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||a.subMs-b.subMs||a.source-b.source||a.row-b.row)
  assert.equal(index.diskBytes,count>32?count*32:0)
  for(let i=count;i>=0;i-=3)assert.deepEqual(await index.page(i,13),rows.slice(i,i+13))
  assert.deepEqual(await index.page(0,40),rows.slice(0,40))
  index.close()
})
test('lack of storage and quota errors are explicit',async()=>{
  const noDisk=new TimeOrder(undefined,2,1)
  const quota=new TimeOrder(async()=>({...memoryStore(),put:async()=>{throw Error('quota')}}),2,1)
  for(const index of [noDisk,quota]){
    for(let i=0;i<3;i++)index.add(0,i,i,1,0)
    await assert.rejects(index.drain(),index===noDisk?/storage/:/quota/)
    index.close()
  }
})
test('duration percentiles remain exact for many repeated values',()=>{
  const m=new Metrics(20000)
  for(let i=0;i<50000;i++)m.add({ms:i%100,time:i,text:'same',message:'same',error:false},{id:1,row:i})
  for(const s of [m.report().total,m.report().before,m.report().after]){
    assert.equal(s.sampled,false)
    assert.equal(s.p95,94)
    assert.equal(s.p99,98)
  }
})
