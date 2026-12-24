import {alias,type Analysis,type Parsed} from './parser.js'
import type {TimelineEvent as Event} from './protocol.js'

export const identifiers=['Transaction ID','Correlation ID','Request ID']
export type Key={role:string,field:string,value:string,manual:boolean}
export const same=(a:Key,b:Key)=>a.role===b.role&&a.value===b.value
export const label=(k:Key)=>k.role+'='+k.value
export const address=(e:Event)=>e.id+'/'+e.row

/** Retain complete, bounded values only. Parser overrides supersede aliases even on late fields. */
export function keys(parsed:Parsed,a:Analysis){
  const result:Key[]=[]
  if(parsed.warning)return result
  const mappings=a.profile.mappings
  for(const {name,value,type} of parsed.fields){
    const manual=Object.hasOwn(mappings,name)
    const role=manual?mappings[name]:alias(name)
    if(!role||!(identifiers.includes(role)||role==='Session ID'||role==='Shared value'))continue
    if(type==='null'||type==='boolean'||value.length>160||!value.trim()||/^(null|undefined|n\/a|-|unknown)$/i.test(value.trim()))continue
    if(parsed.fields.some(f=>f.name===name&&f.value!==value))continue
    result.push({role,field:name,value,manual})
    if(result.length===8)break
  }
  return result
}

export type Link={kind:'Selected'|'Verified ID'|'Inferred',parent?:Event,from?:Key,to?:Key,reason:string}
function conflict(a:Event,b:Event){
  const tx=(e:Event)=>e.keys.filter(k=>k.role==='Transaction ID')
  const x=tx(a),y=tx(b)
  return x.length&&y.length&&!x.some(k=>y.some(v=>same(k,v)))
}

export const maxHops=4
export const frequentLimit=100
/** A scan must finish counting each identifier across sources before any of
 * its matches can extend the path. Windows already contain their entire scope. */
export function exploration(completed:Set<string>,limited=false){
  return {completed,limited,pending:new Map<string,Key>(),frequent:0,conflicts:new Set<string>(),depthLimited:false}
}

/** Breadth-first paths. Context-only links cannot recruit more records. */
export function reconstruct(events:Event[],seed:Event,chosen:Key|undefined,nearMs:number,scan?:ReturnType<typeof exploration>){
  const links=new Map<string,Link>([[address(seed),{kind:'Selected',reason:'Starting record'}]])
  const buckets=new Map<string,Event[]>()
  for(const e of events)for(const k of e.keys){
    const key=label(k)
    if(!buckets.has(key))buckets.set(key,[])
    const group=buckets.get(key)!
    if(group.at(-1)!==e)group.push(e)
  }
  if(scan)for(const key of seed.keys){
    if((!chosen||same(chosen,key))&&!scan.completed.has(label(key)))scan.pending.set(label(key),key)
  }
  const visited=new Set<string>()
  const queue=[{event:seed,depth:0,transaction:seed}]
  for(const {event,depth,transaction} of queue){
    for(const from of event.keys){
      if(!identifiers.includes(from.role)||(!depth&&chosen&&!same(from,chosen)))continue
      const key=label(from)
      if(visited.has(key))continue
      visited.add(key)
      const incomplete=scan&&!scan.completed.has(key)
      if(incomplete){
        scan.pending.set(key,from)
        if(!scan.limited)continue
      }
      const group=buckets.get(key)??[]
      const broad=group.length>frequentLimit
      if(scan&&broad)scan.frequent++
      for(const other of group){
        if(links.has(address(other)))continue
        if(conflict(transaction,other)||conflict(event,other)){
          scan?.conflicts.add(address(other))
          continue
        }
        const to=other.keys.find(k=>same(k,from))!
        links.set(address(other),{kind:depth||broad||incomplete?'Inferred':'Verified ID',parent:event,from,to,
          reason:incomplete?'Partial scan · expansion stopped':broad?'Frequent ID · expansion stopped':
            depth?'Via '+(depth+1)+' ID matches':'Exact field match'})
        if(incomplete||broad)continue
        if(depth+1<maxHops){
          // Keep the first transaction constraint through intermediate rows with no transaction field.
          const pinned=transaction.keys.some(k=>k.role==='Transaction ID')?transaction:other
          queue.push({event:other,depth:depth+1,transaction:pinned})
        }else if(scan&&other.keys.some(k=>identifiers.includes(k.role)&&!scan.completed.has(label(k)))){
          scan.depthLimited=true
        }
      }
    }
  }
  for(const other of events){
    if(links.has(address(other)))continue
    const from=seed.keys.find(k=>(!chosen||same(chosen,k))&&!identifiers.includes(k.role)&&other.keys.some(v=>same(k,v)))
    if(conflict(seed,other)){
      if(from)scan?.conflicts.add(address(other))
      continue
    }
    if(from){
      links.set(address(other),{kind:'Inferred',parent:seed,from,to:other.keys.find(k=>same(k,from)),reason:'Shared context only'})
    }else if(nearMs>0&&seed.id!==other.id&&seed.ns!==undefined&&other.ns!==undefined){
      const delta=other.ns-seed.ns
      if((delta<0n?-delta:delta)<=BigInt(nearMs)*1000000n)
        links.set(address(other),{kind:'Inferred',parent:seed,reason:'Time only · '+Number(delta)/1e6+' ms from selection'})
    }
  }
  return links
}

type Anchor={reference:Event,target:Event,key:Key,delta:number}
function median(values:number[]){
  const sorted=values.sort((a,b)=>a-b),i=Math.floor(sorted.length/2)
  return (sorted[i]+sorted[sorted.length-1-i])/2
}

/** Compare one role at a time. Exclude reused IDs, including undated duplicates. */
export function compareClocks(events:Event[],reference:number,target:number,role:string){
  function unique(id:number){
    const byValue=new Map<string,Event|null>()
    for(const e of events){
      if(e.id!==id)continue
      const matches=e.keys.filter(k=>k.role===role)
      for(const k of matches)byValue.set(k.value,matches.length>1||byValue.has(k.value)?null:e)
    }
    return byValue
  }
  const left=unique(reference),right=unique(target)
  const anchors:Anchor[]=[]
  let rejected=0
  for(const [value,a] of left){
    if(!right.has(value))continue
    const b=right.get(value)
    if(!a||!b||a.ns===undefined||b.ns===undefined||conflict(a,b)){rejected++;continue}
    anchors.push({reference:a,target:b,key:a.keys.find(k=>k.role===role)!,delta:Number(b.ns-a.ns)/1e6})
  }
  if(!anchors.length)return {anchors,rejected}
  anchors.sort((a,b)=>Number(a.reference.ns!-b.reference.ns!))
  const start=anchors[0].reference.ns!
  const points=anchors.map(a=>({x:Number(a.reference.ns!-start)/1e6,y:a.delta}))
  const span=points.at(-1)!.x
  const offset=median(points.map(p=>p.y))
  if(new Set(points.map(p=>p.x)).size<5||span<60000)return {anchors,rejected,offset,span}

  // Bound pairwise Theil–Sen work, retaining the endpoints and sampling in time order.
  const sample=points.length<=96?points:Array.from({length:96},(_,i)=>points[Math.round(i*(points.length-1)/95)])
  const slopes:number[]=[]
  for(const [i,a] of sample.entries())for(let j=0;j<i;j++){
    const b=sample[j]
    if(a.x!==b.x)slopes.push((a.y-b.y)/(a.x-b.x))
  }
  if(!slopes.length)return {anchors,rejected,offset,span}
  const slope=median(slopes)
  const intercept=median(points.map(p=>p.y-slope*p.x))
  const mad=median(points.map(p=>Math.abs(p.y-intercept-slope*p.x)))
  const change=slope*span
  const signal=Math.abs(change)>=Math.max(1,6*mad)
  return {anchors,rejected,offset,span,trend:{ppm:slope*1e6,change,mad,signal}}
}
