import test from 'node:test'
import assert from 'node:assert/strict'
import {compileQuery} from '../dist/query.js'
import {Metrics} from '../dist/metrics.js'
import {parse,profile} from '../dist/parser.js'
import {interpret} from '../dist/time.js'
import {scanRecords} from '../dist/scan-keys.js'

const clock={field:'ts',time:'',unit:'',zone:'',order:'',fold:'',shift:999999}
const p=profile('jsonl')
p.mappings.kind='Severity'
const ctx={analysis:{profile:p,fields:[],headers:[]},clock}
const base={from:'',to:'',split:'',any:false,ignoreCase:false,rules:[]}
const rule=(field,op,value='')=>({field,op,value})
const run=(rules,options={})=>compileQuery({...base,rules,...options}).forSource(ctx)
const record='{"kind":"ERROR","context":{"tag":"Hi"},"ts":"2026-01-01T12:00:00Z","elapsed":"1.25s","msg":"Slow 123","empty":null}'
test('mapped fields, nested paths, duration conversion and typed comparisons',()=>{
  const check=run([rule('@Severity','equals','ERROR'),rule('@Duration','>=','1250'),
    rule('context.tag','contains','H'),rule('empty','missing'),rule('ts','exists')])
  const match=check(record,0)
  assert.equal(match.ms,1250)
  assert.equal(match.error,true)
  assert.equal(match.message,'Slow 123')
  assert.equal(run([rule('elapsed','>','0')])(record,0),undefined)
  assert.equal(run([rule('absent','excludes','test')])(record,0),undefined)
})
test('any and all, case folding and field regex',()=>{
  const rules=[rule('msg','regex','^slow [0-9]+$'),rule('missing','exists')]
  assert.equal(run(rules,{any:true})(record,0),undefined)
  assert.ok(run(rules,{any:true,ignoreCase:true})(record,0))
  assert.equal(run(rules,{ignoreCase:true})(record,0),undefined)
  assert.ok(run([rule('','excludes','PASS')])(record,0))
  assert.ok(run([rule('@timestamp','exists')])('{"@timestamp":42}',0))
})
test('RE2 accepts nested repetition and rejects lookahead, backreferences and complexity',()=>{
  assert.equal(run([rule('','regex','^(a+)+$')])('a'.repeat(16000)+'!',0),undefined)
  for(const invalid of ['[','a(?=b)','(x)\\1','a'.repeat(257),'(ab){800}']){
    assert.throws(()=>run([rule('','regex',invalid)]))
  }
  assert.throws(()=>run([rule('duration','<','Infinity')]))
  assert.throws(()=>run(Array(9).fill(rule('msg','exists'))))
})
test('inclusive UTC start, exclusive end, no clock shifts or silent placement',()=>{
  const from='2026-01-01T12:00',to='2026-01-01T12:01'
  assert.ok(run([],{from,to})(record,0))
  assert.equal(run([],{to:from})(record,0),undefined)
  assert.equal(run([],{from})('{"ts":"04/05/2026 00:00"}',0),undefined)
  assert.throws(()=>run([],{from:to,to:from}))
  assert.throws(()=>run([],{from,split:from}))
})
test('malformed JSON can match raw text but cannot satisfy a missing field',()=>{
  assert.ok(run([rule('','contains','oops')])('{oops',0))
  assert.equal(run([rule('kind','missing')])('{oops',0),undefined)
})
test('prefilter preserves escaped JSON values, comparisons and any logic',async()=>{
  const data=new Blob(['{"kind":"\\u0045RROR"}\n{"kind":"INFO"}\n{"kind":"error"}'])
  for(const [options,count] of [[{},1],[{any:true},2],[{ignoreCase:true},2]]){
    const q=compileQuery({...base,rules:[rule('kind','equals','ERROR'),rule('kind','excludes','INFO')],...options})
    const scan=q.forSource(ctx)
    const found=[]
    await scanRecords(data,ctx.analysis,q.literal,()=>true,()=>{},(text,row)=>{if(scan(text,row))found.push(row)},8)
    assert.equal(found.length,count)
  }
})
test('comparison, duplicate records, latency percentiles and patterns use different evidence',()=>{
  const metrics=new Metrics(3000)
  for(let i=1;i<=6;i++){
    const message=i===6?'single':'Failure '+(i%4)
    metrics.add({text:message,message,error:i!==6,time:i===6?undefined:i*1000,ms:i*10},{id:1,row:i})
  }
  const r=metrics.report()
  assert.equal(r.total.count,6)
  assert.equal(r.total.p50,30)
  assert.equal(r.total.p95,60)
  assert.equal(r.before.count,2)
  assert.equal(r.after.count,3)
  assert.equal(r.unplaced,1)
  assert.equal(r.clusters[0].count,5)
  assert.equal(r.rareCount,1)
  assert.equal(r.duplicateRows,1)
  assert.equal(r.duplicates[0].repeat.row,5)
})
test('spikes, zero gaps and coarsening preserve counts across the epoch',()=>{
  const metrics=new Metrics()
  for(const time of [-1000,0,1000,2000,4000,4000,4000,4000])
    metrics.add({time,message:'m',text:'m',error:false},{id:1,row:0})
  const r=metrics.report()
  assert.equal(r.bins.length,6)
  assert.equal(r.bins[4].count,0)
  assert.equal(r.bins[5].spike,true)
  metrics.add({time:1704067200000,message:'m',text:'m',error:false},{id:1,row:0})
  const bins=metrics.report().bins
  assert.ok(bins.length<=96)
  assert.equal(bins.reduce((sum,b)=>sum+b.count,0),9)
})
test('large cardinalities flag partial grouping and bounded latency sampling',()=>{
  const metrics=new Metrics()
  for(let i=0;i<18000;i++)metrics.add({ms:i,error:false,message:'a',text:String(i)},{id:1,row:i})
  const r=metrics.report()
  assert.equal(r.total.sampled,true)
  assert.equal(r.total.samples,18000)
  assert.deepEqual(r.overflow,['duplicates'])
  assert.ok(Math.abs(r.total.p50-9000)<200)
})

test('query timestamps agree with the evidence interpreter down to nanoseconds',()=>{
  const query=compileQuery(base)
  for(const zone of ['','+05:30','UTC','America/New_York']){
    const local={...clock,zone,shift:0}
    const check=query.forSource({...ctx,clock:local})
    for(const ts of ['1969-12-31T23:59:59.999999999Z','2000-02-29T12:00:00.012345678+04:30',
      '1900-02-29T12:00Z','2022-03-01T12:00:60Z','2025/6/21 18:00:04,123-0300',
      '2025-01-01T24:00Z','2025-10-01T23:59:59+25:00','2025-10-32T20:00Z','2025-10-00T20:00Z',
      '0001-01-01T00:00Z','2025-11-02T01:30','2026-12-31T23:59:59.123',
      '2026-01-02T14:00+00:00[Europe/Paris]','04/05/2026 12:34:56','1704067200.123456789',
      '-1704067200000.000001','1704067200000.0000001','123','',null]){
      const line=JSON.stringify({ts})
      const expected=interpret(parse(line,p,[],0),local).ns
      const {time,subMs}=check(line,0)
      assert.equal(time===undefined?undefined:BigInt(time)*1000000n+BigInt(subMs),expected,ts+' in '+zone)
    }
  }
})

test('recorded UTC preserves nanoseconds, validity and conflicting offset evidence',()=>{
  const source={...clock,zone:'America/New_York',shift:0}
  const check=compileQuery(base).forSource({...ctx,clock:source})
  for(const ts of ['2024-02-29T12:10:09.123456789[UTC]','1969-12-31T23:59:59.999999999 UTC',
    '2025-02-29T01:00[UTC]','2025-01-01T12:00+04:00[UTC]','2025-01-01T12:00Z[UTC]',
    '0099-01-01T12:00[UTC]','2025-11-02T01:30[America/New_York]']){
    const line=JSON.stringify({ts})
    const expected=interpret(parse(line,p),source).ns
    const {time,subMs}=check(line,0)
    assert.equal(time===undefined?undefined:BigInt(time)*1000000n+BigInt(subMs),expected,ts)
  }
})

test('timestamp cache rotation retains clock isolation and unresolved values',()=>{
  const query=compileQuery(base)
  const checks=['earlier','later'].map(fold=>query.forSource({...ctx,clock:{...clock,fold}}))
  for(let row=0;row<3100;row++){
    const ts='2025-01-01T00:00:00.'+String(row).padStart(9,'0')+'Z'
    for(const [i,check] of checks.entries()){
      assert.equal(check(JSON.stringify({ts}),row).subMs,row)
      if(row%511===0){
        assert.equal(check('{"ts":"bad"}',row).time,undefined)
        assert.equal(check('{"ts":"2025-11-02T01:30[America/New_York]"}',row).time,Date.UTC(2025,10,2,5+i,30))
      }
    }
  }
})
