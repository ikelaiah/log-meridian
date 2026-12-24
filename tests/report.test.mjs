import assert from 'node:assert/strict'
import test from 'node:test'
import {profile} from '../dist/parser.js'
import {makeReport,reportRecord,markdownReport,excerptLimit} from '../dist/report.js'

const clock={field:'',time:'',order:'',unit:'',zone:'',fold:'',shift:-2000}
const spec=profile('jsonl')
spec.mappings.recorded='Timestamp'
const analysis={profile:spec,fields:[]}
const line={number:4,offset:2**33,text:'{"recorded":"2026-05-04T12:00:02Z","message":"private-text"}',clipped:false}
const record=reportRecord(line,analysis,clock)
const item={source:2,name:'private-name.log',notes:[{offset:line.offset,text:'private-note'}],record}
const options={title:'',summary:'',mask:'',locations:true,times:true,corrections:true}
const show=(o={},e=item)=>markdownReport(makeReport([e],{...options,...o}))

test('safe report projection keeps the clock correction separate from the original instant',()=>{
  const data=show()
  assert.doesNotMatch(data,/private-|recorded|message|Timestamp/)
  assert.match(data,/Byte 8589934592/)
  assert.match(data,/Original UTC[\s\S]*12:00:02Z[\s\S]*-2000 ms · Applied[\s\S]*Adjusted UTC[\s\S]*12:00:00Z/)
  assert.match(show({details:true}),/Parser mapping · recorded/)
  const disabled=show({corrections:false})
  assert.match(disabled,/Disabled/)
  assert.doesNotMatch(disabled,/Adjusted UTC|12:00:00Z/)
  assert.doesNotMatch(show({details:true,times:false,locations:false}),/2026|2000 ms|recorded|Byte|Line 5/)
})
test('split fields and ambiguous dates keep their provenance without guessing',()=>{
  const split={...clock,field:'day',time:'hr',zone:'UTC'}
  const data={...line,text:'{"day":"04/05/2026","hr":"12:00:02"}'}
  const unresolved=reportRecord(data,analysis,split)
  assert.equal(unresolved.time.utc,undefined)
  const out=show({details:true},{...item,record:unresolved})
  assert.match(out,/Unresolved/)
  assert.match(out,/04\/05\/2026 12:00:02/)
  assert.match(out,/No resolved time/)
  const placed=reportRecord(data,analysis,{...split,order:'DMY'})
  assert.equal(placed.time.utc,'2026-05-04T12:00:02Z')
  assert.match(show({details:true},{...item,record:placed}),/Selected field · day · hr · DMY · UTC/)
})
test('literal masking applies to all included values and does not change original evidence',()=>{
  const values={names:true,notes:true,excerpts:true,details:true,title:'private-case',summary:'A $& [x] private-🌏',mask:'private-\n$&\n[x]\nrecorded'}
  const out=show(values)
  assert.doesNotMatch(out,/private-|\$&|\[x\]|recorded/)
  assert.match(out,/\[redacted\]note/)
  assert.match(out,/\[redacted\]🌏/)
  assert.match(item.record.excerpt,/private-text/)
  assert.throws(()=>show({mask:'x'.repeat(129)}),/128/)
  assert.throws(()=>show({mask:Array.from({length:21},(_,i)=>String(i)).join('\n')}),/20/)
  assert.throws(()=>makeReport([],options),/Select/)
})
test('Markdown puts every line of untrusted values inside indented blocks',()=>{
  const raw='start\r\n<script>bad()</script>\r\n\n![load](https://invalid.example/)\r# title\n\u202eend'
  const text=show({summary:raw,title:raw,notes:true},{...item,notes:[{offset:1,text:raw}]})
  assert.doesNotMatch(text,/^(?:<script|!\[|# title)|[\r\u202e]/m)
  assert.equal(text.match(/^    <script>/gm).length,3)
})
test('bounded excerpts mark clipping, preserve merged notes and skip invalid timestamps',()=>{
  const long=reportRecord({...line,physical:4,last:6,clipped:true,text:'x'.repeat(excerptLimit-1)+'🚦'},analysis,clock)
  assert.equal(long.time.utc,undefined)
  assert.equal(long.excerpt.length,excerptLimit-1)
  assert.ok(long.truncated)
  const output=show({notes:true,excerpts:true},{...item,record:long,notes:[{offset:1,text:'one'},{offset:40,text:'two'}]})
  assert.match(output,/Record 5 · Lines 5–7/)
  assert.match(output,/Excerpt \(truncated\)/)
  assert.match(output,/Byte 1 · one[\s\S]*Byte 40 · two/)
  assert.match(reportRecord(line,{...analysis,profile:profile('raw')},clock).time.reason,/Raw lines/)
})

test('mixed evidence uses each record clock and preserves missing years and headers',()=>{
  const mixed={profile:profile('mixed'),fields:[]}
  const event=text=>reportRecord({...line,text},mixed,{...clock,shift:0})
  const json=event('{"eventTime":"2026-05-04T12:00:00Z","message":"one"}')
  assert.equal(json.clock.field,'eventTime')
  assert.equal(json.time.utc,'2026-05-04T12:00:00Z')
  const syslog=event('<11>May  4 12:34:56 host api[41]: timeout')
  assert.equal(syslog.time.utc,undefined)
  assert.match(syslog.time.reason,/Missing year/)
  assert.match(event('#Fields: date time c-ip').time.reason,/metadata/)
})

test('masking handles overlapping literals without interpreting wildcard characters',()=>{
  const value=show({summary:'abc123 abc * $& ABC',mask:'abc\nabc123\n*\n$&'})
  assert.match(value,/\[redacted\] \[redacted\] \[redacted\] \[redacted\] ABC/)
  assert.equal(item.name,'private-name.log')
})

