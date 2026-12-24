import {lineLimit} from './pages.js'

// One 32,768-bit membership filter per read, at most 16 MiB per source.
// A collision only adds work because the original bytes are checked.
export const words=1024
export const maxBlocks=4096
type Boundary={end:number,rows:number,escaped:boolean,oversized:boolean,mixedRisk?:boolean}
export type Directory={boundaries:Boundary[],bits:Blob}
export type Range={start:number,end:number,row:number}

// Rotate the odd multiplier to avoid repeating the same collision in
// every block of a log with a recurring layout.
function multiplier(block:number){return (0x9e3779b1+Math.imul(block,0x85ebca6a))|0}
function hash(value:number,salt:number){return Math.imul(value,salt)>>>17}
function mark(bits:Uint32Array,bytes:Uint8Array,salt:number){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  for(let i=0;i+4<=bytes.length;i++){
    const h=hash(view.getUint32(i,true),salt)
    bits[h>>>5]|=1<<(h&31)
  }
}

// Only JSON Unicode escapes can hide simple ASCII ID characters behind
// a backslash. XML can also assemble them across markup or from references.
// Scan bytes without parsing rows or treating ordinary paths as escapes.
const slash=47,backslash=92,amp=38,hashSign=35,lt=60,gt=62,bang=33,question=63,space=32,u=117
function mixedRisk(bytes:Uint8Array,escaped:boolean,previous=10){
  if(escaped){
    for(let i=bytes.indexOf(backslash);i>=0;i=bytes.indexOf(backslash,i+1)){
      if(bytes[i+1]===u)return true
    }
  }
  for(let i=bytes.indexOf(amp);i>=0;i=bytes.indexOf(amp,i+1)){
    if(bytes[i+1]===hashSign)return true
  }
  for(let i=bytes.indexOf(lt);i>=0;i=bytes.indexOf(lt,i+1)){
    const before=i?bytes[i-1]:previous,after=bytes[i+1]
    if(after===bang||after===question)return true
    // Neither whitespace nor '>' can occur inside a simple identifier.
    if(after!==slash&&before>space&&before!==gt)return true
  }
  return false
}

/** Summaries end on physical line boundaries. Only complete blocks can be skipped. */
export class BlockIndex{
  private boundaries:Boundary[]=[]
  private filters:Uint32Array<ArrayBuffer>[]=[]
  private tail=new Uint8Array(0)
  private overflow=false
  constructor(private mixed=false){}

  feed(bytes:Uint8Array,base:number,end:number,rows:number,maxLine:number){
    if(this.boundaries.length>=maxBlocks)return
    const split=end-base
    if(split<=0){
      if(this.tail.length+bytes.length>lineLimit)this.overflow=true
      else if(!this.overflow)this.tail=join(this.tail,bytes)
      return
    }
    const body=bytes.subarray(0,split)
    const bits=new Uint32Array(words)
    const oversized=this.overflow||maxLine>lineLimit
    const escaped=this.tail.includes(backslash)||body.includes(backslash)
    let risk:boolean|undefined
    if(!oversized){
      // Finish windows crossing the read boundary without copying the chunk.
      const salt=multiplier(this.boundaries.length)
      const crossing=this.tail.length?join(this.tail,body.subarray(0,3)):undefined
      if(crossing)mark(bits,crossing,salt)
      mark(bits,body,salt)
      if(this.mixed)risk=(crossing!==undefined&&mixedRisk(crossing,escaped))||mixedRisk(body,escaped,this.tail.at(-1))
    }
    this.filters.push(bits)
    this.boundaries.push({end,rows,escaped,oversized,mixedRisk:risk})
    this.overflow=bytes.length-split>lineLimit
    this.tail=this.overflow?new Uint8Array(0):new Uint8Array(bytes.subarray(split))
  }
  finish():Directory{
    return {boundaries:this.boundaries,bits:new Blob(this.filters)}
  }
}
function join(left:Uint8Array,right:Uint8Array){
  const bytes=new Uint8Array(left.length+right.length)
  bytes.set(left)
  bytes.set(right,left.length)
  return bytes
}

/** Merge adjacent candidates, retaining exact byte and row coordinates.
 * Any needle may match. An absent mixed flag in an older directory is unsafe. */
export async function candidates(file:Blob,index:Directory|undefined,needle:Uint8Array|Uint8Array[],protectEscapes:boolean|'mixed'){
  const full=[{start:0,end:file.size,row:0}]
  const needles=Array.isArray(needle)?needle:[needle]
  if(!index||!needles.length||needles.some(n=>n.length<4||n.includes(10)))return full
  const views=needles.map(n=>new DataView(n.buffer,n.byteOffset,n.length))
  const bits=new Uint32Array(await index.bits.arrayBuffer())
  function possible(block:number,view:DataView){
    const salt=multiplier(block)
    for(let i=0;i+4<=view.byteLength;i++){
      const h=hash(view.getUint32(i,true),salt)
      if(!(bits[block*words+(h>>>5)]&(1<<(h&31))))return false
    }
    return true
  }
  const ranges:Range[]=[]
  let start=0,row=0
  function include(end:number){
    const last=ranges.at(-1)
    if(last?.end===start)last.end=end
    else ranges.push({start,end,row})
  }
  for(const [i,b] of index.boundaries.entries()){
    const unsafe=protectEscapes==='mixed'?b.mixedRisk!==false:protectEscapes&&b.escaped
    if(b.oversized||unsafe||views.some(view=>possible(i,view)))include(b.end)
    start=b.end
    row=b.rows
  }
  // The directory can reach its memory limit before the file ends.
  if(start<file.size)include(file.size)
  // Also check that a wholly negative File snapshot is still readable.
  if(!ranges.length&&file.size&&(await file.slice(0,1).arrayBuffer()).byteLength!==1)throw Error('Source changed during search')
  return ranges
}
