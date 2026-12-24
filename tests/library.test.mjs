import test from 'node:test'
import assert from 'node:assert/strict'
import {queries,profiles,encodeLibrary,parseLibrary,libraryBytes} from '../dist/library.js'
import {profile} from '../dist/parser.js'

const query={rules:[{field:'level',op:'equals',value:'ERROR'}],any:false,ignoreCase:true,
  from:'2024-02-29T00:00',to:'',split:''}
const parser={...profile('mixed'),mappings:{severity:'Severity'}}
test('library v1 round trips queries and profiles without treating names as keys on objects',()=>{
  for(const [spec,data] of [[queries,new Map([['__proto__',query]])],[profiles,new Map([[parser.name,parser]])]]){
    const json=encodeLibrary(spec,data)
    assert.deepEqual(parseLibrary(spec,json),data)
    assert.throws(()=>parseLibrary(spec===queries?profiles:queries,json),/Expected/)
  }
})
test('reject incompatible libraries, invalid entries and oversized imports as a whole',()=>{
  const entries=[{name:'errors',value:query}]
  const read=(changes={})=>parseLibrary(queries,JSON.stringify({version:1,kind:'queries',entries,...changes}))
  for(const value of [null,{...query,rules:[null]},{...query,rules:Array(9).fill(query.rules[0])},
    {...query,from:'2024-02-30T00:00'},{...query,source:'private.log'},{...query,any:0},
    {...query,rules:[{field:'',op:'regex',value:'x'.repeat(257)}]}])
    assert.throws(()=>read({entries:[...entries,{name:'bad',value}]}))
  assert.throws(()=>read({version:2}),/version/)
  assert.throws(()=>read({entries:[...entries,...entries]}),/Duplicate/)
  assert.throws(()=>read({entries:Array(51)}),/limit/)
  assert.throws(()=>read({entries:[{name:' ',value:query}]}),/name/)
  assert.throws(()=>parseLibrary(queries,'['),/JSON/)
  assert.throws(()=>parseLibrary(queries,'€'.repeat(libraryBytes/2)),/4 MiB/)
  assert.throws(()=>encodeLibrary(profiles,new Map([['other',parser]])),/name/)
  assert.throws(()=>encodeLibrary(profiles,new Map([[parser.name,{...parser,version:2}]])),/version/)
  assert.throws(()=>encodeLibrary(profiles,new Map([[parser.name,{...parser,mappings:{constructor:'Ignore'}}]])),/mapping/)
})
