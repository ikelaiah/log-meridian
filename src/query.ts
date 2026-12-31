import {RE2JS} from 're2js'
import {alias,parse,roles,type Analysis,type Field} from './parser.js'
import {candidate,recordClock,queryInstant,type Clock} from './time.js'

import {operators} from './protocol.js'
export type Rule={field:string,op:typeof operators[number],value:string}
export type Query={rules:Rule[],any:boolean,ignoreCase:boolean,from:string,to:string,split:string}
export type QuerySource={file:File,id:number,analysis:Analysis,clock:Clock}
export type Observation={text:string,message:string,error:boolean,ms?:number,time?:number,subMs?:number}

function numeric(value:string){
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.trim())?Number(value):NaN
}
function predicate(rule:Rule,ignoreCase:boolean){
  const {op,value}=rule
  if(!operators.includes(op)||rule.field.length>260||value.length>1024)throw Error('Invalid filter or value too long.')
  if(op==='exists'||op==='missing')return ()=>true
  if(!value)throw Error('Enter a value for each filter or remove unused filters.')
  if(op==='regex'){
    if(value.length>256)throw Error('Limit regular expressions to 256 characters.')
    const pattern=RE2JS.compile(value,ignoreCase?RE2JS.CASE_INSENSITIVE:0)
    if(pattern.programSize()>1024||pattern.groupCount()>24)throw Error('Expression too complex. Simplify repetitions or groups.')
    // Repeated short labels (levels, hosts, status codes) need only one RE2 evaluation.
    const cache=new Map<string,boolean>()
    return (input:string)=>{
      if(input.length>80)return pattern.test(input)
      const prior=cache.get(input)
      if(prior!==undefined)return prior
      const result=pattern.test(input)
      if(cache.size<512)cache.set(input,result)
      return result
    }
  }
  if(op==='equals'||op==='contains'||op==='excludes'){
    const target=ignoreCase?value.toLowerCase():value
    return (input:string)=>{
      const s=ignoreCase?input.toLowerCase():input
      return op==='equals'?s===target:s.includes(target)
    }
  }
  const n=numeric(value)
  if(!Number.isFinite(n))throw Error('Comparison filters need a finite number.')
  return (input:string)=>{
    const v=numeric(input)
    return Number.isFinite(v)&&(op==='>'?v>n:op==='>='?v>=n:op==='<'?v<n:v<=n)
  }
}

function duration(field:Field){
  const m=field.value.trim().match(/^(\d+(?:\.\d+)?)\s*(ns|us|µs|ms|s)?$/i)
  if(!m)return
  const unit=m[2]?.toLowerCase()||field.name.toLowerCase().match(/(?:_|^)(ns|us|seconds)$/)?.[1]
  const scale=unit==='ns'?1e-6:unit==='us'||unit==='µs'?1e-3:unit==='s'||unit==='seconds'?1000:1
  const ms=Number(m[1])*scale
  if(Number.isFinite(ms))return ms
}

/** Datetime-local controls represent UTC, independently of machine locale. */
export function boundary(value:string){
  if(!value)return
  const time=Date.parse(value+'Z')
  if(!Number.isFinite(time))throw Error('Enter a valid UTC boundary.')
  return time
}
export function compileQuery(query:Query){
  if(query.rules.length>8)throw Error('Use up to eight filters.')
  const from=boundary(query.from),to=boundary(query.to),split=boundary(query.split)
  if(from!==undefined&&to!==undefined&&to<=from)throw Error('End must be later than start.')
  if(split!==undefined&&((from!==undefined&&split<=from)||(to!==undefined&&split>=to)))throw Error('Comparison time must lie within the search interval.')
  const rules=query.rules.map(r=>({...r,test:predicate(r,query.ignoreCase),
    semantic:r.field.startsWith('@')&&roles.some(name=>name===r.field.slice(1)),
    milliseconds:r.field==='@Duration'&&['>','>=','<','<='].includes(r.op)}))
  const literal=query.any||query.ignoreCase?'':rules.find(r=>r.op==='equals'||r.op==='contains')?.value??''
  // Derived fields and decoded entities need not appear literally on disk.
  const rawLiteral=query.any||query.ignoreCase?'':rules.find(r=>!r.field&&(r.op==='contains'||r.op==='equals'))?.value??''
  return {literal,rawLiteral,split,forSource({analysis:a,clock}:QuerySource){
    const {profile,headers}=a,mappings=profile.mappings
    const suggestions=new Map(a.fields.map(f=>[f.name,f.role??alias(f.name)]))
    for(const [field,role] of Object.entries(mappings))suggestions.set(field,role)
    function role(f:Field){
      if(suggestions.has(f.name))return suggestions.get(f.name)
      const value=alias(f.name)
      if(suggestions.size<512)suggestions.set(f.name,value)
      return value
    }
    const c={...clock,field:clock.field||candidate(a),shift:0}
    // Rotate two generations so a run of unique values cannot permanently
    // prevent later repeated timestamps from being cached.
    let times=new Map<string,{time?:number,subMs?:number}>()
    let previous:typeof times|undefined
    return (text:string,row:number):Observation|undefined=>{
      let parsed:ReturnType<typeof parse>|undefined
      const fields=()=>{
        parsed??=parse(text,profile,headers,row,a.layouts)
        return parsed.warning?[]:parsed.fields
      }
      function match(r:typeof rules[number]){
        if(!r.field)return r.op==='missing'?false:r.op==='excludes'?!r.test(text):r.test(text)
        let present=false
        for(const f of fields()){
          if(f.type==='null'||(r.semantic?role(f)!==r.field.slice(1):f.name!==r.field))continue
          present=true
          if(r.op==='missing')return false
          if(r.test(r.milliseconds?String(duration(f)):f.value))return r.op!=='excludes'
        }
        return !parsed?.warning&&(r.op==='missing'?!present:r.op==='excludes'&&present)
      }
      if(rules.length&&!(query.any?rules.some(match):rules.every(match)))return
      const data=fields()
      const selected=profile.format==='mixed'?recordClock(parsed!,c,a):c
      let stamp:Field|undefined,duplicate=false,level:string|undefined,latency:Field|undefined,message:string|undefined
      for(const f of data){
        if(f.name===selected.field){duplicate=!!stamp;stamp=f}
        if(f.type==='null')continue
        switch(role(f)){
          case 'Severity':level??=f.value.trim();break
          case 'Duration':latency??=f;break
          case 'Message':message??=f.value;break
        }
      }
      let time:number|undefined,subMs:number|undefined
      if(stamp&&stamp.type!=='null'&&!duplicate){
        const key=!c.time&&stamp.value.length<=150?stamp.value:''
        const cached=key?times.get(key)??previous?.get(key):undefined
        if(cached)({time,subMs}=cached)
        else{
          const ns=queryInstant(parsed!,selected,stamp.value)
          if(ns!==undefined){
            time=Number(ns/1000000n)-(ns<0n&&ns%1000000n?1:0)
            subMs=Number(ns-BigInt(time)*1000000n)
          }
          if(key){
            if(times.size===512){
              previous=times
              times=new Map()
            }
            times.set(key,{time,subMs})
          }
        }
      }
      if(from!==undefined&&(time===undefined||time<from)||to!==undefined&&(time===undefined||time>=to))return
      message??=text
      const error=level?/^(error|err|fatal|critical|crit|severe|panic|alert|emerg)$/i.test(level):/\b(error|fatal|critical|panic)\b/i.test(text)
      return {time,subMs,text,message,error,ms:latency&&duration(latency)}
    }
  }}
}
