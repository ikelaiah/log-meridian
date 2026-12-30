import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {fixture,fixedRow} from '../benchmarks/adversarial-fixture.mjs'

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
