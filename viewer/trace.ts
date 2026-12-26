import {address,identifiers,reconstruct,type Key,type Link} from '../src/correlation.js'
import type {TraceResult} from '../src/whole-trace.js'
import type {TimelineEvent as Event} from '../src/protocol.js'
import {$,input,button,fmt} from './view.js'

function countLabel(n:number,label:string){
  return fmt(n)+' '+label+(n===1?'':'s')
}
const choices=$<HTMLSelectElement>('linkBy')
let links=new Map<string,Link>()
let seed:Event|undefined
let expanded=false
let result:TraceResult|undefined
export function tracing(){return !$('tracePanel').hidden}
export function traceSeed(){return seed}
export function selectedKey(){return seed?.keys[Number(choices.value)]}
export function setupSeed(e:Event|undefined,source=''){
  seed=e
  scanState(false,false)
  links=new Map()
  choices.replaceChildren(new Option('All identifiers','-1'))
  for(const key of e?.keys??[])choices.add(new Option(key.role+' · '+key.field+' = '+key.value,String(choices.length-1)))
  button('trace').disabled=!e
  $('seed').textContent=e?source+' · row '+fmt(e.row+1)+(e.keys.length?' · '+e.keys.map(k=>k.value).join(' · '):' · No mapped identifiers'):''
  $('traceReport').textContent=''
  setTrace(false)
}
export function setTrace(on:boolean){
  $('tracePanel').hidden=!on
  button('trace').ariaPressed=String(on)
  button('trace').textContent=on?'End trace':'Trace selected'
}
export function scanState(running:boolean,full:boolean,trace?:TraceResult){
  result=trace
  $('traceDetails').hidden=!trace
  $<HTMLDetailsElement>('traceDetails').open=false
  $('traceSources').replaceChildren()
  button('traceFiles').hidden=running||full
  input('corrections').disabled=running
  expanded=full
  button('stopScan').hidden=!running
  button('expandTrace').hidden=running||full
  choices.disabled=running||full
  input('near').disabled=running||full
  input('inferred').disabled=running||full&&!trace
  if(running)$('traceReport').textContent='Starting identifier scan…'
}

export function traceEvents(items:Event[],indexed:boolean){
  links=new Map()
  if(!tracing()||!seed)return items
  const selected=address(seed)
  const start=items.find(e=>address(e)===selected)??seed
  const chosen=selectedKey()
  button('expandTrace').disabled=!indexed||!chosen
  button('traceFiles').disabled=!indexed||!start.keys.length
  const nearby=input('near')
  const valid=nearby.validity.valid&&Number.isSafeInteger(nearby.valueAsNumber)
  if(result)links=result.links
  else if(expanded&&chosen){
    for(const e of items){
      const to=e.keys.find(k=>k.role===chosen.role&&k.value===chosen.value)
      const kind=address(e)===address(start)?'Selected':identifiers.includes(chosen.role)?'Verified ID':'Inferred'
      links.set(address(e),{kind,reason:'Exact scan · field equality only',parent:start,from:chosen,to})
    }
  }else links=reconstruct(items,start,chosen,valid?nearby.valueAsNumber:0)
  const showContext=expanded&&!result||input('inferred').checked
  const visible=items.filter(e=>{
    const link=links.get(address(e))
    return link&&(showContext||link.kind!=='Inferred')
  })
  const times=visible.flatMap(e=>e.ns===undefined?[]:[e.ns])
  const inferred=visible.filter(e=>links.get(address(e))?.kind==='Inferred').length
  const count=new Set(visible.map(e=>e.id)).size
  const duration=times.length>1?' · '+Number(times.reduce((a,b)=>a>b?a:b)-times.reduce((a,b)=>a<b?a:b))/1e6+' ms span':''
  const hint=expanded?'':!valid?' · Enter 0–86400000 whole ms':!indexed?' · Finish indexing for file scan':
    !start.keys.length?' · Map a transaction, correlation or request ID in Parser':!chosen?' · Choose one key for a single-key scan':''
  $('traceReport').textContent=countLabel(visible.length,'row')+' · '+countLabel(count,'source')+' · '+fmt(inferred)+' inferred'+duration+hint
  return visible
}

export function describeTrace(trace:TraceResult,name:(id:number)=>string,unavailable:number){
  const {passes,coverage,frequent,conflicts,limited,depthLimited,completed}=trace
  const counts=new Map<number,number>()
  for(const event of trace.events)counts.set(event.id,(counts.get(event.id)??0)+1)
  let raw=0,skipped=0
  for(const item of coverage){
    if(item.raw)raw++
    skipped+=item.skipped
    const count=counts.get(item.id)??0
    const row=document.createElement('div')
    const scope=item.raw?'Raw · excluded':fmt(count)+' linked · '+item.passes+'/'+passes+' passes completed'+
      (item.stopped?' · stopped mid-pass':'')+' · '+fmt(item.skipped)+' skipped visits'
    row.textContent=name(item.id)+' · '+scope
    $('traceSources').append(row)
  }
  const flags=[
    limited&&'Partial · 10,000 candidate limit',
    depthLimited&&'Four-link limit reached',
    frequent&&countLabel(frequent,'frequent ID')+' stopped',
    conflicts&&countLabel(conflicts,'conflicting record')+' excluded',
    raw&&countLabel(raw,'raw source')+' excluded',
    unavailable&&countLabel(unavailable,'unavailable source')+' excluded',
    skipped&&countLabel(skipped,'oversized or flagged candidate visit')+' skipped'
  ].filter(Boolean)
  $('coverage').textContent='Whole-file trace · '+passes+(passes===1?' pass':' passes')+' · '+countLabel(completed,'key')+
    ' checked across '+countLabel(coverage.length-raw,'parsed source')+'. '+(flags.length?flags.join(' · ')+'. ':'')+
    'End trace to restore windows.'
  const note=document.createElement('small')
  note.textContent='Counts include the selection and inferred links before display filters. Skips can repeat across passes. Headers are excluded. IDs on more than 100 records and shared context do not extend a path.'
  $('traceSources').append(note)
}

const field=(key:Key)=>key.field+(key.manual?' (mapped)':' (alias)')
/** The trace origin stays fixed when the user selects another event. */
export function linkLabel(link:Link){
  return link.kind==='Selected'?'Trace start':link.kind
}
export function evidence(e:Event,name:(id:number)=>string){
  const link=links.get(address(e))
  if(!link)return ''
  const {kind,reason,parent,from,to}=link
  if(!parent||kind==='Selected')return linkLabel(link)+' · '+reason
  const value=from&&to?' · '+from.role+' = '+from.value+' · '+field(from)+' → '+field(to):''
  return kind+' · '+reason+value+' · from '+name(parent.id)+' row '+fmt(parent.row+1)
}
