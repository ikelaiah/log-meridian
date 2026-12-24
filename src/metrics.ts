import type {Observation} from './query.js'

export type Point={id:number,row:number}
type Group={label:string,count:number,first:Point,repeat?:Point}
class Counters{
  count=0
  errors=0
  samples=0
  values:number[]=[]
  private random=71
  private frequencies=new Map<number,number>()
  private exact=true

  add(event:Observation){
    this.count++
    if(event.error)this.errors++
    if(event.ms===undefined)return
    this.samples++
    if(this.exact){
      const n=this.frequencies.get(event.ms)
      if(n===undefined&&this.frequencies.size>=16384){
        this.frequencies.clear()
        this.exact=false
      }else this.frequencies.set(event.ms,(n??0)+1)
    }
    // Maintain a fallback from the first value, even if cardinality only rises late.
    if(this.values.length<16384)this.values.push(event.ms)
    else{
      this.random=(Math.imul(this.random,1664525)+1013904223)>>>0
      const index=Math.floor(this.random/4294967296*this.samples)
      if(index<this.values.length)this.values[index]=event.ms
    }
  }
  report(){
    const sorted=this.exact?Array.from(this.frequencies.keys()):this.values
    sorted.sort((a,b)=>a-b)
    const percentile=(p:number)=>{
      if(!this.exact)return sorted[Math.ceil(sorted.length*p)-1]
      let rank=Math.ceil(this.samples*p)
      for(const value of sorted){
        rank-=this.frequencies.get(value)!
        if(rank<=0)return value
      }
    }
    return {count:this.count,errors:this.errors,samples:this.samples,sampled:!this.exact,
      p50:percentile(.5),p95:percentile(.95),p99:percentile(.99)}
  }
}

function signature(message:string){
  return message.slice(0,512).replace(/^\[?\d{4}[-/]\d\d[-/]\d\d[T ]\d\d:\d\d:\d\d(?:[.,]\d+)?Z?\]?\s*/,'')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b|\b[0-9a-f]{12,}\b|\d+/gi,'#')
    .replace(/\s+/g,' ').trim().slice(0,180)||'(empty)'
}

/** One-pass, bounded analytics over matching logical rows in input order. */
export class Metrics{
  private totals=new Counters()
  private before=new Counters()
  private after=new Counters()
  private sources=new Map<number,number>()
  private duplicates=new Map<string,Group>()
  private templates=new Map<string,Group>()
  private clusters=new Map<string,Group>()
  private units=0
  private bins=new Map<number,number>()
  private width=1000
  private first=Infinity
  private last=-Infinity
  private unplaced=0
  private overflow=new Set<string>()
  private signatures=new Map<string,string>()
  constructor(private split?:number){}

  private group(map:Map<string,Group>,value:string,point:Point,kind:string){
    const prior=map.get(value)
    if(prior){
      prior.count++
      prior.repeat??=point
    }else if(map.size>=2048||(map===this.duplicates&&this.units+value.length>1048576)){
      this.overflow.add(kind)
    }else{
      if(map===this.duplicates)this.units+=value.length
      map.set(value,{count:1,label:value.slice(0,180),first:point})
    }
  }
  private bucket(time:number){
    this.first=Math.min(time,this.first)
    this.last=Math.max(time,this.last)
    while(Math.floor(this.last/this.width)-Math.floor(this.first/this.width)>=96){
      const coarser=new Map<number,number>()
      for(const [key,count] of this.bins){
        const merged=Math.floor(key/2)
        coarser.set(merged,(coarser.get(merged)??0)+count)
      }
      this.width*=2
      this.bins=coarser
    }
    const index=Math.floor(time/this.width)
    this.bins.set(index,(this.bins.get(index)??0)+1)
  }
  add(event:Observation,point:Point){
    this.totals.add(event)
    this.sources.set(point.id,(this.sources.get(point.id)??0)+1)
    if(event.time===undefined)this.unplaced++
    else{
      this.bucket(event.time)
      if(this.split!==undefined)(event.time<this.split?this.before:this.after).add(event)
    }
    let pattern=this.signatures.get(event.message)
    if(!pattern){
      pattern=signature(event.message)
      if(event.message.length<=180&&this.signatures.size<8192)this.signatures.set(event.message,pattern)
    }
    this.group(this.templates,pattern,point,'patterns')
    if(event.error)this.group(this.clusters,pattern,point,'error clusters')
    this.group(this.duplicates,event.text,point,'duplicates')
  }
  report(){
    const {width,first,last}=this
    const start=Math.floor(first/width)
    const counts=Array.from(this.bins.values()).sort((a,b)=>a-b)
    const typical=counts[Math.floor(counts.length/2)]
    const bins=[]
    for(let i=start;i<=Math.floor(last/width);i++){
      const count=this.bins.get(i)??0
      bins.push({time:i*width,count,spike:counts.length>=5&&count>=typical*3})
    }
    const rank=(groups:Group[])=>groups.sort((a,b)=>b.count-a.count).slice(0,20)
    const duplicates=Array.from(this.duplicates.values()).filter(g=>g.count>1)
    const rare=Array.from(this.templates.values()).filter(g=>g.count===1)
    return {total:this.totals.report(),before:this.before.report(),after:this.after.report(),split:this.split,
      sources:Array.from(this.sources),unplaced:this.unplaced,bins,width,overflow:Array.from(this.overflow),
      clusters:rank(Array.from(this.clusters.values())),duplicates:rank(duplicates),rare:rare.slice(0,20),
      duplicateRows:duplicates.reduce((n,g)=>n+g.count-1,0),rareCount:rare.length}
  }
}
export type Report=ReturnType<Metrics['report']>
