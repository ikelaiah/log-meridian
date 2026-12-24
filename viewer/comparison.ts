import {compareClocks,identifiers} from '../src/correlation.js'
import type {TimelineEvent as Event} from '../src/protocol.js'
import {$,button,fmt} from './view.js'

const dialog=$<HTMLDialogElement>('comparison')
const select=(id:string)=>$<HTMLSelectElement>(id)
const reference=select('reference'),target=select('target'),role=select('anchorRole')
const fixed=(n:number)=>Number(n.toFixed(4)).toString()
for(const name of identifiers)role.add(new Option(name,name))

export function closeComparison(){
  dialog.close()
  for(const field of [reference,target,role])field.onchange=null
  for(const name of ['nextPairs','previousPairs'])button(name).onclick=null
  for(const name of ['pairs','reference','target','estimate','method'])$(name).replaceChildren()
}
dialog.onclose=()=>{if(!dialog.open)closeComparison()}

/** Analyze observed UTC only, irrespective of the display correction switch. */
export function openComparison(sources:{id:number,file:File}[],observations:Event[],jump:(e:Event)=>void){
  for(const field of [reference,target]){
    field.replaceChildren(...sources.map(s=>new Option(s.file.name,String(s.id))))
  }
  target.selectedIndex=1
  function suggestRole(){
    const counts=identifiers.map(name=>compareClocks(observations,Number(reference.value),Number(target.value),name).anchors.length)
    role.selectedIndex=counts.indexOf(Math.max(...counts))
  }
  suggestRole()
  function update(){
    const a=Number(reference.value),b=Number(target.value)
    const result=compareClocks(observations,a,b,role.value)
    const {anchors,rejected,offset,span,trend}=result
    const details=[fmt(anchors.length)+' pairs · '+fmt(rejected)+' shared values excluded (reused, conflicting or unplaced).']
    if(!anchors.length)details.push('Check both sources have placed times, map a common ID in Parser or move the windows to shared events.')
    if(offset!==undefined){
      details.push('Median difference '+(offset>0?'+':'')+fixed(offset)+' ms (compare minus reference).')
      if(trend){
        details.push((trend.signal?'Possible drift':'No clear drift')+' · '+fixed(trend.ppm)+' ppm · '+fixed(trend.change)+
          ' ms change over '+fixed(span!/1000)+' s · median absolute residual '+fixed(trend.mad)+' ms.')
      }else details.push('Insufficient time coverage for drift.')
    }
    $('estimate').textContent=details.join(' ')
    $('method').textContent='Requires five distinct reference times spanning at least 60 seconds. The median pairwise slope uses up to 96 samples. A signal requires at least 1 ms change and six times the median absolute residual. No corrections are applied.'
    let start=0
    function show(){
      button('previousPairs').disabled=start===0
      button('nextPairs').disabled=start+20>=anchors.length
      $('pairs').replaceChildren()
      for(const pair of anchors.slice(start,start+20)){
        const row=document.createElement('div')
        const label=document.createElement('strong')
        label.textContent=pair.key.value+' · '+fixed(pair.delta)+' ms'
        row.append(label)
        for(const e of [pair.reference,pair.target]){
          const key=e.keys.find(k=>k.role===role.value)!
          const link=document.createElement('button')
          link.textContent=(e.id===a?'Reference':'Compare')+' · '+key.field+' · row '+fmt(e.row+1)+' · '+e.utc
          link.onclick=()=>{dialog.close();jump(e)}
          row.append(link)
        }
        $('pairs').append(row)
      }
    }
    button('previousPairs').onclick=()=>{start-=20;show()}
    button('nextPairs').onclick=()=>{start+=20;show()}
    show()
  }
  for(const field of [reference,target,role])field.onchange=()=>{
    if(reference.value===target.value)(field===reference?target:reference).selectedIndex=field.selectedIndex?0:1
    if(field!==role)suggestRole()
    update()
  }
  update()
  dialog.showModal()
}
