import {readFile} from 'node:fs/promises'
const r=JSON.parse(await readFile(process.argv[2]||'benchmarks/results/results.json','utf8'))
const seen=new Set()
r.runs=r.runs.filter(x=>{
 if(x.id===undefined) return true
 if(seen.has(x.id)){
   console.warn('Ignoring repeated job id',x.id,x.phase)
   return false
 }
 seen.add(x.id)
 return true
})
const q=(a,p=.5)=>a.slice().sort((a,b)=>a-b)[Math.max(0,Math.ceil(a.length*p)-1)]
const fmt=n=>Number.isFinite(n)?+n.toFixed(2):null
const MiB=1048576
const baseline=q(r.memory.filter(m=>m[1]==='idle').map(m=>m[3]))
function describe(label,runs,mem){
 const select=key=>runs.filter(x=>x.phase.endsWith('-'+key))
 const speed=k=>select(k).map(x=>fmt(x.total/MiB*1000/x.ms))
 const lat=runs.flatMap(x=>x.lat||[])
 const input=runs.flatMap(x=>x.inputLag||[])
 const lag=runs.flatMap(x=>x.lag||[])
 const priv=mem.map(m=>m[3])
 return {label,index: speed('index'),scanMs:select('index').map(x=>fmt(x.ms)),previewMs:select('index').map(x=>fmt(x.visibleMs)),
   searches:['absent','rare','frequent','dense','split'].map(speed),
   getN:lat.length,getMs:[.5,.95,.99,1].map(p=>fmt(q(lat,p))),
   inputN:input.length,inputMs:[.95,1].map(p=>fmt(q(input,p))),
   lagMs:[.95,1].map(p=>fmt(q(lag,p))),
   memoryN:mem.length,privateMiB:fmt(q(priv,1)/MiB),delta:fmt((q(priv,1)-baseline)/MiB),
   workingMiB:fmt(q(mem.map(m=>m[4]),1)/MiB),buffersMiB:fmt(Math.max(...runs.map(x=>x.peak||0))/MiB)}
}
if(process.argv[3]){
 const fresh=JSON.parse(await readFile(process.argv[3],'utf8'))
 for(const x of fresh.results) console.log('Independent index',x.mib,fmt(x.ms),fmt(x.mib*1000/x.ms),fmt(x.visibleMs))
}
console.log(r.date,r.browser,r.os,r.cpu,r.ram,r.complete,r.errors)
console.log('idle private MiB',fmt(baseline/MiB))
for(const key of ['100-','1024-','5120-','10240-','multi-','closed']){
 const group=r.runs.filter(x=>x.phase.startsWith(key))
 if(group.length||key==='closed') console.log(JSON.stringify(describe(key,group,r.memory.filter(x=>x[1].startsWith(key)))))
}
for(const x of r.runs){
 if(x.phase.includes('-raw-')||['multi-index','multi-search','replace','reopen'].includes(x.phase))
   console.log(x.phase,fmt(x.ms),fmt(x.total/MiB*1000/x.ms),x.hits,x.old)
 if(x.times) console.log('cancel n,p95,max',x.times.length,fmt(q(x.times,.95)),fmt(q(x.times,1)))
}
