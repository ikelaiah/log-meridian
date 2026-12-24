import {Index, Literal, MiB} from './engine.js'
import type {Parsed} from './parser.js'

export type Line = {number:number,offset:number,text:string,clipped:boolean,physical?:number,last?:number,end?:number,warning?:string,parsed?:Parsed}
export const firstRead = 64*1024
export const scanSize = 4*MiB
export const pageSize = 80
export const lineLimit = 16384

/** Retrieve a bounded window from one checkpoint, including long-line previews. */
export async function readPage(file:Blob,index:Index,first:number,alive:()=>boolean,available=index.rows){
  if(!Number.isSafeInteger(first)||first<0||first>=available) return []
  const stride=index.stride
  const block=Math.floor(first/stride)
  let number=block*stride, offset=index.offsets[block], start=offset
  const stop=Math.min(first+pageSize,available)
  // Read only through the checkpoint covering the requested page. The
  // last, partially indexed interval still uses bounded incremental reads.
  const next=Math.ceil(stop/stride)
  const limit=next<index.used?index.offsets[next]:file.size
  const lines:Line[]=[]
  const buffer=new Uint8Array(lineLimit+1)
  const decoder=new TextDecoder('utf8',{ignoreBOM:true})
  let size=0
  while(number<stop && offset<limit){
    const until=Math.min(limit,offset+(offset===0?firstRead:MiB))
    const bytes=new Uint8Array(await file.slice(offset,until).arrayBuffer())
    if(!alive()) return []
    if(!bytes.length) throw Error('File changed during read')
    let pos=0
    while(pos<bytes.length && number<stop){
      const lf=bytes.indexOf(10,pos)
      const end=lf<0?bytes.length:lf
      const complete=lf>=0 || offset+end===file.size
      if(number>=first){
        const take=Math.min(end-pos,buffer.length-size)
        buffer.set(bytes.subarray(pos,pos+take),size)
        size+=take
        // The final visible line may be a single enormous JSON document.
        // Its preview does not need to wait for the next newline.
        if(complete || (number+1===stop && size>lineLimit && buffer[lineLimit]!==13)){
          const cr=lf>=0 && start+size===offset+end && buffer[size-1]===13
          const length=size-Number(cr)
          const clipped=length>lineLimit
          const text=decoder.decode(buffer.subarray(0,Math.min(lineLimit,length)),{stream:clipped})
          if(clipped) decoder.decode()
          lines.push({number,offset:start,text,clipped})
          if(!complete) return lines
        }
      }
      if(complete){
        number++
        size=0
        start=offset+end+1
      }
      pos=end+1
    }
    offset+=bytes.length
  }
  return lines
}

export function countLF(bytes:Uint8Array,end=bytes.length){
  let rows=0
  for(let i=bytes.indexOf(10);i>=0 && i<end;i=bytes.indexOf(10,i+1)) rows++
  return rows
}

export type HitBlock={start:number,end:number,before:number,through:number,line:number}
export type Location={line:number,offset:number,excerpt:string}

/** A hit belongs to the block containing its final byte. Replay with a prefix
 * so matches straddling a boundary are counted exactly once. */
export async function locate(file:Blob,query:string,block:HitBlock,ordinal:number):Promise<Location>{
  const matcher=new Literal(query)
  const start=Math.max(0,block.start-matcher.pattern.length+1)
  const bytes=new Uint8Array(await file.slice(start,block.end).arrayBuffer())
  let offset=-1
  matcher.feed(bytes,start,at=>{
    if(block.before+matcher.hits===ordinal) offset=at
  })
  if(offset<0) throw Error('Match unavailable. Reopen the file and search again.')
  // Queries are single-line, so a match extending from the prefix still
  // belongs to the first line of this block.
  const line=block.line+countLF(bytes.subarray(block.start-start),offset-block.start)
  const context=bytes.subarray(offset-start,offset-start+lineLimit)
  const lf=context.indexOf(10)
  const excerpt=new TextDecoder().decode(lf<0?context:context.subarray(0,lf),{stream:true})
  return {line,offset,excerpt}
}
