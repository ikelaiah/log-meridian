import assert from 'node:assert/strict'
import {readFile,open} from 'node:fs/promises'
import {structuredFixture} from './structured-fixture.mjs'

function stamps(fraction){
  return [
    '2025-01-01T00:00:00.'+fraction+'Z','2025-01-01T02:00:00.'+fraction+'+02:00',
    '1735689600','1735689600999','04/05/2026 12:34:56','2025-01-01 00:00:00',
    '2025-02-30T00:00:00Z',undefined,'not-a-date','2025-11-02T01:30:00[America/New_York]',
    '2025-03-09T02:30:00[America/New_York]','2025-07-01T12:00:00-05:00[America/New_York]',
    '2024-12-31T23:59:59.999999999Z','2025-01-01T00:00:01Z','04-05-2026T12:34:56Z',
    '2025-01-01T00:00:00.'+fraction+'[UTC]'
  ]
}

export async function clockFixture(dir,mib,name,fixedRow,writeAt){
  const path=await structuredFixture(dir,16)
  const template=await readFile(path)
  for(let g=0;g<4096;g++){
    const group=stamps(String(name==='clock-flat'?0:g).padStart(9,'0'))
    for(const [slot,value] of group.entries()){
      const offset=(g*16+slot)*256
      const obj=JSON.parse(template.subarray(offset,offset+256))
      obj.eventTime=value
      template.set(fixedRow(JSON.stringify(obj)),offset)
    }
  }
  const file=await open(path,'r+')
  try{
    const size=mib*1048576
    for(let pos=0;pos<size;pos+=template.length)await writeAt(file,template.subarray(0,size-pos),pos)
    assert.equal((await file.stat()).size,size)
    for(const row of sampleGroups(size/256)){
      const block=Buffer.alloc(4096)
      assert.equal((await file.read(block,0,4096,row*256)).bytesRead,4096)
      const offset=row*256%template.length
      assert.deepEqual(block,template.subarray(offset,offset+4096))
    }
  }finally{await file.close()}
  return path
}
export function sampleGroups(rows){
  const starts=new Set([0,16,16384,rows-16])
  for(const gib of [2,4]){
    const row=gib*4194304
    if(row<rows){starts.add(row-16);starts.add(row)}
  }
  return [...starts].sort((a,b)=>a-b)
}

// Independent oracle. Use only UTC calendar constants and integer nanoseconds.
const epoch=1735689600000000000n
export function expected(name,policy,row){
  const fraction=BigInt(name==='clock-flat'?0:Math.floor(row/16)%4096)
  const alternate=policy==='C'
  const date=policy==='A'?undefined:BigInt(Date.UTC(2026,alternate?3:4,alternate?5:4,12,34,56))*1000000n
  const fold=policy==='A'?undefined:BigInt(Date.UTC(2025,10,2,alternate?6:5,30))*1000000n
  return [epoch+fraction,epoch+fraction,epoch,epoch+999000000n,date,
    policy==='A'?undefined:epoch,undefined,undefined,undefined,fold,undefined,undefined,
    epoch-1n,epoch+1000000000n,date,epoch+fraction][row%16]
}
export function verifyClocks(name,rows,{policies}){
  assert.deepEqual(policies.map(p=>p.policy),['A','B','C'])
  for(const {policy,instants,queries} of policies){
    const groups=rows/16,strict=policy==='A'
    const indices=sampleGroups(rows).flatMap(start=>Array.from({length:16},(_,i)=>start+i))
    assert.deepEqual(instants.map(x=>x.row),indices)
    for(const {row,ns} of instants)assert.equal(ns,expected(name,policy,row)?.toString(),policy+' row '+row)
    assert.deepEqual(queries.map(q=>q.bounded),[false,true])
    for(const q of queries){
      assert.equal(q.skipped,0)
      assert.equal(q.count,q.bounded?groups*(strict?5:6):rows)
      assert.equal(q.unplaced,q.bounded?0:groups*(strict?9:5))
      assert.equal(q.histogram,q.count-q.unplaced)
      assert.equal(q.before,q.bounded?0:groups*(strict?6:7))
      assert.equal(q.after,q.bounded?0:groups*(strict?1:4))
      const first=[]
      for(let row=0;first.length<40;row++){
        const ns=expected(name,policy,row)
        if(q.bounded&&(ns===undefined||ns<epoch||ns>=epoch+1000000000n))continue
        first.push([0,row,ns===undefined?null:Number(ns/1000000n)])
      }
      assert.deepEqual(q.first,first)
    }
  }
}
