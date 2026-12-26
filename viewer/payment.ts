import {address} from '../src/correlation.js'
import {paymentCase,type SampleSource} from '../src/payment.js'
import {$,button} from './view.js'

const dialog=$<HTMLDialogElement>('payment')

export async function showPayment(load:(sources:SampleSource[],id:number,row:number)=>void){
  if(!dialog.open)dialog.showModal()
  const retry=button('retryCase')
  retry.hidden=true
  $('caseBody').hidden=true
  $('caseStatus').textContent='Reading sample records…'
  $<HTMLDetailsElement>('calibration').open=false
  try{
    const {sources,trace,links,comparisons,shifts}=await paymentCase()
    if(!dialog.open)return
    let selected=trace[0],corrected=false
    const correction=(i:number)=>(shifts[i]>0?'+':'')+(shifts[i]/1000).toFixed(3)+' s'
    const stamp=(e:typeof selected)=>Number(e.ns!/1000000n)+(corrected?shifts[e.id]:0)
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
      for(const b of $('caseEvents').querySelectorAll('button'))b.ariaPressed=String(b.dataset.row===address(e))
      const link=links.get(address(e))!
      $('caseRecord').textContent=sources[e.id].file.name+' · Row '+(e.row+1)+' · '+link.kind
      $('caseLink').textContent=link.parent?
        sources[link.parent.id].name+' row '+(link.parent.row+1)+' · '+link.from!.field+' → '+link.to!.field+
          ' = '+link.to!.value+(link.to!.manual?' · Mapped to '+link.to!.role:''):
        'Start with the transaction ID on the checkout request. Select another row to inspect its link.'
      $('caseRaw').textContent=e.preview
    }
    function draw(adjust:boolean){
      corrected=adjust
      button('observed').ariaPressed=String(!adjust)
      button('adjusted').ariaPressed=String(adjust)
      $('caseHint').textContent=adjust?
        'The ledger timeout occurred 160 ms before HTTP 502. Gateway '+correction(1)+' · Ledger '+correction(2)+' relative to checkout. Original records are unchanged.':
        'Gateway starts before checkout. The lock timeout appears after the 502. Review the clock checks, then apply corrections.'
      $('caseEvents').replaceChildren()
      for(const e of [...trace].sort((a,b)=>stamp(a)-stamp(b))){
        const b=document.createElement('button')
        b.dataset.row=address(e)
        for(const text of [new Date(stamp(e)).toISOString().slice(5,-1).replace('T',' '),sources[e.id].name,e.title,links.get(address(e))!.kind]){
          const cell=document.createElement('span')
          cell.textContent=text
          b.append(cell)
        }
        b.onclick=()=>inspect(e)
        $('caseEvents').append(b)
      }
      inspect(selected)
      $('finding').hidden=!adjust
    }
    button('observed').onclick=()=>draw(false)
    button('adjusted').onclick=()=>{
      draw(true)
      $('caseHint').scrollIntoView({block:'nearest'})
    }
    button('loadCase').onclick=()=>{
      dialog.close()
      for(const [i,s] of sources.entries())s.clock.shift=corrected?shifts[i]:0
      load(sources,selected.id,selected.row)
    }
    $('caseStatus').textContent=''
    $('caseBody').hidden=false
    draw(false)
  }catch(error){
    if(!dialog.open)return
    $('caseStatus').textContent='Could not read the sample. Retry or close this window to inspect the logs directly. '+String(error)
    retry.hidden=false
    retry.onclick=()=>void showPayment(load)
    retry.focus()
  }
}
