import {transaction} from './storage.js'

const libraries={database:'log-meridian-libraries',storeName:'libraries',
  unavailable:'Browser storage unavailable. Use tab saves or export individual JSON files.',
  quota:'Not enough browser space. Export your settings or remove unused library entries.'}

export function readLibrary(kind:string){
  return transaction('readonly',store=>{
    const request=store.get(kind)
    return ()=>request.result as unknown
  },libraries)
}

/** Compare inside the write transaction. An old dialog must never replace
 * edits made by another tab after the user reviewed the library. */
export async function writeLibrary(kind:string,previous:unknown,next?:string){
  const changed=await transaction('readwrite',store=>{
    const request=store.get(kind)
    // Non-text records cannot be valid libraries. Only allow a confirmed
    // cleanup if the record is still damaged, never overwrite a valid save.
    const stale=()=>request.result!==previous&&!(next===undefined&&previous!==undefined&&
      typeof previous!=='string'&&request.result!==undefined&&typeof request.result!=='string')
    let failure:unknown
    request.onsuccess=()=>{
      if(stale())return
      try{
        if(next===undefined)store.delete(kind)
        else store.put(next,kind)
      }catch(error){failure=error}
    }
    return ()=>({stale:stale(),failure})
  },libraries)
  if(changed.failure)throw changed.failure
  if(changed.stale)throw Error('Library changed in another tab. Reopen the library and try again.')
}
