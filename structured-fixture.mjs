import {open,statfs,unlink} from 'node:fs/promises'
import {join} from 'node:path'

const MiB=1048576
// Every group contains all parser families, including two syslog dialects.
export const mixedKinds=['xml','iis','access','nginx','syslog','jsonl','text','syslog']
function mixedRow(i,id){
  const time='2026-05-04T12:34:56Z'
  return [
    '<event timestamp="'+time+'"><requestId>'+id+'</requestId><message>Paid &amp; logged 東京</message></event>',
    '2026-05-04 12:34:56 192.0.2.1 GET /checkout 200 123 '+id,
    '192.0.2.2 - - [04/May/2026:12:34:56 +0000] "GET /'+id+' HTTP/1.1" 200 234 "-" "Test agent"',
    '2026/05/04 12:34:56 [error] 78#1: *42 upstream timed out '+id+', client: 192.0.2.3, server: app',
    '<14>1 '+time+' host api 47 PAY [meta@123 requestId="'+id+'"] Payment €',
    JSON.stringify({ts:time,requestId:id,msg:'Record 🚦'}),
    time+' INFO requestId='+id+' checkout',
    '<11>May  4 12:34:56 host api[41]: timeout '+id
  ][i%mixedKinds.length]
}

// Fixed widths make row counts and absolute addresses independent of the parser.
export async function structuredFixture(dir,mib,csv=false,mixed=false){
  const path=join(dir,mib+(mixed?'.mixed.log':csv?'.csv':'.jsonl'))
  const disk=await statfs(dir)
  if(disk.bavail*disk.bsize<(mib+2048)*MiB) throw Error('Allow 2 GiB of additional disk space')
  const bytes=Buffer.alloc(MiB,32)
  const starts=[]
  for(let i=0;i<4096;i++){
    const level=i%16?'INFO':'WARN'
    const time=i%2?'04/05/2026 12:34:56':'2026-05-04T12:34:56Z'
    const id='B00000-'+String(i).padStart(4,'0')
    const message='Payment € 東京 🚦 '+i
    const text=mixed?mixedRow(i,id):csv?[time,level,id,'"'+message+', line one\nline ""two""'].join(','):
      JSON.stringify({eventTime:time,priority:level,context:{requestId:id,user:'person'+i},msg:message,...(i%3?{}:{elapsed_ms:i})})
    const row=Buffer.from(text)
    const base=i*256
    starts.push(base+row.indexOf(id)+1)
    row.copy(bytes,base)
    if(csv) bytes[base+254]=34
    bytes[base+255]=10
  }
  const first=Buffer.from(bytes.subarray(0,256))
  const file=await open(path,'wx')
  try{
    try{
      for(let m=0;m<mib;m++){
        const tag=Buffer.from(String(m).padStart(5,'0'))
        for(const start of starts) bytes.set(tag,start)
        if((csv||mixed) && !m){
          bytes.fill(32,0,255)
          bytes.write(mixed?'#Fields: date time c-ip cs-method cs-uri-stem sc-status time-taken x-request-id':'log_date,priority,request_id,description',0)
        }
        for(let n=0;n<MiB;) n+=(await file.write(bytes,n,MiB-n)).bytesWritten
        if((csv||mixed) && !m) first.copy(bytes)
      }
    }finally{await file.close()}
  }catch(error){await unlink(path);throw error}
  return path
}
