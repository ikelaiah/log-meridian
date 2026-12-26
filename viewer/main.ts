import type {Request,Response} from '../src/protocol.js'
import {lineLimit,type Line,type Location} from '../src/pages.js'
import {$,input,button,fmt,size,icon,decorate,formatText,compactRecord} from './view.js'
import {bookmarkLimit,noteLimit} from '../src/workspace.js'
import {collectIndexes} from './indexes.js'
import {setupWorkspaces,resetWorkspace} from './workspaces.js'
import {newSource,prepare,type Source} from './restore.js'
import {formats,type Profile} from '../src/parser.js'
import {grouped} from '../src/framing.js'
import {edit,inspect,dismiss} from './profiles.js'

import {openTimeline,closeTimeline,receiveTimes,resetTime,setSourceClock,sourceClock} from './timeline.js'
import {candidate,interpret,recordClock} from '../src/time.js'
import {showPayment,type Investigation} from './payment.js'
import {sampleSources,type SampleSource} from '../src/payment.js'
import {setupReports,receiveEvidence,closeReport} from './reports.js'
import {openAnalysis,closeAnalysis} from './analysis.js'
declare const WORKER_CODE:string
const logical=(s?:Source)=>!!s?.analysis&&grouped(s.analysis.profile)
const unit=(s?:Source)=>logical(s)?'Record':'Line'
let seekToken=0
let seekOffset=0
let reveal:{id:number,row:number}|undefined
const sources:Source[]=[]
const narrow=matchMedia('(max-width:900px)')
const compact=matchMedia('(max-width:660px)')
const grid=$('grid'),rail=input('rail'),query=input('query')
let lineHeight=parseFloat(getComputedStyle(grid).lineHeight)
let walkthrough:Investigation|undefined
let worker:Worker|undefined, current:Source|undefined
let serial=0, pageToken=0, searchKey=0, navToken=0
let demo=false, paused=false, running=false, needle='',hits=0,ordinal=0,scopeSize=0
let page:Line[]=[], pending=-1
let matchLocation:(Location & {id:number})|undefined
function notice(message=''){
  $('notice').textContent=message
  $('notice').hidden=!message
}
function createWorker(){
  const url=URL.createObjectURL(new Blob([WORKER_CODE],{type:'text/javascript'}))
  try{return new Worker(url)}finally{URL.revokeObjectURL(url)}
}
function install(active:Worker){
  worker=active
  active.onmessage=({data}:MessageEvent<Response>)=>{if(worker===active)receive(data)}
  active.onerror=()=>{
    if(worker===active){clear();notice('Worker unavailable. Use a browser that permits local Web Workers.')}
  }
}
function post(message:Request){
  if(!worker){
    try{install(createWorker())}
    catch(error){
      clear()
      notice('Cannot start a local Web Worker. '+String(error))
      return
    }
  }
  worker!.postMessage(message)
}
function receive(m:Response){
  if('key' in m && m.key!==undefined && m.key!==searchKey) return
  switch(m.op){
    case 'evidence':return receiveEvidence(m)
    case 'scanProgress':
    case 'timeline':return receiveTimes(m)
    case 'analysis':{
      const s=sources.find(s=>s.id===m.id)
      if(!s)return
      s.analysis=m.analysis
      if(s===current)parserLabel()
      bookmarks()
      break
    }
    case 'seek':{
      const s=sources.find(s=>s.id===m.id)
      if(!s||m.token!==seekToken)return
      s.anchors.set(seekOffset,m.row)
      s.marks.add(m.row)
      activate(s,m.row)
      break
    }
    case 'progress': {
      const s=sources.find(s=>s.id===m.id)
      if(!s) return
      const old=s.rows
      Object.assign(s,{rows:m.rows,bytes:m.bytes,done:m.done,recoveries:m.recoveries})
      status()
      if(reveal?.id===s.id&&reveal.row<s.rows){
        activate(s,reveal.row)
        reveal=undefined
      }else if(s===current&&old<=s.selected&&s.selected<s.rows)move(s.selected)
      else if(s===current && (old<visible()+1||!page.length)) render()
      break
    }
    case 'page':
      if(current?.id!==m.id||m.token!==pageToken) return
      page=m.lines
      for(const line of page)if(current.marks.has(line.number)&&![...current.anchors.values()].includes(line.number))current.anchors.set(line.offset,line.number)
      pending=-1
      render()
      break
    case 'search':
      hits=m.hits
      running=!m.done
      hitStatus(m.total)
      if(hits&&!ordinal) match(1)
      break
    case 'found': {
      const s=sources.find(s=>s.id===m.id)
      if(s&&m.token===navToken){
        matchLocation={id:s.id,...m.location}
        if(s.rows>m.location.line)activate(s,m.location.line)
        else reveal={id:s.id,row:m.location.line}
      }
      break
    }
    case 'error': {
      const s=sources.find(s=>s.id===m.id)
      if(s){s.error=m.message;s.done=true;pending=-1}
      if(m.key!==undefined) reset()
      status()
      notice(m.message)
    }
  }
}
function status(){
  const all=sources.reduce((n,s)=>n+s.file.size,0)
  const bytes=sources.reduce((n,s)=>n+s.bytes,0)
  const busy=sources.some(s=>!s.done)
  for(const s of sources){
    const detail=$('meta'+s.id)
    detail.textContent=size(s.file.size)+'  ·  '+(s.error?'Read error':s.done?fmt(s.rows)+' '+unit(s).toLowerCase()+'s':Math.floor(s.bytes/Math.max(1,s.file.size)*100)+'% indexed')
  }
  $('status').textContent=!sources.length?'No files open':sources.some(s=>s.error)?'Source read error':
    busy?(paused?'Paused':'Indexing')+' · '+size(bytes)+' of '+size(all):'Indexed · '+size(all)
  const bar=$<HTMLProgressElement>('progress')
  bar.hidden=!busy
  bar.max=all||1
  bar.value=bytes
  button('pause').hidden=!busy
  button('pause').disabled=running
  button('pause').textContent=paused?'Resume':'Pause'
  $('linecount').textContent=current?fmt(current.rows)+' '+unit(current).toLowerCase()+'s'+(current.done?'':' indexed')+(current.recoveries?' · '+current.recoveries+' recoveries':''):''
  $('foot').textContent=demo?'Example workspace':sources.length+(sources.length===1?' source':' sources')+' · Session only'
  rail.max=String(Math.max(0,(current?.rows??0)-visible()))
  rail.value=String(current?.top??0)
  button('jump').disabled=!current?.rows
}
function list(){
  $('sources').replaceChildren()
  $('count').textContent=String(sources.length)
  button('clear').disabled=!sources.length
  button('demo').hidden=!!sources.length
  for(const s of sources){
    const item=document.createElement('div')
    item.className='source'+(current===s?' active':'')
    const select=document.createElement('button')
    const name=document.createElement('span')
    name.textContent=s.file.name
    const meta=document.createElement('small')
    meta.id='meta'+s.id
    name.append(meta)
    select.title=s.file.name
    select.setAttribute('aria-pressed',String(current===s))
    select.append(icon(/\.jsonl?$/i.test(s.file.name)?'json':/\.[ct]sv$/i.test(s.file.name)?'table':'file'),name)
    select.onclick=()=>{if(s!==current&&$<HTMLSelectElement>('scope').selectedIndex)reset();activate(s);grid.focus()}
    const close=document.createElement('button')
    close.append(icon('x'))
    close.ariaLabel=close.title='Close '+s.file.name
    close.onclick=()=>remove(s)
    item.append(select,close)
    $('sources').append(item)
  }
  status()
  bookmarks()
}
function bookmarks(){
  const box=$('bookmarks')
  box.replaceChildren()
  for(const s of sources) for(const row of s.marks){
    const b=document.createElement('button')
    b.className='saved'
    const label=document.createElement('span')
    label.textContent=unit(s)+' '+fmt(row+1)
    const name=document.createElement('small')
    name.textContent=s.file.name
    label.append(name)
    const notes=markedOffsets(s,row).map(offset=>s.notes.get(offset)).filter(Boolean)
    if(notes.length){
      const summary=document.createElement('small')
      summary.className='annotation'
      summary.textContent=notes.join(' · ')
      label.append(summary)
    }
    b.append(icon('mark'),label)
    b.onclick=()=>{activate(s,row);grid.focus()}
    box.append(b)
  }
  for(const s of sources)for(const [offset,row] of s.anchors){
    if(row>=0)continue
    const b=document.createElement('button')
    b.className='saved'
    b.textContent=s.file.name+' · Byte '+fmt(offset)+(s.notes.has(offset)?' · Note':'')
    b.onclick=()=>{
      if(!s.done)return notice('Finish indexing before relocating this bookmark.')
      seekOffset=offset
      post({op:'seek',id:s.id,offset,token:++seekToken})
      grid.focus()
    }
    box.append(b)
  }
  $('marks').textContent=String(box.childElementCount)
  if(!box.childElementCount){
    const hint=document.createElement('p')
    hint.textContent='Select a row and press B to bookmark or N to add a note.'
    box.append(hint)
  }
}
function parserLabel(){
  const p=current?.analysis?.profile
  const label=p?.format==='delimited'?(p.delimiter===','?'CSV':p.delimiter==='\t'?'TSV':'Delimited'):p?formats[p.format]:'…'
  button('parser').disabled=!p
  button('parser').replaceChildren('Parser')
  const suffix=document.createElement('span')
  suffix.textContent='· '+label
  button('parser').append(suffix)
  button('parser').title='Parser settings · '+(p?.name??label)
  $('unit').textContent=unit(current)
  button('jump').lastChild!.textContent='Go to '+unit(current).toLowerCase()
  grid.ariaLabel='Source '+unit(current).toLowerCase()+'s'
}
button('parser').onclick=()=>{
  const s=current
  if(!s?.analysis)return
  const old=s.analysis.profile
  void edit(s.file,s.analysis,page.find(line=>line.number===s.selected),p=>applyProfile(s,old,p))
}
function applyProfile(s:Source,old:Profile,p:Profile){
  if(!sources.includes(s))return
  // Changing the parser can change the row numbers used by the walkthrough.
  walkthrough=undefined
  $('example').hidden=true
  resetTime(s)
  reset()
  notice()
  if(p.format===old.format&&p.delimiter===old.delimiter&&p.header===old.header&&p.prefix===old.prefix){
    s.analysis!.profile=p
    post({op:'configure',id:s.id,profile:p})
    render()
    return
  }
  post({op:'remove',id:s.id})
  if(grouped(old)||grouped(p)){
    for(const offset of s.anchors.keys())s.anchors.set(offset,-1)
    s.marks.clear()
  }
  Object.assign(s,{id:++serial,rows:0,bytes:0,selected:0,top:0,done:false,analysis:undefined,error:undefined,recoveries:0})
  current=undefined
  if(paused)pause()
  activate(s)
  post({op:'add',files:[{file:s.file,id:s.id,profile:p}]})
}
function activate(s?:Source,row?:number){
  if(current!==s){
    pageToken++
    pending=-1
    page=[]
    current=s
  }
  if(narrow.matches) $('workspace').classList.add('hide')
  $('filename').textContent=s?.file.name??'No source selected'
  parserLabel()
  $('example').hidden=!walkthrough
  $('empty').hidden=!!s
  grid.hidden=rail.hidden=!s
  list()
  if(row!==undefined) move(row,true)
  else if(s&&s.selected>=s.top+visible())move(s.selected)
  else render()
}
function clear(){
  closeReport()
  resetWorkspace()
  $<HTMLDialogElement>('payment').close()
  closeAnalysis(true)
  closeTimeline()
  dismiss()
  worker?.terminate()
  worker=undefined
  current=undefined
  page=[]
  pageToken++
  pending=-1
  sources.length=0
  walkthrough=undefined
  if(demo)input('corrections').checked=true
  demo=paused=false
  input('files').value=''
  reset(true)
  notice()
  activate()
}
function remove(s:Source){
  if(sources.length===1) return clear()
  reset(true)
  post({op:'remove',id:s.id})
  sources.splice(sources.indexOf(s),1)
  walkthrough=undefined
  activate(current===s?sources[0]:current)
}
function openFiles(files:File[],example?:SampleSource[]){
  if(!files.length) return
  closeAnalysis(true)
  closeTimeline()
  if(files.length+(demo?0:sources.length)>32) return notice('Open at most 32 sources.')
  if(demo) clear()
  reset(true)
  notice()
  demo=!!example
  const added=files.map(file=>newSource(file,++serial))
  sources.push(...added)
  if(example){
    input('corrections').checked=false
    walkthrough={corrected:false,applyClocks:false}
    $('sample').classList.remove('collapsed')
    for(const [i,s] of added.entries())setSourceClock(s,example[i].clock)
    // Bookmark the checkout failure and the ledger timeout after the five sync rows.
    for(const s of [added[0],added[2]]){
      s.selected=6
      s.marks.add(s.selected)
    }
    $('exampleLabel').textContent='Try investigation'
  }
  activate(added[0])
  if(paused) pause()
  post({op:'add',files:added.map(({id,file},i)=>({id,file,profile:example?.[i].profile}))})
}
function pause(){
  if(running) return
  paused=!paused
  post({op:'pause',paused})
  status()
}
function visible(){return Math.max(1,Math.min(60,Math.floor(grid.clientHeight/lineHeight)))}
function move(row:number,center=false){
  const s=current
  if(!s?.rows) return
  s.selected=Math.max(0,Math.min(s.rows-1,row))
  const n=visible()
  if(center) s.top=s.selected-Math.floor(n/2)
  else if(s.selected<s.top) s.top=s.selected
  else if(s.selected>=s.top+n) s.top=s.selected-n+1
  render()
}
function scrollToRow(top:number){
  const s=current
  if(!s) return
  s.top=Math.max(0,Math.min(s.rows-visible(),top))
  s.selected=Math.max(s.top,Math.min(s.selected,s.top+visible()-1))
  render()
}
function showRecordTime(s?:Source,line?:Line){
  const label=$('recordTime')
  label.hidden=true
  label.replaceChildren()
  if(!s?.analysis||!line?.parsed||line.warning)return
  const clock=sourceClock(s)
  if(!walkthrough&&!clock.shift)return
  const settings={...clock,field:clock.field||candidate(s.analysis)}
  const time=interpret(line.parsed,recordClock(line.parsed,settings,s.analysis))
  if(!time.utc)return
  const addTime=(basis:string,utc:string)=>{
    const stamp=document.createElement('time')
    stamp.dateTime=utc
    stamp.textContent=basis+' UTC '+utc
    label.append(stamp)
  }
  if(input('corrections').checked&&time.adjusted)addTime('Corrected',time.adjusted)
  addTime('Recorded',time.utc)
  label.hidden=false
}
function render(){
  const s=current
  const n=visible()
  if(s) s.top=Math.max(0,Math.min(s.top,s.rows-n))
  const first=s?.top??0
  const end=Math.min(s?.rows??0,first+n+1)
  rail.max=String(Math.max(0,(s?.rows??0)-n))
  rail.value=String(first)
  rail.disabled=Number(rail.max)===0
  const missing=s && end>first && (!page.length||first<page[0].number||end>page[page.length-1].number+1)
  if(missing&&!s.error){
    const start=Math.max(0,first-10)
    if(pending!==start){
      pending=start
      post({op:'page',id:s.id,first:start,token:++pageToken})
    }
  }else if(pending>=0){
    pending=-1
    pageToken++
  }
  grid.replaceChildren()
  grid.removeAttribute('aria-activedescendant')
  let selected:Line|undefined
  if(s) for(const line of page){
    if(line.number<first||line.number>=end) continue
    const row=document.createElement('div')
    const active=line.number===s.selected
    row.className='row'+(active?' selected':'')
    row.id='line'+line.number
    row.setAttribute('role','option')
    row.setAttribute('aria-selected',String(active))
    row.setAttribute('aria-posinset',String(line.number+1))
    row.setAttribute('aria-setsize',String(s.rows))
    const num=document.createElement('span')
    num.className='ln'
    num.textContent=String(line.number+1)
    if(s.marks.has(line.number)){
      const flag=document.createElement('b')
      flag.textContent='◆'
      flag.ariaLabel='Bookmarked'
      num.prepend(flag)
    }
    const text=document.createElement('span')
    text.className='text'
    if(compact.matches)compactRecord(text,line,s.analysis?.profile,needle)
    else formatText(text,line.text.slice(0,1024).replace(/\r?\n/g,' ↵ '),needle)
    if(line.warning||line.parsed?.warning){
      row.title=line.warning||line.parsed?.warning||''
      row.classList.add(row.title.startsWith('Column header')?'columns':'diagnostic')
    }
    row.append(num,text)
    row.onclick=()=>{move(line.number);grid.focus()}
    grid.append(row)
    if(active){selected=line;grid.setAttribute('aria-activedescendant',row.id)}
  }
  const range=selected?.physical!==undefined?'Lines '+fmt(selected.physical+1)+'–'+fmt(selected.last!+1):'Line '+fmt((selected?.number??0)+1)
  $('position').textContent=selected?range+'  ·  Byte '+fmt(selected.offset)+(selected.clipped?' · 16 KiB preview':''):''
  inspect(selected,s?.analysis)
  showRecordTime(s,selected)
  button('bookmark').setAttribute('aria-pressed',String(!!s?.marks.has(s.selected)))
  button('annotate').disabled=button('bookmark').disabled=button('copy').disabled=!selected
  const noted=s&&selected&&s.marks.has(s.selected)&&markedOffsets(s,s.selected).some(key=>s.notes.has(key))
  button('annotate').classList.toggle('hasNote',!!noted)
  button('annotate').title=button('annotate').ariaLabel=noted?'Edit note':'Add note'
  button('annotate').querySelector('span')!.textContent=noted?'Edit note':'Note'
  $('detail').textContent=selected?selected.text:!s?'':s.error??(s.done&&!s.rows?'Empty file':paused?'Indexing paused':'Reading lines…')
  if(selected && matchLocation && matchLocation.id===s?.id && matchLocation.line===selected.number){
    const delta=matchLocation.offset-selected.offset
    const encoder=new TextEncoder()
    const beyond=selected.clipped && delta+encoder.encode(needle).length>lineLimit
    if(beyond) $('position').textContent='Line '+fmt(selected.number+1)+' · Match excerpt at byte '+fmt(matchLocation.offset)
    const text=beyond?matchLocation.excerpt:selected.text
    const at=beyond?0:new TextDecoder('utf8',{ignoreBOM:true}).decode(encoder.encode(text).subarray(0,delta)).length
    if(text.startsWith(needle,at)){
      const mark=document.createElement('mark')
      mark.textContent=needle
      $('detail').replaceChildren(text.slice(0,at),mark,text.slice(at+needle.length))
      mark.scrollIntoView({block:'nearest'})
    }
  }
}
function markedOffsets(s:Source,row:number){
  return Array.from(s.anchors).filter(([,n])=>row===n).map(([offset])=>offset)
}
function hasRoom(){
  if(sources.reduce((total,s)=>total+Math.max(s.marks.size,s.anchors.size),0)<bookmarkLimit)return true
  notice('Session limit of '+bookmarkLimit+' bookmarks reached.')
  return false
}
function toggle(){
  const s=current
  if(!s?.rows||button('bookmark').disabled)return
  if(s.marks.has(s.selected)){
    const offsets=markedOffsets(s,s.selected)
    if(offsets.some(key=>s.notes.has(key))&&!confirm('Remove this bookmark and all its notes?'))return
    s.marks.delete(s.selected)
    for(const offset of offsets){
      s.anchors.delete(offset)
      s.notes.delete(offset)
    }
  }else{
    if(!hasRoom())return
    s.marks.add(s.selected)
    s.anchors.set(page.find(line=>line.number===s.selected)!.offset,s.selected)
  }
  bookmarks()
  render()
}

function annotate(){
  const s=current,line=page.find(item=>item.number===s?.selected)
  if(!s||!line||button('annotate').disabled)return
  const offsets=markedOffsets(s,line.number)
  if(!offsets.length){
    if(!s.marks.has(line.number)&&!hasRoom())return
    offsets.push(line.offset)
  }
  const dialog=$<HTMLDialogElement>('noteDialog')
  const text=$<HTMLTextAreaElement>('noteText')
  const anchor=$<HTMLSelectElement>('noteAnchor')
  text.maxLength=noteLimit
  $('noteLocation').textContent=s.file.name+' · '+unit(s)+' '+fmt(line.number+1)
  anchor.replaceChildren(...offsets.map(o=>new Option('Byte '+fmt(o),String(o))))
  anchor.hidden=offsets.length<2
  const change=()=>{
    text.value=s.notes.get(Number(anchor.value))??''
    button('deleteNote').hidden=!text.value
    button('saveNote').disabled=true
  }
  const apply=(note:string)=>{
    const key=Number(anchor.value)
    if(note){
      s.marks.add(line.number)
      s.anchors.set(key,line.number)
      s.notes.set(key,note)
    }else s.notes.delete(key)
    dialog.close()
    bookmarks()
    render()
  }
  anchor.onchange=change
  text.oninput=()=>{button('saveNote').disabled=!text.value.trim()}
  button('deleteNote').onclick=()=>apply('')
  $('noteForm').onsubmit=e=>{e.preventDefault();if(text.value.trim())apply(text.value.trim())}
  dialog.onclose=()=>{
    text.value=$('noteLocation').textContent=''
    anchor.replaceChildren()
    anchor.onchange=text.oninput=button('deleteNote').onclick=$('noteForm').onsubmit=null
  }
  change()
  dialog.showModal()
  text.focus()
}

function reset(clearQuery=false){
  reveal=undefined
  seekToken++
  matchLocation=undefined
  if(worker) post({op:'search',key:++searchKey,query:'',ids:[]})
  needle=''
  if(clearQuery) query.value=''
  running=false
  hits=ordinal=0
  hitStatus()
  render()
}
function hitStatus(bytes=0){
  const help=$('searchHelp')
  help.hidden=!needle||running||!!hits
  $('searchAdvice').textContent=$<HTMLSelectElement>('scope').selectedIndex&&sources.length>1?
    'Check capitalization or switch to All sources.':'Check capitalization or try a filter.'
  $('hits').textContent=needle?(hits?fmt(ordinal||1)+' / '+fmt(hits):running?'Searching':'No matches')+
    (running?' · '+Math.floor(100*bytes/Math.max(scopeSize,1))+'%':''):''
  button('prev').disabled=button('next').disabled=!hits
  button('stop').hidden=!running
  button('reset').hidden=!query.value
  button('pause').disabled=running
}
function match(n:number){
  if(!hits) return
  ordinal=(n-1+hits)%hits+1
  if(!running) hitStatus()
  post({op:'find',ordinal,key:searchKey,token:++navToken})
}
function search(){
  if(!query.value||!current) return
  notice()
  if(paused) pause()
  const chosen=$<HTMLSelectElement>('scope').selectedIndex?[current]:sources
  scopeSize=chosen.reduce((n,s)=>n+s.file.size,0)
  needle=query.value
  hits=ordinal=0
  running=true
  hitStatus()
  render()
  post({op:'search',query:needle,key:++searchKey,ids:chosen.map(s=>s.id)})
}
function jump(){
  if(!current?.rows)return
  $('jumpbox').querySelector('h3')!.textContent='Go to '+unit(current).toLowerCase()
  $('bounds').textContent=unit(current)+' number · 1 to '+fmt(current.rows)
  input('number').max=String(current.rows)
  input('number').value=String(current.selected+1)
  $<HTMLDialogElement>('jumpbox').showModal()
  input('number').select()
}

decorate()
setupReports(()=>({sources,current}),post)
setupWorkspaces(()=>({sources,active:sources.indexOf(current!),demo}),(items,signal,progress,fast)=>{
  if(!worker)throw Error('Open the original logs before saving indexes.')
  return collectIndexes(worker,items,signal,progress,fast)
},async(w,files,signal,progress,indexes)=>{
  const items=files.map(file=>newSource(file,++serial))
  const staged=createWorker()
  const reused=await prepare(staged,w,items,signal,progress,indexes)
  if(signal.aborted){staged.terminate();signal.throwIfAborted()}
  clear()
  install(staged)
  sources.push(...items)
  items.forEach((s,i)=>setSourceClock(s,w.sources[i].clock))
  input('corrections').checked=w.corrections
  activate(items[w.active])
  const outcome=indexes?'Reused '+reused+' of '+items.length+' indexes'+(items.some(s=>s.sampled)?' · Fast checks only':''):'Rebuilt indexes'
  $('foot').textContent=outcome+' · '+w.name
  if(indexes)notice(outcome+(reused<items.length?' · Rebuilt missing or incompatible indexes.':''))
})
function showExample(){
  if(sources.length)return
  const example=sampleSources()
  openFiles(example.map(s=>s.file),example)
}
button('demo').onclick=button('try').onclick=showExample
button('collapseSample').onclick=()=>{
  $('sample').classList.add('collapsed')
  button('expandSample').focus()
}
button('expandSample').onclick=()=>{
  $('sample').classList.remove('collapsed')
  button('example').focus()
}
button('example').onclick=()=>{
  const state=walkthrough
  if(!state)return
  const shifts=sources.map(s=>input('corrections').checked?sourceClock(s).shift:0)
  void showPayment(state,shifts,(lesson,id,row)=>{
    if(state!==walkthrough)return
    // Keep completed results unless their scope no longer covers the destination.
    if(running||($<HTMLSelectElement>('scope').selectedIndex&&current!==sources[id]))reset()
    navToken++
    reveal=undefined
    // Reviewing a record alone must not overwrite manual Timeline adjustments.
    if(state.applyClocks){
      for(const [i,s] of sources.entries())setSourceClock(s,lesson[i].clock)
      input('corrections').checked=state.corrected
      state.applyClocks=false
    }
    $('exampleLabel').textContent='Review investigation'
    activate(sources[id],row)
    grid.focus()
  })
}
button('open').onclick=()=>input('files').click()
input('files').onchange=()=>{
  openFiles(Array.from(input('files').files??[]))
  input('files').value=''
}
document.ondragover=e=>{e.preventDefault();document.body.classList.add('drag')}
document.ondragleave=()=>document.body.classList.remove('drag')
document.ondrop=e=>{
  e.preventDefault()
  document.body.classList.remove('drag')
  if(!document.querySelector('dialog[open]'))openFiles(Array.from(e.dataTransfer?.files??[]))
}
function analyzeAll(ordered=false){
  openAnalysis(sources,current,(s,row)=>{activate(s,row);grid.focus()},ordered)
}
button('advanced').onclick=()=>analyzeAll()
button('searchFilters').onclick=()=>analyzeAll()
button('allTimes').onclick=()=>{closeTimeline();analyzeAll(true)}
button('timeline').onclick=()=>openTimeline(sources,current,post,(s,row)=>{activate(s,row);grid.focus()})
$('chronology').addEventListener('close',()=>showRecordTime(current,page.find(line=>line.number===current?.selected)))
button('sidebar').onclick=()=>$('workspace').classList.toggle('hide')
narrow.onchange=()=>$('workspace').classList.toggle('hide',narrow.matches)
button('theme').onclick=()=>{
  const dark=document.documentElement.classList.toggle('dark')
  button('theme').replaceChildren(icon(dark?'sun':'moon'))
  button('theme').ariaLabel=button('theme').title='Switch to '+(dark?'light':'dark')+' theme'
}
button('help').onclick=()=>$<HTMLDialogElement>('guide').showModal()
const localFile=location.protocol==='file:'
$('demoLabel').hidden=localFile
$('delivery').textContent=localFile?
  'Local file · This copy runs without a web server. Use a verified copy in a dedicated browser profile for sensitive logs.':
  'Hosted viewer · '+location.host+' serves this code and receives your page request. Use fictional data here and a verified offline copy for sensitive logs.'
$('reviewLinks').hidden=localFile
for(const el of document.querySelectorAll<HTMLButtonElement>('[data-close]')) el.onclick=()=>el.closest('dialog')?.close()
button('clear').onclick=clear
button('pause').onclick=pause
button('bookmark').onclick=toggle
button('annotate').onclick=annotate
button('copy').onclick=async()=>{
  try{
    await navigator.clipboard.writeText($('detail').textContent??'')
    notice()
    button('copy').lastChild!.textContent='Copied'
    setTimeout(()=>button('copy').lastChild!.textContent='Copy',1300)
  }catch{notice('Clipboard unavailable. Select the line detail and copy it manually.')}
}
button('jump').onclick=jump
$('goto').onsubmit=e=>{
  e.preventDefault()
  $<HTMLDialogElement>('jumpbox').close()
  move(input('number').valueAsNumber-1,true)
  grid.focus()
}
$('search').onsubmit=e=>{e.preventDefault();search()}
button('prev').onclick=()=>match(ordinal-1)
button('next').onclick=()=>match(ordinal+1)
button('stop').onclick=()=>{reset();$('hits').textContent='Cancelled'}
button('reset').onclick=()=>{reset(true);query.focus()}
query.oninput=()=>{
  if(needle)reset()
  else hitStatus()
}
$('scope').onchange=()=>reset()
rail.oninput=()=>scrollToRow(rail.valueAsNumber)
grid.onwheel=e=>{
  e.preventDefault()
  if(e.deltaY)scrollToRow((current?.top??0)+Math.sign(e.deltaY)*Math.max(1,Math.round(Math.abs(e.deltaY)/30)))
}
let touchY=0
grid.ontouchstart=e=>{touchY=e.touches[0].clientY}
grid.ontouchmove=e=>{
  const delta=Math.trunc((touchY-e.touches[0].clientY)/lineHeight)
  if(delta){scrollToRow((current?.top??0)+delta);touchY-=delta*lineHeight}
}
grid.onkeydown=e=>{
  if(!current) return
  const step=visible()
  const map:Record<string,number>={ArrowUp:-1,ArrowDown:1,PageUp:-step,PageDown:step,Home:-current.rows,End:current.rows}
  if(Object.hasOwn(map,e.key)){e.preventDefault();move(current.selected+map[e.key])}
}
document.onkeydown=e=>{
  if(document.querySelector('dialog[open], #handling:popover-open'))return
  const key=e.key.toLowerCase()
  if(e.ctrlKey||e.metaKey){
    if(!['o','g','f','s'].includes(key))return
    e.preventDefault()
    if(key==='f'&&e.shiftKey)button('advanced').click()
    else if(key==='f')query.select()
    if(key==='g')jump()
    if(key==='o')input('files').click()
    if(key==='s')button('workspaces').click()
  }else if(key==='f3'){
    e.preventDefault()
    match(ordinal+(e.shiftKey?-1:1))
  }else if(key==='escape'&&running)button('stop').click()
  else if(key==='r'&&!e.repeat&&!(e.target instanceof HTMLInputElement))button('openReport').click()
  else if(key==='n'&&!e.repeat&&!(e.target instanceof HTMLInputElement))annotate()
  else if(key==='b'&&!e.repeat&&!(e.target instanceof HTMLInputElement)) toggle()
}
// A smaller viewport can put the selection outside the rendered page.
new ResizeObserver(()=>{
  lineHeight=parseFloat(getComputedStyle(grid).lineHeight)
  $('rowLabel').textContent=compact.matches?'Summary':'Source text'
  if(current?.rows)move(current.selected)
  else render()
}).observe(grid)
showExample()
