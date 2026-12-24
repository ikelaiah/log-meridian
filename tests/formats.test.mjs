import test from 'node:test'
import assert from 'node:assert/strict'
import {analyse,parse,profile,validate,metadata} from '../dist/parser.js'
import {Framer,RecordIndex,records} from '../dist/framing.js'
import {columns,W3CIndex} from '../dist/web-logs.js'
import {candidate,interpret,recordClock} from '../dist/time.js'
import {compileQuery} from '../dist/query.js'
import {scanRecords,scanKey} from '../dist/scan-keys.js'
import {keys} from '../dist/correlation.js'

const auto={field:'',time:'',unit:'',zone:'',order:'',shift:0,fold:''}
const detect=(text,name='source.log')=>analyse(Buffer.from(text),name,true)
const data=(text,a,row=0)=>parse(text,a.profile,a.headers,row,a.layouts)
const values=parsed=>Object.fromEntries(parsed.fields.map(f=>[f.name,f.value]))
const instant=(parsed,a,zone='')=>interpret(parsed,recordClock(parsed,{...auto,zone,field:candidate(a)},a))
const query=(analysis,rules=[])=>compileQuery({rules,from:'',to:'',split:'',any:false,ignoreCase:false}).forSource({analysis,clock:auto})
const access='192.0.2.5 - alice [10/Oct/2000:13:55:36 -0700] "GET /checkout?x=1 HTTP/1.1" 502 537 "-" "Agent \\"Q\\""'
const nginx='2026/05/04 12:34:56 [error] 12#2: *33 timeout, client: ::1, server: example, request: "GET / HTTP/1.1"'
const apache='[Wed Oct 11 14:32:52.123456 2023] [core:error] [pid 10:tid 42] [client ::1] AH00001: failure'
const rfc=String.raw`<165>1 2025-01-02T03:04:05.000123Z edge api 13 CHECK [trace@123 requestId="R-1" tag="x\]\"z"][meta a="b"] accepted`
const legacy='<34>Oct 11 22:14:15 host sshd[47]: example'
const iisHeader='#Fields: date time cs-method cs-uri-stem sc-status time-taken x-request-id'
const iisLine='2026-05-04 12:34:56 POST /pay 502 38 R-4'
const element='<event timestamp="2025-01-01T00:00:00Z"><requestId>A&amp;B</requestId><msg>東京</msg></event>'

test('shared access layouts preserve the source date, quoted request and escaped agent',()=>{
  for(const [file,format] of [['httpd.log','apache'],['nginx.log','nginx'],['access.log','access']]){
    const a=detect(access,file),record=data(access,a),f=values(record)
    assert.equal(a.profile.format,format)
    assert.equal(f.userAgent,'Agent "Q"')
    assert.equal(f.uri,'/checkout?x=1')
    assert.equal(f.status,'502')
    assert.equal(f.user,'alice')
    assert.equal(f.timestamp,'10/Oct/2000:13:55:36 -0700')
    assert.equal(instant(record,a).utc,'2000-10-10T20:55:36Z')
    assert.equal(query(a)(access,0).time,Date.parse('2000-10-10T20:55:36Z'))
    assert.ok(data(access.slice(0,-1),a).warning)
  }
})
test('error signatures distinguish Apache from Nginx without fabricating a time zone',()=>{
  for(const [line,format,utc] of [[apache,'apache','2023-10-11T14:32:52.123456Z'],[nginx,'nginx','2026-05-04T12:34:56Z']]){
    const a=detect(line),record=data(line,a),f=values(record)
    assert.equal(a.profile.format,format)
    assert.equal(f.client,'::1')
    assert.equal(f.severity,'error')
    assert.equal(instant(record,a).ns,undefined)
    assert.equal(instant(record,a,'UTC').utc,utc)
    assert.ok(query(a)(line,0).error)
    if(format==='nginx')assert.equal(f.requestLine,'GET / HTTP/1.1')
    else assert.equal(f.errorCode,'AH00001')
  }
})
test('Syslog handles structured data, NILVALUE, escaped values, priorities and yearless timestamps',()=>{
  const a=detect(rfc),record=data(rfc,a),f=values(record)
  assert.equal(a.profile.format,'syslog')
  assert.equal(f['sd.trace@123.tag'],'x]"z')
  assert.equal(f['sd.meta.a'],'b')
  assert.equal(f.facility,'20')
  assert.equal(f.severity,'NOTICE')
  assert.equal(f.message,'accepted')
  assert.equal(instant(record,a).utc,'2025-01-02T03:04:05.000123Z')
  assert.equal(keys(record,a)[0].value,'R-1')
  assert.equal(values(data('<14>1 - - - - - - hello',a)).message,'hello')
  for(const line of ['<192>1 - - - - - -','<14>1 - - - - - [invalid','<7>1 - - - - - -[s]'])assert.ok(data(line,a).warning)
  for(const line of [legacy,legacy.slice(4)]){
    const parsed=data(line,a)
    assert.equal(values(parsed).pid,'47')
    assert.match(instant(parsed,a,'UTC').reason,/Missing year/)
  }
  assert.equal(detect('2026-05-04T10:00:00Z INFO hello there').profile.format,'text')
})

test('W3C layout changes, placeholders and metadata survive arbitrary read boundaries',async()=>{
  const lines=['#Software: Microsoft Internet Information Services 10.0',iisHeader,iisLine,
    '#Fields: time date sc-status cs-username','12:34:57 2026-05-04 200 -','#Fields: x x','1 2']
  const text=lines.join('\r\n'),a=detect(text)
  assert.equal(a.profile.format,'iis')
  assert.equal(instant(data(iisLine,a,2),a).utc,'2026-05-04T12:34:56Z')
  assert.equal(query(a)(iisLine,2).ms,38)
  assert.equal(values(data(lines[4],a,4))['sc-status'],'200')
  assert.equal(data(lines[4],a,4).fields[3].type,'null')
  assert.ok(data(lines[6],a,6).warning)
  assert.ok(data('too short',a,2).warning)
  const bytes=Buffer.from(text)
  for(let step=1;step<64;step++){
    const idx=new W3CIndex()
    let row=0
    for(let start=0;start<bytes.length;start+=step){
      const b=bytes.subarray(start,start+step)
      idx.feed(b,row,start+step>=bytes.length)
      row+=b.filter(n=>n===10).length
    }
    assert.deepEqual(idx.layouts,a.layouts)
    assert.deepEqual(columns(idx.layouts,0),[])
  }
  const seen=[]
  await scanRecords(new Blob([text]),a,'',()=>true,()=>{},(_,row)=>{seen.push(row)},7)
  assert.deepEqual(seen,[2,4,6])
})

test('XML groups adjacent, namespaced and multiline elements across chunk boundaries',async()=>{
  const second='<e:Event id="1>0">\n<!-- false </e:Event> -->\n<System><TimeCreated SystemTime="2026-05-04T12:34:56Z"/></System><Data Name="requestId">R-42</Data><msg><![CDATA[<safe> 🚦]]></msg></e:Event>'
  const text='<?xml version="1.0"?>\r\n<Events>'+element+second+'</Events>'
  const a=detect(text),b=Buffer.from(text)
  assert.equal(a.profile.format,'xml')
  assert.equal(a.sampled,2)
  for(let step=1;step<=b.length;step++){
    const found=[]
    const scanner=new Framer(a.profile,s=>{
      const raw=b.toString('utf8',s.offset,s.end)
      if(!metadata(raw,a.profile,s.number))found.push(raw)
    })
    for(let i=0;i<b.length;i+=step)scanner.feed(b.subarray(i,i+step),i,i+step>=b.length)
    assert.deepEqual(found,[element,second])
  }
  const f=values(data(second,a))
  assert.equal(f['@id'],'1>0')
  assert.equal(f['System.TimeCreated.@SystemTime'],'2026-05-04T12:34:56Z')
  assert.equal(f.requestId,'R-42')
  assert.equal(f.msg,'<safe> 🚦')
  const index=new RecordIndex(a.profile)
  index.feed(b,0,true)
  const [hit]=await records(new Blob([b]),index,0,()=>true,b.indexOf('🚦'))
  assert.equal(hit.text,second)
  assert.equal(hit.number,3)
  assert.equal(hit.physical,1)
  assert.equal(hit.last,3)
  const events=[]
  await scanKey(new Blob([b]),1,a,auto,{role:'Request ID',value:'A&B'},events,()=>true,()=>{},3)
  assert.equal(events.length,1)
})
test('XML rejects broken elements, DTDs, custom entities, excessive depth and field counts',()=>{
  for(const text of ['<!DOCTYPE x SYSTEM "file:///no"><x/>','<x>&custom;</x>','<x><y></x>',
    '<e>'.repeat(13)+'</e>'.repeat(13),'<x>'+'<a>v</a>'.repeat(65)+'</x>']){
    const parsed=parse(text,profile('xml'))
    assert.ok(parsed.warning)
    assert.deepEqual(parsed.fields,[])
  }
})
test('mixed rows route independently, use per-record time candidates and honor mappings',()=>{
  const lines=[element,access,nginx,apache,legacy,rfc,'{"ts":1704067200,"msg":"json"}','INFO hello','{"bad":']
  const a=detect(lines.join('\n'))
  assert.equal(a.profile.format,'mixed')
  const fields=lines.map((s,i)=>values(data(s,a,i)))
  assert.deepEqual(fields.map(f=>f.logFormat),['xml','access','nginx','apache','syslog','syslog','jsonl','text','jsonl'])
  assert.ok(data(lines.at(-1),a,8).warning)
  const check=query(a)
  assert.equal(check(element,0).time,Date.UTC(2025,0,1))
  assert.equal(check(lines[6],6).time,1704067200000)
  assert.equal(check(legacy,4).time,undefined)
  assert.equal(check('{"ts":1704067200,"date":"2026-01-01"}',9).time,undefined)
  a.profile.mappings.ts='Ignore'
  assert.equal(query(a)(lines[6],6).time,undefined)
  for(const format of ['xml','iis','apache','nginx','access','syslog','mixed'])assert.deepEqual(validate(profile(format)),profile(format))
})
test('mixed delimited rows preserve named columns, quoted commas and JSON values',()=>{
  const a=detect('ts,message\n1704067200,"Hello, world"\n{"ts":1704067200,"msg":"hi"}\nINFO other')
  assert.equal(a.profile.format,'mixed')
  assert.equal(values(data('1704067200,"Hello, world"',a,1)).message,'Hello, world')
  assert.equal(values(data('{"msg":"hi"}',a,2)).msg,'hi')
})

test('distinguish timestamp CSV, mixed free text and rotated IIS columns',()=>{
  assert.equal(detect('time,msg\n2026-01-01T00:00:00Z,hi\n2026-01-02T01:01:01Z,end').profile.format,'delimited')
  const a=detect('{"msg":"hello"}\nplain line')
  assert.equal(a.profile.format,'mixed')
  assert.equal(values(data('1234,"Hello, world"',a,2)).column_2,'Hello, world')
  assert.equal(values(data('<logs><item>hello</item></logs>',a,3)).item,'hello')
  const reordered='12:34:57 2026-05-04 200 -'
  const mixed=detect([rfc,iisHeader,iisLine,'#Fields: time date sc-status cs-username',reordered].join('\n'))
  assert.equal(mixed.profile.format,'mixed')
  assert.equal(values(data(reordered,mixed,4)).timestamp,'2026-05-04T12:34:57Z')
  assert.equal(values(data('2026-05-04 12:34:57 INFO done',mixed,5)).logFormat,'text')
})

test('IIS column history stays bounded and fails closed after too many changes',()=>{
  const history=new W3CIndex()
  const rows=Array.from({length:1100},(_,i)=>'#Fields: date time field'+i)
  history.feed(Buffer.from(rows.join('\n')),0,true)
  assert.equal(history.layouts.length,1025)
  assert.deepEqual(columns(history.layouts,1023),['date','time','field1023'])
  assert.deepEqual(columns(history.layouts,1024),[])
  assert.deepEqual(columns(history.layouts,1099),[])
})

test('an oversized XML group recovers at a line boundary and later events stay searchable',async()=>{
  const text='<event>\n'+'missing end\n'.repeat(4095)+element
  const a=detect(text,'events.xml')
  const found=[]
  const skipped=await scanRecords(new Blob([text]),a,'',()=>true,()=>{},(s,row)=>{found.push([row,s])},73)
  assert.equal(skipped,1)
  assert.deepEqual(found,[[1,element]])
})

test('mixed JSON escapes and XML entities can match the same cross-system key',async()=>{
  const a=detect(element+'\n'+rfc)
  const text=[element,'{"requestId":"A\\u0026B"}','{"requestId":"A&B2"}'].join('\n')
  const events=[]
  await scanKey(new Blob([text]),2,a,auto,{role:'Request ID',value:'A&B'},events,()=>true,()=>{},11)
  assert.deepEqual(events.map(e=>e.row),[0,1])
})
