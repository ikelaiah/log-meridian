import {address,exploration,label,keys,maxHops,reconstruct,type Key} from './correlation.js'
import {parse,type Analysis} from './parser.js'
import {scanRecords,traceFilter} from './scan-keys.js'
import {candidate,interpret,recordClock,validateClock,type Clock} from './time.js'
import type {TimelineEvent} from './protocol.js'

export const traceLimit=10000
type Source={id:number,file:Blob,analysis:Analysis,clock:Clock}
export type TraceProgress={pass:number,bytes:number,total:number,keys:number}
export type TraceResult=NonNullable<Awaited<ReturnType<typeof traceFiles>>>

// Mixed parsers can derive fields. Only reject literal misses for simple,
// nonnumeric identifiers with literal-preserving fields. Keep escaped JSON and
// Syslog, XML character references, comments, CDATA and split text nodes.
function mixedMiss(ids:string[]){
  return (text:string)=>{
    if(text.includes('\\')||ids.some(id=>text.includes(id)))return false
    if(/^\s*<[^\d]/.test(text)&&/&#|<[!?]|[^>]<[^/]/.test(text))return false
    return true
  }
}

/** Each breadth-first pass scans for the entire frontier, even in sources
 * visited before the bridge. Retain bounded candidates and no global ID index. */
export async function traceFiles(sources:Source[],seed:TimelineEvent,chosen:Key|undefined,
  alive:()=>boolean,progress:(p:TraceProgress)=>void){
  const seen=new Map([[address(seed),seed]])
  const completed=new Set<string>()
  const coverage=sources.map(s=>({id:s.id,raw:s.analysis.profile.format==='raw',passes:0,skipped:0,stopped:false}))
  const total=sources.reduce((sum,s,i)=>sum+(coverage[i].raw?0:s.file.size),0)
  let passes=0,limited=false
  while(alive()){
    const scan=exploration(completed,limited)
    const rows=[...seen.values()]
    const links=reconstruct(rows,seed,chosen,0,scan)
    const frontier=scan.pending
    if(!frontier.size||limited||passes===maxHops){
      const events=rows.filter(e=>links.has(address(e)))
      const conflicts=[...scan.conflicts].filter(id=>!links.has(id)).length
      return {events,links,coverage,passes,limited,conflicts,frequent:scan.frequent,
        depthLimited:scan.depthLimited||!limited&&!!frontier.size,completed:completed.size}
    }
    passes++
    let before=0
    const values=new Set([...frontier.values()].map(k=>k.value))
    for(const [i,{id,file,analysis:a,clock}] of sources.entries()){
      const c=coverage[i]
      if(c.raw)continue
      const settings={...clock,field:clock.field||candidate(a)}
      validateClock(settings)
      const report=(bytes:number)=>progress({pass:passes,keys:frontier.size,bytes:before+bytes,total})
      report(0)
      const filter=traceFilter(values,a)
      const mixed=a.profile.format==='mixed'&&Array.isArray(filter)?filter:undefined
      const miss=mixed&&mixedMiss(mixed)
      const skipped=await scanRecords(file,a,mixed?{mixedIds:mixed}:filter,alive,report,(text,row)=>{
        if(miss?.(text)||seen.has(id+'/'+row))return
        const parsed=parse(text,a.profile,a.headers,row,a.layouts)
        if(parsed.warning){c.skipped++;return}
        const fields=keys(parsed,a)
        if(!fields.some(k=>frontier.has(label(k))))return
        if(seen.size>=traceLimit){
          limited=c.stopped=true
          return false
        }
        const event={id,row,preview:text.slice(0,150),keys:fields,...interpret(parsed,recordClock(parsed,settings,a))}
        seen.set(address(event),event)
      })
      c.skipped+=skipped
      if(!alive())return
      if(limited)break
      c.passes++
      before+=file.size
    }
    if(!limited)for(const key of frontier.keys())completed.add(key)
  }
}
