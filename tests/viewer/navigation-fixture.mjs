// Exercise navigation and cross-file tracing with unplaced timestamps.
export function navigationFiles(){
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
