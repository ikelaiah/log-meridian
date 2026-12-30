// Executed by Playwright in the viewer page before its scripts load.
export function capture(){
  function count(){
    let current
    const send=self.postMessage.bind(self),slice=File.prototype.slice
    function start(pass,keys){
      current={pass,keys,start:performance.now(),reads:{}}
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
  const create=URL.createObjectURL
  URL.createObjectURL=function(blob){
    if(blob.type==='text/javascript'&&!window.benchURL){
      window.benchURL=create.call(URL,new Blob(['('+count.toString()+')();\n',blob],{type:blob.type}))
    }
    return create.call(URL,blob)
  }
}

// Use a separate instance of the exact worker embedded in the standalone HTML.
export async function measure({profiles,rows}){
  const worker=new Worker(window.benchURL)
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
    return {firstMs,indexMs,traceMs,navigationMs:now()-nav,offset:line?.offset,number:line?.number,
      blocks:directory.boundaries.length,directoryBytes:directory.bits.size,samples,stats,evidence}
  }finally{worker.terminate()}
}
