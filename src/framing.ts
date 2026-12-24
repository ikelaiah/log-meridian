import {MiB} from './engine.js'
import {XmlFrames} from './xml.js'
import {lineLimit,pageSize} from './pages.js'
import type {Line} from './pages.js'
import type {Profile} from './parser.js'

export type Span={number:number,offset:number,end:number,physical:number,last:number,warning?:string}
export type Framing=Pick<Profile,'format'|'delimiter'|'prefix'>
const decoder=new TextDecoder('utf8',{ignoreBOM:true})
const maxLines=4096
const bom=[239,187,191]
export const grouped=({format}:Framing)=>['delimited','json','trace','prefix','xml'].includes(format)

// Only record starts are checkpoints. Replaying from one always starts outside
// quotes and nesting. Keep the physical line count alongside the byte address.
export class Framer{
  private xml?:XmlFrames
  private fieldStart=true
  private quoted=false
  private afterQuote=false
  private depth=0
  private escaped=false
  private prefix=new Uint8Array(256)
  private length=0
  private lineStart:number
  private recordStart:number
  private physical:number
  private line:number
  private traceback=false
  private delimiter:number
  private bomBytes=0
  rows:number
  constructor(private config:Framing,private emit:(span:Span)=>void,offset=0,physical=0,number=0){
    if(config.format==='xml')this.xml=new XmlFrames(emit,offset,physical,number)
    this.recordStart=this.lineStart=offset
    this.physical=this.line=physical
    this.rows=number
    this.delimiter=config.delimiter.charCodeAt(0)
  }
  private close(end:number,warning?:string){
    if(this.recordStart===end)return
    this.emit({number:this.rows++,offset:this.recordStart,end,physical:this.physical,last:this.line-1,warning})
    this.recordStart=end
    this.physical=this.line
    this.fieldStart=true
    this.quoted=this.afterQuote=this.escaped=this.traceback=false
    this.depth=0
  }
  private continuation(text:string){
    if(this.config.format==='prefix')return !text.startsWith(this.config.prefix)
    if(/^Traceback \(most recent call last\):/.test(text)){
      this.traceback=true
      return true
    }
    if(this.traceback && /^[\w.]+(?:Error|Exception|Interrupt|Exit)\b/.test(text)){
      this.traceback=false
      return true
    }
    return /^(?:\s+\S|Caused by:|Suppressed:|--->|--- End of|(?:[\w$]+\.)+[\w$]*(?:Exception|Error)\b|During handling of the above exception|The above exception was the direct cause)/.test(text)
  }
  private finishLine(end:number){
    const format=this.config.format
    if(format==='prefix'||format==='trace'){
      const text=decoder.decode(this.prefix.subarray(0,this.length))
      if(!this.continuation(text))this.close(this.lineStart)
      this.length=0
    }
    this.line++
    this.lineStart=end
    if(format==='delimited'&&(!this.quoted||this.afterQuote))this.close(end)
    else if(format==='json'&&this.depth<=0)this.close(end)
    else if(end-this.recordStart>=MiB||this.line-this.physical>=maxLines)
      this.close(end,'Record limit reached. Resumed at the next physical line.')
  }
  feed(bytes:Uint8Array,base:number,final=false){
    const format=this.config.format
    if(this.xml){
      this.xml.feed(bytes,base,final)
      this.rows=this.xml.rows
      return
    }
    // Search the entire chunk once. Searching each physical line to the end
    // of the chunk would make quote-free files quadratic.
    let quote=format==='delimited'?bytes.indexOf(34):-1
    for(let i=0;base+i===this.bomBytes&&i<bytes.length&&this.bomBytes<3;i++){
      if(bytes[i]!==bom[this.bomBytes])break
      this.bomBytes++
    }
    for(let p=0;p<bytes.length;){
      const lf=bytes.indexOf(10,p)
      const end=lf<0?bytes.length:lf
      if(format==='delimited'){
        let from=p
        while(quote>=0&&quote<end){
          if(quote>from){
            if(this.afterQuote)this.quoted=false
            this.afterQuote=false
            this.fieldStart=bytes[quote-1]===this.delimiter
          }
          if(this.quoted)this.afterQuote=!this.afterQuote
          else if(this.fieldStart||(base+quote===3&&this.bomBytes===3))this.quoted=true
          this.fieldStart=false
          from=quote+1
          quote=bytes.indexOf(34,from)
        }
        if(from<end){
          if(this.afterQuote)this.quoted=false
          this.afterQuote=false
          this.fieldStart=bytes[end-1]===this.delimiter
        }
      }else if(format==='json'){
        for(let i=p;i<end;i++){
          const c=bytes[i]
          if(this.escaped){this.escaped=false;continue}
          if(this.quoted&&c===92)this.escaped=true
          else if(c===34)this.quoted=!this.quoted
          else if(!this.quoted){
            if(c===123||c===91)this.depth++
            if(c===125||c===93)this.depth--
          }
        }
      }else{
        const n=Math.min(this.prefix.length-this.length,end-p)
        this.prefix.set(bytes.subarray(p,p+n),this.length)
        this.length+=n
      }
      if(lf>=0)this.finishLine(base+lf+1)
      p=end+1
    }
    if(final){
      const end=base+bytes.length
      if(this.lineStart<end)this.finishLine(end)
      this.close(end,format==='delimited'?'Unclosed quoted field':format==='json'?'Incomplete JSON structure':undefined)
    }
  }
}

export class RecordIndex{
  private offsets=new Float64Array(32768)
  private lines=new Float64Array(32768)
  private used=0
  private stride=512
  private scanner:Framer
  rows=0
  recoveries=0
  constructor(readonly config:Framing){
    this.scanner=new Framer(config,span=>{
      if(span.warning)this.recoveries++
      if(this.rows%this.stride===0){
        if(this.used===this.offsets.length){
          this.stride*=2
          this.used/=2
          for(let i=1;i<this.used;i++){
            this.offsets[i]=this.offsets[i*2]
            this.lines[i]=this.lines[i*2]
          }
        }
        this.offsets[this.used]=span.offset
        this.lines[this.used++]=span.physical
      }
      this.rows++
    })
  }
  feed(bytes:Uint8Array,base:number,final:boolean){this.scanner.feed(bytes,base,final)}
  // A restored index is complete. Its scanner is never fed again.
  snapshot(){
    return {stride:this.stride,offsets:this.offsets.slice(0,this.used),lines:this.lines.slice(0,this.used)}
  }
  static restore(config:Framing,rows:number,recoveries:number,stride:number,offsets:Float64Array,lines:Float64Array){
    const index=new RecordIndex(config)
    Object.assign(index,{rows,recoveries,stride,offsets,lines,used:offsets.length})
    return index
  }
  checkpoint(row:number,byte?:number){
    let i=Math.floor(row/this.stride)
    if(byte!==undefined){
      let lo=0,hi=this.used
      while(hi-lo>1){
        const mid=Math.floor((lo+hi)/2)
        if(this.offsets[mid]<=byte)lo=mid
        else hi=mid
      }
      i=lo
    }
    return {offset:this.offsets[i],physical:this.lines[i],number:i*this.stride}
  }
}

/** Replay a single sparse window. Decode only requested, bounded byte spans. */
export async function records(file:Blob,index:RecordIndex,first:number,alive:()=>boolean,byte?:number,count=pageSize){
  const anchor=index.checkpoint(first,byte)
  const spans:Span[]=[]
  const stop=Math.min(index.rows,first+count)
  const scanner=new Framer(index.config,span=>{
    if(byte!==undefined){
      if(span.offset<=byte&&byte<span.end)spans.push(span)
    }else if(span.number>=first&&span.number<stop)spans.push(span)
  },anchor.offset,anchor.physical,anchor.number)
  let pos=anchor.offset
  while(pos<file.size && (byte!==undefined?!spans.length:scanner.rows<stop)){
    const buf=new Uint8Array(await file.slice(pos,pos+256*1024).arrayBuffer())
    if(!alive())return []
    if(!buf.length)throw Error('Source changed during replay')
    scanner.feed(buf,pos,pos+buf.length===file.size)
    pos+=buf.length
  }
  if(!spans.length)return []
  const result:Line[]=[]
  let start=-1,window=new Uint8Array(0)
  for(const span of spans){
    const length=Math.min(lineLimit+2,span.end-span.offset)
    if(span.offset<start||span.offset+length>start+window.length){
      start=span.offset
      window=new Uint8Array(await file.slice(start,start+MiB).arrayBuffer())
      if(!alive())return []
    }
    const from=span.offset-start
    let buf=window.subarray(from,from+length)
    if(length===span.end-span.offset&&buf.at(-1)===10)buf=buf.subarray(0,buf.at(-2)===13?-2:-1)
    const clipped=buf.length>lineLimit
    const text=new TextDecoder('utf8',{ignoreBOM:true}).decode(buf.subarray(0,lineLimit),{stream:clipped})
    result.push({...span,text,clipped})
  }
  return result
}
