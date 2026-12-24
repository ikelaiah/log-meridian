import {analyse,formats,roles,validate,type Analysis,type Profile,type Role} from '../src/parser.js'
import {profiles} from '../src/library.js'
import {showLibrary} from './libraries.js'
import {firstRead,type Line} from '../src/pages.js'
import {$,input,button} from './view.js'

const dialog=$<HTMLDialogElement>('settings')
const select=(id:string)=>$<HTMLSelectElement>(id)
const format=select('format'), library=select('library')
const saved=new Map<string,Profile>()
let draft:Profile
let extraNames:string[]=[]
let sample:Uint8Array
let source:File
let revision=0
let commit:(p:Profile)=>void
let fieldsVisible=false

function choice(name:string,p:Profile){
  return Object.hasOwn(p.mappings,name)?p.mappings[name]:undefined
}
function confidence(score:number){
  return score>=85?'Strong':score>=65?'Likely':score>=40?'Tentative':'Weak'
}
function message(text:string){$('profileStatus').textContent=text}
function guard(fn:()=>void){
  try{message('');fn()}catch(error){message(String(error))}
}
function form(name=input('profileName').value):Profile{
  const delimiter=input('separator').value
  return validate({...draft,name,format:format.value,
    delimiter:delimiter==='\\t'?'\t':delimiter,header:input('headerRow').checked,prefix:input('prefix').value})
}
function layout(){
  $('headerLabel').hidden=$('separatorLabel').hidden=format.value!=='delimited'&&format.value!=='mixed'
  $('prefixLabel').hidden=format.value!=='prefix'
}
function display(a:Analysis){
  draft=structuredClone(a.profile)
  format.value=draft.format
  input('profileName').value=draft.name
  input('separator').value=draft.delimiter==='\t'?'\\t':draft.delimiter
  input('headerRow').checked=draft.header
  input('prefix').value=draft.prefix
  layout()
  const tips:Partial<Record<Profile['format'],string>>={
    xml:'Use XML for multiline elements. DTDs and custom entities are disabled.',
    iis:'W3C date and time combine into a UTC timestamp. Check #Fields before the first data row.',
    syslog:'A missing year keeps the event out of chronological order.',
    mixed:'One record per physical line. Filter by logFormat to isolate a format.',
    access:'Common and combined access lines alone cannot identify the server.'
  }
  $('reason').textContent=[a.reason,tips[draft.format]].filter(Boolean).join(' ')
  $('sampleCount').textContent=a.sampled+' sampled · '+a.invalid+(a.invalid===1?' warning':' warnings')+' · first 64 KiB'
  const box=$('evidence')
  box.replaceChildren()
  const names=new Set([...a.fields.map(f=>f.name),...extraNames,...Object.keys(draft.mappings)])
  if(!names.size)box.textContent='No complete populated fields in this sample. Try another format or inspect a record.'
  for(const name of names){
    const f=a.fields.find(field=>field.name===name)
    const row=document.createElement('div')
    const info=document.createElement('div')
    const title=document.createElement('strong')
    title.textContent=name
    const score=document.createElement('span')
    score.textContent=f?.role?f.role+' · '+confidence(f.score)+' '+f.score+'/100':'Unmapped'
    const why=document.createElement('small')
    why.textContent=f?.evidence??(extraNames.includes(name)?'Present in the selected record only, outside the opening sample.':'Not present in the sample. The mapping is kept for other records.')
    info.append(title,score,why)
    const control=document.createElement('select')
    control.ariaLabel='Role for '+name
    control.add(new Option('Automatic',''))
    for(const role of roles)control.add(new Option(role,role))
    control.value=choice(name,draft)??''
    control.onchange=()=>{
      if(control.value)Object.defineProperty(draft.mappings,name,{value:control.value as Role,enumerable:true,configurable:true})
      else delete draft.mappings[name]
    }
    row.append(info,control)
    box.append(row)
  }
}
function preview(p?:Profile){
  display(analyse(sample,source.name,source.size===sample.length,p))
}
function refresh(){
  library.replaceChildren(new Option('Session profiles',''))
  for(const name of saved.keys())library.add(new Option(name,name))
}
export async function edit(file:File,a:Analysis,line:Line|undefined,apply:(p:Profile)=>void){
  const token=++revision
  source=file
  extraNames=line?.parsed?.fields.map(f=>f.name)??[]
  commit=apply
  message('')
  $('sourceName').textContent=file.name
  refresh()
  try{
    const bytes=await file.slice(0,firstRead).arrayBuffer()
    if(token!==revision)return
    sample=new Uint8Array(bytes)
    display(a)
    dialog.showModal()
    dialog.querySelector('.profileBody')!.scrollTop=0
  }catch(error){$('notice').hidden=false;$('notice').textContent=String(error)}
}
export function dismiss(){
  revision++
  if(dialog.open)dialog.close()
  release()
}
function release(){
  $('evidence').replaceChildren()
  $('sourceName').textContent=''
  sample=new Uint8Array()
  extraNames=[]
  source=new File([],'')
  commit=()=>{}
  input('profileFile').value=''
}
dialog.onclose=()=>{
  revision++
  release()
}
for(const [key,label] of Object.entries(formats))format.add(new Option(label,key))
format.onchange=layout
button('preview').onclick=()=>guard(()=>preview(form()))
button('auto').onclick=()=>guard(()=>preview())
button('apply').onclick=()=>guard(()=>{
  const p=form()
  commit(p)
  dialog.close()
})
button('manageProfiles').onclick=()=>showLibrary(profiles)
button('profileLibrary').onclick=()=>showLibrary(profiles,{
  name:input('profileName').value,current:form,
  load(_,p){
    refresh()
    preview(p)
    message('Profile loaded for review. Apply to use on this source.')
  }
})
button('saveProfile').onclick=()=>guard(()=>{
  const p=form()
  if(!saved.has(p.name)&&saved.size>=32)throw Error('Forget a profile before adding another.')
  if(saved.has(p.name)&&!confirm('Replace the saved profile '+p.name+'?'))return
  saved.set(p.name,structuredClone(p))
  refresh()
  library.value=p.name
  message('Saved in this tab. Export JSON to reuse after closing.')
})
button('forget').onclick=()=>{
  message(saved.delete(library.value)?'Removed from this tab.':'Choose a saved profile first.')
  refresh()
}
library.onchange=()=>guard(()=>{
  const p=saved.get(library.value)
  if(p)preview(p)
})
button('export').onclick=()=>guard(()=>{
  const p=form()
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(p,null,2)],{type:'application/json'}))
  link.download=(p.name.replace(/[^a-z0-9_-]/ig,'-')||'parser')+'.meridian.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
})
button('import').onclick=()=>input('profileFile').click()
input('profileFile').onchange=async()=>{
  const file=input('profileFile').files?.[0]
  input('profileFile').value=''
  if(!file)return
  if(file.size>65536)return message('Profile exceeds 64 KiB.')
  const token=revision
  try{
    const p=validate(JSON.parse(await file.text()))
    if(token!==revision)return
    preview(p)
    message('Profile loaded for review. Apply to use on this source.')
  }catch(error){if(token===revision)message(String(error))}
}

function tab(show:boolean){
  fieldsVisible=show
  $('values').hidden=!show
  $('detail').hidden=show
  button('rawTab').setAttribute('aria-pressed',String(!show))
  button('fieldTab').setAttribute('aria-pressed',String(show))
  button('copy').hidden=show
}
button('fieldTab').onclick=()=>tab(true)
button('rawTab').onclick=()=>tab(false)
export function inspect(line?:Line,a?:Analysis){
  const box=$('values')
  box.replaceChildren()
  const warning=line?.warning||line?.parsed?.warning
  $('warning').hidden=!warning
  $('warning').textContent=warning??''
  button('fieldTab').textContent='Fields'
  if(!a||!line)return
  for(const field of line.parsed?.fields??[]){
    const suggested=a.fields.find(f=>f.name===field.name)
    const manual=choice(field.name,a.profile)
    if(manual==='Ignore')continue
    const role=manual??suggested?.role
    const row=document.createElement('div')
    for(const text of [field.name,manual?manual+' · manual':role?role+' · '+suggested!.score:'Unmapped',field.type,field.value]){
      const cell=document.createElement('span')
      cell.textContent=text
      row.append(cell)
    }
    box.append(row)
  }
  if(!box.childElementCount)box.textContent='No extracted fields. Review the raw text or change the parser.'
  else button('fieldTab').textContent='Fields '+box.childElementCount
  if(fieldsVisible)box.scrollTop=0
}
