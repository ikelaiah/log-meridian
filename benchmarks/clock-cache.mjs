import assert from 'node:assert/strict'
import {compileQuery} from '../dist/query.js'
import {profile} from '../dist/parser.js'

// Each case starts a new checker. Use eight recurring named instants
// either side of the cache limit to isolate admission from parsing.
const analysis={profile:profile('jsonl'),headers:[],fields:[]}
const clock={field:'ts',zone:'',time:'',order:'',fold:'',unit:'',shift:0}
const query={rules:[],any:false,ignoreCase:false,from:'',to:'',split:''}
const cases=[
  ['unique Z',0,8192,'Z',0],
  ['unique offset',0,8192,'+02:00',2],
  ['unique UTC',0,8192,'[UTC]',0],
  ['early recurring',0,8,'[Asia/Tokyo]',9],
  ['late recurring',2048,8,'[Asia/Tokyo]',9]
]
const row=(i,suffix)=>JSON.stringify({ts:'2025-01-01T12:00:00.'+String(i).padStart(9,'0')+suffix})
for(const [name,warm,distinct,suffix,hours] of cases){
  const lines=Array.from({length:8192},(_,i)=>row(i%distinct,suffix))
  const ms=Date.UTC(2025,0,1,12-hours)
  const samples=[]
  for(let trial=0;trial<4;trial++){
    const check=compileQuery(query).forSource({analysis,clock})
    for(let i=0;i<warm;i++)check(row(i,'Z'),i)
    const start=performance.now()
    for(const [i,line] of lines.entries()){
      const result=check(line,warm+i)
      assert.equal(result.time,ms)
      assert.equal(result.subMs,i%distinct)
    }
    if(trial)samples.push(+(performance.now()-start).toFixed(2))
  }
  console.log(name,samples)
}
