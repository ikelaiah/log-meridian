import { Index, Literal, retrieve, MiB } from './engine.js'
let active=0
const indexes=new Map<File,Index>()
let files:File[]=[]
self.onmessage=async ({data:m}:MessageEvent)=>{
  const {id,op,chunk=4*MiB,source=0}=m
  active=id
  const alive=()=>active===id
  const send=(type:string,data:object={})=>{if(alive()) self.postMessage({id,type,...data})}
  try{
    if(op==='open'||op==='close'){
      files=m.files||[]
      indexes.clear()
      return send('done',{sources:files.length})
    }
    if(op==='cancel') return send('done')
    if(!files.length || files.length>32) throw Error('Select 1–32 files')
    if(op==='get'){
      const file=files[source], index=indexes.get(file)
      if(!index) throw Error('Finish indexing first')
      return send('done',await retrieve(file,index,m.row,alive))
    }
    if(!['index','raw','search'].includes(op)||!Number.isInteger(chunk)||chunk<1||chunk>16*MiB)
      throw Error('Invalid scan')
    const match=op==='search'?new Literal(m.query):null
    let total=0, last=-Infinity, peak=0, checksum=0, firstMs:number|null=null
    const stats=[],start=performance.now()
    for(const file of files){
      const idx=op==='index'?new Index():null
      if(idx) indexes.delete(file)
      if(match) match.matched=0
      for(let base=0;base<file.size;base+=chunk){
        const b=new Uint8Array(await file.slice(base,base+chunk).arrayBuffer())
        if(!alive()) return
        if(b.length!==Math.min(chunk,file.size-base)) throw Error('Short read')
        const bytes=b.length+(indexes.size+(idx?1:0))*524288+
          (match?match.pattern.byteLength+match.failure.byteLength:0)
        peak=Math.max(peak,bytes)
        checksum+=b[0]+b[b.length-1]
        idx?.feed(b,base)
        match?.feed(b,total)
        total+=b.length
        const now=performance.now()
        const first=!!match&&match.hits>0&&firstMs===null
        if(first) firstMs=now-start
        if(now-last>=100||first){
          const preview=last===-Infinity&&idx?
            new TextDecoder().decode(b.subarray(0,Math.min(2048,b.length)),{stream:true}):undefined
          send('progress',{total,hits:match?.hits,rows:idx?.rows,preview})
          last=now
        }
      }
      if(idx){
        idx.finish(file.size)
        indexes.set(file,idx)
        stats.push({rows:idx.rows,checkpoints:idx.used,stride:idx.stride})
      }
    }
    send('done',{total,stats,checksum,firstMs,hits:match?.hits,first:match?.first,peak})
  } catch(e){send('error',{message:String(e)})}
}
