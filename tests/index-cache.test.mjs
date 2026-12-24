import test from 'node:test'
import assert from 'node:assert/strict'
import {Index,MiB} from '../dist/engine.js'
import {BlockIndex,candidates} from '../dist/blocks.js'
import {RecordIndex,records,grouped} from '../dist/framing.js'
import {analyse,profile} from '../dist/parser.js'
import {snapshotIndex,reuseIndex} from '../dist/index-cache.js'
import {firstRead,readPage,scanSize} from '../dist/pages.js'

const ignore=()=>{}
const enc=new TextEncoder()
async function build(text,format='text'){
  const file=new File([text],'original-name.log')
  const analysis=analyse(new Uint8Array(await file.slice(0,firstRead).arrayBuffer()),file.name,file.size<=firstRead,profile(format))
  const groups=grouped(analysis.profile)?new RecordIndex(analysis.profile):undefined
  const index=new Index(65536,128)
  const directory=file.size>=2*scanSize&&!groups?new BlockIndex(format==='mixed'):undefined
  for(let base=0;base<file.size;){
    const end=Math.min(file.size,base+(base?scanSize:firstRead))
    const buf=new Uint8Array(await file.slice(base,end).arrayBuffer())
    if(groups)groups.feed(buf,base,end===file.size)
    else{
      const longest=index.feed(buf,base)
      if(end===file.size)index.finish(end)
      directory?.feed(buf,base,end===file.size?end:index.next,index.rows,longest)
    }
    base=end
  }
  if(directory)analysis.directory=directory.finish()
  const cache=await snapshotIndex({file,index,groups,analysis},ignore)
  return {file,cache,p:analysis.profile,index,groups,analysis}
}
test('physical checkpoints handle empty files, trailing LF and unterminated final rows',async()=>{
  for(const body of ['','one\n'.repeat(128),'one\n'.repeat(127)+'last','x\n'.repeat(1234)+'tail']){
    const {file,cache,p,index}=await build(body)
    const restored=await reuseIndex(cache,file,p,ignore)
    assert.equal(restored.index.rows,index.rows)
    for(const row of [0,127,128,index.rows-1]){
      assert.deepEqual(await readPage(file,restored.index,row,()=>true),await readPage(file,index,row,()=>true))
    }
  }
})
test('grouped checkpoints retain byte anchors, logical and physical lines for multiline CSV and same-line XML',async()=>{
  for(const [format,text] of [['delimited','a,"one\ntwo"\n'.repeat(1100)],['xml','<e>example</e>'.repeat(1200)]]){
    const {cache,file,p,groups}=await build(text,format)
    const restored=await reuseIndex(cache,file,p,ignore)
    assert.equal(restored.groups.rows,groups.rows)
    assert.equal(restored.groups.recoveries,groups.recoveries)
    assert.deepEqual(await records(file,restored.groups,1030,()=>true),await records(file,groups,1030,()=>true))
  }
})
test('fast checks reject changed times and sampled edits, and cannot upgrade a sampled index',async()=>{
  const source=await build(new Uint8Array(6*MiB))
  const {file,p}=source
  const entry=await snapshotIndex(source,ignore,true)
  const restored=await reuseIndex(entry,file,p,ignore)
  assert.equal(restored.sampled,true)
  assert.equal(await reuseIndex({...entry,sampled:false},file,p,ignore),undefined)
  await assert.rejects(snapshotIndex({...restored,file},ignore),/Rebuild/)
  const touched=new File([file],file.name,{lastModified:file.lastModified+1})
  assert.equal(await reuseIndex(entry,touched,p,ignore),'changed')
  const offset=Math.floor((file.size-firstRead)*10/63)
  const edited=new File([file.slice(0,offset),'x',file.slice(offset+1)],file.name,{lastModified:file.lastModified})
  assert.equal(await reuseIndex(entry,edited,p,ignore),'changed')
})
test('fast checks recover W3C layout changes without storing column names',async()=>{
  const source=await build('#Fields: time date\n'+'text\n'.repeat(14000)+'#Fields: private-key time\nabc 1','mixed')
  source.analysis.layouts=[{row:0,names:['time','date']},{row:14001,names:['private-key','time']}]
  const entry=await snapshotIndex(source,ignore,true)
  assert.ok(!entry.meta.includes('private-key'))
  const restored=await reuseIndex(entry,source.file,source.p,ignore)
  assert.deepEqual(restored.analysis.layouts,source.analysis.layouts)
})
test('content changes outside the workspace samples and after a chunk boundary are rejected',async()=>{
  const {file,p,cache}=await build(new Uint8Array(5*MiB))
  for(const offset of [70000,scanSize+firstRead,file.size-1]){
    const other=new File([file.slice(0,offset),'z',file.slice(offset+1)],file.name)
    assert.equal(await reuseIndex(cache,other,p,ignore),'changed')
  }
})
test('bad version, damaged payloads, malformed checkpoints and profile changes fall back',async()=>{
  const {file,p,cache}=await build('a\n'.repeat(512))
  assert.equal(await reuseIndex(cache,file,profile('raw'),ignore),undefined)
  for(const entry of [{},null,{...cache,checksum:'bad'},{...cache,data:cache.data.slice(0,8)}]){
    assert.equal(await reuseIndex(entry,file,p,ignore),undefined)
  }
  const header=JSON.parse(cache.meta)
  for(const [meta,data] of [['{',cache.data],[JSON.stringify({...header,version:2}),cache.data],
    [cache.meta,new Blob([new Uint8Array(cache.data.size)])]]){
    const checksum=Buffer.from(await crypto.subtle.digest('SHA-256',await new Blob([meta,data]).arrayBuffer())).toString('hex')
    assert.equal(await reuseIndex({meta,data,checksum},file,p,ignore),undefined)
  }
})
test('search filters survive reuse and W3C header changes are reread from the original',async()=>{
  const line='a'.repeat(255)+'\n'
  const data='#Fields: old-name time\n'+line.repeat(33000)+'#Fields: private-key status\nend-marker 404'
  const {file,p,cache}=await build(data,'mixed')
  const bytes=Buffer.from(await cache.data.arrayBuffer())
  for(const value of ['original-name.log','private-key','end-marker']){
    assert.ok(!cache.meta.includes(value)&&!bytes.includes(value))
  }
  const restored=await reuseIndex(cache,file,p,ignore)
  assert.deepEqual(restored.analysis.layouts.at(-1),{row:33001,names:['private-key','status']})
  assert.ok(restored.analysis.directory.boundaries.every(b=>b.mixedRisk===false))
  const meta=JSON.parse(cache.meta)
  meta.boundaries[0].mixedRisk=0
  const damaged=JSON.stringify(meta)
  const checksum=Buffer.from(await crypto.subtle.digest('SHA-256',await new Blob([damaged,cache.data]).arrayBuffer())).toString('hex')
  assert.equal(await reuseIndex({...cache,meta:damaged,checksum},file,p,ignore),undefined)
  const ranges=await candidates(file,restored.analysis.directory,enc.encode('end-marker'),false)
  assert.ok(ranges.length&&ranges[0].start>0)
  assert.equal(ranges.at(-1).end,file.size)
  await assert.rejects(reuseIndex(cache,file,p,()=>{throw Error('Stop')}),/Stop/)
})
