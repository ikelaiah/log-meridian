import type {Request,Response} from '../src/protocol.js'
import type {CachedIndex} from '../src/index-cache.js'
import type {Source} from './restore.js'
import {size} from './view.js'

let sequence=0

/** Snapshot the live worker serially. Never start a second index build. */
export function collectIndexes(worker:Worker,sources:Source[],signal:AbortSignal,progress:(text:string)=>void,fast:boolean){
  return new Promise<CachedIndex[]>((resolve,reject)=>{
    const indexes:CachedIndex[]=[]
    let token=0
    function finish(error?:Error){
      worker.removeEventListener('message',receive)
      worker.removeEventListener('error',failed)
      worker.removeEventListener('messageerror',failed)
      signal.removeEventListener('abort',cancel)
      if(error)reject(error)
      else resolve(indexes)
    }
    function failed(){finish(Error('Could not prepare indexes. Check your files or save without indexes.'))}
    function cancel(){
      worker.postMessage({op:'stopIndex',token:++sequence} satisfies Request)
      finish(Error('Cancelled.'))
    }
    function next(){
      const source=sources[indexes.length]
      if(!source)return finish()
      token=++sequence
      try{worker.postMessage({op:'saveIndex',token,id:source.id,fast} satisfies Request)}
      catch{failed()}
    }
    function receive({data:m}:MessageEvent<Response>){
      if((m.op!=='indexProgress'&&m.op!=='savedIndex')||m.token!==token)return
      if(m.op==='indexProgress'){
        const i=indexes.length
        progress('Checking source '+(i+1)+' of '+sources.length+' · '+size(m.bytes)+' of '+size(sources[i].file.size))
        return
      }
      if(!m.index)return failed()
      indexes.push(m.index)
      next()
    }
    if(signal.aborted)return finish(Error('Cancelled.'))
    signal.addEventListener('abort',cancel,{once:true})
    worker.addEventListener('message',receive)
    worker.addEventListener('error',failed)
    worker.addEventListener('messageerror',failed)
    next()
  })
}
