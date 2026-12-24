import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import test from 'node:test'
import {address} from '../dist/correlation.js'
import {formats,profile,roles,validate} from '../dist/parser.js'
import {paymentCase} from '../dist/payment.js'

const read=name=>readFile(new URL('../'+name,import.meta.url),'utf8')
test('the missing payment uses independent anchors and excludes the successful transaction',async()=>{
  const {trace,shifts,comparisons,links}=await paymentCase()
  assert.deepEqual(shifts,[0,4800,-12400])
  for(const c of comparisons){
    assert.deepEqual(c.anchors.map(a=>a.key.value),['SYNC-1','SYNC-2','SYNC-3','SYNC-4','SYNC-5'])
    assert.equal(c.trend.ppm,0)
  }
  const adjusted=e=>Number(e.ns/1000000n)+shifts[e.id]-Date.UTC(2025,0,1)
  const ordered=[...trace].sort((a,b)=>adjusted(a)-adjusted(b))
  assert.deepEqual(ordered.map(adjusted),[0,80,150,5150,5250,5310])
  assert.deepEqual(ordered.map(e=>links.get(address(e)).kind),
    ['Selected','Verified ID','Inferred','Inferred','Verified ID','Verified ID'])
  assert.match(ordered[3].preview,/Waited: 5000 ms\n    Action: transaction rolled back/)
  assert.equal(ordered[3].raw,'1735689617550')
  assert.equal(ordered[1].raw,'31/12/2024 23:59:55.280')
  assert.equal(links.get(address(ordered[3])).to.value,'AC-991')
  assert.ok(trace.every(e=>!e.preview.includes('TX-88493')&&!e.preview.includes('AC-992')))
})

test('published v1 schema, example and parser agree on the profile vocabulary',async()=>{
  const schema=JSON.parse(await read('docs/parser-profile-v1.schema.json'))
  const p=schema.properties
  assert.deepEqual(schema.required,Object.keys(profile()))
  assert.equal(schema.additionalProperties,false)
  assert.equal(p.version.const,profile().version)
  assert.deepEqual(p.format.enum,Object.keys(formats))
  assert.deepEqual(p.mappings.additionalProperties.enum,roles)
  const gateway=JSON.parse(await read('docs/gateway.meridian.json'))
  assert.deepEqual(validate(gateway),gateway)
  for(const name of p.format.enum){
    const sample=profile(name)
    if(name==='prefix')sample.prefix='START '
    assert.deepEqual(validate(JSON.parse(JSON.stringify(sample))),sample)
  }
  const delimiter=new RegExp(p.delimiter.pattern)
  for(let i=0;i<256;i++){
    const d=String.fromCharCode(i)
    const check=()=>validate({...gateway,delimiter:d})
    if(delimiter.test(d))assert.doesNotThrow(check)
    else assert.throws(check)
  }
  for(const key of p.mappings.propertyNames.not.enum){
    assert.throws(()=>validate({...gateway,mappings:{[key]:'Message'}}))
  }
  for(const changes of [{version:2},{name:'\0'},{name:' '},{extra:true},{format:'prefix',prefix:''},
    {prefix:'東'.repeat(65)},{delimiter:'"'},{mappings:{payload:'Run script'}},
    {mappings:Object.fromEntries(Array.from({length:129},(_,i)=>['k'+i,'Message']))}]){
    assert.throws(()=>validate({...gateway,...changes}))
  }
})

test('offline build contains notices, version and no external document resources',async()=>{
  const html=await read('Log-Meridian.html')
  const pkg=JSON.parse(await read('package.json'))
  assert.ok(html.includes('Log Meridian · v'+pkg.version))
  assert.ok(html.includes('<title>Log Meridian · v'+pkg.version+'</title>'))
  assert.ok(html.includes('Log Meridian · v'+pkg.version+' · Local processing'))
  assert.ok(html.includes('/blob/v'+pkg.version+'/SECURITY.md'))
  assert.doesNotMatch(html,/\{\{version\}\}|Demo preview|Hosted preview/)
  assert.ok(html.includes(await read('LICENSE')))
  for(const dep of ['@js-temporal/polyfill','jsbi','re2js','xmlchars']){
    assert.ok(html.includes(await read('node_modules/'+dep+'/LICENSE')))
  }
  assert.ok(html.includes(await read('LICENSE-saxes')))
  assert.match(html,/default-src 'none'/)
  assert.doesNotMatch(html,/<(?:script|iframe|link|img)\b[^>]*\s(?:src|href)=["']https?:/i)
})
