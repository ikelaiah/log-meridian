import type {Point,Report} from '../src/metrics.js'
import type {Query} from '../src/query.js'
import {$,fmt} from './view.js'

export type OpenRow=(point:Point)=>void
const ms=(n:number|undefined)=>n===undefined?'—':Number(n.toPrecision(5))+' ms'
export const utc=(ms:number)=>new Date(ms).toISOString()

export function drawReport(r:Report,jump:OpenRow,name:(id:number)=>string){
  const report=$('report')
  report.replaceChildren()
  function line(tag:string,text:string){
    const el=document.createElement(tag)
    el.textContent=text
    report.append(el)
    return el
  }
  line('h2','Event frequency · UTC')
  if(r.bins.length){
    const chart=line('div','')
    chart.id='histogram'
    const highest=Math.max(...r.bins.map(b=>b.count))
    const inspect=line('p','')
    for(const bin of r.bins){
      const bar=document.createElement('button')
      bar.style.setProperty('--height',Math.max(1,bin.count*100/highest)+'%')
      const label=utc(bin.time)+' · '+fmt(bin.count)+' events'+(bin.spike?' · spike':'')
      bar.title=bar.ariaLabel=label
      bar.className=bin.spike?'spike':''
      bar.onfocus=bar.onclick=()=>{inspect.textContent=label}
      chart.append(bar)
    }
    inspect.textContent=utc(r.bins[0].time)+' to '+utc(r.bins.at(-1)!.time)+' · '+fmt(r.width/1000)+' s per bar · select a bar for counts'
  }
  line('p',fmt(r.unplaced)+' unplaced · '+fmt(r.bins.filter(b=>b.spike).length)+' spikes (at least 3× the median occupied bucket with 5+ occupied buckets).')
  line('h2','Errors and latency')
  const table=line('table','')
  const rows=[['Period','Events','Errors','Error rate','Durations','p50','p95','p99']]
  const periods=r.split===undefined?[r.total]:[r.total,r.before,r.after]
  periods.forEach((s,i)=>rows.push([
    ['All','Before','After'][i],fmt(s.count),fmt(s.errors),s.count?(100*s.errors/s.count).toFixed(1)+'%':'—',
    fmt(s.samples)+(s.sampled?' sampled':''),ms(s.p50),ms(s.p95),ms(s.p99)]))
  for(const [index,values] of rows.entries()){
    const tr=document.createElement('tr')
    for(const value of values){
      const cell=document.createElement(index?'td':'th')
      cell.textContent=value
      tr.append(cell)
    }
    table.append(tr)
  }
  if(r.split!==undefined)line('p','Split at '+utc(r.split)+' · unplaced events excluded from both periods.')
  line('p','Duration role · unitless values default to ms. Exact through 16,384 distinct durations per period, then estimated from 16,384 samples.')
  line('p',r.sources.map(([id,n])=>name(id)+' · '+fmt(n)).join('   /   '))
  if(r.overflow.length)line('p','Tracking limits reached for '+r.overflow.join(', ')+'. Counts for these groups are partial.').className='limited'
  function groups(title:string,entries:Report['clusters']){
    line('h2',title)
    if(!entries.length)line('p','No matching groups.')
    for(const g of entries){
      const row=line('div','')
      row.className='groupRow'
      const label=document.createElement('span')
      label.textContent=fmt(g.count)+' × '+g.label
      row.append(label)
      for(const point of [g.first,g.repeat]){
        if(!point)continue
        const link=document.createElement('button')
        link.textContent=name(point.id)+' · '+fmt(point.row+1)
        link.onclick=()=>jump(point)
        row.append(link)
      }
    }
  }
  line('p','Up to 20 examples per section. Select a source row to inspect it. Pattern grouping normalizes numbers and identifiers and can merge unrelated messages.')
  groups('Error clusters',r.clusters)
  groups('Exact duplicate records · '+fmt(r.duplicateRows)+' repeats',r.duplicates)
  groups('Unusual patterns · '+fmt(r.rareCount)+' seen once',r.rare)
}

/** Aggregate-only by default. Never include query text, samples or names in redacted exports. */
export function exportData(r:Report,query:Query,names:{id:number,name:string}[],skipped:number,redacted:boolean){
  if(!redacted)return {redacted,query,names,skipped,report:r}
  const {clusters,duplicates,rare,...aggregate}=r
  const counts=(items:Report['clusters'])=>items.map(g=>g.count)
  return {redacted,skipped,report:{...aggregate,clusters:counts(clusters),duplicates:counts(duplicates),rare:counts(rare)}}
}
