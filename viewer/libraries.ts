import {libraryBytes,encodeLibrary,parseLibrary,type Library} from '../src/library.js'
import {readLibrary,writeLibrary} from './library-store.js'
import {$,button,input} from './view.js'

type Editor<T>={name:string,current:(name:string)=>T,load:(name:string,value:T)=>void}
const dialog=$<HTMLDialogElement>('browserLibrary')
const list=$('libraryItems')
const title=$('libraryTitle')
const status=$('libraryStatus')
const save=button('storeEntry'),clear=button('clearLibrary')
const name=input('entryName')
const file=input('libraryFile')
const importButton=button('importLibrary'),exportButton=button('exportLibrary')

/** Browser libraries are opened only by a user action. Keep tab drafts
 * independent and load into the editor for review, never apply or run. */
export function showLibrary<T>(spec:Library<T>,editor?:Editor<T>){
  const query=spec.kind==='queries'
  let previous:unknown
  let items=new Map<string,T>()
  let busy=false
  async function run(action:()=>Promise<string>){
    if(busy)return
    const active=document.activeElement
    busy=true
    $('libraryBody').inert=button('closeLibrary').disabled=true
    status.classList.remove('danger')
    status.textContent='Checking browser storage…'
    try{status.textContent=await action()}
    catch(error){
      status.classList.add('danger')
      status.textContent=error instanceof Error?error.message:'Library unavailable.'
    }finally{
      busy=false
      $('libraryBody').inert=button('closeLibrary').disabled=false
      if(active instanceof HTMLElement&&active.isConnected&&dialog.contains(active))active.focus({preventScroll:true})
      if(!dialog.contains(document.activeElement))button('closeLibrary').focus()
    }
  }
  async function replace(next:Map<string,T>){
    const json=next.size?encodeLibrary(spec,next):undefined
    await writeLibrary(spec.kind,previous,json)
    previous=json
    items=next
    render()
  }
  function render(){
    list.replaceChildren()
    $('entryForm').hidden=!editor
    importButton.disabled=false
    exportButton.disabled=clear.disabled=!items.size
    $('libraryCount').textContent=items.size+' / '+spec.limit+' '+spec.kind
    if(!items.size)list.textContent='No '+spec.kind+' saved in this browser.'
    for(const [key,value] of items){
      const row=document.createElement('div')
      row.className='sessionItem'
      const label=document.createElement('span')
      label.textContent=key
      row.append(label)
      if(editor){
        const load=document.createElement('button')
        load.textContent='Load'
        load.ariaLabel='Load '+key
        load.onclick=()=>{
          editor.load(key,value)
          dialog.close()
        }
        row.append(load)
      }
      const remove=document.createElement('button')
      remove.textContent='Delete'
      remove.ariaLabel='Delete '+key
      remove.className='danger'
      remove.onclick=()=>{
        if(confirm('Delete “'+key+'” from this browser library?'))void run(async()=>{
          const next=new Map(items)
          next.delete(key)
          await replace(next)
          return 'Browser entry deleted.'
        })
      }
      row.append(remove)
      list.append(row)
    }
  }
  title.textContent=query?'Query library':'Parser profile library'
  $('libraryWarning').textContent=(query?'Filter values and time ranges':'Mappings, field names and parser settings')+
    ' may be sensitive. Browser saves are local and unencrypted. Only save on a trusted device.'
  name.maxLength=query?60:80
  name.value=editor?.name??''
  $('entryLabel').textContent=query?'Save current filters as':'Save current profile as'
  save.onclick=()=>void run(async()=>{
    const key=name.value.trim()
    if(!key||!editor)throw Error('Enter a name before saving.')
    const value=editor.current(key)
    if(items.has(key)&&!confirm('Replace “'+key+'” in this browser library?'))return 'Existing entry unchanged.'
    await replace(new Map(items).set(key,value))
    return 'Saved in this browser.'
  })
  clear.onclick=()=>{
    if(confirm('Clear all saved '+spec.kind+' in this browser library? Open settings and other libraries will remain.'))
      void run(async()=>{
        await replace(new Map())
        return 'Browser library cleared.'
      })
  }
  exportButton.onclick=()=>{
    if(typeof previous!=='string')return
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([previous],{type:'application/json'}))
    link.download='log-meridian-'+spec.kind+'.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
    status.textContent='Download requested. Check for sensitive settings before sharing.'
  }
  importButton.onclick=()=>file.click()
  file.onchange=()=>{
    const source=file.files?.[0]
    file.value=''
    if(!source)return
    void run(async()=>{
      if(source.size>libraryBytes)throw Error('Library file exceeds 4 MiB.')
      const incoming=parseLibrary(spec,await source.text())
      if(!incoming.size)throw Error('The imported library is empty.')
      const next=new Map([...items,...incoming])
      if(next.size>spec.limit)throw Error('Combined library exceeds '+spec.limit+' '+spec.kind+'. Delete unused entries first.')
      const conflicts=[...incoming.keys()].filter(key=>items.has(key))
      const details=conflicts.length?'\nReplace '+conflicts.length+' matching names?\n'+conflicts.join('\n'):''
      if(!confirm('Import into this browser?\n'+(incoming.size-conflicts.length)+' new entries.'+details))return 'Library unchanged.'
      await replace(next)
      return 'Imported '+incoming.size+' · Replaced '+conflicts.length+'.'
    })
  }
  dialog.oncancel=e=>{if(busy)e.preventDefault()}
  dialog.onclose=()=>{
    save.onclick=clear.onclick=importButton.onclick=exportButton.onclick=null
    file.onchange=null
    file.value=''
    list.replaceChildren()
    name.value=status.textContent=''
  }
  $('entryForm').hidden=importButton.disabled=exportButton.disabled=clear.disabled=true
  $('libraryCount').textContent=''
  dialog.showModal()
  void run(async()=>{
    previous=await readLibrary(spec.kind)
    clear.disabled=previous===undefined
    if(previous!==undefined){
      if(typeof previous!=='string')throw Error('Damaged library. Clear it to start over.')
      items=parseLibrary(spec,previous)
    }
    render()
    return editor?'Load an entry to review it in the editor.':'Manage saved entries without opening logs.'
  })
}
