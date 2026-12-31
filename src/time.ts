import {Temporal} from '@js-temporal/polyfill'
import {alias,type Analysis,type Parsed} from './parser.js'

export type Clock={
  field:string, time:string, order:string, zone:string, fold:string, unit:string, shift:number
}
export type EventTime={raw:string,reason:string,utc?:string,adjusted?:string,ns?:bigint,missing?:boolean}

/** Pick only a unique credible candidate. Explicit parser mappings take precedence. */
export function candidate(a:Analysis){
  const mappings=a.profile.mappings
  const mapped=Object.keys(mappings).filter(k=>mappings[k]==='Timestamp')
  const format=a.profile.format
  if(!mapped.length&&format==='mixed')return ''
  if(!mapped.length&&['iis','apache','nginx','access','syslog'].includes(format)&&!Object.hasOwn(mappings,'timestamp'))return 'timestamp'
  if(!mapped.length&&format==='xml'){
    const fields=a.fields.filter(f=>!Object.hasOwn(mappings,f.name)&&alias(f.name)==='Timestamp')
    if(fields.length===1)return fields[0].name
  }
  const names=mapped.length?mapped:a.fields.filter(f=>f.role==='Timestamp'&&f.score>=50&&!Object.hasOwn(mappings,f.name)).map(f=>f.name)
  return names.length===1?names[0]:''
}

/** A mixed stream may switch timestamp names on every line. Never guess
 * between competing fields or override the user's explicit selection. */
export function recordClock(parsed:Parsed,c:Clock,a:Analysis){
  if(c.field||a.profile.format!=='mixed')return c
  const mappings=a.profile.mappings
  if(Object.values(mappings).includes('Timestamp'))return c
  const names=parsed.fields.filter(f=>f.type!=='null'&&!Object.hasOwn(mappings,f.name)&&alias(f.name)==='Timestamp')
  const combined=names.find(f=>f.name==='timestamp')
  const field=names.length===1?names[0].name:
    parsed.fields[0]?.value==='iis'&&combined?'timestamp':''
  return field?{...c,field}:c
}

const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
function webDate(value:string){
  const access=/^(\d{1,2})\/([A-Za-z]{3})\/(\d{4}):(\d\d:\d\d:\d\d) ([+-]\d{4})$/.exec(value)
  const error=access?null:/^(?:[a-z]{3} )?([a-z]{3}) +(\d{1,2}) (\d\d:\d\d:\d\d(?:\.\d{1,9})?) (\d{4})$/i.exec(value)
  if(!access&&!error)return value
  const month=months.indexOf((access?access[2]:error![1]).toLowerCase())+1
  return access?access[3]+'-'+month+'-'+access[1]+'T'+access[4]+access[5]:
    error![4]+'-'+month+'-'+error![2]+'T'+error![3]
}

const calendar=/^(\d{4}|\d{1,2})([-/])(\d{1,2})\2(\d{4}|\d{1,2})(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:[.,](\d{1,9}))?)?)?(?: *(Z|[+-]\d\d:?\d\d))?(?: *(?:\[([^\]]+)\]|([A-Za-z_]+(?:\/[\w+.-]+)*)))?$/i
const offsetZone=/^(?:UTC|GMT|Z|[+-]\d\d:?\d\d|[A-Za-z_]+(?:\/[\w+.-]+)+)$/i
function zoneId(zone:string){
  if(!offsetZone.test(zone))throw Error('Use an IANA zone, UTC or ±HH:MM')
  return /^z$/i.test(zone)?'UTC':zone
}
export function validateClock(clock:Clock){
  if(!Number.isSafeInteger(clock.shift))throw Error('Enter a whole number of milliseconds')
  if(clock.zone) Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(zoneId(clock.zone))
  if(clock.time&&clock.time===clock.field)throw Error('Choose different date and time fields')
}

function wallTime(m:RegExpMatchArray,c:Clock){
  let year=+m[1],month=+m[3],day=+m[4],order='YMD'
  if(m[1].length!==4){
    if(m[4].length!==4)throw Error('A four-digit year is required')
    const a=year,b=month
    year=day
    if(!a||!b||Math.min(a,b)>12||Math.max(a,b)>31)throw Error('Invalid date')
    if(!c.order&&a<=12&&b<=12&&a!==b)
      throw Error('Choose day first ('+year+'-'+b+'-'+a+') or month first ('+year+'-'+a+'-'+b+')')
    order=c.order||(b>12?'MDY':'DMY')
    day=order==='DMY'?a:b
    month=order==='DMY'?b:a
  }else if(m[4].length===4)throw Error('Invalid day')
  if(!m[5])throw Error('Date only · choose a separate time field')
  const fraction=(m[8]||'').padEnd(9,'0')
  const local=Temporal.PlainDateTime.from({year,month,day,hour:+m[5],minute:+m[6],second:+(m[7]||0),
    millisecond:+fraction.slice(0,3),microsecond:+fraction.slice(3,6),nanosecond:+fraction.slice(6)},{overflow:'reject'})
  const explicit=m[9],named=m[10]||m[11]
  const zone=named||explicit||c.zone
  if(!zone)throw Error('No timezone · set a source zone')
  const id=zoneId(zone)
  let reason=order+' · '+(named||explicit?'recorded ':'source ')+zone
  if(explicit&&named){
    const instant=local.toZonedDateTime(zoneId(explicit)).toInstant()
    if(!instant.toZonedDateTimeISO(id).toPlainDateTime().equals(local))throw Error('Offset conflicts with named zone')
    return {instant,reason:reason+' '+explicit}
  }
  const first=local.toZonedDateTime(id,{disambiguation:'earlier'})
  if(!first.toPlainDateTime().equals(local))throw Error('Nonexistent local time · DST gap in '+zone)
  if(!/^(UTC|GMT|[+-])/i.test(id)){
    const last=local.toZonedDateTime(id,{disambiguation:'later'})
    if(!last.equals(first)){
      if(!c.fold)throw Error('Repeated hour · choose earlier '+first.toInstant().toString()+' or later '+last.toInstant().toString())
      reason+=' · '+c.fold
      if(c.fold==='later')return {instant:last.toInstant(),reason}
    }
  }
  return {instant:first.toInstant(),reason}
}

const epoch=/^([+-]?)(\d+)(?:\.(\d+))?$/
function unix(numeric:RegExpMatchArray,c:Clock){
  const digits=numeric[2].length
  const unit=c.unit||(digits===10?'s':digits===13?'ms':'')
  if(!unit)return 'Choose Unix seconds or milliseconds'
  const scale=unit==='s'?9:6
  const decimal=numeric[3]||''
  if(decimal.length>scale)return 'Precision exceeds nanoseconds'
  const ns=BigInt(numeric[1]+numeric[2]+decimal.padEnd(scale,'0'))
  return {ns,unit,digits}
}
function decode(value:string,c:Clock){
  const numeric=value.match(epoch)
  if(!numeric){
    if(/^[a-z]{3} +\d{1,2} \d\d:\d\d:\d\d$/i.test(value))throw Error('Missing year · traditional Syslog timestamp')
    const match=webDate(value).match(calendar)
    if(!match)throw Error('Unrecognized date or time')
    return wallTime(match,c)
  }
  const result=unix(numeric,c)
  if(typeof result==='string')throw Error(result)
  const {ns,unit,digits}=result
  return {instant:Temporal.Instant.fromEpochNanoseconds(ns),reason:'Unix '+unit+(c.unit?' · selected':' · inferred from '+digits+' digits')}
}

/** Original instant for a unique timestamp field in a successfully parsed query row.
 * Avoid building display strings for every record. Regional zones, split fields and
 * date-order choices keep the full interpreter's ambiguity checks. */
export function queryInstant(parsed:Parsed,c:Clock,stamp:string){
  if(c.time)return interpret(parsed,c).ns
  if(stamp.length>150)return
  const value=stamp.trim()
  const numeric=value.match(epoch)
  if(numeric){
    const result=unix(numeric,c)
    const limit=8640000000000000000000n // Temporal.Instant range
    if(typeof result!=='string'&&result.ns>=-limit&&result.ns<=limit)return result.ns
    return
  }
  const m=(value.includes('/')||/^[a-z]/i.test(value)?webDate(value):value).match(calendar)
  if(!m||!m[5])return
  // A recorded UTC name overrides the source zone. Paired offsets
  // still need the interpreter to reject conflicting evidence.
  const named=m[10]||m[11]
  if(named&&(m[9]||named!=='UTC'))return interpret(parsed,c).ns
  const zone=named||m[9]||c.zone
  if(!zone)return
  if(m[1].length!==4||+m[1]<100||!/^(UTC|GMT|Z|[+-]\d\d:?\d\d)$/i.test(zone))
    return interpret(parsed,c).ns
  const hour=+m[5],minute=+m[6],second=+(m[7]||0),month=+m[3],day=+m[4]
  if(m[4].length>2||month<1||month>12||!day||hour>23||minute>59||second>59)return
  const utc=Date.UTC(+m[1],month-1,day,hour,minute,second)
  // Date.UTC normalizes invalid dates such as February 30.
  if(new Date(utc).getUTCDate()!==day)return
  let offset=0
  if(zone[0]==='+'||zone[0]==='-'){
    const h=+zone.slice(1,3),min=+zone.slice(-2)
    if(h>23||min>59)return
    offset=(h*60+min)*(zone[0]==='+'?1:-1)
  }
  return BigInt(utc-offset*60000)*1000000n+BigInt((m[8]||'').padEnd(9,'0'))
}

/** Keep evidence separate from the optional correction used for ordering. */
export function interpret(parsed:Parsed,c:Clock):EventTime{
  const read=(name:string)=>parsed.fields.find(f=>f.name===name&&f.type!=='null')?.value??''
  const date=read(c.field),time=read(c.time)
  const raw=(c.time?date+' '+time:date).slice(0,160)
  if(parsed.warning)return {raw,reason:parsed.warning}
  if(!c.field)return {raw,reason:'Choose a timestamp field'}
  if(!date.trim()||(c.time&&!time.trim()))return {raw,reason:'Missing '+(!date.trim()?c.field:c.time),missing:true}
  if([c.field,c.time].some(k=>k&&parsed.fields.filter(f=>f.name===k).length>1))return {raw,reason:'Duplicate timestamp field'}
  if(date.length+time.length>150)return {raw,reason:'Timestamp too long'}
  try{
    const {instant,reason}=decode(raw.trim(),c)
    const display=c.shift?instant.add({milliseconds:c.shift}):instant
    return {raw,reason,utc:instant.toString(),adjusted:c.shift?display.toString():undefined,ns:display.epochNanoseconds}
  }catch(error){return {raw,reason:error instanceof Error?error.message.slice(0,180):'Invalid timestamp'}}
}
