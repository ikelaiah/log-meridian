import {roles,type Analysis} from '../src/parser.js'
import {queries,readQuery} from '../src/library.js'
import {showLibrary} from './libraries.js'
import {operators} from '../src/protocol.js'
import type {Query,Rule} from '../src/query.js'
import type {Update} from '../src/query-worker.js'
import type {Point} from '../src/metrics.js'
import {sourceClock} from './timeline.js'
import {drawReport,exportData,utc} from './report.js'
import {$,button,input,fmt,size} from './view.js'

declare const QUERY_CODE:string
type Source={id:number,file:File,selected:number,rows:number,done:boolean,error?:string,analysis?:Analysis}
const dialog=$<HTMLDialogElement>('analysis')
const select=(id:string)=>$<HTMLSelectElement>(id)
const saved=new Map<string,Query>()
const library=select('savedQuery')
let worker:Worker|undefined
let sources:Source[]=[]
let activate:((p:Point)=>void)|undefined
const status=(text:string)=>{$('analysisStatus').textContent=text}
const name=(id:number)=>sources.find(s=>s.id===id)!.file.name
const empty=():Query=>({rules:[],any:false,ignoreCase:false,from:'',to:'',split:''})

function busy(running:boolean){
  button('cancelQuery').hidden=$('queryProgress').hidden=!running
  button('runQuery').disabled=running
}
const prefix='log-meridian-time-v1-'
let scratch:string|undefined
function discard(name:string){
  return new Promise<void>((resolve,reject)=>{
    const request=indexedDB.deleteDatabase(name)
    request.onsuccess=()=>resolve()
    request.onerror=()=>reject(request.error)
    request.onblocked=()=>reject(Error('Index in use. Removal is pending until it closes.'))
  })
}
function storageError(error:unknown){
  $('storageStatus').textContent='Temporary storage · '+String(error)
}
function releaseIndex(){
  if(scratch)void discard(scratch).catch(storageError)
  scratch=undefined
  button('clearScratch').disabled=false
}
button('clearScratch').onclick=async()=>{
  try{
    const existing=await indexedDB.databases()
    const names=existing.flatMap(({name})=>name&&name!==scratch&&name.startsWith(prefix)&&
      /^(?:[a-f0-9]{32}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.test(name.slice(prefix.length))?[name]:[])
    await Promise.all(names.map(discard))
    $('storageStatus').textContent='Cleared '+names.length+' temporary indexes.'
  }catch(error){storageError(error)}
}
function describeOrder(){
  const time=select('order').value==='utc'
  $('diskLabel').hidden=!time
  if(!time)input('disk').checked=false
  const rows=sources.filter(s=>!select('querySource').value||s.id===Number(select('querySource').value))
    .reduce((n,s)=>n+s.rows,0)
  $('orderHint').textContent=!time?'':input('disk').checked?
    'Up to '+size(rows*32)+' plus browser overhead for timestamps and record positions. Removed on close. Clear temporary indexes after a crash.':
    'Original UTC across all matching rows, unplaced last. Above 262,144 matches allow disk storage or results revert to file order.'
}
for(const id of ['querySource','order','disk'])$(id).onchange=describeOrder
window.addEventListener('pagehide',()=>{if(worker)invalidate()})
let revision=0
function invalidate(){
  revision++
  worker?.terminate()
  worker=undefined
  releaseIndex()
  $('pageForm').onsubmit=null
  busy(false)
  $('output').hidden=true
  for(const id of ['results','report','firstHit','analysisStatus'])$(id).replaceChildren()
  for(const id of ['exportReport','nextPage','backPage'])button(id).onclick=null
}
function addRule(rule:Rule={field:'',op:'contains',value:''}){
  const row=document.createElement('div')
  const field=document.createElement('input')
  field.placeholder='All text or field'
  field.ariaLabel='Field name or role'
  field.setAttribute('list','fieldNames')
  field.maxLength=260
  field.value=rule.field
  const op=document.createElement('select')
  op.ariaLabel='Filter operator'
  for(const o of operators)op.add(new Option(o,o))
  op.value=rule.op
  const value=document.createElement('input')
  value.ariaLabel='Filter value'
  value.value=rule.value
  function layout(){
    value.disabled=op.value==='exists'||op.value==='missing'
    value.placeholder=value.disabled?'No value required':op.value==='regex'?'RE2 pattern':'Value'
    value.maxLength=op.value==='regex'?256:1024
  }
  layout()
  op.onchange=layout
  const remove=document.createElement('button')
  remove.textContent='×'
  remove.type='button'
  remove.ariaLabel='Remove filter'
  remove.onclick=()=>{row.remove();invalidate();button('addRule').disabled=false}
  row.append(field,op,value,remove)
  $('rules').append(row)
  button('addRule').disabled=$('rules').childElementCount>=8
  return field
}
function form():Query{
  const rules=Array.from($('rules').children).map(row=>{
    const [field,value]=row.querySelectorAll('input')
    return {field:field.value,op:row.querySelector('select')!.value as Rule['op'],value:value.disabled?'':value.value}
  }).filter(r=>r.field||r.value||r.op!=='contains')
  return {rules,any:!!select('mode').selectedIndex,ignoreCase:input('foldCase').checked,
    from:input('fromUTC').value,to:input('toUTC').value,split:input('splitUTC').value}
}
function fill(q:Query){
  invalidate()
  $('rules').replaceChildren()
  if(q.rules.length)q.rules.forEach(addRule)
  else addRule()
  select('mode').selectedIndex=Number(q.any)
  input('foldCase').checked=q.ignoreCase
  input('fromUTC').value=q.from
  input('toUTC').value=q.to
  input('splitUTC').value=q.split
  $<HTMLDetailsElement>('interval').open=!!(q.from||q.to||q.split)
}
function download(data:unknown,filename:string){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  link.download=filename
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}
button('downloadFilters').onclick=()=>download({version:1,query:form()},'log-meridian-query.json')
button('loadFilters').onclick=()=>input('queryFile').click()
input('queryFile').onchange=async()=>{
  const file=input('queryFile').files?.[0]
  input('queryFile').value=''
  if(!file)return
  const token=++revision
  try{
    if(file.size>65536)throw Error('Query file exceeds 64 KiB.')
    const {version,query:q}=JSON.parse(await file.text())
    if(token!==revision)return
    if(version!==1)throw Error('Unsupported query version. Expected version 1.')
    fill(readQuery(q))
    input('queryName').value=''
    savedList()
    status('Query loaded. Review filters and source before running.')
  }catch(error){if(token===revision)status(String(error))}
}
function savedList(current=''){
  library.replaceChildren(new Option('Saved queries',''))
  for(const key of saved.keys())library.add(new Option(key,key))
  library.value=current
  button('forgetQuery').disabled=!current
}
library.onchange=()=>{
  input('queryName').value=library.value
  button('forgetQuery').disabled=!library.value
  fill(saved.get(library.value)??empty())
}
button('manageQueries').onclick=()=>showLibrary(queries)
button('queryLibrary').onclick=()=>showLibrary(queries,{
  name:input('queryName').value,current:form,
  load(key,q){
    savedList()
    input('queryName').value=key
    fill(q)
    status('Query loaded. Review filters and source before running.')
  }
})
button('saveQuery').onclick=()=>{
  const key=input('queryName').value.trim()
  if(!key)return status('Name the query before saving.')
  if(!saved.has(key)&&saved.size>=50)return status('Forget a saved query first. Limit 50.')
  saved.set(key,form())
  savedList(key)
  status('Filters saved in this tab. Source selection is separate.')
}
button('forgetQuery').onclick=()=>{
  saved.delete(library.value)
  savedList()
  input('queryName').value=''
  fill(empty())
}
button('addRule').onclick=()=>{invalidate();addRule().focus()}
function useLiteral(){
  const value=input('query').value
  if(value.length>1024)return status('Shorten the search text to 1,024 characters before using it as a filter.')
  const query=form()
  if(!query.rules.some(r=>!r.field&&r.op==='contains'&&r.value===value)){
    if(query.rules.length>=8)return status('Remove a filter before adding the search text. Limit 8.')
    query.rules.push({field:'',op:'contains',value})
    fill(query)
  }
  button('useLiteral').hidden=true
  status('Search text added. Review the filters and source before running.')
}
button('useLiteral').onclick=useLiteral
button('resetQuery').onclick=()=>{input('queryName').value='';savedList();fill(empty())}
$('filters').oninput=e=>{if(e.target!==input('queryName'))invalidate()}
button('cancelQuery').onclick=()=>{invalidate();status('Cancelled. No partial report retained.')}

function tab(report:boolean){
  $('matchList').hidden=report
  $('report').hidden=!report
  button('showMatches').ariaPressed=String(!report)
  button('showReport').ariaPressed=String(report)
}
button('showMatches').onclick=()=>tab(false)
button('showReport').onclick=()=>tab(true)

function hitLink(hit:Point & {preview:string,time?:number,subMs?:number}){
  const el=document.createElement('button')
  const stamp=hit.time===undefined?'Unplaced':utc(hit.time).replace('Z',hit.subMs?String(hit.subMs).padStart(6,'0')+'Z':'Z')
  el.textContent=name(hit.id)+' · '+fmt(hit.row+1)+' · '+stamp
  const preview=document.createElement('small')
  preview.textContent=hit.preview
  el.append(preview)
  el.onclick=()=>activate?.(hit)
  return el
}
function showPage(hits:Extract<Update,{kind:'page'}>['hits'],start:number,total:number){
  busy(false)
  $('results').replaceChildren(...hits.map(hitLink))
  $('range').textContent=total?fmt(start+1)+'–'+fmt(start+hits.length)+' of '+fmt(total):'No matching records'
  input('resultNumber').value=total?String(start+1):''
  input('resultNumber').max=String(total)
  button('goResult').disabled=input('resultNumber').disabled=!total
  button('backPage').disabled=!start
  button('nextPage').disabled=start+hits.length>=total
  function load(position:number){
    busy(true)
    button('backPage').disabled=button('nextPage').disabled=button('goResult').disabled=true
    $('range').textContent='Reading matches…'
    worker?.postMessage({start:position})
  }
  $('pageForm').onsubmit=e=>{e.preventDefault();if(!button('goResult').disabled)load(input('resultNumber').valueAsNumber-1)}
  button('backPage').onclick=()=>load(Math.max(0,start-40))
  button('nextPage').onclick=()=>load(start+hits.length)
}
$('filters').onsubmit=e=>{
  e.preventDefault()
  invalidate()
  const query=form()
  const chosen=sources.filter(s=>!select('querySource').value||s.id===Number(select('querySource').value))
  if(!chosen.length)return status('Open a source first.')
  if(chosen.some(s=>s.error))return status('A source has a read error. Choose a readable file.')
  if(chosen.some(s=>!s.done||!s.analysis))return status('Finish indexing the selected files first. Resume indexing if paused.')
  const jobs=chosen.map(s=>({id:s.id,file:s.file,analysis:s.analysis!,clock:sourceClock(s)}))
  const bar=$<HTMLProgressElement>('queryProgress')
  bar.max=Math.max(1,chosen.reduce((n,s)=>n+s.file.size,0))
  bar.value=0
  busy(true)
  status('Scanning logical records…')
  const url=URL.createObjectURL(new Blob([QUERY_CODE],{type:'text/javascript'}))
  try{worker=new Worker(url)}
  catch(error){invalidate();status(String(error));return}
  finally{URL.revokeObjectURL(url)}
  const active=worker
  const chronological=select('order').value==='utc'
  if(chronological&&input('disk').checked){
    scratch=prefix+Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
    button('clearScratch').disabled=true
  }
  let total=0
  active.onerror=()=>{if(worker===active){invalidate();status('The analysis worker failed. Try a simpler query.')}}
  active.onmessage=({data:m}:MessageEvent<Update>)=>{
    if(worker!==active)return
    if(m.kind==='error'){invalidate();status(m.message);return}
    if(m.kind==='progress'){
      bar.value=m.bytes
      status(fmt(m.count)+' matched · '+Math.floor(100*bar.position)+'% checked')
      if(m.first)$('firstHit').replaceChildren(chronological?'First match in file order':'',hitLink(m.first))
      return
    }
    if(m.kind==='page'){showPage(m.hits,m.start,total);return}
    total=m.report.total.count
    if(!m.diskBytes)releaseIndex()
    const order=m.ordered?'UTC order · unplaced last'+(m.diskBytes?' · '+size(m.diskBytes)+' temporary index':' · in memory'):m.warning||'File order'
    status(fmt(total)+' matched · '+fmt(m.skipped)+' oversized or framing-damaged records skipped · headers excluded · '+order)
    $('firstHit').replaceChildren()
    $('output').hidden=false
    tab(!query.rules.length&&!chronological)
    showPage(m.hits,0,total)
    drawReport(m.report,p=>activate?.(p),name)
    button('exportReport').onclick=()=>{
      const data=exportData(m.report,query,chosen.map(s=>({id:s.id,name:s.file.name})),m.skipped,input('redact').checked)
      download(data,'log-meridian-report.json')
    }
  }
  active.postMessage({sources:jobs,query,chronological,scratch})
}
export function closeAnalysis(clear=false){
  dialog.close()
  invalidate()
  sources=[]
  activate=undefined
  select('querySource').replaceChildren()
  $('fieldNames').replaceChildren()
  if(clear){fill(empty());input('queryName').value='';savedList()}
}
dialog.onclose=()=>{if(!dialog.open)closeAnalysis()}
export function openAnalysis<T extends Source>(items:T[],current:T|undefined,jump:(s:T,row:number)=>void,ordered=false){
  sources=items
  activate=p=>{
    const source=items.find(s=>s.id===p.id)
    dialog.close()
    if(source)jump(source,p.row)
  }
  input('redact').checked=true
  select('querySource').replaceChildren(new Option('All sources',''),...items.map(s=>new Option(s.file.name,String(s.id))))
  if(!ordered&&select('scope').selectedIndex&&current)select('querySource').value=String(current.id)
  select('order').value=ordered?'utc':'file'
  input('disk').checked=false
  if(ordered){fill(empty());input('queryName').value='';savedList()}
  describeOrder()
  const fields=new Set(items.flatMap(s=>s.analysis?.fields.map(f=>f.name)??[]))
  $('fieldNames').replaceChildren(...[...roles.filter(r=>r!=='Ignore').map(r=>'@'+r),...fields].map(f=>new Option(f,f)))
  if(!$('rules').childElementCount)fill(empty())
  savedList(library.value)
  $<HTMLDetailsElement>('queryTools').open=false
  button('useLiteral').hidden=ordered||!input('query').value
  status('Run with no filters to analyze all records. Closing cancels work and releases results.')
  // A failed literal search can seed a fresh query, but never replace a draft.
  if(!ordered&&!$('searchHelp').hidden&&!form().rules.length&&!input('queryName').value)useLiteral()
  dialog.showModal()
  $('analysisBody').scrollTop=0
}
