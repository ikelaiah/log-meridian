// saxes 6.0 omits four generic constraints required by TypeScript 5.9.
// This is the default non-namespace event surface used by the XML adapter.
export class SaxesParser {
  on(event:'opentag'|'closetag',listener:(tag:{name:string,attributes:Record<string,string>})=>void):void
  on(event:'text'|'cdata',listener:(value:string)=>void):void
  write(text:string):this
  close():this
}
