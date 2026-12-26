import {address} from '../src/correlation.js'
import {paymentCase,type SampleSource} from '../src/payment.js'
import {$,button} from './view.js'
import {linkLabel} from './trace.js'

const dialog=$<HTMLDialogElement>('payment')

/** Scoped to one set of sample logs, including reviews after closing the dialog. */
export type Investigation={selected?:string,corrected:boolean,applyClocks:boolean}

/** Stage clock changes until the user inspects an event in the viewer. */
export async function showPayment(state:Investigation,timelineShifts:number[],load:(sources:SampleSource[],id:number,row:number)=>void){
  if(!dialog.open)dialog.showModal()
  const retry=button('retryCase')
  retry.hidden=true
  $('caseBody').hidden=true
  $('caseStatus').textContent='Reading sample records…'
  $<HTMLDetailsElement>('calibration').open=false
  try{
    const {sources,trace,links,comparisons,shifts}=await paymentCase()
    if(!dialog.open)return
    let selected=trace.find(e=>address(e)===state.selected)??trace[0]
    const correction=(i:number)=>(shifts[i]>0?'+':'')+(shifts[i]/1000).toFixed(3)+' s'
    const stamp=(e:typeof selected)=>Number(e.ns!/1000000n)+(state.corrected?shifts[e.id]:0)
    const basis=timelineShifts.every(n=>!n)?'recorded times':
      timelineShifts.every((n,i)=>n===shifts[i])?'sample corrections':'custom offsets'
    $('clockOffsets').textContent='Gateway '+correction(1)+' · Ledger '+correction(2)
    const checks=$('checks')
    checks.replaceChildren()
    for(const [i,c] of comparisons.entries()){
      const heading=document.createElement('strong')
      heading.textContent=sources[i+1].name+' · '+correction(i+1)+' correction'
      checks.append(heading)
      for(const a of c.anchors){
        const pair=document.createElement('div')
        pair.textContent=a.key.value+' · '+a.reference.utc+' → '+a.target.utc+' · '+a.delta+' ms'
        checks.append(pair)
      }
    }
    function inspect(e:typeof selected){
      selected=e
      state.selected=address(e)
      for(const b of $('caseEvents').querySelectorAll('button'))b.ariaPressed=String(b.dataset.row===address(e))
      const link=links.get(address(e))!
      $('caseRecord').textContent=sources[e.id].file.name+' · Row '+(e.row+1)+' · '+linkLabel(link)
      $('caseLink').textContent=link.parent?
        sources[link.parent.id].name+' row '+(link.parent.row+1)+' · '+link.from!.field+' → '+link.to!.field+
          ' = '+link.to!.value+(link.to!.manual?' · Mapped to '+link.to!.role:''):
        'Start with the transaction ID on the checkout request. Select another row to inspect its link.'
      $('caseRaw').textContent=e.preview
    }
    function draw(){
      const adjust=state.corrected
      button('observed').ariaPressed=String(!adjust)
      button('adjusted').ariaPressed=String(adjust)
      $('caseBasis').textContent='Walkthrough · '+(adjust?'corrected':'recorded')+' / Timeline · '+basis
      $('caseHint').textContent=adjust?
        'The ledger timeout occurred 160 ms before HTTP 502.':
        'Recorded times put the gateway before checkout and the lock timeout after HTTP 502.'
      $('caseAction').textContent=(state.applyClocks?
        adjust?'Inspecting applies the sample corrections to Timeline.':'Inspecting restores recorded times in Timeline.':
        'Inspecting keeps the current Timeline settings.')+' Original records, bookmarks and notes stay unchanged.'
      $('caseEvents').replaceChildren()
      for(const e of [...trace].sort((a,b)=>stamp(a)-stamp(b))){
        const b=document.createElement('button')
        b.dataset.row=address(e)
        for(const text of [new Date(stamp(e)).toISOString().slice(5,-1).replace('T',' '),sources[e.id].name,e.title,linkLabel(links.get(address(e))!)]){
          const cell=document.createElement('span')
          cell.textContent=text
          b.append(cell)
        }
        b.onclick=()=>{
          inspect(e)
          if(matchMedia('(max-width:680px)').matches)$('caseEvidence').scrollIntoView({block:'nearest'})
        }
        $('caseEvents').append(b)
      }
      inspect(selected)
      $('finding').hidden=!adjust
    }
    function chooseClock(corrected:boolean){
      state.corrected=corrected
      state.applyClocks=true
      draw()
      $('caseHint').scrollIntoView({block:'nearest'})
    }
    button('observed').onclick=()=>chooseClock(false)
    button('adjusted').onclick=()=>chooseClock(true)
    button('resetCase').onclick=()=>{
      selected=trace[0]
      $<HTMLDetailsElement>('calibration').open=false
      chooseClock(false)
      button('observed').focus()
    }
    button('loadCase').onclick=()=>{
      dialog.close()
      for(const [i,s] of sources.entries())s.clock.shift=state.corrected?shifts[i]:0
      load(sources,selected.id,selected.row)
    }
    $('caseStatus').textContent=''
    $('caseBody').hidden=false
    draw()
    dialog.scrollTop=0
  }catch(error){
    if(!dialog.open)return
    $('caseStatus').textContent='Could not read the sample. Retry or close this window to inspect the logs directly. '+String(error)
    retry.hidden=false
    retry.onclick=()=>void showPayment(state,timelineShifts,load)
    retry.focus()
  }
}
