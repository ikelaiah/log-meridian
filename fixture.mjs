import { open, statfs } from 'node:fs/promises'
import { join } from 'node:path'
export const MiB = 2**20
export const crossing = 'SPLIT🚦END'

// Every pair occupies 512 bytes. The final row has no newline.
// Numbered blocks and local row ids expose offset wrapping and stale reads.
function template() {
  const b = Buffer.alloc(MiB,46), offsets = []
  for(let i=0;i<4096;i++){
    const p = Math.floor(i/2)*512 + (i%2 ? 160+(i*71)%192 : 0)
    offsets.push(p)
    b.write('EVENT 00000/'+String(i).padStart(4,'0')+' '+(i%16?'INFO ':'WARN ')+'café 東京 😀 ',p)
    if(i) b.write(i%3?'\n':'\r\n',p-(i%3?1:2))
  }
  b[MiB-1]=10
  return {b, offsets}
}
export async function generate(dir,mib) {
  const {b,offsets} = template()
  const path=join(dir,mib+'.log'), s=await statfs(dir)
  if(s.bavail*s.bsize < (mib+1536)*MiB) throw Error('Insufficient free space')
  const f=await open(path,'wx')
  const samples=[]
  let seed=731
  const rows=new Set([0,1,4095,4096,mib*4096-1])
  for(const m of [2048,4096,mib/2]) if(m<mib)
    for(let j=-2;j<=2;j++) rows.add(m*4096+j)
  for(let k=0;k<100;k++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    rows.add(Math.floor(seed/2**32*mib*4096))
  }
  try {
    for(let m=0;m<mib;m++){
      const tag=Buffer.from(String(m).padStart(5,'0'))
      for(const p of offsets) b.set(tag,p+6)
      if(m===mib-1){
        b[MiB-1]=46
        b.write('UNIQUE_FINAL',MiB-32)
      }
      // Literal spans 4 MiB, inside the four-byte traffic light.
      if(m===3) b.set(Buffer.from(crossing).subarray(0,7),MiB-7)
      if(m===4) {
        b.set(Buffer.from(crossing).subarray(7),0)
        b[5]=10
        b.write('EVENT',6)
      }
      for(const row of rows) if(Math.floor(row/4096)===m){
        const i=row%4096,p=m===4&&i===0?6:offsets[i]
        const e=b.indexOf(10,p)
        const text=b.toString('utf8',p,e<0?MiB:e-(b[e-1]===13?1:0))
        samples.push({row,start:m*MiB+p,text:e<0&&m===3?text.slice(0,-1)+'🚦END':text})
      }
      let pos=0
      while(pos<b.length) pos+=(await f.write(b,pos,b.length-pos)).bytesWritten
      if(m===3||m===4) template().b.copy(b)
    }
  } finally {await f.close()}
  return {path,mib,samples}
}
