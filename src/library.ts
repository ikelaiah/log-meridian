import {validate,type Profile} from './parser.js'
import {operators} from './protocol.js'
import type {Query} from './query.js'

export const libraryBytes=4*1024*1024
export type Library<T>={
  kind:'queries'|'profiles',limit:number,read:(value:unknown,name:string)=>T
}

function fields(value:unknown,keys:string[]){
  if(!value||typeof value!=='object'||Array.isArray(value)||
    Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))
    throw Error('Invalid or unexpected library fields.')
}

function validTime(value:string){
  if(value==='')return true
  if(typeof value!=='string'||!/^(\d{4})-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?$/.test(value)||value.startsWith('0000'))return false
  const date=new Date(value+'Z')
  return Number.isFinite(date.getTime())&&date.toISOString().startsWith(value)
}

/** Validate the editable filter shape. The query worker checks RE2 and
 * numeric predicates when the user explicitly runs the query. */
export function readQuery(value:unknown):Query{
  fields(value,['rules','ignoreCase','any','from','to','split'])
  const q=value as Query
  const invalid=()=>Error('Invalid version 1 query.')
  if(typeof q.ignoreCase!=='boolean'||typeof q.any!=='boolean'||!Array.isArray(q.rules)||
    q.rules.length>8||![q.from,q.to,q.split].every(validTime))throw invalid()
  for(const r of q.rules){
    fields(r,['field','op','value'])
    if(!operators.includes(r.op)||typeof r.field!=='string'||typeof r.value!=='string'||
      r.field.length>260||r.value.length>(r.op==='regex'?256:1024)||/[\r\n]/.test(r.field+r.value))throw invalid()
  }
  return q
}

export const queries:Library<Query>={kind:'queries',limit:50,read:readQuery}
export const profiles:Library<Profile>={kind:'profiles',limit:32,read(value,name){
  const profile=validate(value)
  if(profile.name!==name)throw Error('Profile name differs from its library entry.')
  return profile
}}

/** Treat browser saves and imports identically. Validate the entire batch
 * before returning any entries to the editor or storage transaction. */
export function parseLibrary<T>(spec:Library<T>,json:string){
  if(typeof json!=='string'||json.length>libraryBytes||new TextEncoder().encode(json).length>libraryBytes)
    throw Error('Expected library JSON up to 4 MiB.')
  let data
  try{data=JSON.parse(json)}catch{throw Error('Invalid library JSON.')}
  if(data?.version!==1)throw Error('Unsupported library version. Expected version 1.')
  if(data.kind!==spec.kind)throw Error('Expected a '+spec.kind+' library.')
  fields(data,['version','kind','entries'])
  if(!Array.isArray(data.entries)||data.entries.length>spec.limit)throw Error('Library limit is '+spec.limit+' '+spec.kind+'.')
  const items=new Map<string,T>()
  for(const entry of data.entries){
    fields(entry,['name','value'])
    const {name,value}=entry
    if(typeof name!=='string'||!name.trim()||name.length>(spec.kind==='queries'?60:80)||/[\x00-\x1f]/.test(name))
      throw Error('Invalid or missing library name.')
    if(items.has(name))throw Error('Duplicate names in library.')
    items.set(name,spec.read(value,name))
  }
  return items
}

export function encodeLibrary<T>(spec:Library<T>,items:Map<string,T>){
  const entries=Array.from(items,([name,value])=>({name,value}))
  const json=JSON.stringify({version:1,kind:spec.kind,entries})
  parseLibrary(spec,json)
  return json
}
