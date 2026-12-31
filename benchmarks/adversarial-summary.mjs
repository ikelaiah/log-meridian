import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

function distribution(values){
  const sorted=values.toSorted((a,b)=>a-b)
  const mid=Math.floor(sorted.length/2)
  return {min:sorted[0],median:(sorted[mid]+sorted[sorted.length-1-mid])/2,max:sorted.at(-1)}
}
const paths=process.argv.slice(2)
assert.ok(paths.length===1||paths.length===2,'Supply baseline JSON and optionally candidate JSON')
const reports=await Promise.all(paths.map(async path=>JSON.parse(await readFile(path,'utf8'))))
const [base,candidate]=reports
if(candidate){
  assert.equal(!!candidate.diagnostics,!!base.diagnostics,'Separate diagnostic and timing samples')
  for(const key of ['browser','playwright','os','cpu','origin'])assert.equal(candidate[key],base[key],key)
}
function group(report){
  assert.ok(report.runs.length,'Missing measurements')
  assert.deepEqual(report.errors,[])
  const groups=new Map()
  for(const run of report.runs){
    if(run.status!=='passed'){
      console.error('Incomplete',run.name,run.mib,run.error)
      process.exitCode=1
      continue
    }
    for(const {policy,queries} of run.policies??[]){
      for(const q of queries)run[policy+(q.bounded?'RangeMs':'AllMs')]=q.ms
    }
    const key=run.name+' '+run.mib+' MiB'
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(run)
  }
  return groups
}
const [before,after]=reports.map(group)
if(after)assert.deepEqual(new Set(after.keys()),new Set(before.keys()))
for(const [name,runs] of before){
  const other=after?.get(name)
  for(const run of [...runs,...(other||[])])assert.equal(run.sha256,runs[0].sha256,name)
  console.log(name,'samples',runs.length,other?.length??'')
  const rows=[]
  for(const key of ['firstMs','indexMs','indexMiBs','traceMs','totalMs','traceBytes','navigationMs','directoryBytes','cancelMs','AAllMs','ARangeMs','BAllMs','BRangeMs','CAllMs','CRangeMs']){
    if(!runs.every(run=>Number.isFinite(run[key])))continue
    const a=distribution(runs.map(r=>r[key]))
    const row={key,...a}
    if(other){
      assert.ok(other.every(r=>Number.isFinite(r[key])))
      const b=distribution(other.map(r=>r[key]))
      Object.assign(row,{candidateMin:b.min,candidateMedian:b.median,candidateMax:b.max,
        delta:b.median-a.median,changePercent:a.median?100*(b.median-a.median)/a.median:null})
    }
    rows.push(row)
  }
  console.table(rows)
}
