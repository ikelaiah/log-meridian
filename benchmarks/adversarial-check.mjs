import assert from 'node:assert/strict'
import {a,b,c,tx} from './adversarial-fixture.mjs'
export function verify(name,N,result){
  const {stats:s,evidence:e,samples}=result
  assert.equal(s.passes,4)
  assert.equal(s.completed,4)
  assert.equal(s.conflicts,1)
  assert.equal(s.frequent,0)
  assert.equal(s.limited,false)
  assert.equal(s.depthLimited,false)
  assert.deepEqual(s.coverage,[0,1,2].map(id=>({id,passes:4,raw:false,skipped:0,stopped:false})))
  assert.deepEqual(samples.map(x=>x.pass),[0,1,2,3,4])
  assert.deepEqual(e.map(x=>[x.id,x.row]),[[1,0],[2,1],[0,N-27],[0,N-19],[0,N-3]])
  assert.equal(e[0].kind,'Selected')
  for(let i=1;i<5;i++){
    const {kind,to,parent,reason}=e[i]
    assert.deepEqual(parent,[e[i-1].id,e[i-1].row])
    assert.equal(kind,i===1?'Verified ID':'Inferred')
    if(i>1)assert.equal(reason,'Via '+i+' ID matches')
    assert.equal(to.value,[null,tx,a,b,c][i])
    assert.equal(to.role,[null,'Transaction ID','Request ID','Correlation ID','Request ID'][i])
    if(i===2||i===4){
      assert.equal(to.field,name==='mapped4'?'wireRef':'requestId')
      assert.equal(to.manual,name==='mapped4')
    }
    if(name==='mapped4'&&i>1)assert.ok(!e[i].keys.some(k=>k.field==='requestId'))
  }
  assert.equal(result.number,N-3)
  assert.equal(result.offset,(N-3)*256)
}
