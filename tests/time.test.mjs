import test from 'node:test'
import assert from 'node:assert/strict'
import {interpret,validateClock,candidate} from '../dist/time.js'
import {analyse,parse,profile} from '../dist/parser.js'

const settings={field:'ts',time:'',order:'',unit:'',zone:'',shift:0,fold:''}
const read=(value,opts={})=>interpret({fields:[{name:'ts',value,type:'string'}]},{...settings,...opts})
const cases=[
  ['2026-05-04T10:14:20Z',{},'2026-05-04T10:14:20Z'],
  ['2026-05-04T10:14:20.123456789+0530',{},'2026-05-04T04:44:20.123456789Z'],
  ['2026-05-04 10:14:20,031 -07:00',{zone:'Europe/Paris'},'2026-05-04T17:14:20.031Z'],
  ['04/05/2026 10:14:20',{order:'DMY',zone:'UTC'},'2026-05-04T10:14:20Z'],
  ['04/05/2026 10:14:20',{order:'MDY',zone:'UTC'},'2026-04-05T10:14:20Z'],
  ['31-12-2026 23:59:59 +02:00',{},'2026-12-31T21:59:59Z'],
  ['12/31/2026 23:59:59',{zone:'-03:00'},'2027-01-01T02:59:59Z'],
  ['2024-02-29 01:00 Asia/Tokyo',{},'2024-02-28T16:00:00Z'],
  ['2024-11-03 01:30 America/New_York',{fold:'earlier'},'2024-11-03T05:30:00Z'],
  ['2024-11-03 01:30 America/New_York',{fold:'later'},'2024-11-03T06:30:00Z'],
  ['2024-11-03T01:30-05:00[America/New_York]',{},'2024-11-03T06:30:00Z'],
  ['1704067200',{},'2024-01-01T00:00:00Z'],
  ['1704067200123',{},'2024-01-01T00:00:00.123Z'],
  ['1704067200.123456789',{},'2024-01-01T00:00:00.123456789Z'],
  ['-1',{unit:'ms'},'1969-12-31T23:59:59.999Z'],
  ['0',{unit:'s'},'1970-01-01T00:00:00Z']
]
for(const [value,options,expected] of cases)test(value+' '+JSON.stringify(options),()=>{
  const result=read(value,options)
  assert.equal(result.utc,expected,result.reason)
  assert.equal(result.raw,value)
  assert.equal(result.adjusted,undefined)
})
for(const [value,pattern] of [
  ['04/05/2026 10:00Z',/day first.*month first/],
  ['2026-05-04 10:00',/No timezone/],
  ['2024-11-03 01:30 America/New_York',/05:30.*06:30/],
  ['2024-03-10 02:30 America/New_York',/gap/],
  ['2024-11-03T01:30+01:00[America/New_York]',/conflicts/],
  ['2026-01-01 12:00 CST',/IANA/],
  ['2026-01-01',/Date only/],
  ['2025-02-29 10:10Z',/range|invalid/i],
  ['12345',/Choose Unix/],
  ['',/Missing/]
])test('leave unplaced '+value,()=>{
  const result=read(value)
  assert.equal(result.ns,undefined)
  assert.match(result.reason,pattern)
})
test('explicit split fields and correction retain the original instant',()=>{
  const result=interpret(parse('{"day":"2024-05-01","when":"00:00:00Z"}',profile('jsonl')),
    {...settings,field:'day',time:'when',shift:-1})
  assert.equal(result.utc,'2024-05-01T00:00:00Z')
  assert.equal(result.adjusted,'2024-04-30T23:59:59.999Z')
  assert.throws(()=>validateClock({...settings,zone:'Invalid/Country'}))
  assert.throws(()=>validateClock({...settings,time:'ts'}))
})
test('manual and ignored mappings, competing candidates and numeric identifiers',()=>{
  const a=analyse(new TextEncoder().encode('{"ts":1704067200,"eventTime":1704067200,"account":1704067200}'),'a.jsonl',true,profile('jsonl'))
  assert.equal(candidate(a),'')
  a.profile.mappings.ts='Timestamp'
  assert.equal(candidate(a),'ts')
  a.profile.mappings.ts='Ignore'
  assert.equal(candidate(a),'eventTime')
  a.profile.mappings.eventTime='Ignore'
  assert.equal(candidate(a),'')
})
test('JSON numeric epochs retain nanoseconds before conversion',()=>{
  const parsed=parse('{"ts":1704067200.123456789}',profile('jsonl'))
  assert.equal(parsed.fields[0].type,'number')
  assert.equal(interpret(parsed,settings).utc,'2024-01-01T00:00:00.123456789Z')
})
test('text prefix preserves explicit timezone and fractions',()=>{
  const p=parse('[31-12-2026 23:59:59.999 -0300] ERROR',profile())
  assert.equal(interpret(p,{...settings,field:'timestamp'}).utc,'2027-01-01T02:59:59.999Z')
})
