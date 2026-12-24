import {SaxesParser} from 'saxes'
import type {AddField} from './web-logs.js'
import type {Span} from './framing.js'
import {MiB} from './engine.js'

const container=/^<\/?(?:[\w.-]+:)?(?:logs|events|entries|records|root|eventset|logentries)(?=[\s/>])/i
export const xmlMetadata=(line:string)=>container.test(line)&&!line.includes('<',1)||/^<\?(?:[^?]|\?(?!>))*\?>\s*$/.test(line)||
  /^<!--(?:[^-]|-(?!->))*-->\s*$/.test(line)

/** Parse only one bounded record. Never resolve DTDs, external resources or custom entities. */
export function xml(text:string,add:AddField){
  if(/<!DOCTYPE|<!ENTITY/i.test(text))return 'XML declarations for DTDs and entities are disabled.'
  const stack:{path:string,value:string,child:boolean,field?:string}[]=[]
  const pathName=(name:string)=>name.replace(/[\\.[\]]/g,'\\$&')
  const parser=new SaxesParser()
  parser.on('opentag',tag=>{
    if(stack.length>=12)throw Error('XML depth limit')
    const parent=stack.at(-1)
    if(parent)parent.child=true
    const base=parent?.path?parent.path+'.':''
    const path=parent?base+pathName(tag.name):''
    const field=tag.name==='Data'&&tag.attributes.Name?base+pathName(tag.attributes.Name):undefined
    stack.push({path,value:'',child:false,field})
    for(const [name,value] of Object.entries(tag.attributes)){
      if(!name.startsWith('xmlns'))add((path?path+'.':'')+'@'+pathName(name),value)
    }
  })
  const append=(part:string)=>{const node=stack.at(-1);if(node)node.value+=part}
  parser.on('text',append)
  parser.on('cdata',append)
  parser.on('closetag',()=>{
    const node=stack.pop()!
    if(!node.child||node.value.trim())add(node.field||node.path||'message',node.value.trim())
  })
  try{parser.write(text.trim()).close()}
  catch(error){
    return error instanceof Error&&error.message==='XML depth limit'?'XML nesting exceeds 12 levels.':'Malformed XML record. Check tags, attributes and entity references.'
  }
}

/** Locate sibling elements without decoding whole documents. Raw wrapper and
 * prolog rows are retained so byte searches can still navigate to them. */
export class XmlFrames{
  private depth=0
  private token=''
  private special=''
  private quoted=0
  private previous=0
  private earlier=0
  private complete=false
  private firstLine:number
  private line:number
  private start:number
  constructor(private emit:(span:Span)=>void,offset:number,line:number,public rows:number){
    this.firstLine=this.line=line
    this.start=offset
  }
  private close(end:number,last:number,warning?:string){
    if(end<=this.start)return
    this.emit({offset:this.start,end,number:this.rows++,physical:this.firstLine,last,warning})
    this.start=end
    this.firstLine=this.line
    this.token=this.special=''
    this.depth=this.quoted=0
    this.complete=false
  }
  feed(bytes:Uint8Array,base:number,final:boolean){
    for(let i=0;i<bytes.length;i++){
      const c=bytes[i],at=base+i
      if(!this.token){
        if(c===60){
          if(this.complete)this.close(at,this.line)
          this.token='<'
        }else if(c===10&&this.complete){
          this.line++
          this.close(at+1,this.line-1)
          continue
        }
      }else if(this.quoted){
        if(c===this.quoted)this.quoted=0
      }else{
        if(this.token.length<96&&!this.special){
          this.token+=String.fromCharCode(c)
          if(this.token==='<!--')this.special='comment'
          if(this.token==='<![CDATA[')this.special='cdata'
          if(this.token==='<?')this.special='pi'
        }
        if(!this.special&&(c===34||c===39))this.quoted=c
        if(c===62&&(!this.special||
          (this.special==='pi'?this.previous===63:
            this.earlier===this.previous&&this.previous===(this.special==='cdata'?93:45)))){
          if(!this.special&&!this.token.startsWith('<!')&&(this.depth||!container.test(this.token))){
            if(this.token[1]==='/')this.depth=Math.max(0,this.depth-1)
            else if(this.previous!==47)this.depth++
          }
          this.complete=!this.depth
          this.token=this.special=''
        }
      }
      if(c===10){
        this.line++
        if(at+1-this.start>=MiB||this.line-this.firstLine>=4096)
          this.close(at+1,this.line-1,'XML record limit reached. Resumed at the next physical line.')
      }
      this.earlier=this.previous
      this.previous=c
    }
    if(final)this.close(base+bytes.length,Math.max(this.firstLine,this.line-Number(bytes.at(-1)===10)),
      this.depth||this.token?'Incomplete XML element':undefined)
  }
}
