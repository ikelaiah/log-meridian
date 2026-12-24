import type {Request,Response} from '../src/protocol.js'
import type {Analysis} from '../src/parser.js'
import type {CachedIndex} from '../src/index-cache.js'
import type {Workspace} from '../src/workspace.js'
import {fmt,size} from './view.js'

export type Source={
  id:number,file:File,bytes:number,rows:number,top:number,selected:number,
  marks:Set<number>,anchors:Map<number,number>,notes:Map<number,string>,
  done:boolean,sampled?:boolean,analysis?:Analysis,error?:string,recoveries?:number
}
export function newSource(file:File,id:number):Source{
  return {id,file,bytes:0,rows:0,top:0,selected:0,marks:new Set(),anchors:new Map(),notes:new Map(),done:false}
}

// Build in isolation. The live worker stays available until all counts
// and byte anchors agree. The caller takes ownership only on success.
export function prepare(worker:Worker,w:Workspace,items:Source[],signal:AbortSignal,progress:(s:string)=>void,indexes?:CachedIndex[]){
  let reused=0
  return new Promise<number>((resolve,reject)=>{
    const anchors=w.sources.flatMap((s,i)=>s.bookmarks.map(b=>({source:items[i],...b})))
    const total=items.reduce((sum,s)=>sum+s.file.size,0)
    let index=0
    function finish(error?:unknown){
      signal.removeEventListener('abort',cancel)
      worker.onmessage=worker.onerror=worker.onmessageerror=null
      if(error){worker.terminate();reject(error)}
      else resolve(reused)
    }
    function cancel(){finish(Error('Restore cancelled.'))}
    function send(request:Request){
      try{worker.postMessage(request)}catch(error){finish(error)}
    }
    function next(){
      const entry=anchors[index]
      if(!entry)return finish()
      progress('Checking bookmark '+(index+1)+' of '+anchors.length+'…')
      send({op:'seek',id:entry.source.id,offset:entry.offset,token:index})
    }
    if(signal.aborted)return cancel()
    signal.addEventListener('abort',cancel,{once:true})
    worker.onerror=worker.onmessageerror=()=>finish(Error('Could not rebuild the workspace index.'))
    worker.onmessage=({data:m}:MessageEvent<Response>)=>{
      if(m.op==='changedIndex')return finish(Error('Source content changed or modification time differs. Select the original logs. Your current session is unchanged.'))
      if(m.op==='reusedIndex'){
        const i=items.findIndex(s=>s.id===m.id)
        items[i].sampled=indexes?.[i]?.sampled
        reused++
        return
      }
      if(m.op==='indexProgress'){
        const i=items.findIndex(s=>s.id===m.id)
        if(i>=0)progress('Validating source '+(i+1)+' of '+items.length+' · '+size(m.bytes)+' of '+size(items[i].file.size))
        return
      }
      if(m.op==='error')return finish(Error('Cannot read a source. Check that the logs have not changed.'))
      if(m.op==='seek'){
        const b=anchors[index]
        if(!b||m.token!==index||b.source.id!==m.id||m.row>=b.source.rows||b.row>=0&&b.row!==m.row)
          return finish(Error('A bookmark no longer points to its saved record.'))
        b.source.anchors.set(b.offset,m.row)
        b.source.marks.add(m.row)
        if(b.note)b.source.notes.set(b.offset,b.note)
        index++
        return next()
      }
      if(m.op!=='analysis'&&m.op!=='progress')return
      const i=items.findIndex(s=>s.id===m.id)
      const s=items[i]
      if(!s)return finish(Error('Unexpected workspace source.'))
      if(m.op==='analysis'){s.analysis=m.analysis;return}
      Object.assign(s,{bytes:m.bytes,rows:m.rows,done:m.done,recoveries:m.recoveries})
      const bytes=items.reduce((sum,item)=>sum+item.bytes,0)
      progress('Rebuilding indexes · '+size(bytes)+' of '+size(total)+' · '+fmt(items.filter(s=>s.done).length)+' of '+items.length+' sources ready')
      if(!s.done)return
      const saved=w.sources[i]
      if(!s.analysis||saved.rows!==s.rows)return finish(Error('Record count differs. Choose the original logs.'))
      s.selected=saved.selected
      s.top=saved.top
      if(items.every(item=>item.done))next()
    }
    send({op:'add',indexes,files:items.map(({id,file},i)=>({id,file,profile:w.sources[i].profile}))})
  })
}
