const $=id=>document.getElementById(id)
const worker=new Worker('dist/worker.js',{type:'module'})
let seq=0,pending,opened=[],stamp
const bar=document.querySelector('progress')
const now=()=>performance.now()
function run(op,args={}) {
  const start=now(),id=++seq
  pending?.resolve({superseded:true})
  if(['index','search','raw','open','close'].includes(op)) {
    bar.value=0
    $('out').textContent=''
  }
  $('status').textContent=op+'…'
  return new Promise((resolve,reject)=>{
    pending={resolve,reject}
    let visibleMs=null
    worker.onerror=e=>reject(Error(e.message))
    worker.onmessage=({data:d})=>{
      if(d.id!==seq) return
      if(d.total!==undefined) bar.value=d.total
      if(d.type==='progress'){
        $('status').textContent=op+' · '+d.total.toLocaleString()+' bytes · '+(d.hits??d.rows??0).toLocaleString()+' '+(op==='search'?'hits':'rows in source')
        if(d.preview){
          $('out').textContent=d.preview
          requestAnimationFrame(()=>requestAnimationFrame(()=>{visibleMs=now()-stamp}))
        }
        return
      }
      pending=null
      if(d.type==='error') return reject(Error(d.message))
      const ms=now()-start
      $('status').textContent=op+' · '+ms.toFixed(1)+' ms'+
        (d.hits!==undefined?' · '+d.hits.toLocaleString()+' occurrences':'')+
        (d.stats?.length?' · '+d.stats.map(x=>x.rows.toLocaleString()+' rows').join(' / '):'')
      if(d.text!==undefined) $('out').textContent='Byte '+d.start+'\n'+d.text+(d.truncated?'… [preview]':'')
      resolve({...d,ms,visibleMs})
    }
    worker.postMessage({id,op,...args})
  })
}
function action(p){p.catch(e=>$('status').textContent=e.message)}
function select(files){
  stamp=now()
  opened=Array.from(files)
  bar.max=opened.reduce((n,f)=>n+f.size,0)||1
  $('source').replaceChildren(...opened.map(f=>new Option(f.name)))
  return run(opened.length?'open':'close',{files:opened})
}
window.lab={run,select}
$('files').onchange=()=>{window.ready=select($('files').files).then(d=>d.superseded?d:run('index')); action(window.ready)}
$('scan').onclick=()=>action(run('index'))
$('close').onclick=()=>{$('files').value='';action(select([]))}
$('cancel').onclick=()=>action(run('cancel'))
$('get').onclick=()=>action(run('get',{source:$('source').selectedIndex,row:$('row').valueAsNumber}))
$('search').onclick=()=>action(run('search',{query:$('query').value}))
