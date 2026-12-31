import assert from 'node:assert/strict'
import {a,b,c,tx,primary,controls,bridgeKey} from './adversarial-fixture.mjs'
export function verify(name,N,result){
  if(!primary.includes(name))return verifySecondary(name,N,result)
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

function verifySecondary(name,N,{stats:s,evidence:e,number,offset,samples}){
  const cap=name==='hot-cap',frequent=name.startsWith('hot')&&name!=='hot100'
  const request=bridgeKey(name,N/4096)
  const passes=name==='hot100'?3:2
  assert.equal(s.passes,passes)
  assert.equal(s.completed,cap?1:passes)
  assert.equal(s.limited,cap)
  assert.equal(s.depthLimited,false)
  assert.equal(s.frequent,Number(frequent))
  assert.equal(s.conflicts,0)
  assert.deepEqual(s.coverage,[0,1,2].map(id=>({id,passes:cap?1:passes,raw:false,skipped:0,stopped:cap&&id===0})))
  assert.deepEqual(samples.map(x=>x.pass),Array.from({length:passes+1},(_,i)=>i))
  assert.deepEqual(e.slice(0,2).map(x=>[x.id,x.row,x.kind]),[[1,0,'Selected'],[2,1,'Verified ID']])
  assert.deepEqual(e[1].parent,[1,0])
  assert.equal(e[1].to.value,tx)
  const rows=[]
  if(controls.includes(name))rows.push(N-4)
  if(name==='hot100'||name==='hot101'){
    const last=name==='hot100'?98:99
    for(let i=0;i<=last;i++)rows.push(8+Math.floor(i*(N-32)/last))
    if(name==='hot100')rows.push(N-1)
  }
  if(name==='hot-block'){
    rows.push(8)
    for(let block=0;block<Math.ceil((N-256)/16384);block++)rows.push(256+16384*block)
    for(let i=9;rows.length<101;i++)rows.push(i)
    rows.sort((x,y)=>x-y)
  }
  if(cap||name==='hot-exact')for(let i=0;i<9998;i++)rows.push(i)
  assert.deepEqual(e.slice(2).map(x=>x.row),rows)
  for(const event of e.slice(2)){
    const sentinel=event.row===N-1
    assert.equal(event.id,0)
    assert.equal(event.kind,'Inferred')
    assert.deepEqual(event.parent,sentinel?[0,8]:[2,1])
    assert.equal(event.to.role,sentinel?'Correlation ID':'Request ID')
    assert.equal(event.to.value,sentinel?b:request)
    assert.equal(event.to.manual,name==='json-map')
    if(name==='json-map')assert.equal(event.to.field,'context.requestId')
    assert.equal(event.reason,cap?'Partial scan · expansion stopped':frequent?'Frequent ID · expansion stopped':
      sentinel?'Via 3 ID matches':'Via 2 ID matches')
  }
  assert.equal(number,rows.at(-1))
  assert.equal(offset,rows.length?rows.at(-1)*256:undefined)
}
