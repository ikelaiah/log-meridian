import type {Line,Location} from './pages.js'
import type {Analysis,Profile} from './parser.js'

import type {Clock,EventTime} from './time.js'
export type WindowSpec={id:number,start:number,count:number,clock:Clock}
import type {CachedIndex} from './index-cache.js'
import type {ReportRecord} from './report.js'
import type {Key} from './correlation.js'
import type {TraceResult} from './whole-trace.js'
export type TimelineEvent=EventTime & {id:number,row:number,preview:string,keys:Key[]}
export const operators=['contains','equals','excludes','regex','exists','missing','>','>=','<','<='] as const
export type Request =
 | {op:'evidence',token:number,id:number,row:number,clock:Clock}
 | {op:'cancelEvidence',token:number}
 | {op:'timeline',token:number,windows:WindowSpec[],match?:Key,seed?:TimelineEvent}
 | {op:'cancelScan',token:number}
 | {op:'add',files:{id:number,file:File,profile?:Profile}[],indexes?:CachedIndex[]}
 | {op:'saveIndex',token:number,id:number,fast:boolean}
 | {op:'stopIndex',token:number}
 | {op:'configure',id:number,profile:Profile}
 | {op:'seek',id:number,offset:number,token:number}
 | {op:'remove',id:number}
 | {op:'pause',paused:boolean}
 | {op:'page',id:number,first:number,token:number}
 | {op:'search',key:number,ids:number[],query:string}
 | {op:'find',key:number,ordinal:number,token:number}

export type Response =
 | {op:'savedIndex',token:number,index?:CachedIndex}
 | {op:'indexProgress',id:number,bytes:number,token?:number}
 | {op:'reusedIndex',id:number}
 | {op:'changedIndex',id:number}
 | {op:'evidence',token:number,record?:ReportRecord}
 | {op:'timeline',token:number,events:TimelineEvent[],error?:string,limited?:boolean,skipped?:number,trace?:TraceResult}
 | {op:'scanProgress',token:number,bytes:number,total:number,pass?:number,keys?:number}
 | {op:'progress',id:number,rows:number,bytes:number,done:boolean,recoveries?:number}
 | {op:'analysis',id:number,analysis:Analysis}
 | {op:'seek',id:number,row:number,token:number}
 | {op:'page',id:number,lines:Line[],token:number}
 | {op:'search',key:number,total:number,hits:number,done:boolean}
 | {op:'found',key:number,id:number,ordinal:number,token:number,location:Location}
 | {op:'error',message:string,id?:number,key?:number}
