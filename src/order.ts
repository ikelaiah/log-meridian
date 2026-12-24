// A key consists of UTC milliseconds, sub-millisecond nanos + source,
// logical row and byte offset. Pack preview length into the second word.
// All integer components stay exact even beyond the 32-bit file boundary.
const words=4,lengthBase=32768,sourceBase=32
const maxRuns=1024
export type Position={source:number,row:number,offset:number,length:number,time?:number,subMs:number}
type Block={run:number,key:number,length:number,first:Float64Array,before:number}
export type Blocks={
  put:(first:number,data:Float64Array[])=>Promise<void>
  get:(keys:number[])=>Promise<Float64Array[]>
  close:()=>void
}

function compare(a:Float64Array,i:number,b:Float64Array,j:number){
  if(a[i]!==b[j])return a[i]<b[j]?-1:1
  return Math.floor(a[i+1]/lengthBase)-Math.floor(b[j+1]/lengthBase)||a[i+2]-b[j+2]
}
function sortedIndices(data:Float64Array){
  const indices=new Uint32Array(data.length/words)
  let ordered=true
  for(let i=0;i<indices.length;i++){
    indices[i]=i*words
    if(ordered&&i&&compare(data,indices[i-1],data,indices[i])>0)ordered=false
  }
  if(!ordered)indices.sort((a,b)=>compare(data,a,data,b))
  return indices
}
function unpack(data:Float64Array,i:number):Position{
  const time=data[i],packed=Math.floor(data[i+1]/lengthBase)
  return {time:time===Infinity?undefined:time,subMs:Math.floor(packed/sourceBase),source:packed%sourceBase,
    row:data[i+2],offset:data[i+3],length:data[i+1]%lengthBase}
}

/** Sorted runs with one resident lower bound per block. No second full-size merge file. */
export class TimeOrder{
  private data:Float64Array
  private used=0
  private pending:Float64Array[]=[]
  private runs=0
  private directory:Block[]=[]
  private store?:Blocks
  private resident:Float64Array[]=[]
  private last=-1
  private pageData:Position[]=[]
  count=0
  constructor(private open?:()=>Promise<Blocks>,private capacity=262144,private blockSize=512){
    this.data=new Float64Array(capacity*words)
  }
  add(source:number,row:number,offset:number,length:number,time?:number,subMs=0){
    if(this.used===this.capacity)this.seal()
    const i=this.used++*words
    this.data[i]=time??Infinity
    this.data[i+1]=(subMs*sourceBase+source)*lengthBase+length
    this.data[i+2]=row
    this.data[i+3]=offset
    this.count++
  }
  private seal(){
    if(!this.used)return
    if(this.runs>=maxRuns)throw Error('Time index run limit reached. Narrow the query.')
    if(!this.open&&this.count>=this.capacity&&this.runs)throw Error('Enable temporary storage for larger time indexes.')
    const order=sortedIndices(this.data.subarray(0,this.used*words))
    for(let n=0;n<this.used;n+=this.blockSize){
      const length=Math.min(this.blockSize,this.used-n)
      const block=new Float64Array(length*words)
      for(let j=0;j<length;j++){
        const k=order[n+j]
        for(let w=0;w<words;w++)block[j*words+w]=this.data[k+w]
      }
      this.directory.push({key:this.directory.length,run:this.runs,length,first:block.slice(0,words),before:0})
      this.pending.push(block)
    }
    this.used=0
    this.runs++
  }
  async drain(){
    if(!this.pending.length)return
    if(!this.open)throw Error('More than 262,144 matches. Enable temporary storage or narrow the query.')
    this.store??=await this.open()
    await this.store.put(this.directory.length-this.pending.length,this.pending)
    this.pending=[]
  }
  async finish(){
    this.seal()
    this.data=new Float64Array()
    if(this.runs<=1){
      this.resident=this.pending
      this.pending=[]
    }else await this.drain()
    this.directory.sort((a,b)=>compare(a.first,0,b.first,0))
    let before=0
    for(const block of this.directory){
      block.before=before
      before+=block.length
    }
  }
  get diskBytes(){return this.store?this.count*words*8:0}
  close(){this.store?.close()}

  async page(start:number,size:number){
    if(!Number.isSafeInteger(start)||start<0||start>=this.count)return []
    if(this.last>=0&&start>=this.last&&start+size<=this.last+this.pageData.length)
      return this.pageData.slice(start-this.last,start-this.last+size)
    const dir=this.directory
    // At a pivot's first key, every earlier block except the last one
    // in each run is entirely smaller. Thus the rank uncertainty is
    // at most one block per run, even with ties and short final blocks.
    const prior=new Map<number,Block>()
    let i=0
    while(i+1<dir.length&&dir[i+1].before<=start){
      prior.set(dir[i].run,dir[i])
      i++
    }
    let base=dir[i].before
    const selected=[...prior.values()]
    for(const b of selected)base-=b.length
    const end=start+Math.max(size,this.blockSize)
    while(i<dir.length&&dir[i].before<end+this.runs*this.blockSize)selected.push(dir[i++])
    const blocks=this.store?await this.store.get(selected.map(b=>b.key)):selected.map(b=>this.resident[b.key])
    const merged=new Float64Array(blocks.reduce((sum,b)=>sum+b.length,0))
    let at=0
    for(const block of blocks){merged.set(block,at);at+=block.length}
    const sorted=sortedIndices(merged)
    this.last=start
    this.pageData=Array.from(sorted.subarray(start-base,end-base),n=>unpack(merged,n))
    return this.pageData.slice(0,size)
  }
}

/** Session-specific IndexedDB scratch space, containing positions only. */
export async function openBlocks(name:string):Promise<Blocks>{
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open(name,1)
    request.onupgradeneeded=()=>request.result.createObjectStore('positions')
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
  function transaction(mode:IDBTransactionMode,work:(s:IDBObjectStore)=>void){
    return new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('positions',mode)
      tx.oncomplete=()=>resolve()
      tx.onabort=()=>reject(tx.error??Error('Temporary index transaction cancelled'))
      work(tx.objectStore('positions'))
    })
  }
  return {
    put:(first,data)=>transaction('readwrite',s=>data.forEach((block,i)=>s.put(block,first+i))),
    async get(keys){
      const values:Float64Array[]=[]
      await transaction('readonly',s=>keys.forEach((key,i)=>{
        const request=s.get(key)
        request.onsuccess=()=>{values[i]=request.result}
      }))
      return values
    },
    close:()=>db.close()
  }
}
