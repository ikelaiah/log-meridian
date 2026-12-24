import {matchFiles,parseWorkspace,sampleFile,sampleBookmarks,workspaceLimit,type Workspace} from '../src/workspace.js'
import type {CachedIndex} from '../src/index-cache.js'
import {sourceClock} from './timeline.js'
import type {Source} from './restore.js'
import * as storage from './storage.js'
import {$,button,input,size,fmt} from './view.js'

const dialog=$<HTMLDialogElement>('sessions')
type State={sources:Source[],active:number,demo:boolean}
type Collect=(sources:Source[],signal:AbortSignal,progress:(s:string)=>void,fast:boolean)=>Promise<CachedIndex[]>
type Restore=(w:Workspace,files:File[],signal:AbortSignal,progress:(s:string)=>void,indexes?:CachedIndex[])=>Promise<void>
let cache:CachedIndex[]|undefined
let currentName=''
let review:Workspace|undefined
let linked:(File|undefined)[]=[]
let single=0
let operation:AbortController|undefined

function quantity(n:number,label:string){
  return fmt(n)+' '+label+(n===1?'':'s')
}
function message(text:string,error=false){
  $('sessionStatus').textContent=text
  $('sessionStatus').classList.toggle('danger',error)
}
function resetReview(){
  review=undefined
  cache=undefined
  $('reuseOptions').hidden=true
  input('reuseIndexes').checked=false
  linked=[]
  $('reviewSources').replaceChildren()
  $('reviewWorkspace').hidden=true
  $('reviewName').textContent=$('reviewMeta').textContent=''
}
function resetShelf(){
  $('localShelf').hidden=true
  $('localList').replaceChildren()
}
function pane(save:boolean){
  resetReview()
  resetShelf()
  $('savePane').hidden=!save
  $('restorePane').hidden=save
  button('saveTab').ariaPressed=String(save)
  button('restoreTab').ariaPressed=String(!save)
  message('')
}

async function run(task:(signal:AbortSignal)=>Promise<void>,cancelable=true){
  if(operation)return
  const controller=operation=new AbortController()
  const body=dialog.querySelector<HTMLElement>('.sessionBody')!
  const close=dialog.querySelector<HTMLButtonElement>('[data-close]')!
  const previous=document.activeElement
  close.disabled=!cancelable
  body.inert=true
  button('cancelSession').hidden=!cancelable
  if(cancelable)button('cancelSession').focus()
  try{await task(controller.signal)}
  catch(error){
    if(dialog.open)message(controller.signal.aborted?'Cancelled. Current session unchanged.':
      error instanceof Error?error.message:'Workspace action failed.',!controller.signal.aborted)
  }finally{
    close.disabled=false
    body.inert=false
    if(dialog.open&&previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})
    operation=undefined
    button('cancelSession').hidden=true
  }
}

async function snapshot(state:State,signal:AbortSignal){
  const name=input('workspaceName').value.trim()
  if(!name)throw Error('Enter a workspace name.')
  const w:Workspace={version:1,name,savedAt:Date.now(),active:state.active,
    corrections:input('corrections').checked,sources:[]}
  for(const s of state.sources){
    if(!s.analysis||!s.done||s.error)throw Error('Finish indexing all readable logs before saving.')
    const bookmarks=Array.from(s.anchors,([offset,row])=>({offset,row,
      note:input('keepNotes').checked?s.notes.get(offset)??'':''}))
    message('Checking source '+(w.sources.length+1)+' of '+state.sources.length+'…')
    w.sources.push({name:input('keepNames').checked?s.file.name:'',size:s.file.size,
      sample:await sampleFile(s.file,signal),evidence:await sampleBookmarks(s.file,bookmarks,signal),
      rows:s.rows,selected:s.selected,top:s.top,profile:s.analysis.profile,clock:sourceClock(s),bookmarks})
  }
  const json=JSON.stringify(w)
  parseWorkspace(json)
  return {name,json}
}
function download(json:string){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([json],{type:'application/json'}))
  link.download='investigation.meridian-workspace.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
function item(parent:HTMLElement,title:string,detail:string,linked=false){
  const row=document.createElement('div')
  row.className='sessionItem'
  const label=document.createElement('span')
  label.textContent=title
  const sub=document.createElement('small')
  sub.textContent=detail
  if(linked)sub.className='linked'
  label.append(sub)
  row.append(label)
  parent.append(row)
  return row
}
function action(row:HTMLElement,label:string,run:()=>void){
  const b=document.createElement('button')
  b.textContent=label
  b.onclick=run
  row.append(b)
  return b
}
function showLinks(w:Workspace){
  const box=$('reviewSources')
  box.replaceChildren()
  w.sources.forEach((s,i)=>{
    const file=linked[i]
    const label=s.name||'Source '+(i+1)
    const row=item(box,label,size(s.size)+' · '+s.profile.name+' · '+quantity(s.rows,'record')+
      (s.clock.shift?' · '+s.clock.shift+' ms':'')+(file?' · Linked to '+file.name:''),!!file)
    action(row,file?'Change':'Link',()=>{single=i;input('singleLog').click()}).ariaLabel='Link '+label
  })
  const count=linked.filter(Boolean).length
  $('linkedCount').textContent=count+' / '+w.sources.length+' linked'
  button('restoreWorkspace').disabled=count!==w.sources.length
}
function cacheSize(indexes:CachedIndex[]){
  return indexes.reduce((sum,item)=>sum+item.data.size+new Blob([item.meta,item.checksum]).size,0)
}
function preview(json:unknown,indexes?:unknown){
  if(typeof json!=='string')throw Error('Saved workspace unavailable or damaged.')
  const w=parseWorkspace(json)
  if(Array.isArray(indexes)&&indexes.length===w.sources.length&&indexes.every(entry=>
    entry?.data instanceof Blob&&typeof entry.meta==='string'&&typeof entry.checksum==='string')){
    cache=indexes
    const bytes=cacheSize(cache)
    const sampled=cache.some(entry=>entry.sampled)
    $('cacheInfo').textContent=size(bytes)+' stored · '+(sampled?
      'Fast checks only. Reuse only for immutable originals. Changes outside samples with unchanged modification times can give incorrect results.':
      'Full content verification. Incompatible indexes rebuild automatically.')
    $('reuseOptions').hidden=false
    input('reuseIndexes').checked=!sampled
  }
  const marks=w.sources.flatMap(s=>s.bookmarks)
  const count=marks.filter(m=>m.note).length
  resetShelf()
  review=w
  linked=[]
  $('reviewWorkspace').hidden=false
  $('reviewName').textContent=w.name
  $('reviewMeta').textContent=new Date(w.savedAt).toLocaleString()+' · '+quantity(marks.length,'bookmark')+' · '+quantity(count,'note')
  $('restoreNotesLabel').hidden=!count
  input('restoreNotes').checked=!!count
  showLinks(w)
  message(indexes&&!cache?'Saved indexes unavailable. Restore will rebuild them.':'Review the sources and choose their logs.')
}

async function browse(signal:AbortSignal){
  resetReview()
  resetShelf()
  const {saves:keys,hasIndexes}=await storage.list()
  signal.throwIfAborted()
  $('localShelf').hidden=false
  button('clearWorkspaces').hidden=!keys.length
  if(!keys.length)$('localList').textContent='No browser saves at this location.'
  button('clearIndexes').hidden=!hasIndexes
  for(const {name:key,indexed} of keys){
    const row=item($('localList'),key,indexed?'Saved with indexes':'Saved in this browser')
    action(row,'Review',()=>void run(async signal=>{
      resetReview()
      const {json,indexes}=await storage.read(key)
      signal.throwIfAborted()
      preview(json,indexes)
    }))
    if(indexed)action(row,'Clear indexes',()=>forget(key))
    action(row,'Delete',()=>{
      if(confirm('Delete the browser save “'+key+'”?'))void run(async signal=>{
        await storage.remove(key)
        await browse(signal)
        message('Browser save deleted.')
      },false)
    }).className='danger'
  }
}
function forget(key?:string){
  const title=key===undefined?'all workspace indexes':'indexes for “'+key+'”'
  if(confirm('Clear '+title+'? Your workspace snapshots and open logs will remain.'))void run(async signal=>{
    await storage.forgetIndexes(key)
    await browse(signal)
    message('Saved indexes cleared. Workspace snapshots kept.')
  },false)
}
export function resetWorkspace(){
  currentName=''
  input('keepNames').checked=false
  input('keepNotes').checked=true
}
export function setupWorkspaces(state:()=>State,collect:Collect,restore:Restore){
  function show(){
    const {sources,demo}=state()
    const canSave=!!sources.length&&!demo&&sources.every(s=>s.done&&s.analysis&&!s.error)
    const count=sources.reduce((n,s)=>n+s.anchors.size,0)
    $('saveSummary').textContent=canSave?quantity(sources.length,'source')+' · '+quantity(count,'bookmark')+' · Changes are saved only on request.':
      !sources.length||demo?'Open your own logs to save an investigation.':'Finish indexing all sources and close unreadable files before saving.'
    input('workspaceName').value=currentName
    input('keepIndexes').checked=input('sampleIndexes').checked=false
    $('sampleOption').hidden=$('sampleRisk').hidden=true
    button('downloadWorkspace').disabled=button('storeWorkspace').disabled=!canSave
    pane(canSave)
    dialog.showModal()
    if(canSave)input('workspaceName').focus()
    else button('importWorkspace').focus()
  }
  input('keepIndexes').onchange=()=>{
    input('sampleIndexes').checked=false
    $('sampleOption').hidden=$('sampleRisk').hidden=!input('keepIndexes').checked
  }
  button('workspaces').onclick=show
  button('saveTab').onclick=()=>pane(true)
  button('restoreTab').onclick=()=>pane(false)
  button('cancelSession').onclick=()=>operation?.abort()
  dialog.oncancel=e=>{
    if(operation){e.preventDefault();if(!button('cancelSession').hidden)operation.abort()}
  }
  dialog.onclose=()=>{
    operation?.abort()
    input('workspaceName').value=''
    resetReview()
    resetShelf()
    message('')
  }
  for(const local of [false,true]){
    button(local?'storeWorkspace':'downloadWorkspace').onclick=()=>void run(async signal=>{
      const session=state()
      const {name,json}=await snapshot(session,signal)
      let indexes:CachedIndex[]|undefined
      if(local){
        const existing=(await storage.list()).saves.find(item=>item.name===name)
        signal.throwIfAborted()
        const include=input('keepIndexes').checked
        const warning=existing?.indexed&&!include?' Its saved indexes will be removed.':''
        if(existing&&!confirm('Replace the browser save “'+name+'”?'+warning))return message('Existing save unchanged.')
        if(include){
          const fast=input('sampleIndexes').checked
          if(!fast&&session.sources.some(s=>s.sampled))throw Error('Restore without reuse to rebuild fast indexes before switching to full verification.')
          indexes=await collect(session.sources.slice(),signal,message,fast)
        }
        signal.throwIfAborted()
        // Once the transaction starts, let the atomic write finish.
        button('cancelSession').hidden=true
        dialog.querySelector<HTMLButtonElement>('[data-close]')!.disabled=true
        message('Writing browser save…')
        await storage.save(name,json,!!existing,indexes)
      }else download(json)
      currentName=name
      const bytes=indexes&&cacheSize(indexes)
      message((local?'Saved in this browser':'Download requested')+' · '+size(new Blob([json]).size)+' JSON'+
        (bytes?' · '+size(bytes)+(indexes?.some(i=>i.sampled)?' fast indexes':' verified indexes'):''))
    })
  }
  button('importWorkspace').onclick=()=>input('workspaceFile').click()
  input('workspaceFile').onchange=()=>{
    const file=input('workspaceFile').files?.[0]
    input('workspaceFile').value=''
    if(!file)return
    resetReview()
    void run(async signal=>{
      if(file.size>workspaceLimit)throw Error('Workspace exceeds 8 MiB.')
      const json=await file.text()
      signal.throwIfAborted()
      preview(json)
    })
  }
  button('browseWorkspaces').onclick=()=>{message('');void run(browse)}
  button('clearIndexes').onclick=()=>forget()
  button('clearWorkspaces').onclick=()=>{
    if(confirm('Delete all workspace saves and their indexes here? Downloaded files and open logs are unaffected.'))void run(async signal=>{
      await storage.erase()
      await browse(signal)
      message('All browser saves here deleted.')
    },false)
  }
  button('relink').onclick=()=>input('linkedFiles').click()
  for(const id of ['linkedFiles','singleLog'])input(id).onchange=()=>{
    const files=Array.from(input(id).files??[])
    input(id).value=''
    const w=review
    if(!w||!files.length)return
    void run(async signal=>{
      message('Checking file samples and bookmarks…')
      if(id==='linkedFiles'){
        linked=[]
        showLinks(w)
        linked=await matchFiles(w.sources,files,signal)
      }else{
        linked[single]=undefined
        showLinks(w)
        const [file]=await matchFiles([w.sources[single]],files,signal)
        linked[single]=file
      }
      showLinks(w)
      message(button('restoreWorkspace').disabled?'Link the remaining logs.':'Samples match. Ready to restore.')
    })
  }
  button('restoreWorkspace').onclick=()=>{
    const w=review
    if(!w||button('restoreWorkspace').disabled)return
    void run(async signal=>{
      const data=structuredClone(w)
      const notes=input('restoreNotes').checked
      if(!notes)for(const s of data.sources)for(const b of s.bookmarks)b.note=''
      message('Preparing source indexes…')
      await restore(data,linked.filter((file):file is File=>!!file),signal,message,
        input('reuseIndexes').checked?cache:undefined)
      currentName=w.name
      input('keepNames').checked=w.sources.some(s=>s.name!=='')
      input('keepNotes').checked=notes
      dialog.close()
    })
  }
}
