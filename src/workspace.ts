import {validate,type Profile} from './parser.js'
import {validateClock,type Clock} from './time.js'
import {MiB} from './engine.js'

export const workspaceLimit=8*MiB
export const bookmarkLimit=500
export const noteLimit=2000
export type Bookmark={offset:number,row:number,note:string}
export type SavedSource={
  name:string,size:number,sample:string,evidence:string,rows:number,selected:number,top:number,
  profile:Profile,clock:Clock,bookmarks:Bookmark[]
}
export type Workspace={
  version:1,name:string,savedAt:number,active:number,corrections:boolean,sources:SavedSource[]
}

function check(condition:unknown,message:string):asserts condition{
  if(!condition)throw Error(message)
}
function shape(value:unknown,keys:string){
  const expected=keys.split(' ')
  check(value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===expected.length&&expected.every(k=>Object.hasOwn(value,k)),'Invalid workspace properties.')
}
function text(value:string,limit:number){
  return typeof value==='string'&&value.length<=limit&&!/[\x00-\x1f]/.test(value)
}
function inRange(n:number,end:number,start=0){
  return Number.isSafeInteger(n)&&n>=start&&n<end
}
function fingerprint(value:string){
  return typeof value==='string'&&/^[a-f0-9]{64}$/.test(value)
}
function clock(c:Clock){
  shape(c,'field time order unit zone shift fold')
  check(text(c.field,256)&&text(c.time,256)&&text(c.zone,128)&&
    ['','DMY','MDY'].includes(c.order)&&['','s','ms'].includes(c.unit)&&
    ['','earlier','later'].includes(c.fold),'Invalid source clock.')
  validateClock(c)
}

/** Browser saves and imported JSON share a bounded, versioned data format. */
export function parseWorkspace(json:string):Workspace{
  check(typeof json==='string'&&json.length<=workspaceLimit&&new Blob([json]).size<=workspaceLimit,
    'Workspace exceeds 8 MiB.')
  let w:Workspace
  try{w=JSON.parse(json)}catch{throw Error('Invalid workspace JSON.')}
  shape(w,'version name savedAt active corrections sources')
  check(w.version===1,'Unsupported workspace version.')
  check(text(w.name,80)&&w.name.trim()===w.name&&w.name,'Enter a workspace name of 1–80 characters.')
  check(inRange(w.savedAt,8640000000000001)&&typeof w.corrections==='boolean','Invalid workspace settings.')
  check(Array.isArray(w.sources)&&inRange(w.sources.length,33,1)&&inRange(w.active,w.sources.length),
    'Expected 1–32 sources and an active source.')
  let count=0
  for(const s of w.sources){
    shape(s,'name size sample evidence rows selected top profile clock bookmarks')
    check(text(s.name,512)&&!/[\\/]/.test(s.name)&&inRange(s.size,Number.MAX_SAFE_INTEGER)&&
      fingerprint(s.sample)&&fingerprint(s.evidence),'Invalid source details.')
    check(inRange(s.rows,s.size+1)&&inRange(s.selected,s.rows||1)&&inRange(s.top,s.selected+1),
      'Invalid source position.')
    s.profile=validate(s.profile)
    clock(s.clock)
    check(Array.isArray(s.bookmarks)&&(count+=s.bookmarks.length)<=bookmarkLimit,'Too many or invalid bookmarks.')
    const offsets=new Set<number>()
    for(const b of s.bookmarks){
      shape(b,'offset row note')
      check(inRange(b.offset,s.size)&&!offsets.has(b.offset)&&inRange(b.row,s.rows,-1)&&
        typeof b.note==='string'&&b.note.length<=noteLimit,'Invalid bookmark or note.')
      offsets.add(b.offset)
    }
  }
  return w
}

async function digest(parts:Blob[],signal:AbortSignal){
  signal.throwIfAborted()
  if(!globalThis.crypto?.subtle)throw Error('Workspace matching requires Web Crypto. Open the local viewer or use HTTPS.')
  const bytes=await new Blob(parts).arrayBuffer()
  const hash=await crypto.subtle.digest('SHA-256',bytes)
  signal.throwIfAborted()
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
}

// Bounded samples identify likely matches. They cannot certify every byte.
export function sampleFile(file:Blob,signal:AbortSignal){
  const width=16384
  if(file.size<=3*width)return digest([file],signal)
  const middle=Math.floor((file.size-width)/2)
  return digest([file.slice(0,width),file.slice(middle,middle+width),file.slice(-width)],signal)
}
export function sampleBookmarks(file:Blob,bookmarks:Bookmark[],signal:AbortSignal){
  return digest(bookmarks.map(b=>file.slice(b.offset,b.offset+256)),signal)
}

/** Match by size and content samples. Never break a tie by input order. */
export async function matchFiles(sources:SavedSource[],files:File[],signal:AbortSignal){
  check(files.length===sources.length,'Choose one log for each source.')
  const candidates=[]
  for(const file of files){
    check(sources.some(s=>s.size===file.size),'File size differs. Choose the original logs.')
    candidates.push({file,sample:await sampleFile(file,signal)})
  }
  const matches:File[]=[]
  for(const s of sources){
    const possible=candidates.filter(c=>c.file.size===s.size&&c.sample===s.sample)
    check(possible.length,'Source sample differs. Choose the original logs.')
    const named=possible.filter(c=>c.file.name===s.name)
    const selected=possible.length===1?possible[0]:named.length===1?named[0]:undefined
    check(selected,'Ambiguous files. Link these sources individually.')
    const file=selected.file
    check(await sampleBookmarks(file,s.bookmarks,signal)===s.evidence,
      'Bookmarked content differs. Choose the original log.')
    matches.push(file)
    candidates.splice(candidates.indexOf(selected),1)
  }
  return matches
}
