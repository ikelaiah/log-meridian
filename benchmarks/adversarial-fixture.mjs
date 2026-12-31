import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'
import {open,statfs,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {clockFixture} from './adversarial-clocks.mjs'
import {structuredFixture} from './structured-fixture.mjs'

export const primary=['alias4','mapped4','dense4']
export const controls=['mixed','jsonl','json-map']
export const hot=['hot100','hot101','hot-block','hot-exact','hot-cap']
export const clocks=['clock-flat','clock-varied']
export const cases=[...primary,...controls,...hot,'ignored',...clocks]
export const mixedCase=name=>primary.includes(name)||name==='ignored'||name==='mixed'
export const bridgeKey=(name,mib)=>controls.includes(name)?'B'+String(mib-1).padStart(5,'0')+'-4092':a
export const tx='T-MERIDIAN-414',a='REQ-MER-173',b='COR-MER-246',c='REQ-MER-359'
const ts='2026-05-04T12:34:56Z'
export async function digest(path){
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(path,{highWaterMark:4194304}))hash.update(chunk)
  return hash.digest('hex')
}
export function fixedRow(text){
  assert.ok(!text.includes('\n')&&Buffer.byteLength(text)<=255)
  const buf=Buffer.alloc(256,32)
  buf.write(text)
  buf[255]=10
  return buf
}
export async function writeAt(file,buf,offset){
  for(let n=0;n<buf.length;){
    const {bytesWritten}=await file.write(buf,n,buf.length-n,offset+n)
    assert.ok(bytesWritten)
    n+=bytesWritten
  }
}
function occurrences(name,N){
  if(name==='hot-block'){
    const rows=[8]
    for(let i=256;i<N;i+=16384)rows.push(i)
    for(let i=9;rows.length<101;i++)rows.push(i)
    return rows
  }
  const count={'hot100':99,'hot101':100,'hot-exact':9998,'hot-cap':16384}[name]
  return Array.from({length:count},(_,i)=>count>100?i:8+Math.floor((N-32)*i/(count-1)))
}

export async function fixture(dir,mib,name){
  const disk=await statfs(dir),N=mib*4096
  assert.ok(disk.bavail*disk.bsize>=(mib+3072)*1048576,'Need fixture size plus 3 GiB free')
  assert.ok(cases.includes(name))
  if(clocks.includes(name)){
    const path=await clockFixture(dir,mib,name,fixedRow,writeAt)
    return {paths:[path],sha256:await digest(path)}
  }
  const mixed=mixedCase(name)
  const path=await structuredFixture(dir,mib,false,mixed)
  const file=await open(path,'r+')
  const patches=new Map()
  function patch(row,obj,escape=false){
    assert.ok(row>=0&&row<N&&!patches.has(row)&&(!mixed||row%8===5))
    const text=JSON.stringify(obj)
    patches.set(row,fixedRow(escape?text.replaceAll(c,'\\u0052'+c.slice(1)):text))
  }
  try{
    if(primary.includes(name)||name==='ignored'){
      patch(N-27,{ts,requestId:a,wireRef:a,traceId:b})
      patch(N-19,{ts,traceId:b,requestId:c,wireRef:c})
      patch(N-3,{ts,requestId:c,wireRef:c},true)
      patch(N-11,{ts,requestId:a,wireRef:a,transaction:'T-OTHER'})
      patch(133,{ts,traceId:a,msg:'wrong role'})
      if(name==='dense4'){
        const decoy={ts,msg:[tx,a,b,c].join(' ')}
        patch(5,decoy)
        for(let i=261;i<N;i+=16384)patch(i,decoy)
      }
    }else if(hot.includes(name)){
      const sentinel=name!=='hot-exact'&&name!=='hot-cap'
      const rows=occurrences(name,N)
      for(const row of rows)patch(row,{ts,requestId:a,...(sentinel&&row===8?{traceId:b}:{})})
      if(sentinel)patch(N-1,{ts,traceId:b})
    }
    for(const [row,buf] of patches)await writeAt(file,buf,row*256)
    assert.equal((await file.stat()).size,N*256)
    const check=new Set([0,N-1,...patches.keys()])
    for(const gib of [2,4,8]){
      const row=gib*4194304
      if(row<N){check.add(row-1);check.add(row)}
    }
    for(const row of check){
      const buf=Buffer.alloc(256)
      assert.equal((await file.read(buf,0,256,row*256)).bytesRead,256)
      assert.equal(buf.indexOf(10),255)
      if(!row&&mixed)assert.match(buf.toString(),/^#Fields:/)
      if(patches.has(row))assert.deepEqual(buf,patches.get(row))
      if(row===N-3&&mixed){
        assert.equal(buf.toString().split('\\u0052EQ-MER-359').length,3)
        assert.equal(JSON.parse(buf).wireRef,c)
      }
    }
  }finally{await file.close()}
  const checkout=join(dir,'checkout.jsonl'),bridge=join(dir,'bridge.csv')
  const first=JSON.stringify({ts,transaction:tx})+'\n{"transaction":"unrelated"}'
  const second=['ts,transaction,requestId',[ts,tx,bridgeKey(name,mib)].join(','),ts+',other,other'].join('\n')
  assert.equal(Buffer.byteLength(first),88)
  assert.equal(Buffer.byteLength(second),105)
  await writeFile(checkout,first,{flag:'wx'})
  await writeFile(bridge,second,{flag:'wx'})
  return {paths:[path,checkout,bridge],sha256:await digest(path)}
}
