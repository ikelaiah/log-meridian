import test from 'node:test'
import assert from 'node:assert/strict'
import {Index, Literal, retrieve, MiB} from '../dist/engine.js'
import {countLF, firstRead, locate, readPage, pageSize, lineLimit} from '../dist/pages.js'

function scan(bytes,step,cap=65536){
  const ix=new Index(cap)
  for(let i=0;i<bytes.length;i+=step) ix.feed(bytes.subarray(i,i+step),i)
  ix.finish(bytes.length)
  return ix
}
test('every small chunk size preserves byte ranges, LF, CRLF, final lines and invalid bytes',async()=>{
  for(const b of [Buffer.alloc(0),Buffer.from('\n'),Buffer.from('a\r\nb\n\n€𐍈\r\nx\r'),
    Buffer.from([97,255,10,240,159,10,13,10]),Buffer.from('東京\n🤝\n')]){
    const expected=[]
    for(let i=0,start=0;i<=b.length;i++){
      if(b[i]!==10&&i!==b.length) continue
      if(start===b.length) break
      const stop=i<b.length&&b[i-1]===13?i-1:i
      expected.push({row:expected.length,start,text:b.toString('utf8',start,stop),truncated:false})
      start=i+1
    }
    for(let step=1;step<=b.length+1;step++){
      const ix=scan(b,step,4)
      assert.equal(ix.rows,expected.length)
      const blob=new Blob([b])
      for(const row of expected)
        assert.deepEqual(await retrieve(blob,ix,row.row,()=>true),row)
      await assert.rejects(retrieve(blob,ix,ix.rows,()=>true))
    }
  }
})

test('randomized boundaries, overlapping literals, absent values and split UTF-8',()=>{
  let seed=123
  const random=()=>seed=(Math.imul(seed,1664525)+1013904223)>>>0
  const b=Buffer.from('aaaaa\r\n🚦END🚦END\nabcabcabcd'.repeat(40))
  for(const query of ['aaa','a','\r\n','🚦END','D🚦','none','abcd','abcabcabcd','abcabcabcde']){
    let count=0,first=b.indexOf(query)
    for(let i=first;i>=0;i=b.indexOf(query,i+1)) count++
    for(let k=0;k<50;k++){
      const m=new Literal(query)
      for(let i=0;i<b.length;){
        const part=b.subarray(i,i+1+random()%(k+1))
        m.feed(part,i)
        i+=part.length
      }
      assert.equal(m.hits,count)
      assert.equal(m.first,first)
    }
  }
  assert.throws(()=>new Literal(''))
})
test('checkpoint compaction retains exact retrieval and a fixed allocation',async()=>{
  const b=Buffer.from('x\n'.repeat(110000)+'end')
  const ix=scan(b,43,4)
  assert.equal(ix.rows,110001)
  assert.equal(ix.offsets.byteLength,32)
  assert.equal(ix.stride,32768)
  for(const row of [0,4095,4096,32768,65535,65536,109999,110000])
    assert.equal((await retrieve(new Blob([b]),ix,row,()=>true)).start,2*row)
})
test('oversize record preview stops early, skips blocked rows, honours cancellation',async()=>{
  const b=Buffer.from('a'.repeat(16383)+'😀'+'x'.repeat(3*MiB)+'\r\nnext')
  const ix=scan(b,33333)
  const file=new Blob([b])
  const r=await retrieve(file,ix,0,()=>true)
  assert.equal(r.text,'a'.repeat(16383))
  assert.ok(r.truncated)
  assert.equal((await retrieve(file,ix,1,()=>true)).text,'next')
  await assert.rejects(retrieve(file,ix,1,()=>false),/Cancelled/)
})
test('offsets retain precision beyond 32 bits',()=>{
  const ix=new Index()
  ix.feed(Buffer.from('\n'.repeat(4096)),2**32+500)
  assert.equal(ix.offsets[1],2**32+4596)
})

test('virtual pages preserve CRLF across reads and the last unterminated line',async()=>{
  const bytes=Buffer.from('x'.repeat(firstRead-1)+'\r\n🙂\n'+'z\n'.repeat(5000)+'tail')
  const file=new Blob([bytes])
  const ix=scan(bytes,59)
  const page=await readPage(file,ix,0,()=>true)
  assert.equal(page.length,pageSize)
  assert.equal(page[0].clipped,true)
  assert.equal(page[0].text.length,lineLimit)
  assert.deepEqual(page[1],{number:1,offset:firstRead+1,text:'🙂',clipped:false})
  const tail=await readPage(file,ix,ix.rows-1,()=>true)
  assert.equal(tail[0].text,'tail')
  assert.deepEqual(await readPage(file,ix,0,()=>false),[])
})

test('a provisional giant line can be viewed with just the first slice',async()=>{
  const bytes=Buffer.alloc(3*MiB,97)
  const ix=new Index()
  ix.feed(bytes.subarray(0,firstRead),0)
  let reads=0
  const page=await readPage(new Blob([bytes]),ix,0,()=>++reads===1,1)
  assert.equal(page[0].text,'a'.repeat(lineLimit))
  assert.equal(reads,1)
  assert.equal(ix.rows,0)
})

test('ordinal replay includes overlapping matches and split UTF-8 at every boundary',async()=>{
  for(const query of ['🚦END','aaa']){
    const bytes=Buffer.from('abc\n🚦END🚦END\naaaaa\nz')
    const file=new Blob([bytes])
    for(let split=1;split<bytes.length;split++){
      const matcher=new Literal(query)
      for(const [start,end] of [[0,split],[split,bytes.length]]){
        const before=matcher.hits
        matcher.feed(bytes.subarray(start,end),start)
        for(let ordinal=before+1;ordinal<=matcher.hits;ordinal++){
          const result=await locate(file,query,{start,end,before,through:matcher.hits,line:countLF(bytes,start)},ordinal)
          assert.equal(result.line,query==='aaa'?2:1)
          assert.equal(result.offset,bytes.indexOf(query)+(ordinal-1)*(query==='aaa'?1:Buffer.byteLength(query)))
          assert.ok(result.excerpt.startsWith(query))
        }
      }
    }
  }
})
