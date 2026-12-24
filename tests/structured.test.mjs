import test from 'node:test'
import assert from 'node:assert/strict'
import {analyse,parse,profile,validate} from '../dist/parser.js'
import {Framer,RecordIndex,records} from '../dist/framing.js'
import {MiB} from '../dist/engine.js'

function frames(config,text,step){
  const data=Buffer.from(text)
  const result=[]
  const f=new Framer(config,s=>result.push({...s,raw:data.toString('utf8',s.offset,s.end)}))
  for(let i=0;i<data.length;i+=step)f.feed(data.subarray(i,i+step),i,i+step>=data.length)
  return result
}
const csv={...profile('delimited'),header:true}
const samples=[
  [csv,['\uFEFF"line\nline",name\n','2,second\n']],
  [csv,['when,description\r\n','04/05/2026,"one\r\nline ""two"" 🚦"\r\n','end,"closing"']],
  [{...csv,delimiter:'\t'},['a\tb\n','1\t"line\nline"\n','2\t\n']],
  [profile('json'),['{\n "a":"} \\" [",\n "inner":{"list":[1,2]}\n}\n','{"b":2}']],
  [profile('trace'),['INFO before\n','ERROR failed\njava.lang.IllegalStateException: fail\n\tat Foo.run(Foo.java:1)\nCaused by: missing\n','INFO after']],
  [profile('trace'),['ERROR failed\nTraceback (most recent call last):\n  File "x.py", line 4\n    fail()\nValueError: no\n','INFO done\n']],
  [profile('trace'),['ERROR System.TimeoutException: Fail\n   at Billing.Process()\n   --- End of inner exception stack trace ---\n','DEBUG done']],
  [{...profile('prefix'),prefix:'@event'},['orphan\n','@event start\nnext\n','@event end']]
]
for(const [config,expected] of samples){
  test(config.format+' boundaries for '+expected[0].trim().slice(0,24),()=>{
    const text=expected.join('')
    for(let step=1;step<=Buffer.byteLength(text);step++){
      const actual=frames(config,text,step)
      assert.deepEqual(actual.map(x=>x.raw),expected)
      assert.equal(actual[0].physical,0)
      assert.equal(actual.at(-1).end,Buffer.byteLength(text))
      for(let i=1;i<actual.length;i++)assert.equal(actual[i].physical,actual[i-1].last+1)
    }
  })
}

test('quoted cells, empty values, inconsistent widths and malformed rows',()=>{
  const p=parse('a,"line\n""b""",',csv,['first','msg','last'])
  assert.deepEqual(p.fields.map(x=>x.value),['a','line\n"b"',''])
  assert.match(parse('a,b',csv,['one']).warning,/Expected/)
  assert.match(parse('a,"b',csv).warning,/Unclosed/)
  assert.match(parse('{"x":',profile('jsonl')).warning,/Malformed/)
  assert.ok(frames(csv,'a,"broken\nstill broken',3)[0].warning)
  assert.ok(frames(csv,'a,"'+('x\n'.repeat(4100)),113)[0].warning)
})

test('automatic detection and timestamp evidence preserve raw ambiguity',()=>{
  const rows=Array.from({length:8},(_,i)=>JSON.stringify({
    occurredAt:'04/05/2026 03:02:01',category:i?'ERROR':'INFO',ctx:{request_id:'R'+i},
    other:i?{user:'a'}:null,ref:'000345',t:'1234567890',message:'A longer message '+i
  })).join('\n')
  const a=analyse(Buffer.from(rows),'vendor.log',true)
  assert.equal(a.profile.format,'jsonl')
  const byName=new Map(a.fields.map(f=>[f.name,f]))
  assert.equal(byName.get('occurredAt').role,'Timestamp')
  assert.match(byName.get('occurredAt').evidence,/unconfirmed/)
  assert.equal(byName.get('ctx.request_id').role,'Request ID')
  assert.equal(byName.get('category').role,'Severity')
  assert.match(byName.get('other.user').evidence,/7\/8 populated/)
  assert.ok(byName.get('t').score<50)
  assert.equal(byName.get('ref').role,undefined)
  assert.equal(parse(rows.split('\n')[0],a.profile).fields[0].value,'04/05/2026 03:02:01')
  const small=analyse(Buffer.from('{"ts":"nonsense"}'),'x',true)
  assert.ok(small.fields[0].score<40)
  assert.deepEqual(analyse(Buffer.from(rows),'vendor.log',true),a)
})
test('custom headers, logfmt, arbitrary names and nested keys',()=>{
  const a=analyse(Buffer.from('event_time|msg|priority\nnow|hi|INFO\n'),'v',true)
  assert.equal(a.profile.delimiter,'|')
  assert.deepEqual(a.headers,['event_time','msg','priority'])
  assert.equal(parse('INFO user="Jane Doe" id=0003',profile()).fields.find(x=>x.name==='user').value,'Jane Doe')
  const j=parse('{"a.b":3,"a":{"b":[true,null]},"__proto__":{"foo":"ok"}}',profile('jsonl'))
  assert.deepEqual(j.fields.map(f=>f.name),['a\\.b','a.b[0]','a.b[1]','__proto__.foo'])
  assert.equal({}.foo,undefined)
})
test('profile validates before use, rejecting executable or malformed settings',()=>{
  const p={...csv,mappings:{vendor_01:'Timestamp'}}
  assert.deepEqual(validate(JSON.parse(JSON.stringify(p))),p)
  for(const bad of [null,[],{version:2},{delimiter:'\n'},{code:'x'},{format:'toString'},{header:'yes'},{mappings:{x:'Script'}},{mappings:JSON.parse('{"__proto__":"User"}')},{format:'prefix',prefix:''}]){
    assert.throws(()=>validate(bad===null||Array.isArray(bad)?bad:{...p,...bad}))
  }
})

test('labeled TSV fixture covers all 12 roles and leaves an opaque code unmapped',()=>{
  const labels=['Timestamp','Severity','Message','User','Request ID','Correlation ID',
    'Transaction ID','Session ID','Application','Host','Duration','Status',undefined]
  const columns=['vendor_clock','flag_8','msg','principal','req_id','traceId','payment_ref',
    'session_key','component','hostname','duration_ms','http_status','opaque']
  const rows=Array.from({length:200},(_,i)=>[
    i%2?'04/05/2026 11:15':'2026-05-04T11:15:00Z',i%2?'WARN':'ERROR','retry',
    'operator','r'+i,'c'+i,'tx'+i,'s1','gateway','node1',20,502,'a'+i
  ].join('\t'))
  const a=analyse(Buffer.from([columns.join('\t'),...rows].join('\n')),'gateway.tsv',true)
  assert.equal(a.sampled,127)
  assert.deepEqual(a.fields.map(f=>f.role),labels)
  assert.match(a.fields[0].evidence,/unconfirmed/)
})

test('a headerless source retains the first row and reports width changes',()=>{
  const a=analyse(Buffer.from('123,234,ok\n456,789,ok\nmissing\n'),'x.csv',true)
  assert.equal(a.profile.header,false)
  assert.equal(a.sampled,3)
  assert.equal(a.invalid,1)
  assert.deepEqual(a.headers,['column_1','column_2','column_3'])
})

test('sparse replay maps a byte on a continuation line back to its record',async()=>{
  const row='x,"a\nline 🚦"\r\n'
  const b=Buffer.from(row.repeat(2200)+'x,"tail"')
  const idx=new RecordIndex(csv)
  for(let i=0;i<b.length;i+=53)idx.feed(b.subarray(i,i+53),i,i+53>=b.length)
  assert.equal(idx.rows,2201)
  const file=new Blob([b])
  const page=await records(file,idx,2047,()=>true)
  assert.equal(page[1].text,row.trimEnd())
  assert.equal(page[1].physical,4096)
  assert.equal(page[1].last,4097)
  const [hit]=await records(file,idx,0,()=>true,page[1].offset+8)
  assert.equal(hit.number,2048)
  assert.deepEqual(await records(file,idx,0,()=>false),[])
  const huge=Buffer.from('a,"'+'.'.repeat(MiB)+'\nnext,b\n')
  const x=new RecordIndex(csv)
  x.feed(huge,0,true)
  const lines=await records(new Blob([huge]),x,0,()=>true)
  assert.equal(lines[0].clipped,true)
  assert.equal(lines[1].text,'next,b')
})
