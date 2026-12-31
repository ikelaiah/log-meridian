import {candidates} from './blocks.js'
import {Framer,grouped} from './framing.js'
import {lineLimit,scanSize} from './pages.js'
import {parse,special,metadata,type Analysis} from './parser.js'
import {keys,same,type Key} from './correlation.js'
import type {TimelineEvent} from './protocol.js'
import {interpret,recordClock,type Clock} from './time.js'

// Mixed parsing synthesizes these fields (format classification, Syslog
// priority/header and combined W3C date/time). Other mapped values retain
// their source spelling subject to the usual numeric and escape guards.
const derived=new Set(['logFormat','severity','facility','version','timestamp'])

// A string is safe for the existing row-level byte check. An array can
// only rule out whole blocks with the format's escape protections enabled.
// Bound the work per block and fall back for transformed or derived fields.
export function traceFilter(values:Set<string>,a:Analysis){
  const p=a.profile
  if(!special(p)&&values.size===1)return values.values().next().value??''
  if(!values.size||values.size>8||grouped(p))return ''
  const mapped=Object.keys(p.mappings)
  if(mapped.length&&(p.format!=='mixed'||mapped.some(field=>derived.has(field))))return ''
  const ids=[...values]
  if(ids.some(v=>!/^[a-z0-9_.-]+$/i.test(v)||!/[a-df-z_]/i.test(v)))return ''
  return ids
}

/** One pass, with a bounded overlap for records crossing a read boundary. */
export async function scanKey(file:Blob,id:number,a:Analysis,clock:Clock,match:Key,
  events:TimelineEvent[],alive:()=>boolean,progress:(bytes:number)=>void,chunkSize=scanSize){
  let flagged=0
  const skipped=await scanRecords(file,a,traceFilter(new Set([match.value]),a),alive,progress,(text,number)=>{
    const parsed=parse(text,a.profile,a.headers,number,a.layouts)
    if(parsed.warning){flagged++;return}
    const fields=keys(parsed,a)
    if(!fields.some(k=>same(k,match)))return
    events.push({id,row:number,preview:text.slice(0,150),keys:fields,...interpret(parsed,recordClock(parsed,clock,a))})
    return events.length<10000
  },chunkSize)
  return skipped+flagged
}

/** Replay logical rows from an exact record boundary. A false return stops the scan. */
export async function scanRecords(file:Blob,a:Analysis,filterSpec:string|string[]|{mixedIds:string[]},alive:()=>boolean,progress:(bytes:number)=>void|Promise<void>,
  consume:(text:string,row:number,offset:number,length:number)=>boolean|void,chunkSize=scanSize,anchor={row:0,offset:0}){
  const {profile}=a
  // Only whole-file tracing already rejects mixed literal misses after
  // decoding. Keep scanKey and structured query warning counts unchanged.
  const mixed=typeof filterSpec==='object'&&!Array.isArray(filterSpec)
  const selection=mixed?filterSpec.mixedIds:filterSpec
  const single=mixed&&selection.length===1
  const boundaries=single?a.directory?.boundaries:undefined
  let block=0
  const literal=typeof selection==='string'?selection:single?selection[0]:''
  let stopped=false
  const decoder=new TextDecoder()
  const overlap=lineLimit+2
  const buffer=new Uint8Array(chunkSize+overlap)
  const json=profile.format==='json'||profile.format==='jsonl'
  // Only skip parsing on provable misses. JSON escapes and numeric conversions
  // can change the spelling of a value. CSV quotes can be doubled.
  const filter=/^[\x20-\x7e]+$/.test(literal)&&!literal.includes('"')&&
    (!json||/[^\dEe.+-]/.test(literal))
  const encoder=new TextEncoder()
  const needle=encoder.encode(literal)
  // Advance cursors across the chunk instead of allocating one view per rejected row.
  let escapeAt=-1,firstAt=-1
  function next(byte:number,at:number){
    const i=buffer.indexOf(byte,at)
    return i<0?buffer.length:i
  }
  function possible(from:number,to:number){
    if(!filter)return true
    if(single){
      // Whole records arrive in ascending order. Trust only complete,
      // escape-free mixed summaries. Older indexes and tails fail open.
      if(!boundaries)return true
      while(block<boundaries.length&&boundaries[block].end<=base+from)block++
      const b=boundaries[block]
      if(!b||b.end<base+to||b.oversized||b.escaped||b.mixedRisk!==false)return true
    }
    if(json){
      if(escapeAt<from)escapeAt=next(92,from)
      if(escapeAt<to)return true
    }
    if(firstAt<from)firstAt=next(needle[0],from)
    while(firstAt+needle.length<=to){
      let j=1
      while(j<needle.length&&buffer[firstAt+j]===needle[j])j++
      if(j===needle.length)return true
      firstAt=next(needle[0],firstAt+1)
    }
    return false
  }
  let base=0,skipped=0,row=anchor.row,start=anchor.offset
  function visit(number:number,offset:number,end:number,warning?:string){
    if(stopped||(!number&&profile.format==='delimited'&&profile.header))return
    if(warning||end-offset>overlap){skipped++;return}
    if(buffer[end-base-1]===10){
      end--
      if(buffer[end-base-1]===13)end--
    }
    if(end-offset>lineLimit){skipped++;return}
    if(!possible(offset-base,end-base))return
    const text=decoder.decode(buffer.subarray(offset-base,end-base))
    if((profile.format==='iis'||profile.format==='mixed'||profile.format==='xml')&&metadata(text,profile,number))return
    stopped=consume(text,number,offset,end-offset)===false
  }
  const framer=grouped(profile)?new Framer(profile,s=>visit(s.number,s.offset,s.end,s.warning),start,0,row):undefined
  // Overlap one read with parsing. Capture errors even if the consumer stops early.
  let ranges=[{start,end:file.size,row}]
  if(a.directory&&!framer&&!anchor.offset){
    if(Array.isArray(selection)){
      const needles=selection.map(id=>encoder.encode(id))
      ranges=await candidates(file,a.directory,needles,profile.format==='mixed'?'mixed':json||special(profile))
    }else if(filter)ranges=await candidates(file,a.directory,needle,json)
  }
  for(const range of ranges){
    if(stopped||!alive())break
    start=range.start
    row=range.row
    const read=(at:number)=>file.slice(at,Math.min(at+chunkSize,range.end)).arrayBuffer().then(
      data=>({data}), (error:unknown)=>({error}))
    let pending=start<range.end?read(start):undefined
    for(let pos=start;pending&&!stopped;pos+=chunkSize){
      const end=Math.min(pos+chunkSize,range.end)
      const result=await pending
      if('error' in result)throw result.error
      const bytes=new Uint8Array(result.data)
      if(!alive())return skipped
      if(bytes.length!==end-pos)throw Error('Source changed during scan')
      pending=end<range.end?read(end):undefined
      base=pos-overlap
      firstAt=escapeAt=-1
      buffer.set(bytes,overlap)
      if(framer)framer.feed(bytes,pos,end===file.size)
      else{
        for(let i=bytes.indexOf(10);i>=0&&!stopped;i=bytes.indexOf(10,i+1)){
          visit(row++,start,pos+i+1)
          start=pos+i+1
        }
        if(end===file.size&&start<end)visit(row,start,end)
      }
      buffer.copyWithin(0,bytes.length,bytes.length+overlap)
      await progress(end)
    }
  }
  if(!stopped&&alive()&&ranges.at(-1)?.end!==file.size)await progress(file.size)
  return skipped
}
