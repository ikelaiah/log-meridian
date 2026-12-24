import {Index,Literal,MiB} from './engine.js'
import {BlockIndex,candidates,type Range} from './blocks.js'
import {countLF,firstRead,locate,readPage,scanSize,type HitBlock} from './pages.js'
import type {Request,Response,TimelineEvent} from './protocol.js'
import {candidate,interpret,recordClock,validateClock} from './time.js'
import {W3CIndex} from './web-logs.js'
import {analyse,metadata,parse,validate,type Analysis,type Profile} from './parser.js'
import {RecordIndex,grouped,records} from './framing.js'
import {traceFiles} from './whole-trace.js'
import {scanKey} from './scan-keys.js'
import {keys} from './correlation.js'
import {snapshotIndex,reuseIndex,type CachedIndex} from './index-cache.js'
import {reportRecord} from './report.js'

type Source={id:number,file:File,index:Index,bytes:number,last:number,done:boolean,sampled?:boolean,profile?:Profile,analysis?:Analysis,groups?:RecordIndex,w3c?:W3CIndex,blocks?:BlockIndex}
type Search={
  key:number, query:string, sources:Source[], matcher:Literal, ranges?:Range[],
  blocks:(HitBlock & {source:Source})[], total:number, line:number, offset:number, last:number
}
const files=new Map<number,Source>()
let paused=false, scanning=false, reading=false, locating=false
let search:Search|undefined
let page:Extract<Request,{op:'page'}>|undefined
let find:Extract<Request,{op:'find'}>|undefined
const send=(data:Response)=>self.postMessage(data)
const valid=(source:Source)=>files.get(source.id)===source
const available=(s:Source)=>s.groups?.rows??(s.index.rows+Number(!s.done && s.bytes>s.index.next))

function report(s:Source){
  send({op:'progress',id:s.id,rows:available(s),bytes:s.bytes,done:s.done,recoveries:s.groups?.recoveries})
}

function advance(s:Source,start:number,bytes:Uint8Array){
  const end=start+bytes.length
  if(s.done||start>s.bytes||end<s.bytes) return
  const initial=s.bytes===0
  if(initial){
    s.analysis=analyse(bytes.subarray(0,firstRead),s.file.name,end===s.file.size&&bytes.length<=firstRead,s.profile)
    if(s.analysis.layouts)s.w3c=new W3CIndex()
    if(grouped(s.analysis.profile))s.groups=new RecordIndex(s.analysis.profile)
    else if(s.file.size>=2*scanSize)s.blocks=new BlockIndex(s.analysis.profile.format==='mixed')
  }
  const remaining=bytes.subarray(s.bytes-start)
  if(s.w3c&&s.analysis){
    s.w3c.feed(remaining,s.index.rows,end===s.file.size)
    s.analysis.layouts=s.w3c.layouts
  }
  s.done=end===s.file.size
  if(s.groups)s.groups.feed(remaining,s.bytes,s.done)
  else{
    let longest=s.index.feed(remaining,s.bytes)
    if(s.done){
      longest=Math.max(longest,end-s.index.next)
      s.index.finish(end)
    }
    s.blocks?.feed(remaining,s.bytes,s.done?end:s.index.next,s.index.rows,longest)
    if(s.done&&s.blocks&&s.analysis){
      s.analysis.directory=s.blocks.finish()
      s.blocks=undefined
    }
  }
  if(s.analysis&&(initial||s.done&&(s.w3c||s.analysis.directory)))send({op:'analysis',id:s.id,analysis:s.analysis})
  s.bytes=end
  if(initial||s.done||performance.now()-s.last>=120){
    report(s)
    s.last=performance.now()
  }
}

function recordHits(job:Search,source:Source,bytes:Uint8Array){
  const {matcher,offset:start,line}=job
  const before=matcher.hits
  matcher.feed(bytes,start)
  const end=start+bytes.length
  if(matcher.hits>before){
    // Cap metadata even for extremely large files with matches in every block.
    if(job.blocks.length>=131072) throw Error('Too many matching blocks. Narrow the search to one source.')
    job.blocks.push({source,start,end,line,before,through:matcher.hits})
  }
  job.total+=bytes.length
  job.offset=end
  job.line+=countLF(bytes)
  if(end===source.file.size){
    job.sources.shift()
    job.ranges=undefined
    job.offset=job.line=matcher.matched=0
  }
  const done=!job.sources.length
  if(done||(!before&&matcher.hits)||performance.now()-job.last>=120){
    send({op:'search',key:job.key,total:job.total,hits:matcher.hits,done})
    job.last=performance.now()
  }
}

// Start at most one lookahead read while building a block summary. If a
// search replaces it or the source closes, its failure is still observed.
function readChunk(source:Source,start:number,end:number){
  const result=source.file.slice(start,end).arrayBuffer().then(
    data=>({data}),(error:unknown)=>({error}))
  return {source,start,end,result}
}
async function scan(){
  if(scanning) return
  scanning=true
  let ahead:ReturnType<typeof readChunk>|undefined
  try{
    while(true){
      const unfinished=paused?[]:[...files.values()].filter(s=>!s.done)
      const preview=unfinished.find(s=>!s.bytes)
      const job=!preview&&search?.sources.length?search:undefined
      const source=preview??job?.sources[0]??unfinished[0]
      if(!source) return
      try{
        let limit=source.file.size
        if(job&&source.done&&source.analysis?.directory){
          job.ranges??=(await candidates(source.file,source.analysis.directory,job.matcher.pattern,false)).reverse()
          if(!valid(source)||search!==job)continue
          while(job.ranges.length&&job.ranges.at(-1)!.end<=job.offset)job.ranges.pop()
          const next=job.ranges.at(-1)
          if(!next){
            job.total+=limit-job.offset
            job.offset=limit
            recordHits(job,source,new Uint8Array())
            continue
          }
          if(next.start>job.offset){
            job.total+=next.start-job.offset
            job.offset=next.start
            job.line=next.row
            job.matcher.matched=0
          }
          limit=next.end
        }
        const start=job?job.offset:source.bytes
        const end=Math.min(limit,start+(preview?firstRead:scanSize))
        const chunk=ahead?.source===source&&ahead.start===start&&ahead.end===end?
          ahead:readChunk(source,start,end)
        ahead=undefined
        const result=await chunk.result
        if(!valid(source)||(job&&search!==job)) continue
        if('error' in result)throw result.error
        const bytes=new Uint8Array(result.data)
        if(bytes.length!==end-start) throw Error('Incomplete read. Reopen the file.')
        if(!paused&&!job&&source.blocks&&end<limit)ahead=readChunk(source,end,Math.min(limit,end+scanSize))
        if(!paused) advance(source,start,bytes)
        if(job) recordHits(job,source,bytes)
      }catch(error){
        if(!valid(source)) continue
        if(job){
          if(search===job){
            search=undefined
            send({op:'error',key:job.key,message:String(error)})
          }
        }else{
          source.done=true
          send({op:'error',id:source.id,message:String(error)})
        }
      }
    }
  }finally{scanning=false}
}

// Each foreground queue coalesces fast wheel / keyboard input to its latest request.
async function pages(){
  if(reading) return
  reading=true
  try{
    while(page){
      const {id,first,token}=page
      page=undefined
      const s=files.get(id)
      if(!s) continue
      try{
        const alive=()=>valid(s)&&!page
        const lines=s.groups?await records(s.file,s.groups,first,alive):await readPage(s.file,s.index,first,alive,available(s))
        if(s.analysis&&alive()){
          const {profile,headers}=s.analysis
          for(const line of lines){
            if(line.clipped)line.warning='Oversized record. Fields withheld for this preview.'
            else if(profile.format!=='raw')line.parsed=parse(line.text,profile,headers,line.number,s.analysis.layouts)
          }
        }
        if(valid(s)&&!page) send({op:'page',id,lines,token})
      }catch(error){
        if(valid(s)) send({op:'error',id,message:String(error)})
      }
    }
  }finally{reading=false}
}

async function matches(){
  if(locating) return
  locating=true
  try{
    while(find){
      const {key,token,ordinal}=find
      find=undefined
      const job=search
      if(!job||key!==job.key) continue
      const block=job.blocks.find(b=>b.through>=ordinal)
      if(!block) continue
      try{
        const location=await locate(block.source.file,job.query,block,ordinal)
        const source=block.source
        if(source.groups&&job===search){
          const [record]=await records(source.file,source.groups,0,()=>job===search&&!find,location.offset)
          if(!record)continue
          location.line=record.number
        }
        if(job===search&&!find){
          const s=block.source
          if(!s.done) report(s)
          send({op:'found',key,token,ordinal,id:s.id,location})
        }
      }catch(error){
        if(search===job) send({op:'error',key,message:String(error)})
      }
    }
  }finally{locating=false}
}

// A report reads one selected record at a time from the live index.
// It never moves the viewer cursor or interrupts timeline and search jobs.
let evidenceToken=0
async function evidence({token,id,row,clock}:Extract<Request,{op:'evidence'}>){
  evidenceToken=token
  const s=files.get(id)
  const alive=()=>evidenceToken===token
  try{
    if(!s?.done||!s.analysis||row<0||row>=available(s))throw Error('Source unavailable')
    const active=()=>alive()&&valid(s)
    const [line]=s.groups?await records(s.file,s.groups,row,active,undefined,1):
      await readPage(s.file,s.index,row,active,row+1)
    if(!alive())return
    if(!line||line.number!==row||!valid(s))throw Error('Record unavailable')
    send({op:'evidence',token,record:reportRecord(line,s.analysis,clock)})
  }catch{
    if(alive())send({op:'evidence',token})
  }
}

let timelineToken=0
async function timeline({windows,token,match,seed}:Extract<Request,{op:'timeline'}>){
  timelineToken=token
  if(!windows.length)return
  const events:TimelineEvent[]=[]
  const total=windows.reduce((sum,w)=>sum+(files.get(w.id)?.file.size??0),0)
  let scanned=0,last=0,skipped=0
  try{
    if(seed){
      const sources=windows.map(({id,clock})=>{
        const source=files.get(id)
        if(!source?.analysis||!source.done)throw Error('Finish indexing before tracing files.')
        return {id,clock,file:source.file,analysis:source.analysis}
      })
      const active=()=>timelineToken===token&&sources.every(s=>files.get(s.id)?.file===s.file)
      let pass=0
      const trace=await traceFiles(sources,seed,match,active,p=>{
        if(pass===p.pass&&performance.now()-last<120)return
        pass=p.pass
        last=performance.now()
        send({op:'scanProgress',token,...p})
      })
      if(trace&&active())send({op:'timeline',token,events:trace.events,trace})
      return
    }
    for(const {id,start,count,clock} of windows){
      const s=files.get(id)
      if(!s?.analysis)throw Error('Source unavailable. Reopen the timeline.')
      const {profile,headers}=s.analysis
      const settings={...clock,field:clock.field||candidate(s.analysis)}
      validateClock(settings)
      const alive=()=>valid(s)&&timelineToken===token
      if(match){
        if(!s.done)throw Error('Finish indexing before scanning all files.')
        if(profile.format==='raw'){scanned+=s.file.size;continue}
        skipped+=await scanKey(s.file,id,s.analysis,settings,match,events,alive,bytes=>{
          if(performance.now()-last<120)return
          send({op:'scanProgress',token,bytes:scanned+bytes,total})
          last=performance.now()
        })
        if(!alive())return
        scanned+=s.file.size
        if(events.length>=10000)break
        continue
      }
      const end=Math.min(start+count,available(s))
      for(let first=start;first<end;){
        const lines=s.groups?await records(s.file,s.groups,first,alive):await readPage(s.file,s.index,first,alive,end)
        if(!alive())return
        if(!lines.length)throw Error('Could not read timeline window')
        for(const line of lines){
          if(line.number>=end)break
          first=line.number+1
          if(metadata(line.text,profile,line.number))continue
          const warning=line.clipped?'Oversized record':line.warning
          const parsed=warning?{fields:[],warning}:parse(line.text,profile,headers,line.number,s.analysis.layouts)
          events.push({id,row:line.number,preview:line.text.slice(0,150),keys:keys(parsed,s.analysis),...interpret(parsed,recordClock(parsed,settings,s.analysis))})
        }
      }
    }
    send({op:'timeline',token,events,limited:!!match&&events.length>=10000,skipped})
  }catch(error){
    if(token===timelineToken)send({op:'timeline',token,events:[],error:String(error)})
  }
}

let saving=0
async function saveIndex(id:number,token:number,fast:boolean){
  saving=token
  const s=files.get(id)
  try{
    if(!s?.done||!s.analysis)throw Error('Incomplete source')
    const index=await snapshotIndex({...s,analysis:s.analysis},bytes=>{
      if(token!==saving||!valid(s))throw Error('Cancelled')
      send({op:'indexProgress',id,token,bytes})
    },fast)
    if(token===saving)send({op:'savedIndex',token,index})
  }catch{
    if(token===saving)send({op:'savedIndex',token})
  }
}

// Only a staged workspace worker receives caches. Defer normal scanning until
// verification completes, then scan just the missing or incompatible sources.
async function restoreIndexes(indexes:CachedIndex[]){
  let i=0
  for(const s of files.values()){
    const entry=indexes[i++]
    if(!entry||!s.profile)continue
    const id=s.id
    try{
      const restored=await reuseIndex(entry,s.file,s.profile,bytes=>send({op:'indexProgress',id,bytes}))
      if(restored==='changed')return send({op:'changedIndex',id})
      if(!restored)continue
      Object.assign(s,restored,{done:true,bytes:s.file.size})
      send({op:'analysis',id,analysis:restored.analysis})
      send({op:'reusedIndex',id})
      report(s)
    }catch{
      return send({op:'error',id,message:'Index verification failed.'})
    }
  }
  void scan()
}

let seeking=0
async function seek(s:Source,offset:number,token:number){
  const generation=++seeking
  const alive=()=>valid(s)&&generation===seeking
  try{
    let row=0
    if(s.groups){
      const [record]=await records(s.file,s.groups,0,alive,offset)
      if(!record){
        if(alive())throw Error('Bookmark position is unavailable.')
        return
      }
      row=record.number
    }else{
      const idx=s.index
      let k=0,limit=idx.used
      while(limit-k>1){
        const mid=Math.floor((k+limit)/2)
        if(idx.offsets[mid]<=offset)k=mid
        else limit=mid
      }
      row=k*idx.stride
      for(let pos=idx.offsets[k];pos<offset&&alive();pos+=scanSize)
        row+=countLF(new Uint8Array(await s.file.slice(pos,Math.min(pos+scanSize,offset)).arrayBuffer()))
    }
    if(alive())send({op:'seek',id:s.id,row,token})
  }catch(error){if(alive())send({op:'error',id:s.id,message:String(error)})}
}

self.onmessage=({data:m}:MessageEvent<Request>)=>{
  switch(m.op){
    case 'evidence': return void evidence(m)
    case 'cancelEvidence': evidenceToken=m.token;return
    case 'cancelScan': timelineToken=m.token;return
    case 'timeline': return void timeline(m)
    case 'saveIndex': return void saveIndex(m.id,m.token,m.fast)
    case 'stopIndex': saving=m.token;return
    case 'add':
      for(const {id,file,profile} of m.files){
        if(files.size>=32) break
        // Keep checkpoints close together for random reads, then compact
        // within a fixed budget of 512 KiB or 2 MiB for large files.
        const index=new Index(file.size>=1024*MiB?262144:65536,128)
        files.set(id,{id,file,profile,index,bytes:0,last:0,done:false})
      }
      if(m.indexes)return void restoreIndexes(m.indexes)
      break
    case 'configure':{
      const s=files.get(m.id)
      if(!s?.analysis)return
      s.analysis.profile=validate(m.profile)
      send({op:'analysis',id:s.id,analysis:s.analysis})
      return
    }
    case 'seek':{
      const s=files.get(m.id)
      if(s)void seek(s,m.offset,m.token)
      return
    }
    case 'remove':
      search=undefined
      files.delete(m.id)
      break
    case 'pause': paused=m.paused; break
    case 'page': page=m; return void pages()
    case 'find': find=m; return void matches()
    case 'search': {
      search=undefined
      const sources=m.ids.map(id=>files.get(id)).filter((s):s is Source=>!!s)
      if(m.query && sources.length){
        if(m.query.length>4096||/[\r\n]/.test(m.query)){
          send({op:'error',key:m.key,message:'Use a single literal of up to 4096 characters.'})
          return
        }
        paused=false
        search={key:m.key,query:m.query,sources,matcher:new Literal(m.query),
          total:0,line:0,offset:0,last:-Infinity,blocks:[]}
      }
      break
    }
  }
  void scan()
}
