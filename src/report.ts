import type {Line} from './pages.js'
import {formats,metadata,parse,type Analysis} from './parser.js'
import {candidate,interpret,recordClock,type Clock,type EventTime} from './time.js'

export type ReportRecord={
  row:number,offset:number,physical?:number,last?:number,format:string,
  excerpt:string,truncated:boolean,clock:Clock,selection:string,time:EventTime
}
export type Evidence={source:number,name:string,record:ReportRecord,notes:{offset:number,text:string}[]}
export type Options={
  title:string,summary:string,mask:string,locations:boolean,times:boolean,details:boolean,
  names:boolean,notes:boolean,excerpts:boolean,corrections:boolean
}
type Entry=[label:string,value:string]
export type Report={title:string,summary:string,scope:string,items:Entry[][]}
export const excerptLimit=2048

/** Use the same parsing and clock rules as Timeline. Keep unplaced evidence. */
export function reportRecord(line:Line,a:Analysis,clock:Clock):ReportRecord{
  const {profile,headers,layouts}=a
  const warning=line.clipped?'Oversized record':line.warning||
    (metadata(line.text,profile,line.number)?'Header or metadata':profile.format==='raw'?'Raw lines':undefined)
  const parsed=warning?{fields:[],warning}:parse(line.text,profile,headers,line.number,layouts)
  const settings=recordClock(parsed,{...clock,field:clock.field||candidate(a)},a)
  const selection=clock.field?'Selected field':!settings.field?'No field':
    profile.mappings[settings.field]==='Timestamp'?'Parser mapping':'Automatic field'
  const excerpt=line.text.slice(0,excerptLimit).replace(/[\ud800-\udbff]$/,'')
  return {row:line.number,offset:line.offset,physical:line.physical,last:line.last,
    format:formats[profile.format],excerpt,truncated:line.clipped||line.text.length>excerpt.length,
    clock:settings,selection,time:interpret(parsed,settings)}
}

// Control and direction overrides can disguise a record or a field boundary.
function clean(value:string){
  return value.replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'�')
}
function masker(input:string){
  const literals=[...new Set(clean(input).split('\n').filter(Boolean))].sort((a,b)=>b.length-a.length)
  if(literals.length>20||literals.some(s=>s.length>128))throw Error('Use up to 20 literal masks of 128 characters each.')
  return (value:string)=>{
    let result=clean(value)
    // Reserve a marker until the end so a later mask cannot expand prior replacements.
    for(const literal of literals)result=result.replaceAll(literal,'\0')
    return result.replaceAll('\0','[redacted]')
  }
}

/** The preview and both exporters receive only this allow-listed projection. */
export function makeReport(selected:Evidence[],o:Options):Report{
  if(!selected.length)throw Error('Select evidence to include.')
  const mask=masker(o.mask)
  const sources=new Set(selected.map(e=>e.source))
  const scope=selected.length+' selected · '+sources.size+' source'+(sources.size===1?'':'s')+
    ' · Source order'+(o.times?' · Clock corrections '+(o.corrections?'enabled':'disabled'):'')
  const items=selected.map(({source,name,record:r,notes})=>{
    const fields:Entry[]=[]
    const add=(label:string,value:string)=>fields.push([label,mask(value)])
    add('Source','Source '+source+(o.names?' · '+name:'')+' · '+r.format)
    if(o.locations){
      const position=r.physical===undefined?'Line '+(r.row+1):
        'Record '+(r.row+1)+' · Lines '+(r.physical+1)+'–'+((r.last??r.physical)+1)
      add('Location',position+' · Byte '+r.offset)
    }
    if(o.times){
      const {time:t,clock:c}=r
      if(o.details){
        add('Recorded value',t.raw||'Unavailable')
        add('Clock basis',[r.selection,c.field,c.time,c.order,c.zone,c.fold,c.unit,t.reason].filter(Boolean).join(' · '))
      }
      add('Original UTC',t.utc||'Unresolved')
      if(c.shift){
        const applied=o.corrections&&t.adjusted
        add('Source correction',(c.shift>0?'+':'')+c.shift+' ms · '+(applied?'Applied':o.corrections?'No resolved time':'Disabled'))
        if(applied)add('Adjusted UTC',applied)
      }else add('Source correction','None')
    }
    if(o.excerpts)add(r.truncated?'Excerpt (truncated)':'Excerpt',r.excerpt||'(empty)')
    if(o.notes)for(const note of notes)add('Investigator note',
      (o.locations&&notes.length>1?'Byte '+note.offset+' · ':'')+note.text)
    return fields
  })
  return {title:mask(o.title.trim()||'Investigation report'),summary:mask(o.summary.trim()),scope,items}
}

/** Untrusted values stay in indented code blocks, including embedded Markdown and HTML. */
export function markdownReport(report:Report){
  const block=(text:string)=>text.split('\n').map(line=>'    '+line).join('\n')
  const parts=['# Log Meridian · Investigation report',block(report.title),report.scope]
  if(report.summary)parts.push('## Investigator summary',block(report.summary))
  report.items.forEach((item,i)=>{
    parts.push('## Evidence '+(i+1))
    for(const [label,value] of item)parts.push('**'+label+'**',block(value))
  })
  return parts.join('\n\n')+'\n'
}
