import test from 'node:test'
import assert from 'node:assert/strict'
import {profile} from '../dist/parser.js'
import {matchFiles,parseWorkspace,sampleBookmarks,sampleFile,workspaceLimit} from '../dist/workspace.js'

const signal=new AbortController().signal
const data=new File(['example\nsecond\n'],'service.log')
async function source(file=data,bookmarks=[]){
  return {name:'',size:file.size,sample:await sampleFile(file,signal),
    evidence:await sampleBookmarks(file,bookmarks,signal),bookmarks,rows:2,top:0,selected:1,
    profile:{...profile('text'),mappings:{id:'Request ID'}},
    clock:{field:'ts',time:'',order:'DMY',unit:'',shift:-2000,zone:'UTC',fold:'earlier'}}
}
const base={version:1,name:'Review',active:0,savedAt:Date.now(),corrections:true,
  sources:[await source(data,[{row:1,offset:8,note:'line 1\nline 2'}])]}
const parse=w=>parseWorkspace(JSON.stringify(w))

test('snapshot round trips mappings, clocks, byte anchors, annotations and selections',()=>{
  assert.deepEqual(parse(base),base)
  const w=structuredClone(base)
  w.sources[0].bookmarks[0].row=-1
  assert.deepEqual(parse(w),w)
})
test('snapshot rejects malformed data, unsupported versions and unbounded metadata',()=>{
  assert.throws(()=>parseWorkspace('{'),/JSON/)
  assert.throws(()=>parseWorkspace('é'.repeat(workspaceLimit/2+1)),/8 MiB/)
  for(const change of [{version:2},{path:'log'},{name:''},{name:'x'.repeat(81)},
    {savedAt:-1},{corrections:1},{active:1},{sources:Array(33).fill(base.sources[0])},{sources:[]}]){
    assert.throws(()=>parse({...base,...change}))
  }
  const s=base.sources[0], b=s.bookmarks[0]
  for(const change of [{size:-1},{sample:'file'},{evidence:''},{name:'../source'},{top:2},
    {rows:1},{selected:0.1},{profile:{...s.profile,format:'constructor'}},
    {clock:{...s.clock,zone:'Bad/Zone'}},{clock:{...s.clock,shift:1.5}},{clock:{...s.clock,order:'YMD'}},
    {bookmarks:[b,b]},...[-1,s.size].map(offset=>({bookmarks:[{...b,offset}]})),
    {bookmarks:[{...b,note:'n'.repeat(2001)}]},{bookmarks:[{...b,row:2}]}]){
    assert.throws(()=>parse({...base,sources:[{...s,...change}]}))
  }
})
test('bookmark limit applies across sources',()=>{
  const full={...base.sources[0],size:500,bookmarks:Array.from({length:500},(_,offset)=>({offset,row:0,note:''}))}
  assert.equal(parse({...base,sources:[full]}).sources[0].bookmarks.length,500)
  assert.throws(()=>parse({...base,sources:[full,...base.sources]}),/bookmarks/)
})
test('link by content across renames and reordering, refuse ambiguous or incomplete batches',async()=>{
  const first=await source(), other=new File(['example\nSECOND\n'],'two.log')
  const second=await source(other), copy=new File([data],'copy.log')
  assert.deepEqual(await matchFiles([first,second],[other,copy],signal),[copy,other])
  await assert.rejects(matchFiles([first],[other],signal),/sample/)
  await assert.rejects(matchFiles([first],[],signal),/one log/)
  await assert.rejects(matchFiles([first],[new File([],'empty')],signal),/size/)
  await assert.rejects(matchFiles([first,first],[data,copy],signal),/Ambiguous/)
  const matched=await matchFiles([{...first,name:copy.name},first],[data,copy],signal)
  assert.equal(matched[0],copy)
  assert.equal(matched[1],data)
})
test('bounded samples check first, middle, last and bookmarked bytes independently',async()=>{
  const file=new File([new Uint8Array(200000)],'test')
  const mark=await source(file,[{row:0,offset:60000,note:''}])
  const changed=offset=>new File([file.slice(0,offset),'x',file.slice(offset+1)],'test')
  for(const offset of [0,100000,199999]){
    await assert.rejects(matchFiles([mark],[changed(offset)],signal),/sample/)
  }
  assert.equal(await sampleFile(changed(60000),signal),mark.sample)
  await assert.rejects(matchFiles([mark],[changed(60000)],signal),/Bookmarked content/)
  await assert.rejects(matchFiles([mark],[file],AbortSignal.abort()),{name:'AbortError'})
})
