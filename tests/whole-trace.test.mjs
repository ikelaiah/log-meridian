import test from 'node:test'
import assert from 'node:assert/strict'
import {address,keys} from '../dist/correlation.js'
import {traceFiles,traceLimit} from '../dist/whole-trace.js'
import {analyse,profile,parse} from '../dist/parser.js'

const clock={field:'ts',time:'',order:'',zone:'',fold:'',unit:'',shift:0}
function source(id,body,format='jsonl',mappings={}){
  const file=new Blob([body])
  const settings={...profile(format),mappings,header:format==='delimited'}
  return {id,file,clock,analysis:analyse(new TextEncoder().encode(body.slice(0,65536)),'test.log',file.size<=65536,settings)}
}
function trace(start,others,choice=-1,alive=()=>true,progress=()=>{}){
  const first=source(1,start)
  const fields=keys(parse(start,first.analysis.profile),first.analysis)
  const seed={id:1,row:0,keys:fields,preview:start,reason:'seed',raw:''}
  return traceFiles([first,...others],seed,fields[choice],alive,progress)
}
const start='{"transaction":"TX-1"}'
test('cross-file links follow later bridges back to earlier rows, preserving evidence and conflicts',async()=>{
  const ledger=source(2,'{"requestId":"R","transaction":"bad"}\n{"requestId":"R","ts":"2025-01-01T00:00:00Z"}')
  ledger.clock={...clock,shift:250}
  const result=await trace(start,[ledger,source(3,'vendor,requestId\nC,"R"', 'delimited',{vendor:'Correlation ID'}),
    source(4,'{"transaction":"TX-1","traceId":"C"}\n{"msg":"TX-1"}'),source(5,'TX-1','raw')])
  assert.equal(result.passes,3)
  assert.equal(result.conflicts,1)
  assert.equal(result.coverage[4].raw,true)
  assert.deepEqual(result.events.map(address),['1/0','4/0','3/1','2/1'])
  assert.equal(result.links.get('4/0').kind,'Verified ID')
  assert.equal(result.links.get('3/1').to.manual,true)
  assert.equal(result.links.get('2/1').reason,'Via 3 ID matches')
  assert.equal(address(result.links.get('2/1').parent),'3/1')
  assert.equal(result.events.at(-1).ns,1735689600250000000n)
})
test('the chosen seed key restricts direct expansion and shared context stays terminal',async()=>{
  const sources=[source(2,'{"requestId":"Q"}\n{"session":"S","traceId":"C"}\n{"traceId":"C"}')]
  const seed='{"requestId":"Q","session":"S"}'
  assert.equal((await trace(seed,sources)).events.length,3)
  const result=await trace(seed,sources,1)
  assert.equal(result.events.length,2)
  assert.equal(result.links.get('2/1').reason,'Shared context only')
})
test('do not expand an ID found to be frequent only after the last source',async()=>{
  const result=await trace(start,[source(2,'{"transaction":"TX-1","requestId":"bridge"}\n{"requestId":"bridge"}'),
    source(3,(start+'\n').repeat(99))])
  assert.equal(result.frequent,1)
  assert.equal(result.links.get('2/0').kind,'Inferred')
  assert.ok(!result.links.has('2/1'))
  assert.equal(result.passes,1)
})
test('a fifth edge is reported as out of scope',async()=>{
  const result=await trace(start,[source(2,[
    '{"transaction":"TX-1","requestId":"A"}','{"requestId":"A","traceId":"B"}',
    '{"traceId":"B","requestId":"C"}','{"requestId":"C","traceId":"D"}','{"traceId":"D"}'].join('\n'))])
  assert.equal(result.events.length,5)
  assert.equal(result.depthLimited,true)
  assert.equal(result.passes,4)
})
test('mixed prefilter retains encoded values, XML split text, multiline bridges and skips bad candidates',async()=>{
  const mixed=source(2,['<event><transaction>T<node/>X-1</transaction></event>',
    '<event><transaction>T&#88;-1</transaction></event>',
    '{"transaction":"T\\u0058-1"}','{"msg":"TX-1"}','{"transaction":"TX-1"'].join('\n'),'mixed')
  const result=await trace(start,[mixed,source(3,'{\n"transaction":"TX-1"\n}','json')])
  assert.deepEqual(result.events.map(address),['1/0','2/0','2/1','2/2','3/0'])
  assert.equal(result.coverage[1].skipped,1)
})
test('cancellation discards partial results and a read failure rejects the entire trace',async()=>{
  let active=true
  assert.equal(await trace(start,[source(2,start)],-1,()=>active,()=>{active=false}),undefined)
  const broken=source(2,start)
  broken.file.slice=()=>{throw Error('Unreadable')}
  await assert.rejects(trace(start,[broken]),/Unreadable/)
})
test('budget exhaustion marks unfinished sources and cannot verify partial matches',async()=>{
  const result=await trace(start,[source(2,(start+'\n').repeat(traceLimit)),source(3,start)])
  assert.equal(result.events.length,traceLimit)
  assert.ok(result.limited&&result.coverage[1].stopped)
  assert.equal(result.coverage[2].passes,0)
  assert.equal(result.links.get('2/0').kind,'Inferred')
})
