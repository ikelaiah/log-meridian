import type {Directory} from './blocks.js'
import {Framer,grouped} from './framing.js'
import {lineLimit} from './pages.js'
import {xml,xmlMetadata} from './xml.js'
import {columns,directive,iis,iisRow,syslog,syslogLine,web,webKind,type Layout} from './web-logs.js'

export const formats={raw:'Raw lines',text:'Text / key-value',jsonl:'JSON Lines',json:'Multiline JSON',delimited:'Delimited',trace:'Stack traces',prefix:'Record prefix',
  xml:'XML',iis:'IIS W3C',apache:'Apache',nginx:'Nginx',access:'Apache / Nginx access',syslog:'Syslog',mixed:'Mixed lines'}
export const roles=['Timestamp','Severity','Message','User','Request ID','Correlation ID','Transaction ID','Session ID','Application','Host','Duration','Status','Ignore','Shared value'] as const
export type Role=typeof roles[number]
export type Profile={version:1,name:string,format:keyof typeof formats,delimiter:string,header:boolean,prefix:string,mappings:Record<string,Role>}
export function profile(format:Profile['format']='text'):Profile{
  return {version:1,name:formats[format],format,delimiter:',',header:false,prefix:'',mappings:{}}
}
export function validate(value:unknown):Profile{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Expected a parser profile object.')
  const p=value as Profile
  const allowed=Object.keys(profile())
  if(Object.keys(p).some(k=>!allowed.includes(k))||p.version!==1||!Object.hasOwn(formats,p.format)||typeof p.format!=='string')
    throw Error('Unsupported profile format, version or property.')
  if(typeof p.name!=='string'||!p.name.trim()||p.name.length>80||/[\x00-\x1f]/.test(p.name))throw Error('Give this profile a name of 1–80 characters.')
  if(typeof p.header!=='boolean'||typeof p.delimiter!=='string'||!/^[\t\x20-\x21\x23-\x7e]$/.test(p.delimiter))
    throw Error('Choose a single ASCII delimiter other than a double quote.')
  if(typeof p.prefix!=='string'||/[\r\n]/.test(p.prefix)||new TextEncoder().encode(p.prefix).length>192||(p.format==='prefix'&&!p.prefix))throw Error('A record prefix must be 1–192 UTF-8 bytes on one line.')
  if(!p.mappings||typeof p.mappings!=='object'||Array.isArray(p.mappings)||Object.keys(p.mappings).length>128)
    throw Error('Expected at most 128 field mappings.')
  for(const [key,role] of Object.entries(p.mappings)){
    if(!key||key.length>256||!roles.includes(role)||['__proto__','prototype','constructor'].includes(key))
      throw Error('Invalid field name or role in mappings.')
  }
  if(new TextEncoder().encode(JSON.stringify(p)).length>65536)throw Error('Profile exceeds 64 KiB.')
  return {...p,mappings:{...p.mappings}}
}
export type Field={name:string,value:string,type:string}
// Keep the decimal token through JSON.parse, including sub-millisecond epoch digits.
class DecimalToken{
  constructor(readonly source:string){}
}
export type Parsed={fields:Field[],warning?:string}
export type Suggestion={name:string,role?:Role,score:number,evidence:string}
export type Analysis={directory?:Directory,profile:Profile,reason:string,headers:string[],sampled:number,invalid:number,fields:Suggestion[],layouts?:Layout[]}
export function split(text:string,delimiter:string){
  const cells:string[]=[]
  let cell='',quoted=false,closed=false,warning=''
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(quoted){
      if(c!=='"')cell+=c
      else if(text[i+1]==='"'){cell+='"';i++}
      else{quoted=false;closed=true}
    }else if(c===delimiter){
      cells.push(cell)
      cell=''
      closed=false
    }else if(!cell&&!closed&&c==='"')quoted=true
    else{
      if(closed||c==='"')warning='Unexpected character in quoted field'
      cell+=c
    }
  }
  cells.push(cell)
  return {cells,warning:quoted?'Unclosed quoted field':warning}
}
export const special=(p:Profile)=>['xml','iis','apache','nginx','access','syslog','mixed'].includes(p.format)
export const hasLayouts=(p:Profile)=>p.format==='iis'||p.format==='mixed'

function kind(line:string,layout?:string[]):Profile['format']{
  if(syslogLine(line))return 'syslog'
  if(/^<(?:[a-z_!?]|\/[a-z_])/i.test(line))return 'xml'
  if(/^#(?:Fields|Version|Software|Date|Remark):/i.test(line)||layout?.length&&iisRow(line,layout))return 'iis'
  const web=webKind(line)
  if(web)return web
  if(line[0]==='{'||/^\[(?:\s*[\d{"[\]]|\s*$)/.test(line))return 'jsonl'
  if(/^(?:\d{4}[-/]\d\d[-/]\d\d[T ]\d\d:|INFO\b|WARN\b|ERROR\b|DEBUG\b|\w+=)/.test(line))return 'text'
  return 'raw'
}

function mixedKind(line:string,p:Profile,headers:string[],layout:string[]){
  const detected=kind(line.trimEnd(),layout)
  if(detected==='text'||detected==='raw'){
    if(line.includes(p.delimiter)){
      if(headers.length)return 'delimited'
      const {cells,warning}=split(line,p.delimiter)
      if(!warning&&(p.delimiter==='\t'||line.includes('"')||cells.length>=3&&!line.includes(' ')))return 'delimited'
    }
    return 'text'
  }
  return detected
}

export function metadata(text:string,p:Profile,row:number){
  if((p.format==='delimited'||p.format==='mixed')&&p.header&&!row)return true
  if(hasLayouts(p)&&text.startsWith('#')&&(p.format==='iis'||/^#(?:Fields|Version|Software|Date|Remark):/i.test(text)))return true
  return (p.format==='xml'||p.format==='mixed')&&xmlMetadata(text.trimStart())
}

function detectSpecial(rows:string[],name:string){
  const first=rows[0]?.trim()??''
  const header=rows.find(s=>/^#Fields:/i.test(s))
  const kinds=new Set<Profile['format']>()
  const layouts:Layout[]=[]
  let prose=false,xmlLine=false
  for(const [i,s] of rows.entries()){
    const row=s.trim()
    if(row.startsWith('#'))directive(layouts,row,i)
    const k=kind(row,layouts.at(-1)?.names)
    if(k==='raw'&&/^[a-z]/i.test(s)&&!row.includes(',')&&!row.includes('\t'))prose=true
    if(k==='xml'&&/(?:\/>|<\/[\w.:-]+>)$/.test(row))xmlLine=true
    if(k!=='raw'&&(k!=='jsonl'||/[}\]]$/.test(row)))kinds.add(k)
  }
  const named=first.split(/[,\t]/)
  const csv=named.length>1&&named.every(n=>/^[a-z_@][\w@.-]*$/i.test(n))&&named.some(n=>alias(n))
  const explicitXML=/\.xml$/i.test(name)||/^<\?xml\b/i.test(first)
  if(prose&&!/\.(?:jsonl|ndjson)$/i.test(name)&&(xmlLine||['jsonl','apache','nginx','access','syslog'].some(k=>kinds.has(k as Profile['format']))))kinds.add('text')
  if(kinds.size===2&&kinds.has('access')&&(kinds.has('apache')||kinds.has('nginx')))kinds.delete('access')
  if(!explicitXML&&(kinds.size>1||csv&&kinds.size&&!kinds.has('text')&&!/\.(?:csv|tsv)$/i.test(name))){
    const p=profile('mixed')
    if(csv){p.delimiter=first.includes('\t')?'\t':',';p.header=true}
    else if(rows.some(row=>row.includes('\t')))p.delimiter='\t'
    return {profile:p,reason:'Multiple line signatures · '+[...kinds,...(csv?['delimited']:[])].join(', ')+'. Each physical line is classified separately. Check logFormat in Fields.'}
  }
  const pick=(format:Profile['format'],reason:string)=>({profile:profile(format),reason})
  if(explicitXML||kinds.has('xml')&&kind(first)==='xml')return pick('xml','XML markup. Element boundaries respect nesting, quotes, comments and CDATA.')
  if(header)return pick('iis','W3C #Fields directive supplies named columns. Later directives replace earlier ones.')
  if(kinds.has('nginx'))return pick('nginx','Nginx error timestamp, severity and process/thread signature.')
  if(kinds.has('apache'))return pick('apache','Bracketed Apache error timestamp and severity.')
  if(kinds.has('access')){
    const server=/nginx/i.test(name)?'nginx':/apache|httpd/i.test(name)?'apache':'access'
    return pick(server,'Common or combined access fields. Apache and Nginx share this layout.'+
      (server==='access'?' Server unknown.':' Filename suggests '+formats[server]+'.'))
  }
  if(kinds.has('syslog'))return pick('syslog','Syslog priority, version or traditional timestamp and host signature. Yearless times remain unplaced.')
}

function detect(text:string,name:string){
  const rows=text.trimStart().split(/\r?\n/,32).filter(x=>x.trim())
  const first=rows[0]??''
  const extended=detectSpecial(rows,name)
  if(extended)return extended
  const pick=(format:Profile['format'],reason:string)=>({profile:profile(format),reason})
  if(/^[{[]/.test(first)||/\.jsonl$|\.ndjson$/i.test(name)){
    const valid=rows.filter(s=>{try{return typeof JSON.parse(s)==='object'}catch{return false}}).length
    if((valid&&/[}\]]\s*$/.test(first))||/\.(jsonl|ndjson)$/i.test(name))return pick('jsonl',valid+' complete JSON lines in the opening sample.')
    return pick('json','Opening bracket with no complete single-line object. Check the grouped preview.')
  }
  if(/(?:^|\n)(?:\s+at\s+|Traceback \(most recent call last\):|Caused by:|\s+File ".+", line \d+)/.test(text))
    return pick('trace','The sample contains exception or traceback continuation lines.')
  let best=0,choice:ReturnType<typeof pick>|undefined
  for(const delimiter of [',','\t','|',';']){
    const header=split(first,delimiter).cells.map(x=>x.trim())
    const named=header.every(x=>/^[\w@.-][\w@. -]{0,60}$/.test(x))&&new Set(header).size===header.length
    const extension=(delimiter===','&&/\.csv$/i.test(name))||(delimiter==='\t'&&/\.tsv$/i.test(name))
    const count=rows.filter(row=>split(row,delimiter).cells.length===header.length).length
    if(header.length<2||(!extension&&(count<2||count<rows.length*0.65)))continue
    const score=count+(extension?40:0)
    if(score<=best)continue
    best=score
    const hasHeader=named&&(header.some(x=>alias(x))||(extension&&header.every(x=>/^[a-z_@]/i.test(x))))
    choice=pick('delimited',count+' of '+rows.length+' opening lines have '+header.length+' columns. '+(hasHeader?'First record looks like column names.':'Using positional names.'))
    Object.assign(choice.profile,{delimiter,header:hasHeader,name:delimiter==='\t'?'TSV':delimiter===','?'CSV':'Delimited'})
  }
  return choice??pick('text','No consistent structured boundary detected. Keep lines and extract literal key=value pairs.')
}

export function parse(text:string,p:Profile,headers:string[]=[],row=1,layouts?:Layout[]):Parsed{
  const fields:Field[]=[]
  let warning=''
  const add=(name:string,value:unknown,type=typeof value)=>{
    if(fields.length>=64||name.length>256||!name){warning='Field count or name length limit reached';return}
    fields.push({name,value:String(value),type:value===null?'null':type})
  }
  text=text.replace(/^\uFEFF/,'')
  if(p.format==='mixed'){
    if(metadata(text,p,row))return {fields,warning:'Header or wrapper · retained as source evidence'}
    const format=mixedKind(text.trimStart(),p,headers,layouts?columns(layouts,row):[])
    const data=parse(text.trimStart(),{...p,format},headers,row,layouts)
    if(data.fields.length>=64||data.fields.some(f=>f.name==='logFormat'))return {fields:[],warning:'Mixed record field limit or reserved logFormat field.'}
    data.fields.unshift({name:'logFormat',value:format,type:'string'})
    return data
  }
  if(p.format==='xml'||p.format==='iis'||p.format==='syslog'||p.format==='apache'||p.format==='nginx'||p.format==='access'){
    if(metadata(text,p,row))return {fields,warning:'Header or wrapper · retained as source evidence'}
    const issue=p.format==='xml'?xml(text,add):p.format==='iis'?iis(text,layouts?columns(layouts,row):headers,add):
      p.format==='syslog'?syslog(text.trimEnd(),add):web(text,p.format==='nginx'?'nginx':'apache',add)
    if(issue||warning)return {fields:[],warning:issue||warning}
  }else if(p.format==='json'||p.format==='jsonl'){
    try{
      const walk=(v:unknown,path:string,depth:number)=>{
        if(depth>12||fields.length>=64){warning='Nested field limit reached';return}
        if(v instanceof DecimalToken)return add(path||'value',v.source,'number')
        if(v===null||typeof v!=='object')return add(path||'value',v)
        const array=Array.isArray(v)
        for(const k of Object.keys(v)){
          const key=/[\\.[\]]/.test(k)?k.replace(/[\\.[\]]/g,'\\$&'):k
          walk((v as Record<string,unknown>)[k],array?path+'['+k+']':(path?path+'.':'')+key,depth+1)
          if(fields.length>=64){warning='Field limit reached';break}
        }
      }
      // Only decimal, exponential and long integer tokens need the original numeric source.
      const preserveNumbers=/\d(?:\.|[Ee][+-]?\d)|\d{16}/.test(text)
      const data=preserveNumbers?JSON.parse(text,(_key:string,v:unknown,context?:{source?:string})=>{
        if(typeof v==='number'&&context?.source?.includes('.'))return new DecimalToken(context.source)
        if(typeof v==='number'&&(!Number.isFinite(v)||Math.abs(v)>Number.MAX_SAFE_INTEGER)){
          if(context?.source)return context.source
          warning='Large numeric value may lose precision. Check the original text.'
        }
        return v
      }):JSON.parse(text)
      walk(data,'',0)
    }catch{return {fields:[],warning:'Malformed JSON. Original text retained.'}}
  }else if(p.format==='delimited'){
    const result=split(text,p.delimiter)
    warning=result.warning
    if(p.header&&row===0)return {fields,warning:warning||'Column header · retained as source evidence'}
    if(headers.length&&result.cells.length!==headers.length)warning='Expected '+headers.length+' columns, found '+result.cells.length
    result.cells.forEach((value,i)=>add(headers[i]||'column_'+(i+1),value))
  }else if(p.format!=='raw'){
    const stamp=text.match(/^\[?((?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})(?:[T ]\d\d:\d\d(?::\d\d(?:[.,]\d+)?)?(?: *(?:Z|[+-]\d\d:?\d\d))?(?:\[[^\]]+\]| (?:UTC|GMT|[ECMPAI][SD]T|A[ECW][SD]T|CEST|CET|[A-Za-z_]+(?:\/[\w+.-]+)+))?)?|[+-]?\d{10}(?:\d{3})?(?:\.\d+)?)(?=\s|\]|$)/)
    const level=text.match(/\b(TRACE|DEBUG|INFO|NOTICE|WARN(?:ING)?|ERROR|FATAL|CRITICAL)\b/i)
    if(stamp)add('timestamp',stamp[1])
    if(level)add('severity',level[1])
    for(const m of text.matchAll(/(?:^|\s)([\w.@-]+)=(?:"((?:[^"\\]|\\.)*)"|([^\s]+))/g))add(m[1],m[2]??m[3])
    add('message',text)
  }
  return {fields,warning:warning||undefined}
}

const aliases:Record<string,Role>=Object.fromEntries([
  'timestamp time datetime createdat occurredat eventtime logdate ts date evtdt eventdate systemtime',
  'severity level lvl priority loglevel category', 'message msg description eventtext text body detail',
  'user username principal login subject account userid csusername', 'requestid request reqid req xrequestid',
  'correlationid correlation traceid activityid activity', 'transactionid transaction txn tx paymentref transactionref',
  'sessionid sid sessionkey session', 'application app service component applicationname servicename',
  'host hostname machine node server','duration durationms latency latencyms elapsed elapsedms waitms responsetimems timetaken','status httpstatus statuscode resultcode scstatus'
].flatMap((names,i)=>names.split(' ').map(n=>[n,roles[i]])))
export function alias(name:string):Role|undefined{
  const key=name.split('.').at(-1)!.toLowerCase().replace(/[^a-z0-9]/g,'')
  return Object.hasOwn(aliases,key)?aliases[key]:undefined
}
function suggest(name:string,values:Field[],rows:number):Suggestion{
  const named=alias(name)
  const n=values.length
  const distinct=new Set(values.map(v=>v.value)).size
  const types=[...new Set(values.map(v=>v.type))].join('/')
  const matches=(re:RegExp)=>values.filter(v=>re.test(v.value.trim())).length
  const counts:Partial<Record<Role,number>>={
    Timestamp:matches(/^(?:\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4})(?:[T ]\d\d:\d\d.*)?$|^[+-]?\d{10}(?:\d{3})?(?:\.\d+)?$/),
    Severity:matches(/^(trace|debug|info|notice|warn(?:ing)?|error|fatal|critical|severe)$/i),
    Duration:matches(/^\d+(?:\.\d+)?\s*(?:ns|us|ms|s)?$/i),
    Status:matches(/^[1-5]\d\d$/),
    Message:matches(named==='Message'?/[A-Za-z\u0080-\uFFFF]/:/^.{8,}\s\S/s)
  }
  const dates=counts.Timestamp!/n,levels=counts.Severity!/n
  let role:Role|undefined=named
  if(!role){
    if(levels>=0.8)role='Severity'
    else if(dates>=0.8)role='Timestamp'
    else if(counts.Message!/n>=0.85&&distinct>1)role='Message'
  }
  const support=role?counts[role]:undefined
  const why=[n+'/'+rows+' populated',types,distinct+' distinct']
  if(named)why.push('Name resembles '+named)
  if(support!==undefined)why.push(support+'/'+n+' values fit '+role+' patterns')
  if(role==='Timestamp')why.push('Date order, unit and zone unconfirmed')
  if(!role)why.push('Insufficient evidence for a semantic role')
  const quality=support===undefined?0.45:support/n
  let score=role?Math.round((named?35:12)+40*quality+10*n/rows+(types.includes('/')?0:5)+Math.min(10,n)):0
  if(n<3){score=Math.min(score,64);why.push('Small sample')}
  if(support!==undefined&&quality<0.5){score=Math.min(score,39);why.push('Values conflict with the suggestion')}
  if(role==='Timestamp'&&!named&&matches(/^[+-]?\d+(?:\.\d+)?$/)===n){score=Math.min(score,49);why.push('Could be an identifier')}
  return {name,role,score,evidence:why.join(' · ')}
}

export function analyse(bytes:Uint8Array,fileName:string,final:boolean,override?:Profile):Analysis{
  const decoder=new TextDecoder()
  const detected=override?{profile:validate(override),reason:'Explicit parser settings for this source.'}:detect(decoder.decode(bytes),fileName)
  const p=detected.profile
  const headers:string[]=[],values=new Map<string,Field[]>()
  const layouts=hasLayouts(p)?[] as Layout[]:undefined
  let sampled=0,invalid=0
  function collect(start:number,end:number,row:number){
    if(row>=128||p.format==='raw')return
    if(end-start>lineLimit+2){invalid++;return}
    const text=decoder.decode(bytes.subarray(start,end)).replace(/\r?\n$/,'')
    if(layouts&&text.startsWith('#'))directive(layouts,text,row)
    if((p.format==='delimited'||p.format==='mixed'&&p.header)&&!row){
      const used=new Set<string>()
      for(const [i,c] of split(text,p.delimiter).cells.slice(0,64).entries()){
        let key=p.header&&c.trim()?c.trim().slice(0,240):'column_'+(i+1)
        while(used.has(key))key+='_'+(i+1)
        used.add(key)
        headers.push(key)
      }
      if(p.header)return
    }
    if(metadata(text,p,row))return
    const parsed=parse(text,p,headers,row,layouts)
    sampled++
    if(parsed.warning)invalid++
    const seen=new Set<string>()
    for(const field of parsed.fields){
      if(field.type==='null'||field.value===''||seen.has(field.name))continue
      seen.add(field.name)
      if(!values.has(field.name)&&values.size<64)values.set(field.name,[])
      values.get(field.name)?.push(field)
    }
  }
  if(grouped(p)){
    const framer=new Framer(p,s=>collect(s.offset,s.end,s.number))
    framer.feed(bytes,0,final)
  }else{
    let pos=0
    for(let i=0;i<128&&pos<bytes.length;i++){
      const lf=bytes.indexOf(10,pos)
      if(lf<0&&!final)break
      const end=lf<0?bytes.length:lf+1
      collect(pos,end,i)
      pos=end
    }
  }
  return {...detected,headers,sampled,invalid,layouts,fields:[...values].map(([name,list])=>suggest(name,list,sampled))}
}
