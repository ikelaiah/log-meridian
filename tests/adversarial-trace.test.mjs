import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fixture,fixedRow} from '../benchmarks/adversarial-fixture.mjs'
import {sampleGroups,expected} from '../benchmarks/adversarial-clocks.mjs'
import {parse,profile} from '../dist/parser.js'
import {interpret} from '../dist/time.js'
import {compileQuery} from '../dist/query.js'

test('fixed rows enforce UTF-8 byte limits and LF boundaries',()=>{
  assert.throws(()=>fixedRow('a\nb'))
  assert.throws(()=>fixedRow('€'.repeat(86)))
  assert.equal(fixedRow('€'.repeat(85)).indexOf(10),255)
})
test('four-hop fixtures retain identical inputs except message-only decoys',async t=>{
  const root=await mkdtemp(join(tmpdir(),'lm-fixtures-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  async function generate(name){
    const {paths,sha256}=await fixture(await mkdtemp(join(root,name)),16,name)
    const bytes=await readFile(paths[0])
    assert.equal(bytes.length,16777216)
    for(let i=255;i<bytes.length;i+=256)assert.equal(bytes[i],10)
    return {sha256,bytes}
  }
  const original=await generate('alias4')
  assert.equal(original.sha256,'ad946e19e2ce88143aaafc7760e2d6146218cc13478ddeee729aa06c87cb2439')
  assert.equal((await generate('mapped4')).sha256,original.sha256)
  const dense=await generate('dense4')
  const rows=[]
  for(let n=0;n<65536;n++){
    const start=n*256,end=start+256
    if(dense.bytes.compare(original.bytes,start,end,start,end)===0)continue
    rows.push(n)
    assert.deepEqual(JSON.parse(dense.bytes.subarray(start,end)),{
      ts:'2026-05-04T12:34:56Z',msg:'T-MERIDIAN-414 REQ-MER-173 COR-MER-246 REQ-MER-359'})
  }
  assert.deepEqual(rows,[5,261,16645,33029,49413])
})


test('clock oracle distinguishes policies, templates and half-open range boundaries',async t=>{
  const root=await mkdtemp(join(tmpdir(),'lm-time-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  for(const name of ['clock-flat','clock-varied']){
    const {paths}=await fixture(await mkdtemp(join(root,name)),16,name)
    const bytes=await readFile(paths[0])
    const text=row=>bytes.subarray(row*256,row*256+255).toString()
    const analysis={profile:profile('jsonl'),headers:[],fields:[]}
    for(const [policy,order,fold] of [['A','',''],['B','DMY','earlier'],['C','MDY','later']]){
      const clock={field:'eventTime',time:'',zone:order?'UTC':'',order,fold,unit:'',shift:0}
      const instants=sampleGroups(65536).flatMap(start=>Array.from({length:16},(_,i)=>{
        const row=start+i
        return {row,ns:interpret(parse(text(row),analysis.profile),clock).ns?.toString()}
      }))
      for(const {row,ns} of instants)assert.equal(ns,expected(name,policy,row)?.toString())
      for(const bounded of [false,true]){
        const from='2025-01-01T00:00:00',to='2025-01-01T00:00:01'
        const check=compileQuery({rules:[],any:false,ignoreCase:false,from:bounded?from:'',to:bounded?to:'',split:bounded?'':to}).forSource({analysis,clock})
        for(let row=0;row<128;row++){
          const ns=expected(name,policy,row)
          const ms=ns===undefined?undefined:Number(ns/1000000n)
          const value=check(text(row),row)
          if(bounded&&(ms===undefined||ms<1735689600000||ms>=1735689601000))assert.equal(value,undefined)
          else{
            assert.ok(value)
            assert.equal(value.time,ms)
          }
        }
      }
    }
  }
})
