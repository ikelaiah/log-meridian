import type {CachedIndex} from '../src/index-cache.js'

// User-requested snapshots have a separate lifetime from temporary UTC indexes.
const workspaces={database:'log-meridian-workspaces-v1',storeName:'workspaces',
  unavailable:'Browser storage unavailable. Use a workspace JSON file instead.',
  quota:'Insufficient browser space. Clear saved indexes or save without indexes.'}

/** Use independent version 1 databases so cleanup never crosses storage boundaries. */
export async function transaction<T>(mode:IDBTransactionMode,operation:(store:IDBObjectStore)=>()=>T,target=workspaces){
  const {database,storeName}=target
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const unavailable=()=>reject(Error(target.unavailable))
    let blocked=false
    let request:IDBOpenDBRequest
    try{request=indexedDB.open(database,1)}catch{unavailable();return}
    request.onblocked=()=>{blocked=true;unavailable()}
    request.onupgradeneeded=()=>request.result.createObjectStore(storeName)
    request.onerror=unavailable
    request.onsuccess=()=>blocked?request.result.close():resolve(request.result)
  })
  try{
    return await new Promise<T>((resolve,reject)=>{
      const tx=db.transaction(storeName,mode)
      tx.onabort=()=>reject(tx.error?.name==='QuotaExceededError'?
        Error(target.quota):
        tx.error??Error('Storage transaction cancelled.'))
      try{
        const result=operation(tx.objectStore(storeName))
        tx.oncomplete=()=>resolve(result())
      }catch(error){
        tx.abort()
        reject(error)
      }
    })
  }finally{db.close()}
}

// Keep v1 JSON records at string keys. Array keys cannot collide with names
// and let one transaction replace both the snapshot and its optional indexes.
const indexKey=(name:string)=>['indexes',name]
export async function list(){
  const keys=await transaction('readonly',store=>{
    const request=store.getAllKeys()
    return ()=>request.result
  })
  const indexed=new Set(keys.flatMap(k=>Array.isArray(k)&&k[0]==='indexes'?[k[1]]:[]))
  const saves=keys.filter((k):k is string=>typeof k==='string').map(name=>({name,indexed:indexed.has(name)}))
  return {saves,hasIndexes:indexed.size>0}
}
export function read(name:string){
  return transaction('readonly',store=>{
    const json=store.get(name),indexes=store.get(indexKey(name))
    return ()=>({json:json.result as unknown,indexes:indexes.result as unknown})
  })
}
export function save(name:string,json:string,replace:boolean,indexes?:CachedIndex[]){
  return transaction('readwrite',store=>{
    if(replace)store.put(json,name)
    else store.add(json,name)
    if(indexes)store.put(indexes,indexKey(name))
    else store.delete(indexKey(name))
    return ()=>undefined
  })
}
export function remove(name:string){
  return transaction('readwrite',store=>{
    store.delete(name)
    store.delete(indexKey(name))
    return ()=>undefined
  })
}
export function forgetIndexes(name?:string){
  return transaction('readwrite',store=>{
    // Array keys sort after strings, so this range covers every workspace name.
    store.delete(name===undefined?IDBKeyRange.bound(['indexes'],['indexes',[]]):indexKey(name))
    return ()=>undefined
  })
}
export function erase(){
  return transaction('readwrite',store=>{
    store.clear()
    return ()=>undefined
  })
}
