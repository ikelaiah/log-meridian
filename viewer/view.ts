export const $=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T
export const input=(id:string)=>$<HTMLInputElement>(id)
export const button=(id:string)=>$<HTMLButtonElement>(id)
export const fmt=(n:number)=>n.toLocaleString('en-US')
export function size(n:number){
  const i=n?Math.min(3,Math.floor(Math.log2(n)/10)):0
  return (n/1024**i).toFixed(i?1:0)+' '+['B','KiB','MiB','GiB'][i]
}

const paths:Record<string,string>={
 forward:'M4 12h16m-7-7 7 7-7 7',
 report:'M5 2h10l4 4v16H5z M14 2v6h5 M9 12h6M9 16h6',workspace:'M3 4h7l2 2h9v14H3z M7 11h10M7 15h6',note:'M5 3h14v12l-6 6H5z M13 21v-6h6M8 8h8M8 12h4',
 panel:'M3 4h18v16H3z M9 4v16',folder:'M3 18V5h7l2 3h9v4M3 19l3-8h16l-3 8Z',
 shield:'M12 2L3 6v6q1 6 9 10 8-4 9-10V6ZM8 12l3 3 5-6',moon:'M20 15A9 9 0 019 3a9 9 0 1011 12Z',
 sun:'M17 12a5 5 0 11-10 0 5 5 0 0110 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
 keys:'M2 5h20v14H2zM6 9h.2m4 0h.2m4 0h.2m4 0h.2M6 12h.2m4 0h.2m4 0h.2m4 0h.2M8 15h8',
 clear:'M8 6h13M8 12h13M8 18h13M2 10l4 4m0-4-4 4',mark:'M6 3h12v18l-6-4-6 4Z',
 copy:'M8 8h12v13H8zM4 16V3h12',search:'M17 10a7 7 0 11-14 0 7 7 0 0114 0m-2 5 6 6',
 up:'M6 15l6-6 6 6',down:'M6 9l6 6 6-6',x:'M6 6l12 12M6 18 18 6',
 jump:'M20 5v9H4m6-6-6 6 6 6',book:'M12 6Q9 3 2 4v15q7-1 10 2 3-3 10-2V4q-7-1-10 2v15',
 file:'M5 2h9l5 5v15H5zM14 2v6h5M8 12h8m-8 4h6',table:'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11',
 json:'M9 3Q6 3 6 6v3q0 3-3 3 3 0 3 3v3q0 3 3 3M15 3q3 0 3 3v3q0 3 3 3-3 0-3 3v3q0 3-3 3'
}
export function icon(name:string){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  const path=document.createElementNS(svg.namespaceURI,'path')
  for(const [k,v] of Object.entries({d:paths[name],stroke:'currentColor',fill:'none','stroke-width':'1.7','stroke-linejoin':'round','stroke-linecap':'round'})) path.setAttribute(k,v)
  svg.append(path)
  return svg
}
export function decorate(){
  for(const el of document.querySelectorAll<HTMLElement>('[data-icon]')){
    el.prepend(icon(el.dataset.icon!))
    if(el.ariaLabel) el.title=el.ariaLabel
  }
}
export function formatText(el:HTMLElement,text:string,query:string){
  el.replaceChildren()
  const severity=/\b(INFO|WARN|ERROR|DEBUG|FAIL|FATAL|WARNING)\b/.exec(text)
  if(!query && severity){
    const span=document.createElement('span')
    const word=severity[0]
    span.className=/ERROR|FAIL|FATAL/.test(word)?'error':word.startsWith('WARN')?'warn':word.toLowerCase()
    span.textContent=word
    el.append(text.slice(0,severity.index),span,text.slice(severity.index+word.length))
    return
  }
  let from=0
  for(let n=0;query && n<64;n++){
    const at=text.indexOf(query,from)
    if(at<0) break
    const mark=document.createElement('mark')
    mark.textContent=query
    el.append(text.slice(from,at),mark)
    from=at+query.length
  }
  el.append(text.slice(from))
}

export function examples(){
  const entries=[
    'INFO   [gateway]   POST /v1/checkout  request=req-82f1',
    'DEBUG  [auth]      Session validated  user=usr-428',
    'INFO   [cart]      Loaded 3 items  cart=crt-1892',
    'INFO   [orders]    Created order  order=ORD-4231  total=148.50',
    'DEBUG  [inventory] Checking availability  warehouse=SYD-02',
    'INFO   [inventory] Reserved 3 items  ttl=300s',
    'INFO   [payments]  Authorisation started  transaction=TX-88492',
    'WARN   [payments]  Upstream response delayed  elapsed=2000ms',
    'DEBUG  [payments]  Waiting for ledger  activity=AC-991',
    'ERROR  [payments]  Ledger lock timeout  transaction=TX-88492  elapsed=5000ms',
    'WARN   [orders]    Rolling back order  order=ORD-4231',
    'INFO   [inventory] Released reservation  warehouse=SYD-02',
    'ERROR  [gateway]   POST /v1/checkout  502  request=req-82f1',
    'INFO   [audit]     Failure recorded  ticket=INC-782',
    'INFO   [health]    GET /ready  200  latency=8ms'
  ]
  const raw=Array.from({length:180},(_,i)=>{
    const time=new Date(Date.UTC(2026,4,4,10,14,20)+Math.floor(i/15)*18000+[0,14,31,65,80,97,126,2126,3299,5126,5153,5174,5202,5310,7200][i%15])
    const event=entries[i%15].replace('88492',String(88492+Math.floor(i/15))).replace('AC-991','AC-'+(991+Math.floor(i/15)))
    return time.toISOString().slice(0,-1).replace('T',' ')+'  '+event
  })
  return [new File([raw.join('\n')],'checkout-api.log'),
    new File(['event_time,priority,payment_ref,activity,description\r\n04/05/2026 10:14:20.128,INFO,TX-88492,AC-991,Authorisation started\r\n04/05/2026 10:14:25.131,ERROR,TX-88492,AC-991,"Timeout, ledger failed\r\nWaited 5000 ms before rollback"'],'payments.csv'),
    new File(['{"ts":1777889660129,"activity":"AC-991","message":"Acquiring lock"}\n{"ts":1777889665129,"level":"ERROR","operation":"AC-991","wait_ms":5000,"details":{"reason":"Lock timeout"}}'],'ledger.jsonl')]
}
