import test from 'node:test'
import assert from 'node:assert/strict'
import {BlockIndex,candidates} from '../dist/blocks.js'
import {Index,MiB} from '../dist/engine.js'
import {readPage,lineLimit,firstRead,scanSize} from '../dist/pages.js'
import {scanKey,scanRecords,traceFilter} from '../dist/scan-keys.js'
import {analyse,profile} from '../dist/parser.js'
import {traceFiles} from '../dist/whole-trace.js'

function indexed(bytes,step,mixed=false){
  const index=new Index(16,128)
  const blocks=new BlockIndex(mixed)
  for(let pos=0;pos<bytes.length;pos+=step){
    const b=bytes.subarray(pos,pos+step)
    const last=pos+b.length===bytes.length
    let longest=index.feed(b,pos)
    if(last){
      longest=Math.max(longest,bytes.length-index.next)
      index.finish(bytes.length)
    }
    blocks.feed(b,pos,last?bytes.length:index.next,index.rows,longest)
  }
  return {index,directory:blocks.finish()}
}

class Tracked extends Blob{
  requested=0
  slice(...args){
    const b=super.slice(...args)
    this.requested+=b.size
    return b
  }
}

test('page reads stop at the covering checkpoint after compaction',async()=>{
  const bytes=Buffer.from(Array.from({length:3900},(_,i)=>String(i).padEnd(255)+'\n').join(''))
  const {index}=indexed(bytes,50000)
  assert.equal(index.stride,256)
  for(const n of [0,1,123,233,258,1020,2049,3820,3899]){
    const file=new Tracked([bytes])
    const page=await readPage(file,index,n,()=>true)
    assert.equal(page[0].offset,n*256)
    assert.equal(page.at(-1).text.trim(),String(Math.min(3899,n+79)))
    assert.ok(file.requested<=128*1024)
  }
})

test('no false negatives across arbitrary chunk boundaries and byte alignments',async()=>{
  const bytes=Buffer.from('tail\n🚦payload=sample00\r\nXsample01\n\nabcde\nlast-東京')
  const file=new Blob([bytes])
  for(let step=1;step<=bytes.length;step++){
    const {directory}=indexed(bytes,step)
    for(let at=0;at+4<=bytes.length;at++){
      const needle=bytes.subarray(at,at+4)
      const ranges=await candidates(file,directory,needle,false)
      assert.ok(ranges.some(r=>r.start<=at&&at+4<=r.end),'step '+step+', byte '+at)
    }
  }
})

test('selective scans skip reads without losing escapes, oversized rows or absolute positions',async()=>{
  const body='{"id":"other"}\n'.repeat(3000)
  const bytes=Buffer.from(body+'{"id":"a\\u0062cdef"}\n'+body+'x'.repeat(lineLimit+1)+'\n'+body+'{"id":"abcdef"}')
  const a=analyse(bytes.subarray(0,512),'data.jsonl',false)
  async function run(directory){
    const file=new Tracked([bytes]),hits=[],progress=[]
    const skipped=await scanRecords(file,{...a,directory},'abcdef',()=>true,n=>progress.push(n),
      (text,row,offset,length)=>{hits.push([text,row,offset,length])},257)
    assert.equal(progress.at(-1),file.size)
    assert.equal(skipped,1)
    assert.deepEqual(hits.map(h=>h[1]),[3000,9002])
    if(directory)assert.ok(file.requested<file.size/2)
    return hits
  }
  const expected=await run()
  for(const step of [1000,4096,8192])assert.deepEqual(await run(indexed(bytes,step).directory),expected)
})

test('directory cap, short patterns and unavailable snapshots fall back safely',async()=>{
  const line=Buffer.from('abcdefgh\n')
  const bytes=Buffer.concat([Buffer.from('abcdefgh\n'.repeat(4100)),Buffer.from('needle')])
  const {directory}=indexed(bytes,line.length)
  assert.equal(directory.bits.size,16*MiB)
  const file=new Blob([bytes])
  assert.deepEqual(await candidates(file,directory,Buffer.from('not'),false),[{start:0,end:file.size,row:0}])
  assert.equal((await candidates(file,directory,Buffer.from('needle'),false)).at(-1).end,file.size)
  const changed={size:line.length,slice(){return new Blob([])}}
  await assert.rejects(candidates(changed,indexed(line,16).directory,Buffer.from('absent'),false),/changed/)
})

test('a saturated filter still checks the requested literal against source bytes',async()=>{
  const bytes=Buffer.from('ordinary row\nexample-A\nexample-B\n')
  const a=analyse(bytes,'test.log',true)
  const directory=indexed(bytes,12).directory
  directory.bits=new Blob([Buffer.alloc(directory.bits.size,255)])
  const file=new Tracked([bytes]),seen=[]
  await scanRecords(file,{...a,directory},'example-B',()=>true,()=>{},(s,row)=>{seen.push([row,s])})
  assert.equal(file.requested,bytes.length)
  assert.deepEqual(seen,[[2,'example-B']])
})

test('mixed block guards keep transformed IDs across every read seam and old indexes fail open',async()=>{
  const values=['T&#88;-1','T&#x58;-1','T<part/>X-1','T<part>inner</part>X-1',
    'T<!--split-->X-1','T<?split value?>X-1','T<![CDATA[X]]>-1']
  const lines=values.map(v=>'<event><transaction>'+v+'</transaction></event>')
  lines.push('{"transaction":"T\\u0058-1"}','transaction=TX-1')
  const bytes=Buffer.from('ordinary\n'+lines.join('\n')+'\nother\n')
  const needle=Buffer.from('TX-1')
  const file=new Blob([bytes])
  for(let step=1;step<=80;step++){
    const {directory}=indexed(bytes,step,true)
    const ranges=await candidates(file,directory,[needle],'mixed')
    let from='ordinary\n'.length
    for(const line of lines){
      assert.ok(ranges.some(r=>r.start<=from&&r.end>=from+line.length),'step '+step+', '+line)
      from+=line.length+1
    }
  }
  const old=indexed(bytes,32).directory
  assert.deepEqual(await candidates(file,old,[needle],'mixed'),[{start:0,end:file.size,row:0}])
})

async function compareTrace(body,format,keyFields,mappings={},step=128){
  const bytes=Buffer.from(body)
  const file=new Tracked([bytes])
  const a=analyse(bytes,'log',true,{...profile(format),mappings})
  const seed={id:1,row:0,keys:keyFields.map(([role,value])=>({role,value,field:'seed',manual:true})),preview:'seed',reason:'seed',raw:''}
  const clock={field:'ts',time:'',order:'',zone:'',fold:'',unit:'',shift:0}
  const run=directory=>traceFiles([{id:2,file,analysis:{...a,directory},clock}],seed,undefined,()=>true,()=>{})
  const expected=await run()
  file.requested=0
  const result=await run(indexed(bytes,step,format==='mixed').directory)
  assert.deepEqual(result,expected)
  return {rows:result.events.slice(1).map(e=>e.row),requested:file.requested,size:file.size}
}

test('multi-key traces skip ordinary XML blocks and verify roles, links and original rows',async()=>{
  const filler='  <event><message>Paid &amp; logged C:\\logs</message></event>\n'.repeat(100)
  const body=filler+[
    '<event><transaction>T&#88;-1</transaction></event>',
    '<event><transaction>T<n/>X-1</transaction></event>',
    '<event><transaction>T<!--comment-->X-1</transaction></event>',
    '<event><transaction>T<?pi value?>X-1</transaction></event>',
    '<event><transaction>T<![CDATA[X]]>-1</transaction></event>',
    '{"transaction":"T\\u0058-1"}','{"requestId":"TX-1"}','{"msg":"TX-1"}',
    'transaction=TX-1','transaction=TX-11','{"transaction":"TX-1"'
  ].join('\n')+'\n'+filler+'<14>1 - host api - - [meta requestId="RQ-2"]'
  const result=await compareTrace(body,'mixed',[['Transaction ID','TX-1'],['Request ID','RQ-2']])
  assert.deepEqual(result.rows,[100,101,102,103,104,105,108,211])
  assert.ok(result.requested<result.size/5)
})

test('mixed unsafe identifiers and mapped derived fields require a complete pass',async()=>{
  for(const [id,record,mappings] of [
    ['1000','{"transaction":1e3}'],['東京','{"transaction":"\\u6771\\u4eac"}'],
    ['AB','transaction=AB'],['TX&1','<e><transaction>TX&amp;1</transaction></e>'],
    ['jsonl','{"message":"no raw match"}',{logFormat:'Transaction ID'}],
    ['INFO','<14>1 - host api - - -',{severity:'Transaction ID'}]
  ]){
    const result=await compareTrace('ordinary\n'.repeat(100)+record,'mixed',[['Transaction ID',id]],mappings)
    assert.deepEqual(result.rows,[100],id)
    assert.equal(result.requested,result.size)
  }
})

test('W3C, Syslog, JSONL and text use block unions for multiple identifiers',async()=>{
  for(const [format,other,match,header=''] of [
    ['iis','200 other','200 RQ-2','#Fields: sc-status x-request-id\n'],
    ['syslog','<14>1 - host api - - -','<14>1 - host api - - [meta requestId="RQ-2"]'],
    ['jsonl','{"other":1}','{"requestId":"RQ-\\u0032"}'],
    ['text','ordinary','requestId=RQ-2']
  ]){
    const result=await compareTrace(header+(other+'\n').repeat(200)+match,format,[['Transaction ID','TX-1'],['Request ID','RQ-2']])
    assert.deepEqual(result.rows,[200+Number(!!header)],format)
    assert.ok(result.requested<result.size/2)
  }
})

test('exact mixed scans agree with a full parse after collisions, oversize rows and read splits',async()=>{
  const rows=['{"transaction":"AX09"}','{"transaction":"\\u0041X09"}',
    '<e><transaction>AX&#x30;9</transaction></e>','<e><transaction>AX<child/>09</transaction></e>',
    'transaction=AX09','<14>1 - host api - - [meta transaction="AX09"]',
    '{"requestId":"AX09"}','{"msg":"AX09"}','transaction=AX090']
  const bytes=Buffer.from('z'.repeat(lineLimit+1)+'\r\n'+'normal\r\n'.repeat(100)+rows.join('\r\n'))
  const file=new Tracked([bytes])
  const a=analyse(bytes,'log',true,profile('mixed'))
  const clock={field:'ts',time:'',order:'',zone:'',fold:'',unit:'',shift:0}
  async function run(directory){
    const events=[]
    const skipped=await scanKey(file,2,{...a,directory},clock,{role:'Transaction ID',value:'AX09'},
      events,()=>true,()=>{},73)
    return {events,skipped}
  }
  const expected=await run()
  assert.deepEqual(expected.events.map(e=>e.row),[101,102,103,104,105,106])
  assert.equal(expected.skipped,1)
  const directory=indexed(bytes,97,true).directory
  assert.deepEqual(await run(directory),expected)
  directory.bits=new Blob([Buffer.alloc(directory.bits.size,255)])
  assert.deepEqual(await run(directory),expected)
})

test('an unsafe value or a ninth distinct ID disables the whole block filter',()=>{
  const a={profile:profile('mixed')}
  const values=new Set(Array.from({length:8},(_,i)=>'REQUEST-'+i))
  assert.deepEqual(traceFilter(values,a),[...values])
  assert.equal(traceFilter(new Set([...values,'REQUEST-8']),a),'')
  assert.equal(traceFilter(new Set(['REQUEST-0','1000']),a),'')
})

test('a replacement search during index read-ahead keeps correct hit and row coordinates',{timeout:10000},async()=>{
  const pending=Promise.withResolvers(),resume=Promise.withResolvers()
  const found=Promise.withResolvers()
  class Delayed extends Blob{
    slice(start,end){
      const part=super.slice(start,end)
      if(start!==firstRead+scanSize)return part
      pending.resolve()
      return {arrayBuffer:async()=>{await resume.promise;return part.arrayBuffer()}}
    }
  }
  const file=new Delayed([('a'.repeat(255)+'\n').repeat(33000),'target-42'])
  const send=data=>globalThis.self.onmessage({data})
  const previous=globalThis.self
  let finished=false,stale=false
  globalThis.self={postMessage:m=>{
    if(m.op==='error')found.reject(Error(m.message))
    if(m.op==='progress'&&m.done)finished=true
    if(m.op==='search'&&m.key===1)stale=true
    if(m.op==='search'&&m.key===2&&m.done){
      if(m.hits!==1)found.reject(Error('Expected exactly one hit'))
      else send({op:'find',ordinal:1,key:2,token:3})
    }
    if(m.op==='found')found.resolve(m.location)
  }}
  try{
    await import('../dist/viewer-worker.js')
    send({op:'add',files:[{id:1,file,profile:profile('text')}]})
    await pending.promise
    send({op:'search',key:1,ids:[1],query:'obsolete'})
    send({op:'search',key:2,ids:[1],query:'target-42'})
    resume.resolve()
    const hit=await found.promise
    assert.equal(hit.line,33000)
    assert.equal(hit.offset,33000*256)
    assert.equal(stale,false)
    assert.equal(finished,true)
    send({op:'remove',id:1})
  }finally{
    resume.resolve()
    if(previous===undefined)delete globalThis.self
    else globalThis.self=previous
  }
})

test('mixed mappings skip absent blocks and preserve late, encoded and ignored fields',async()=>{
  const filler='{"msg":"ordinary"}\n'.repeat(400)
  const lines=[
    '{"requestId":"ABCD"}','{"wire":"ABCD"}','{"wire":"\\u0041BCD"}',
    '<e><wire>A&#66;CD</wire></e>','<e><wire>AB<n/>CD</wire></e>',
    '<e><wire>A<!-- gap -->BCD</wire></e>','<e><wire>A<![CDATA[B]]>CD</wire></e>',
    '{"msg":"ABCD"}','{"traceId":"ABCD"}','{"nested":{"late":"ABCD"}}',
    '<14>1 - host api - - [meta wire="ABCD"]','wire=ABCD'
  ]
  const mappings={requestId:'Ignore',wire:'Request ID','nested.late':'Request ID','sd.meta.wire':'Request ID'}
  for(const step of [37,128,256,1024]){
    for(const values of [['ABCD'],['ABCD','WXYZ']]){
      const result=await compareTrace(filler+lines.join('\n'),'mixed',values.map(id=>['Request ID',id]),mappings,step)
      assert.deepEqual(result.rows,[401,402,403,404,405,406,409,410,411])
      assert.ok(result.requested<result.size/3)
    }
  }
})

test('mixed byte rejection keeps unindexed tails, legacy blocks and split records',async()=>{
  const lines=['other row','{"msg":"ABCD"}','{"wire":"ABCD"}','{"wire":"A\\u0042CD"}',
    '<e><wire>A<node/>BCD</wire></e>','wire=ABCD']
  const bytes=Buffer.from(lines.join('\r\n'))
  const file=new Blob([bytes])
  const a=analyse(bytes,'mixed.log',true,{...profile('mixed'),mappings:{wire:'Transaction ID'}})
  const current=indexed(bytes,18,true).directory
  for(const directory of [undefined,indexed(bytes,18).directory,current,
    {...current,boundaries:current.boundaries.slice(0,2)}]){
    for(const step of [1,9,29,60,128]){
      const rows=[]
      await scanRecords(file,{...a,directory},{mixedIds:['ABCD']},()=>true,()=>{},
        (_,row)=>{rows.push(row)},step)
      for(const n of [2,3,4,5])assert.ok(rows.includes(n))
      if(directory===current)assert.ok(!rows.includes(0))
    }
  }
})
