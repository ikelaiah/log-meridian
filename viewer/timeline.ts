import {candidate,validateClock,type Clock} from '../src/time.js'
import type {Request,Response,TimelineEvent as Event} from '../src/protocol.js'
import type {Analysis} from '../src/parser.js'
import {$,input,button,fmt} from './view.js'
import {closeComparison,openComparison} from './comparison.js'
import {setupSeed,setTrace,tracing,traceEvents,evidence,selectedKey,scanState,traceSeed,describeTrace} from './trace.js'

type Source={id:number,file:File,selected:number,analysis?:Analysis,rows:number,done:boolean,error?:string}
type Lane={source:Source,start:number,count:number,rows:number,clock:Clock}
const dialog=$<HTMLDialogElement>('chronology'),settings=$<HTMLDialogElement>('clock')
const select=(id:string)=>$<HTMLSelectElement>(id)
const filter=select('filterSource')
const clocks=new WeakMap<Source,Clock>()
const defaults=():Clock=>({field:'',time:'',order:'',unit:'',fold:'',shift:0,zone:''})
export function sourceClock(s:Source){return clocks.get(s)??defaults()}
const pageSize=40
let token=0,offset=0,limit=0,unavailable=0,missing=false,scanning=false,full=false
let selection:{id:number,row:number}|undefined
let lanes:Lane[]=[],events:Event[]=[],ordered:Event[]=[],unplaced:Event[]=[]
let send:(m:Request)=>void,jump:(s:Source,row:number)=>void

function action(label:string,run:()=>void){
  const el=document.createElement('button')
  el.textContent=label
  el.onclick=run
  return el
}
function caption(parent:HTMLElement,text:string){
  const el=document.createElement('small')
  el.textContent=text
  parent.append(el)
}
function configure(lane:Lane){
  const {source:s}=lane,a=s.analysis!
  const perRecord=a.profile.format==='mixed'&&!Object.values(a.profile.mappings).includes('Timestamp')
  $('clockTitle').textContent=s.file.name
  const names=new Set([...a.fields.map(f=>f.name),...Object.keys(a.profile.mappings),lane.clock.field,lane.clock.time])
  for(const id of ['dateField','timeField']){
    const list=select(id)
    list.replaceChildren(new Option(id==='dateField'?'Auto · '+(candidate(a)||(perRecord?'per record':'choose field')):'None',''))
    for(const name of names)if(name&&a.profile.mappings[name]!=='Ignore')list.add(new Option(name,name))
  }
  function show(c:Clock){
    select('dateField').value=c.field
    select('timeField').value=c.time
    select('dateOrder').value=c.order
    select('epoch').value=c.unit
    select('fold').value=c.fold
    input('shift').value=String(c.shift)
    input('zone').value=c.zone
    $('clockError').textContent=''
    const field=select('dateField')
    const explain=()=>{
      const name=field.value||candidate(a)
      const f=a.fields.find(f=>f.name===name)
      $('candidate').textContent=name?(f?name+' · heuristic '+f.score+'/100 · '+f.evidence:name+' · manual mapping'):
        perRecord?'Uses a unique timestamp per record or the combined IIS date and time. Ambiguous times stay unplaced.':
        'No unique candidate. Review the fields and choose one. Map late fields in Parser.'
    }
    field.onchange=explain
    explain()
  }
  input('startAt').value=String(lane.start+1)
  input('startAt').max=String(Math.max(1,s.rows))
  show(lane.clock)
  button('resetClock').onclick=()=>show(defaults())
  $('clockForm').onsubmit=e=>{
    e.preventDefault()
    const c={field:select('dateField').value,time:select('timeField').value,order:select('dateOrder').value,
      unit:select('epoch').value,fold:select('fold').value,shift:input('shift').valueAsNumber,zone:input('zone').value.trim()}
    try{validateClock({...c,field:c.field||candidate(a)})}
    catch(error){$('clockError').textContent=String(error);return}
    clocks.set(s,c)
    lane.clock=c
    lane.start=input('startAt').valueAsNumber-1
    settings.close()
    missing=false
    refresh()
  }
  settings.showModal()
}

function refresh(){
  scanning=full=false
  setupSeed(undefined)
  offset=0
  events=ordered=unplaced=[]
  const windows=lanes.map(l=>{
    l.rows=l.source.rows
    l.count=Math.min(limit,l.rows-l.start)
    return {id:l.source.id,start:l.start,count:l.count,clock:l.clock}
  })
  const partial=lanes.some(l=>l.start||l.count<l.rows||!l.source.done)
  $('coverage').textContent=(partial?'Windowed view · up to '+fmt(limit)+' rows per source. Only shown windows are sorted.':'All indexed rows included.')+
    ' Headers excluded. Select a source to set its clock or start row.'
  render()
  $('timeStatus').textContent='Reading source windows…'
  send({op:'timeline',token:++token,windows})
}

function drawLanes(){
  const low=ordered[0],high=ordered.at(-1)
  const stamp=(e:Event)=>e.adjusted||e.utc
  const span=low&&high?high.ns!-low.ns!:0n
  $('axis').textContent=low&&high?'UTC   '+stamp(low)+(span?'   →   '+stamp(high):''):'No events placed on the UTC axis'
  $('lanes').replaceChildren()
  for(const l of lanes){
    const {source:s,start,count,rows,clock}=l
    const row=document.createElement('div')
    const title=action(s.file.name,()=>configure(l))
    title.title='Time settings · '+s.file.name
    title.disabled=scanning
    const matched=full?ordered.filter(e=>e.id===s.id).length+unplaced.filter(e=>e.id===s.id).length:0
    caption(title,(full?fmt(matched)+(matched===1?' match':' matches'):(count?fmt(start+1)+'–'+fmt(start+count):'0')+' of '+fmt(rows))+(s.done?'':' indexed')+
      (clock.shift?' · '+(clock.shift>0?'+':'')+clock.shift+' ms':''))
    const strip=document.createElement('div')
    strip.className='strip'
    const bins=new Map<number,Event[]>()
    const slots=24
    for(const e of ordered){
      if(e.id!==s.id)continue
      const key=span?Math.min(slots-1,Number((e.ns!-low.ns!)*BigInt(slots)/span)):0
      if(!bins.has(key))bins.set(key,[])
      bins.get(key)!.push(e)
    }
    const maximum=Math.max(1,...Array.from(bins.values(),v=>v.length))
    for(const [n,group] of bins){
      const bar=action('',()=>{
        missing=false
        filter.value=String(s.id)
        offset=ordered.filter(e=>e.id===s.id).indexOf(group[0])
        list()
        $('events').querySelector('button')?.focus()
      })
      bar.style.gridColumn=String(n+1)
      bar.style.setProperty('--density',Math.ceil(20+80*group.length/maximum)+'%')
      bar.title=bar.ariaLabel=s.file.name+' · '+group.length+' events from '+stamp(group[0])
      strip.append(bar)
    }
    const countMissing=unplaced.filter(e=>e.id===s.id).length
    const review=action(fmt(countMissing)+' unplaced',()=>{
      filter.value=String(s.id)
      switchTab(true)
    })
    review.disabled=!countMissing
    row.append(title,strip,review)
    for(const step of [-1,1]){
      const b=action(step<0?'‹':'›',()=>{l.start=Math.max(0,start+step*limit);refresh()})
      b.ariaLabel=(step<0?'Previous':'Next')+' window · '+s.file.name
      b.disabled=full||scanning||(step<0?!start:start+count>=rows)
      row.append(b)
    }
    $('lanes').append(row)
  }
}

function list(){
  const subset=(items:Event[])=>items.filter(e=>!filter.value||e.id===Number(filter.value))
  const yes=subset(ordered),no=subset(unplaced)
  const items=missing?no:yes
  button('placed').textContent='Chronological · '+fmt(yes.length)
  button('unplaced').textContent='Unplaced · '+fmt(no.length)
  button('placed').ariaPressed=String(!missing)
  button('unplaced').ariaPressed=String(missing)
  button('backTime').disabled=!offset
  button('forwardTime').disabled=offset+pageSize>=items.length
  $('timeStatus').textContent=items.length?fmt(offset+1)+'–'+fmt(Math.min(offset+pageSize,items.length))+
    ' of '+fmt(items.length)+' · Select an event to open its original row.':missing?'No unplaced events.':'No events here. Check Unplaced or change the source settings.'
  $('events').replaceChildren()
  for(const e of items.slice(offset,offset+pageSize)){
    const s=lanes.find(l=>l.source.id===e.id)!.source
    const b=action('',()=>{dialog.close();jump(s,e.row)})
    const time=document.createElement('span')
    time.textContent=e.adjusted?'Adjusted · '+e.adjusted:e.utc||'Unplaced'
    if(e.adjusted)caption(time,'UTC · '+e.utc)
    caption(time,'Recorded · '+(e.raw||'—'))
    const detail=document.createElement('span')
    detail.textContent=s.file.name+' · '+fmt(e.row+1)
    const why=evidence(e,id=>lanes.find(l=>l.source.id===id)!.source.file.name)
    if(why){
      const badge=document.createElement('small')
      badge.className=why.startsWith('Inferred')?'tentative':'linkProof'
      badge.textContent=why
      detail.append(badge)
    }
    caption(detail,e.reason)
    caption(detail,e.preview)
    b.append(time,detail)
    $('events').append(b)
  }
}
function switchTab(showMissing:boolean){
  missing=showMissing
  offset=0
  list()
}
function render(){
  const corrected=(e:Event)=>e.ns===undefined||input('corrections').checked||!e.adjusted?e:
    {...e,adjusted:undefined,ns:e.ns-BigInt(lanes.find(l=>l.source.id===e.id)!.clock.shift)*1000000n}
  const shown=traceEvents(events.map(corrected),lanes.every(l=>l.source.done))
  ordered=shown.filter(e=>e.ns!==undefined)
  ordered.sort((a,b)=>a.ns!<b.ns!?-1:a.ns!>b.ns!?1:0)
  unplaced=shown.filter(e=>e.ns===undefined)
  if(tracing()&&!ordered.length)missing=true
  button('showSelection').disabled=!shown.some(isSelection)
  button('drift').disabled=full||scanning||!events.length||lanes.length<2
  drawLanes()
  list()
}

export function receiveTimes(m:Extract<Response,{op:'timeline'|'scanProgress'}>){
  if(m.token!==token||!dialog.open)return
  if(m.op==='scanProgress'){
    const phase=m.pass?'Whole-file pass '+m.pass+' · '+fmt(m.keys??0)+(m.keys===1?' key':' keys'):'Scanning parsed files'
    $('traceReport').textContent=phase+' · '+Math.floor(m.bytes/Math.max(1,m.total)*100)+'%'
    return
  }
  if(scanning){
    scanning=false
    full=!m.error
    scanState(false,full,m.trace)
    if(m.error){render();$('traceReport').textContent=m.error;return}
    events=m.events
    offset=0
    missing=false
    filter.value=''
    render()
    if(m.trace)return describeTrace(m.trace,id=>lanes.find(l=>l.source.id===id)!.source.file.name,unavailable)
    $('coverage').textContent=(m.limited?'Stopped at 10,000 matches. Results are partial.':'Exact key scan finished.')+
      ' Raw sources excluded. '+fmt(m.skipped??0)+' oversized or flagged candidates skipped. End trace to restore windows.'
    return
  }
  events=m.events
  const seed=events.find(isSelection)
  setupSeed(seed,lanes.find(l=>l.source.id===seed?.id)?.source.file.name)
  if(!seed&&events.length)$('seed').textContent='Select a data row within these windows to start a trace.'
  // Bracket missing times only between observed neighbors in source order.
  let previous:Event|undefined
  const pending:Event[]=[]
  for(const e of events){
    if(e.id!==previous?.id||(!e.utc&&!e.missing)){previous=undefined;pending.length=0}
    if(e.missing&&previous)pending.push(e)
    if(!e.utc)continue
    if(previous&&previous.ns!<=e.ns!)for(const gap of pending)
      gap.reason+=' · inferred range if in order (UTC) '+previous.utc+' to '+e.utc
    pending.length=0
    previous=e
  }
  render()
  if(m.error)$('timeStatus').textContent=m.error
}
export function setSourceClock(s:Source,c:Clock){validateClock(c);clocks.set(s,c)}
export function resetTime(s:Source){clocks.delete(s)}
export function closeTimeline(){
  closeComparison()
  setupSeed(undefined)
  scanning=full=false
  settings.close()
  if(lanes.length)send({op:'timeline',windows:[],token:++token})
  dialog.close()
  $('clockForm').onsubmit=null
  button('resetClock').onclick=null
  select('dateField').onchange=null
  $<HTMLFormElement>('clockForm').reset()
  $('clockError').textContent=''
  $('coverage').textContent=''
  lanes=[]
  events=ordered=unplaced=[]
  for(const id of ['lanes','events','filterSource','dateField','timeField','candidate','clockTitle','axis'])$(id).replaceChildren()
}
function isSelection(e:Event){return e.id===selection?.id&&e.row===selection.row}
button('showSelection').onclick=()=>{
  missing=unplaced.some(isSelection)
  filter.value=''
  offset=Math.max(0,(missing?unplaced:ordered).findIndex(isSelection))
  list()
  $('events').querySelector('button')?.focus()
}
export function openTimeline<T extends Source>(sources:T[],current:T|undefined,post:typeof send,activate:(s:T,row:number)=>void){
  selection=current&&{id:current.id,row:current.selected}
  send=post
  jump=(s,row)=>activate(sources.find(item=>item.id===s.id)!,row)
  const ready=sources.filter(s=>s.analysis&&!s.error)
  unavailable=sources.length-ready.length
  limit=Math.min(1000,Math.floor(10000/Math.max(1,ready.length)))
  lanes=ready.map(source=>({source,rows:source.rows,start:Math.floor(source.selected/limit)*limit,count:0,clock:sourceClock(source)}))
  filter.replaceChildren(new Option('All sources',''))
  for(const {source} of lanes)filter.add(new Option(source.file.name,String(source.id)))
  missing=false
  dialog.showModal()
  if(lanes.length)refresh()
  else {
    render()
    $('timeStatus').textContent='Open a source and wait for its first indexed rows.'
  }
  if(ready.length<sources.length)$('coverage').textContent+=' Some sources are unavailable. Reopen after indexing.'
}
function changeTrace(){
  filter.value=''
  offset=0
  missing=false
  render()
}
button('trace').onclick=()=>{
  if(full||scanning)return refresh()
  setTrace(!tracing())
  changeTrace()
}
for(const id of ['near','linkBy','inferred'])$(id).onchange=changeTrace
function scan(whole:boolean){
  const match=selectedKey()
  const seed=whole?traceSeed():undefined
  if(whole?!seed?.keys.length:!match)return
  scanning=true
  scanState(true,false)
  button('drift').disabled=true
  drawLanes()
  const windows=lanes.map(l=>({id:l.source.id,start:l.start,count:l.count,clock:l.clock}))
  send({op:'timeline',token:++token,windows,match,seed})
}
button('expandTrace').onclick=()=>scan(false)
button('traceFiles').onclick=()=>scan(true)
button('stopScan').onclick=()=>{
  scanning=false
  send({op:'cancelScan',token:++token})
  scanState(false,false)
  render()
  $('traceReport').textContent+=' · Scan cancelled'
}
button('drift').onclick=()=>{
  const observed=events.map(e=>e.adjusted?{...e,ns:e.ns!-BigInt(lanes.find(l=>l.source.id===e.id)!.clock.shift)*1000000n}:e)
  openComparison(lanes.map(l=>l.source),observed,e=>{
    dialog.close()
    jump(lanes.find(l=>l.source.id===e.id)!.source,e.row)
  })
}
button('placed').onclick=()=>switchTab(false)
button('unplaced').onclick=()=>switchTab(true)
button('backTime').onclick=()=>{offset=Math.max(0,offset-pageSize);list()}
button('forwardTime').onclick=()=>{offset+=pageSize;list()}
filter.onchange=()=>switchTab(missing)
input('corrections').onchange=()=>{offset=0;render()}
button('refreshTimes').onclick=()=>{if(lanes.length)refresh()}
dialog.onclose=()=>{
  if(dialog.open)return
  closeTimeline()
}
