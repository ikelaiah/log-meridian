import {compileQuery,type Query,type QuerySource} from './query.js'
import {Metrics,type Point,type Report} from './metrics.js'
import {scanRecords} from './scan-keys.js'

import {TimeOrder,openBlocks} from './order.js'
import {MiB} from './engine.js'
import {special} from './parser.js'

export type QueryJob={query:Query,sources:QuerySource[],chronological?:boolean,scratch?:string}
type Hit=Point & {preview:string,time?:number,subMs?:number}
type Anchor={source:number,row:number,offset:number,ordinal:number}
export type Update=
 | {kind:'error',message:string}
 | {kind:'progress',bytes:number,count:number,first?:Hit}
 | {kind:'result',hits:Hit[],report:Report,skipped:number,ordered:boolean,diskBytes:number,warning:string}
 | {kind:'page',hits:Hit[],start:number}

const send=(data:Update)=>self.postMessage(data)
const pageSize=40
let replay:((start:number)=>Promise<void>)|undefined

async function run({sources,query,chronological,scratch}:QueryJob){
  const compiled=compileQuery(query)
  let order=chronological?new TimeOrder(scratch?()=>openBlocks(scratch):undefined):undefined
  let warning=''
  function fallback(error:unknown){
    order?.close()
    order=undefined
    warning='Time ordering unavailable. Showing file order. '+String(error).slice(0,180)
  }
  const metrics=new Metrics(compiled.split)
  let bytes=0,last=0,count=0,skipped=0,stride=pageSize
  let anchors:Anchor[]=[]
  const firstPage:Hit[]=[]
  const makeHit=(id:number,row:number,text:string,time?:number)=>({id,row,preview:text.slice(0,240),time})
  for(const [source,s] of sources.entries()){
    const check=compiled.forSource(s)
    skipped+=await scanRecords(s.file,s.analysis,special(s.analysis.profile)?compiled.rawLiteral:compiled.literal,()=>true,async n=>{
      if(order){
        try{await order.drain()}catch(error){fallback(error)}
      }
      if(performance.now()-last<150)return
      send({kind:'progress',bytes:bytes+n,count})
      last=performance.now()
    },(text,row,offset,length)=>{
      const event=check(text,row)
      if(!event)return
      if(order){
        try{order.add(source,row,offset,length,event.time,event.subMs)}catch(error){fallback(error)}
      }
      if(count%stride===0){
        if(anchors.length===32768){
          anchors=anchors.filter((_,i)=>i%2===0)
          stride*=2
        }
        anchors.push({source,row,offset,ordinal:count})
      }
      metrics.add(event,{id:s.id,row})
      if(count<pageSize)firstPage.push(makeHit(s.id,row,text,event.time))
      if(!count)send({kind:'progress',bytes:bytes+offset,count:1,first:firstPage[0]})
      count++
    },chronological?MiB:undefined)
    bytes+=s.file.size
  }

  // Re-read from the nearest matching record, keeping memory independent of hit density.
  replay=async start=>{
    if(!start){send({kind:'page',hits:firstPage,start});return}
    const anchor=anchors[Math.floor(start/stride)]
    if(!anchor||start>=count)throw Error('Result page unavailable')
    let ordinal=anchor.ordinal
    const hits:Hit[]=[]
    for(let i=anchor.source;i<sources.length&&hits.length<pageSize;i++){
      const s=sources[i],check=compiled.forSource(s)
      await scanRecords(s.file,s.analysis,special(s.analysis.profile)?compiled.rawLiteral:compiled.literal,()=>true,()=>{},(text,row)=>{
        const event=check(text,row)
        if(event&&ordinal++>=start)hits.push(makeHit(s.id,row,text,event.time))
        return hits.length<pageSize
      },undefined,i===anchor.source?anchor:undefined)
    }
    send({kind:'page',hits,start})
  }
  let hits=firstPage
  if(order){
    const index=order
    const page=async(start:number)=>{
      const positions=await index.page(start,pageSize)
      return Promise.all(positions.map(async p=>{
        const s=sources[p.source]
        const preview=await s.file.slice(p.offset,p.offset+Math.min(1024,p.length)).text()
        return {...makeHit(s.id,p.row,preview,p.time),subMs:p.subMs}
      }))
    }
    try{
      await index.finish()
      hits=await page(0)
      replay=async start=>send({kind:'page',start,hits:await page(start)})
    }catch(error){fallback(error)}
  }
  send({kind:'result',hits,report:metrics.report(),skipped,ordered:!!order,diskBytes:order?.diskBytes??0,warning})
}
self.onmessage=async({data}:MessageEvent<QueryJob|{start:number}>)=>{
  try{
    if('start' in data)await replay?.(data.start)
    else await run(data)
  }catch(error){
    send({kind:'error',message:String(error).slice(0,350)})
  }
}
