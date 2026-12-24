import {Index,MiB} from './engine.js'
import {firstRead,scanSize,countLF,readPage} from './pages.js'
import {maxBlocks,words,type Directory} from './blocks.js'
import {RecordIndex,grouped} from './framing.js'
import {analyse,type Profile,type Analysis} from './parser.js'
import {W3CIndex,directive} from './web-logs.js'

// Bump when the checkpoint, framing or block filter semantics change.
const version=1
const endian=new Uint8Array(new Uint16Array([1]).buffer)[0]
const maxOffsets=262144
const maxBytes=maxOffsets*8+maxBlocks*words*4
export type CachedIndex={meta:string,data:Blob,checksum:string,sampled?:boolean}
type Progress=(bytes:number)=>void
type Meta={
  version:number,endian:number,size:number,profile:string,content:string,
  rows:number,recoveries:number,used:number,stride:number,boundaries:Directory['boundaries'],layoutRows?:number[]
}
type Source={file:File,index:Index,groups?:RecordIndex,analysis:Analysis,sampled?:boolean}

async function digest(blob:Blob){
  const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
}
const profileKey=(p:Profile)=>digest(new Blob([JSON.stringify(p)]))

// Commit to every byte using ordered, fixed-size chunk digests. Only the final
// digest is stored. Read the first sample and W3C headers afresh for analysis.
async function verifyFile(file:File,progress:Progress,analysis?:Analysis){
  const w3c=analysis?.layouts?new W3CIndex():undefined
  const hashes:ArrayBuffer[]=[]
  let row=0,updated=0
  let buffer=await file.slice(0,firstRead).arrayBuffer()
  for(let start=0;start<file.size;){
    const end=Math.min(file.size,start+(start?scanSize:firstRead))
    if(buffer.byteLength!==end-start)throw Error('Incomplete source read.')
    if(w3c){
      const bytes=new Uint8Array(buffer)
      w3c.feed(bytes,row,end===file.size)
      row+=countLF(bytes)
    }
    // One read ahead overlaps file I/O and hashing. Observe both failures.
    const [hash,next]=await Promise.all([
      crypto.subtle.digest('SHA-256',buffer),
      end<file.size?file.slice(end,end+scanSize).arrayBuffer():undefined
    ])
    if(next)buffer=next
    hashes.push(hash)
    // Collapse each group of digests so even very large sources use constant space.
    if(hashes.length===1024){
      const prefix=await crypto.subtle.digest('SHA-256',await new Blob(hashes).arrayBuffer())
      hashes.splice(0,hashes.length,prefix)
    }
    start=end
    if(start===file.size||performance.now()-updated>120){
      progress(start)
      updated=performance.now()
    }
  }
  if(w3c&&analysis)analysis.layouts=w3c.layouts
  return digest(new Blob(hashes))
}

// Fast mode is restricted to immutable files. Include the modification time
// and the live layout definitions in the digest, without storing header text.
async function sampleDigest(file:File,analysis:Analysis){
  const count=64
  const width=firstRead
  const parts:BlobPart[]=[JSON.stringify([file.lastModified,analysis.layouts])]
  if(file.size<=count*width)parts.push(file.slice())
  else for(let i=0;i<count;i++){
    const start=Math.floor((file.size-width)*i/(count-1))
    parts.push(file.slice(start,start+width))
  }
  return digest(new Blob(parts))
}

/** Save only positions, summary filters and integrity metadata. */
export async function snapshotIndex({file,index,groups,analysis,sampled}:Source,progress:Progress,fast=false):Promise<CachedIndex>{
  if(sampled&&!fast)throw Error('Rebuild sampled indexes before switching to full verification.')
  const checkpoints=groups?.snapshot()
  const offsets=checkpoints?.offsets??index.offsets.slice(0,index.used)
  const directory=analysis.directory
  const header:Meta={version,endian,size:file.size,profile:await profileKey(analysis.profile),
    layoutRows:fast?analysis.layouts?.map(l=>l.row)??[]:undefined,
    content:fast?await sampleDigest(file,analysis):await verifyFile(file,progress),
    rows:groups?.rows??index.rows,recoveries:groups?.recoveries??0,
    used:offsets.length,stride:checkpoints?.stride??index.stride,boundaries:directory?.boundaries??[]}
  const meta=JSON.stringify(header)
  const data=new Blob([offsets,checkpoints?.lines??directory?.bits??new Blob()])
  return {meta,data,sampled:fast,checksum:await digest(new Blob([meta,data]))}
}
function integer(n:number,max:number){
  return Number.isSafeInteger(n)&&n>=0&&n<=max
}
function valid(m:Meta,length:number,size:number,logical:boolean){
  if(!m||m.version!==version||m.endian!==endian||m.size!==size||
    !integer(m.rows,size)||!integer(m.recoveries,m.rows)||!integer(m.used,logical?32768:maxOffsets)||
    typeof m.content!=='string'||!/^[a-f0-9]{64}$/.test(m.content)||
    !Number.isSafeInteger(m.stride)||m.stride<(logical?512:128)||!Number.isInteger(Math.log2(m.stride))||
    !Array.isArray(m.boundaries)||m.boundaries.length>maxBlocks)return false
  if(m.layoutRows!==undefined&&(!Array.isArray(m.layoutRows)||m.layoutRows.length>1025||
    m.layoutRows.some((row,i,rows)=>!integer(row,m.rows-1)||i>0&&row<=rows[i-1])))return false
  const expected=Math.ceil(m.rows/m.stride)
  if(logical)return m.used===expected&&!m.boundaries.length&&length===m.used*16
  // A trailing newline can itself create a checkpoint at EOF.
  if(!m.used||m.used<expected||m.used>Math.floor(m.rows/m.stride)+1||m.recoveries||
    length!==m.used*8+m.boundaries.length*words*4)return false
  let end=0,rows=0
  for(const b of m.boundaries){
    if(!b||!integer(b.end,size)||b.end<=end||!integer(b.rows,m.rows)||b.rows<=rows||
      typeof b.escaped!=='boolean'||typeof b.oversized!=='boolean'||
      b.mixedRisk!==undefined&&typeof b.mixedRisk!=='boolean')return false
    end=b.end
    rows=b.rows
  }
  return true
}
function ascending(values:Float64Array,limit:number,allowEqual=false){
  return values.every((n,i)=>integer(n,limit)&&(i?(allowEqual?n>=values[i-1]:n>values[i-1]):n===0))
}

async function decode(entry:CachedIndex,profile:Profile,size:number){
  if(!entry||typeof entry.meta!=='string'||entry.meta.length>512*1024||
    !(entry.data instanceof Blob)||entry.data.size>maxBytes)return
  const {meta,data,checksum}=entry
  if(await digest(new Blob([meta,data]))!==checksum)return
  const m:Meta=JSON.parse(meta)
  const logical=grouped(profile)
  if(!valid(m,data.size,size,logical)||!!entry.sampled!==(m.layoutRows!==undefined)||m.profile!==await profileKey(profile))return
  const offsets=new Float64Array(await data.slice(0,m.used*8).arrayBuffer())
  if(!ascending(offsets,size))return
  const index=new Index(1)
  let groups:RecordIndex|undefined,directory:Directory|undefined
  const extra=data.slice(m.used*8)
  if(logical){
    const lines=new Float64Array(await extra.arrayBuffer())
    // Sibling XML records can start on the same physical line.
    if(!ascending(lines,size,true))return
    groups=RecordIndex.restore(profile,m.rows,m.recoveries,m.stride,offsets,lines)
  }else{
    Object.assign(index,{offsets,used:m.used,stride:m.stride,rows:m.rows,next:size})
    if(m.boundaries.length)directory={boundaries:m.boundaries,bits:extra}
  }
  return {index,groups,directory,layoutRows:m.layoutRows,content:m.content}
}

/** An unusable cache can be rebuilt. A verified cache with a different
 * source digest indicates changed evidence and must stop restoration. */
export async function reuseIndex(entry:CachedIndex,file:File,profile:Profile,progress:Progress){
  let decoded
  try{decoded=await decode(entry,profile,file.size)}
  catch(error){
    if(error instanceof SyntaxError||error instanceof DOMException||error instanceof RangeError)return
    throw error
  }
  if(!decoded)return
  const head=new Uint8Array(await file.slice(0,firstRead).arrayBuffer())
  const analysis=analyse(head,file.name,file.size<=firstRead,profile)
  if(decoded.layoutRows){
    if(analysis.layouts){
      analysis.layouts=[]
      for(const row of decoded.layoutRows){
        const [line]=await readPage(file,decoded.index,row,()=>true)
        if(!line)return 'changed'
        directive(analysis.layouts,line.text.replace(/^\uFEFF/,''),row)
      }
    }
    if(await sampleDigest(file,analysis)!==decoded.content)return 'changed'
  }else if(await verifyFile(file,progress,analysis)!==decoded.content)return 'changed'
  analysis.directory=decoded.directory
  return {analysis,index:decoded.index,groups:decoded.groups,sampled:!!decoded.layoutRows}
}
