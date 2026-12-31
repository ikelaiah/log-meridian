// Executed by Playwright in the viewer page before its scripts load.
export function capture(diagnostics){
  function count(){
    let current
    const send=self.postMessage.bind(self),slice=File.prototype.slice
    function start(pass,keys){
      current={pass,keys,start:performance.now(),reads:{}}
      if(self.profileTrace)current.profile=self.profileTrace={}
    }
    function finish(){
      if(current)send({op:'sample',...current,ms:performance.now()-current.start})
      current=undefined
    }
    self.addEventListener('message',({data})=>{
      if(data.op==='add')start(0,0)
      if(data.op==='timeline')finish()
    })
    File.prototype.slice=function(...args){
      const part=slice.apply(this,args)
      if(current){
        const read=current.reads[this.name]??={bytes:0,calls:0}
        read.bytes+=part.size
        read.calls++
      }
      return part
    }
    self.postMessage=data=>{
      if(data.op==='scanProgress'&&data.pass!==current?.pass){
        finish()
        start(data.pass,data.keys)
      }
      if(data.op==='timeline')finish()
      send(data)
    }
  }
  // Optional diagnostics only. Wrap the unminified bundle inside its closure.
  // Recursive mixed parser invocations are charged once to the outer call.
  function instrument(){
    self.profileTrace={}
    function timed(name,fn){
      let active=false
      return function(...args){
        if(active)return fn.apply(this,args)
        const metric=self.profileTrace[name]??={calls:0,ms:0}
        metric.calls++
        active=true
        const start=performance.now()
        try{return fn.apply(this,args)}
        finally{metric.ms+=performance.now()-start;active=false}
      }
    }
    parse=timed('parse',parse)
    keys=timed('keys',keys)
    interpret=timed('interpret',interpret)
    reconstruct=timed('reconstruct',reconstruct)
    TextDecoder.prototype.decode=timed('decode',TextDecoder.prototype.decode)
    const original=candidates
    candidates=async function(...args){
      const ranges=await original(...args)
      const boundaries=args[1].boundaries
      let start=0,i=0,accepted=0
      for(const {end} of boundaries){
        while(i<ranges.length&&ranges[i].end<=start)i++
        if(i<ranges.length&&ranges[i].start<end)accepted++
        start=end
      }
      self.profileTrace.directory={accepted,rejected:boundaries.length-accepted,ranges:ranges.length}
      return ranges
    }
  }
  const create=URL.createObjectURL
  URL.createObjectURL=function(blob){
    if(blob.type==='text/javascript'&&!window.benchURL){
      const wrap=body=>create.call(URL,new Blob(['('+count.toString()+')();\n',body],{type:blob.type}))
      window.benchURL=diagnostics?blob.text().then(source=>{
        const end=source.lastIndexOf('})();')
        if(end<0)throw Error('Worker bundle is incompatible with profiling')
        return wrap(source.slice(0,end)+'('+instrument.toString()+')();'+source.slice(end))
      }):wrap(blob)
    }
    if(blob.type==='text/javascript'&&window.captureQuery){
      window.queryURL=create.call(URL,blob)
      window.captureQuery=false
    }
    return create.call(URL,blob)
  }
}

// Use a separate instance of the exact worker embedded in the standalone HTML.
export async function measure({profiles,groups,cancel}){
  const worker=new Worker(await window.benchURL)
  const input=document.querySelector('#bench')
  const files=Array.from(input.files,(file,id)=>({id,file,profile:profiles[id]}))
  const samples=[],done=new Set(),analysis=[]
  const clock={field:'ts',time:'',order:'',zone:'',fold:'',unit:'',shift:0}
  const windows=files.map(({id})=>({id,clock,start:0,count:1}))
  let firstMs
  const now=()=>performance.now()
  function ask(job,accept){
    return new Promise((resolve,reject)=>{
      worker.onerror=e=>reject(Error(e.message))
      worker.onmessage=({data:d})=>{
        if(d.op==='error'||d.error)return reject(Error(d.message||d.error))
        if(d.op==='sample')samples.push(d)
        if(d.op==='analysis')analysis[d.id]=d.analysis
        if(accept(d))resolve(d)
      }
      worker.postMessage(job)
    })
  }
  try{
    const begin=now()
    await ask({op:'add',files},d=>{
      if(d.op!=='progress')return false
      if(d.id===0)firstMs??=now()-begin
      if(d.done)done.add(d.id)
      return done.size===files.length
    })
    const indexMs=now()-begin
    const directory=analysis[0].directory
    if(groups){
      const policies=[]
      for(const [policy,order,fold] of [['A','',''],['B','DMY','earlier'],['C','MDY','later']]){
        const setting={...clock,field:'eventTime',order,zone:order?'UTC':'',fold}
        const windows=groups.map(start=>({id:0,count:16,start,clock:setting}))
        const timeline=await ask({op:'timeline',token:1,windows},d=>d.op==='timeline')
        const instants=timeline.events.map(({row,ns})=>({row,ns:ns?.toString()}))
        const queries=[]
        for(const bounded of [false,true]){
          const from='2025-01-01T00:00:00',to='2025-01-01T00:00:01'
          const query={rules:[],ignoreCase:false,any:false,from:bounded?from:'',to:bounded?to:'',split:bounded?'':to}
          const sources=[{id:0,clock:setting,file:files[0].file,analysis:analysis[0]}]
          const active=new Worker(window.queryURL)
          try{
            const start=now()
            const {report,hits,skipped}=await new Promise((resolve,reject)=>{
              active.onerror=e=>reject(Error(e.message))
              active.onmessage=({data})=>{
                if(data.kind==='error')reject(Error(data.message))
                if(data.kind==='result')resolve(data)
              }
              active.postMessage({sources,query})
            })
            queries.push({bounded,ms:now()-start,skipped,count:report.total.count,unplaced:report.unplaced,
              before:report.before.count,after:report.after.count,histogram:report.bins.reduce((n,b)=>n+b.count,0),
              first:hits.map(h=>[h.id,h.row,h.time??null])})
          }finally{active.terminate()}
        }
        policies.push({policy,instants,queries})
      }
      return {policies,samples,indexMs,firstMs}
    }
    const seed=(await ask({op:'timeline',windows:[windows[1]],token:1},d=>d.op==='timeline')).events[0]
    const start=now()
    const {trace}=await ask({op:'timeline',token:2,windows,seed},d=>d.op==='timeline')
    const traceMs=now()-start
    const {events,links,...stats}=trace
    const evidence=events.map(({id,row,keys})=>{
      const {parent,kind,to,reason}=links.get(id+'/'+row)
      return {id,row,keys,kind,to,reason,parent:parent&&[parent.id,parent.row]}
    })
    const last=events.filter(e=>e.id===0).at(-1)
    const nav=now()
    const line=last&&(await ask({op:'page',id:0,first:last.row,token:3},d=>d.op==='page')).lines[0]
    const navigationMs=now()-nav
    const timedSamples=samples.slice()
    let restart,cancelMs
    if(cancel){
      await ask({op:'timeline',windows,token:4,seed},d=>d.op==='scanProgress'&&d.token===4)
      const at=now()
      worker.postMessage({op:'cancelScan',token:5})
      const next=await ask({op:'timeline',windows:[windows[1]],token:6},d=>d.op==='timeline')
      cancelMs=now()-at
      if(next.token!==6)throw Error('Stale trace after cancel')
      restart=next.events.map(e=>[e.id,e.row])[0]
    }
    return {firstMs,indexMs,traceMs,navigationMs,cancelMs,restart,offset:line?.offset,number:line?.number,
      blocks:directory.boundaries.length,directoryBytes:directory.bits.size,samples:timedSamples,stats,evidence}
  }finally{worker.terminate()}
}
