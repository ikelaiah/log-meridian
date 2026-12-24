import type {Request,Response} from '../src/protocol.js'
import {makeReport,markdownReport,type Evidence,type Report} from '../src/report.js'
import type {Source} from './restore.js'
import {sourceClock} from './timeline.js'
import {$,button,fmt,input} from './view.js'

type Choice={source:Source,number:number,row:number,input:HTMLInputElement}
type State={sources:Source[],current?:Source}
const dialog=$<HTMLDialogElement>('reportDialog')
const options=$<HTMLFormElement>('reportOptions')
const paper=dialog.querySelector<HTMLElement>('.paperReport')!
const status=$('reportStatus')
let send:(request:Request)=>void
let choices:Choice[]=[],pending:Choice[]=[],records:Evidence[]=[]
let token=0,markdown=false

function append(parent:HTMLElement,tag:string,value:string){
  const node=document.createElement(tag)
  node.textContent=value
  parent.append(node)
}
function render(report:Report){
  paper.replaceChildren()
  append(paper,'small','Log Meridian · Investigation report')
  append(paper,'h1',report.title)
  append(paper,'p',report.scope)
  if(report.summary){
    append(paper,'h2','Investigator summary')
    append(paper,'p',report.summary)
  }
  report.items.forEach((fields,i)=>{
    append(paper,'h2','Evidence '+(i+1))
    const list=document.createElement('dl')
    for(const [label,value] of fields){
      append(list,'dt',label)
      append(list,'dd',value)
    }
    paper.append(list)
  })
}

// Serialize only the preview tree built with text nodes. No application state,
// active code, hidden controls or original values belong in the download.
function htmlDocument(){
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Log Meridian · Investigation report</title>
<style>body{color:#172b40;background:white;max-width:54rem;margin:3rem auto;padding:0 5%;font:16px/1.55 system-ui;overflow-wrap:anywhere}
small,h2,dt{color:#00645e}small{letter-spacing:.07em}h1,p,dd{white-space:pre-wrap}
h1{font-size:1.8rem;margin:.4rem 0}h2{font-size:1.1rem;border-top:1px solid #c9d7db;padding-top:1rem;break-after:avoid}
dl{display:grid;grid-template-columns:12rem minmax(0,1fr);gap:.65rem}dt{font-size:.9rem;font-weight:600}dd{margin:0;font:14px/1.55 monospace}
@media(max-width:560px){dl{display:block}dd{margin-bottom:.8rem}}@media print{body{margin:0}dt{break-after:avoid}}</style>
</head><body>${paper.outerHTML}</body></html>`
}
function download(){
  const body=markdown?$('reportMarkdown').textContent!:htmlDocument()
  const type=markdown?'text/markdown':'text/html'
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([body],{type:type+';charset=utf-8'}))
  link.download='investigation.'+(markdown?'md':'html')
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  status.textContent='Download requested. Review before sharing.'
}
function empty(message:string){
  paper.hidden=$('reportMarkdown').hidden=true
  paper.replaceChildren()
  $('reportMarkdown').textContent=''
  $('reportEmpty').hidden=false
  $('reportEmpty').textContent=message
  button('downloadReport').disabled=true
}
function preview(){
  const times=input('reportTimes').checked
  input('reportDetails').disabled=!times
  if(!records.length||pending.length)return
  try{
    const report=makeReport(records,{
      title:input('reportTitle').value,summary:input('reportSummary').value,mask:input('reportMask').value,
      locations:input('reportLocations').checked,times,details:input('reportDetails').checked,
      names:input('reportNames').checked,notes:input('reportNotes').checked,excerpts:input('reportExcerpts').checked,
      corrections:input('corrections').checked
    })
    $('reportEmpty').hidden=true
    paper.hidden=markdown
    $('reportMarkdown').hidden=!markdown
    if(markdown){
      paper.replaceChildren()
      $('reportMarkdown').textContent=markdownReport(report)
    }else{
      $('reportMarkdown').textContent=''
      render(report)
    }
    button('downloadReport').disabled=false
    status.textContent='Review the included values before sharing.'
  }catch(error){
    empty('Fix the preview settings to continue.')
    status.textContent=error instanceof Error?error.message:'Report unavailable.'
  }
}
function format(md:boolean){
  markdown=md
  button('viewHTML').ariaPressed=String(!md)
  button('viewMD').ariaPressed=String(md)
  button('downloadReport').textContent=md?'Download Markdown':'Download HTML'
  preview()
}
function reset(){
  if(pending.length)send({op:'cancelEvidence',token:++token})
  records=[]
  pending=[]
  options.inert=false
  button('cancelReport').hidden=true
  status.textContent=''
  const count=choices.filter(c=>c.input.checked).length
  button('prepareReport').disabled=!count
  $('reportCount').textContent=count+' selected'
  empty(choices.length?'Select records, then build the preview. Only the preview content is exported.':
    'Open a log and let indexing finish. Select a record or press B to bookmark several records.')
}
function requestNext(){
  const {source,row}=pending[records.length]
  status.textContent='Reading evidence '+(records.length+1)+' of '+pending.length+'…'
  send({op:'evidence',token:++token,id:source.id,row,clock:sourceClock(source)})
}
export function receiveEvidence(m:Extract<Response,{op:'evidence'}>){
  if(!dialog.open||!pending.length||m.token!==token)return
  const {source,number,row}=pending[records.length]
  if(!m.record||m.record.row!==row){
    reset()
    status.textContent='Cannot read the selected record. Check that the original log is still available.'
    button('prepareReport').focus()
    return
  }
  const notes=[]
  for(const [offset,line] of source.anchors){
    const text=source.notes.get(offset)
    if(line===row&&text)notes.push({offset,text})
  }
  records.push({source:number,name:source.file.name,record:m.record,notes})
  if(records.length<pending.length)return requestNext()
  pending=[]
  options.inert=false
  button('cancelReport').hidden=true
  preview()
  $('reportPreview').scrollTop=0
  $('reportPreview').focus()
}
function selectEvidence({sources,current}:State){
  choices=[]
  const list=$('reportChoices')
  list.replaceChildren()
  let skipped=false
  sources.forEach((source,index)=>{
    if(!source.done||!source.analysis||source.error){skipped=true;return}
    if(Array.from(source.anchors.values()).includes(-1))skipped=true
    const rows=new Set(source.marks)
    if(source===current&&source.rows)rows.add(source.selected)
    for(const row of Array.from(rows).sort((a,b)=>a-b)){
      const input=document.createElement('input')
      input.type='checkbox'
      input.checked=source.marks.has(row)
      const label=document.createElement('label')
      const title=document.createElement('span')
      title.textContent=source.file.name
      append(title,'small','Source '+(index+1)+' · Record '+fmt(row+1)+
        (source===current&&row===source.selected?' · Current':'')+(input.checked?' · Bookmarked':''))
      label.append(input,title)
      list.append(label)
      choices.push({source,number:index+1,row,input})
    }
  })
  if(choices.length===1)choices[0].input.checked=true
  $('reportHint').textContent=skipped?'Some sources or bookmarks are unavailable. Finish indexing and reopen byte links first.':
    'Bookmarks and the current record are available. Selections stay in this dialog.'
  reset()
}
export function closeReport(){
  if(dialog.open)dialog.close()
}
export function setupReports(state:()=>State,post:(r:Request)=>void){
  send=post
  button('openReport').onclick=()=>{
    selectEvidence(state())
    format(false)
    dialog.showModal()
    if(!button('prepareReport').disabled)button('prepareReport').focus()
  }
  for(const all of [true,false])button(all?'pickAll':'pickNone').onclick=()=>{
    for(const c of choices)c.input.checked=all
    reset()
  }
  options.oninput=e=>{
    if($('reportChoices').contains(e.target as Node))reset()
    else preview()
  }
  options.onsubmit=e=>{e.preventDefault();button('prepareReport').click()}
  button('prepareReport').onclick=()=>{
    reset()
    pending=choices.filter(c=>c.input.checked)
    if(!pending.length)return
    options.inert=true
    button('cancelReport').hidden=false
    button('cancelReport').focus()
    empty('Reading selected records…')
    requestNext()
  }
  button('cancelReport').onclick=()=>{
    reset()
    status.textContent='Cancelled. No report was downloaded.'
    button('prepareReport').focus()
  }
  button('viewHTML').onclick=()=>format(false)
  button('viewMD').onclick=()=>format(true)
  button('downloadReport').onclick=download
  dialog.onclose=()=>{
    choices=[]
    reset()
    $('reportChoices').replaceChildren()
    options.reset()
    input('reportDetails').disabled=false
  }
}
