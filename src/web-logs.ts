export type AddField=(name:string,value:unknown,type?:'number'|'string')=>void
export type Layout={row:number,names:string[]}
const maxHeader=4096
const maxChanges=1024

/** W3C column names can change in the middle of a rotated log. An empty
 * layout invalidates the previous names instead of silently reusing them. */
export function directive(layouts:Layout[],text:string,row:number){
  if(!/^#Fields:/i.test(text)||layouts.length>maxChanges)return
  let names=text.slice(8).trim().split(/\s+/)
  if(text.length>maxHeader||names.length>62||names.some(n=>!n||n.length>128)||
    new Set(names.map(n=>n.toLowerCase())).size!==names.length)names=[]
  if(layouts.at(-1)?.names.join(' ')===names.join(' '))return
  layouts.push({row,names:layouts.length===maxChanges?[]:names})
}

export function columns(layouts:Layout[],row:number){
  let low=0,high=layouts.length
  while(low<high){
    const mid=(low+high)>>>1
    if(layouts[mid].row<=row)low=mid+1
    else high=mid
  }
  return layouts[low-1]?.names??[]
}

/** Only inspect lines starting with #. A header that crosses a chunk
 * is capped even when the remainder of the physical line is enormous. */
export class W3CIndex{
  private pending=''
  private atStart=true
  readonly layouts:Layout[]=[]
  feed(bytes:Uint8Array,row:number,final:boolean){
    let start=0
    // Most chunks contain no directives. Avoid a second pass over every line.
    if(!this.pending&&bytes.length&&bytes.indexOf(35)<0){
      this.atStart=bytes.at(-1)===10
      return
    }
    const decoder=new TextDecoder()
    if(!row&&bytes[0]===239&&bytes[1]===187&&bytes[2]===191)start=3
    while(start<bytes.length){
      const end=bytes.indexOf(10,start)
      if(this.pending||(this.atStart&&bytes[start]===35)){
        const limit=Math.min(end<0?bytes.length:end,start+maxHeader+1)
        this.pending=(this.pending+decoder.decode(bytes.subarray(start,limit))).slice(0,maxHeader+1)
        if(end>=0||final){
          directive(this.layouts,this.pending,row)
          this.pending=''
        }
      }
      this.atStart=end>=0
      if(end<0)return
      row++
      start=end+1
    }
  }
}

/** In a mixed stream, a date alone is insufficient evidence of an IIS row. */
export function iisRow(line:string,names:string[]){
  const cells=line.split(/\s+/,names.length+1)
  if(cells.length!==names.length)return false
  let matched=false
  for(let i=0;i<names.length;i++){
    const key=names[i].toLowerCase()
    if(key==='date'||key==='time'||key==='sc-status'){
      const shape=key==='date'?/^\d{4}-\d\d-\d\d$/:key==='time'?/^\d\d:\d\d:\d\d(?:\.\d+)?$/:/^\d{3}$/
      if(cells[i]==='-')continue
      if(!shape.test(cells[i]))return false
      matched=true
    }
  }
  return matched
}
export function iis(text:string,names:string[],add:AddField){
  if(!names.length)return 'Missing or invalid W3C #Fields directive. Check the source header.'
  const cells=text.trim().split(/\s+/,names.length+1)
  if(cells.length!==names.length)return 'W3C row width differs from the current #Fields directive.'
  let date='',time=''
  for(let i=0;i<cells.length;i++){
    const key=names[i].toLowerCase(),value=cells[i]
    if(value==='-'){add(names[i],null);continue}
    if(key==='date')date=value
    if(key==='time')time=value
    const numeric=/^(sc-status|sc-substatus|sc-win32-status|cs-bytes|sc-bytes|time-taken|s-port)$/.test(key)
    add(names[i],value,numeric&&/^\d+$/.test(value)?'number':'string')
  }
  if(date&&time&&!names.some(n=>n.toLowerCase()==='timestamp'))add('timestamp',date+'T'+time+'Z')
}

const access=/^(\S+)\s+(\S+)\s+(\S+)\s+\[(\d{1,2}\/[A-Za-z]{3}\/\d{4}:\d\d:\d\d:\d\d [+-]\d{4})\]\s+"((?:[^"\\]|\\.)*)"\s+(\d{3})\s+(\d+|-)(?:\s+(.*))?$/
const nginxError=/^(\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d)\s+\[([a-z]+)\]\s+(\d+)#(\d+):\s*(?:\*(\d+) )?(.*)$/i
const apacheError=/^\[([^\]]+)\]\s+\[(?:([\w.-]+):)?([a-z]+)\]\s+(.*)$/i
export function webKind(text:string){
  if(nginxError.test(text))return 'nginx'
  if(text[0]==='['&&apacheError.test(text))return 'apache'
  if(access.test(text))return 'access'
}
function optional(add:AddField,k:string,v?:string){
  if(v&&v!=='-')add(k,v)
}
function unescape(s:string){return s.replace(/\\(["\\])/g,'$1')}

export function web(text:string,format:'apache'|'nginx',add:AddField){
  const line=text.trimEnd()
  const a=access.exec(line)
  if(a){
    add('client',a[1])
    optional(add,'ident',a[2])
    optional(add,'user',a[3])
    add('timestamp',a[4])
    const request=unescape(a[5])
    add('requestLine',request)
    const parts=/^(\S+) (\S+)(?: (HTTP\/\S+))?$/.exec(request)
    if(parts){
      add('method',parts[1])
      add('uri',parts[2])
      optional(add,'protocol',parts[3])
    }
    add('status',a[6],'number')
    if(a[7]!=='-')add('bytes',a[7],'number')
    if(a[8]){
      const combined=/^"((?:[^"\\]|\\.)*)"\s+"((?:[^"\\]|\\.)*)"(?:\s+(.*))?$/.exec(a[8])
      if(combined){
        optional(add,'referer',unescape(combined[1]))
        optional(add,'userAgent',unescape(combined[2]))
        optional(add,'extra',combined[3])
      }else if(a[8].startsWith('"'))return 'Malformed combined access fields.'
      else add('extra',a[8])
    }
    return
  }
  if(format==='nginx'){
    const n=nginxError.exec(line)
    if(!n)return 'Unrecognized Nginx access or error record.'
    add('timestamp',n[1]);add('severity',n[2]);add('pid',n[3]);add('tid',n[4])
    optional(add,'connection',n[5])
    const [message,...context]=n[6].split(/, (?=(?:client|server|request|upstream|host|referrer): )/)
    add('message',message)
    for(const part of context){
      const split=part.indexOf(': '),key=part.slice(0,split)
      add(key==='request'?'requestLine':key,part.slice(split+2).replace(/^"|"$/g,''))
    }
    return
  }
  const e=apacheError.exec(line)
  if(!e)return 'Unrecognized Apache access or error record.'
  add('timestamp',e[1]);optional(add,'module',e[2]);add('severity',e[3])
  const message=e[4].replace(/^\[pid (\d+)(?::tid (\d+))?\]\s*/,(_,pid,tid)=>{
    add('pid',pid);optional(add,'tid',tid);return ''
  }).replace(/^\[client ([^\]]+)\]\s*/,(_,client)=>{add('client',client);return ''})
  optional(add,'errorCode',message.match(/^(AH\d+):/)?.[1])
  add('message',message)
}

const modern=/^<(\d{1,3})>1 (\S+) (\S+) (\S+) (\S+) (\S+) (.*)$/
const classic=/^(?:<(\d{1,3})>)?((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2} \d\d:\d\d:\d\d|\d{4}-\d\d-\d\dT\S+) (\S+) (.+)$/
export function syslogLine(s:string){
  if(/^<\d{1,3}>/.test(s))return true
  const match=classic.exec(s)
  return !!match&&(!/^\d/.test(s)||/^[\w./-]+(?:\[\d+\])?: /.test(match[4]))
}
const severity=['emerg','alert','critical','error','warn','notice','info','debug']
function priority(pri:string,add:AddField){
  if(!pri)return
  add('priorityCode',pri,'number')
  add('facility',Math.floor(+pri/8),'number')
  add('severity',severity[+pri%8].toUpperCase())
}

export function syslog(text:string,add:AddField){
  const r=modern.exec(text)
  const old=r?null:classic.exec(text)
  if(!r&&!old||Number((r??old)![1])>191)return 'Invalid Syslog priority or header.'
  if(!r){
    const [,pri,stamp,host,body]=old!
    priority(pri,add)
    add('timestamp',stamp);add('host',host)
    const tag=/^([^\s[:]+)(?:\[(\d+)\])?:\s*(.*)$/.exec(body)
    if(tag){add('application',tag[1]);optional(add,'pid',tag[2])}
    add('message',tag?tag[3]:body)
    return
  }
  priority(r[1],add)
  add('version','1')
  for(const [i,name] of ['timestamp','host','application','pid','messageId'].entries())optional(add,name,r[i+2])
  const tail=r[7]
  const invalid='Malformed Syslog structured data.'
  let i=0
  if(tail[0]==='-'){
    if(tail.length>1&&tail[1]!==' ')return invalid
    i++
  }
  else if(tail[0]!=='[')return invalid
  // Consume quoted values with escaped quotes, backslashes and closing brackets.
  const id=/[^\s=\]"]{1,32}/y
  const param=/ ([^\s=\]"]{1,32})="((?:[^"\\\]]|\\.)*)"/y
  while(tail[i]==='['){
    id.lastIndex=++i
    const section=id.exec(tail)
    if(!section)return invalid
    i=id.lastIndex
    if(tail[i]===']')add('structuredDataId',section[0])
    while(tail[i]!==']'){
      param.lastIndex=i
      const m=param.exec(tail)
      if(!m)return invalid
      add('sd.'+section[0]+'.'+m[1],m[2].replace(/\\(["\\\]])/g,'$1'))
      i=param.lastIndex
    }
    i++
  }
  if(i<tail.length&&tail[i]!==' ')return invalid
  if(i<tail.length)add('message',tail.slice(i+1).replace(/^\uFEFF/,''))
}
