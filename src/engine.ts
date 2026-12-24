export const MiB = 1048576

// Retain every other checkpoint if the fixed budget fills.
export class Index {
  offsets: Float64Array
  used = 1
  rows = 0
  next = 0
  constructor(capacity=65536,public stride=4096) {
    this.offsets = new Float64Array(capacity)
  }
  feed(bytes: Uint8Array, base: number) {
    let p = 0,longest=0
    while ((p = bytes.indexOf(10,p)) !== -1) {
      const next=base + ++p
      longest=Math.max(longest,next-this.next)
      this.next=next
      if (++this.rows % this.stride) continue
      if (this.used === this.offsets.length) {
        this.stride *= 2
        this.used /= 2
        for (let i=1;i<this.used;i++) this.offsets[i]=this.offsets[2*i]
      }
      this.offsets[this.used++] = this.next
    }
    return longest
  }
  finish(size: number) {
    if (this.next < size) this.rows++
  }
}

// Streaming KMP. Use native byte search whenever no prefix is pending.
export class Literal {
  pattern: Uint8Array
  failure: Uint32Array
  matched = 0
  hits = 0
  first = -1
  constructor(query: string) {
    if (!query || query.length>4096) throw Error('Enter 1–4096 characters')
    const a=this.pattern=new TextEncoder().encode(query)
    const t=this.failure=new Uint32Array(a.length)
    for(let i=1,j=0;i<a.length;i++){
      while(j && a[i]!==a[j]) j=t[j-1]
      if(a[i]===a[j]) j++
      t[i]=j
    }
  }
  feed(bytes:Uint8Array,base:number, onHit?:(offset:number)=>void) {
    const a=this.pattern,t=this.failure
    let j=this.matched
    for(let i=0;i<bytes.length;i++){
      if(!j && (i=bytes.indexOf(a[0],i))<0) break
      while(j && bytes[i]!==a[j]) j=t[j-1]
      if(bytes[i]===a[j]) j++
      if(j===a.length){
        const offset=base+i+1-j
        if(!this.hits++) this.first=offset
        onHit?.(offset)
        j=t[j-1]
      }
    }
    this.matched=j
  }
}

export async function retrieve(file:Blob,index:Index,row:number,alive:()=>boolean,limit=16384) {
  if(!Number.isSafeInteger(row)||row<0||row>=index.rows) throw Error('Row outside completed index')
  const block=Math.floor(row/index.stride)
  let base=index.offsets[block], skip=row%index.stride
  let start=base,n=0
  const buf=new Uint8Array(limit+1)
  function result(eol:boolean) {
    const size=n-(eol&&buf[n-1]===13?1:0)
    const truncated=size>limit
    const text=new TextDecoder().decode(buf.subarray(0,Math.min(size,limit)),{stream:truncated})
    return {row,start,text,truncated}
  }
  while(base<file.size){
    const b=new Uint8Array(await file.slice(base,base+MiB).arrayBuffer())
    if(!alive()) throw Error('Cancelled')
    let p=0
    while(skip){
      const end=b.indexOf(10,p)
      if(end<0) break
      p=end+1
      start=base+p
      skip--
    }
    if(!skip){
      const end=b.indexOf(10,p)
      const len=(end<0?b.length:end)-p
      const take=Math.min(len,buf.length-n)
      buf.set(b.subarray(p,p+take),n)
      n+=take
      if(take<len||end>=0) return result(take===len)
    }
    base+=b.length
  }
  return result(false)
}
