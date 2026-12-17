import type {DayLog} from '../daily/types.ts'
import type {Group,Paper,Question,Subject} from '../bank.ts'
import type {AnswerMap,Attempt,Mark,ReviewItem,ReviewState} from './types.ts'
import {qPart,dayStart,control,effective,getPrompt,isMulti,parts,total} from './util.ts'

export function norm(t:string){
 return t.normalize('NFKC').trim().replace(/[‘’]/g,"'").replace(/[‐‑‒–]/g,'-').replace(/\s+/gu,' ').toLocaleLowerCase('en')
}
export function tokens(text:string) {
 return text.match(/\p{N}+(?:[.,:]\p{N}+)+(?:st|nd|rd|th)?|[\p{L}\p{M}\p{N}]+(?:['’‐‑-][\p{L}\p{M}\p{N}]+)*/giu)??[]
}
export const wordCount=(text:string)=>tokens(text).length
const spelled=new Set('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion and point'.split(' '))
export function withinLimit(t:string,g:Group){
 if(!g.maxWords||control(g)!=='text')return true
 if(g.allowNumber){
  if(/^(?:the )?\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:january|february|march|april|may|june|july|august|september|october|november|december)$/.test(norm(t)))return true
  if(/^([a-z]{1,2}[0-9][0-9a-z]? ?[0-9][a-z]{2}|\d[\d ]{5,17}\d)$/.test(norm(t)))return true
  let numbers=0,words=0,wasNumber=false
  for(const token of tokens(norm(t))){
   const numeric=/^\d/.test(token)||token.split('-').every(w=>spelled.has(w))&&!(token==='and'&&!wasNumber)
   if(numeric){if(!wasNumber)numbers++;wasNumber=true}
   else{words++;wasNumber=false}
  }
  return words<=g.maxWords&&numbers<=1
 }
 return wordCount(t)<=g.maxWords
}
// Imports use explicitly enumerated variants. Expand literal bracketed alternatives only
// when a future bank includes the common optional word/letter notation.
export function variants(a:string):string[]{
 const out=[a]
 for(let i=0;i<out.length&&i<16;i++){
  const m=out[i].match(/\(([^()]{1,60})\)/)
  if(m)out.push(out[i].replace(m[0],''),out[i].replace(m[0],m[1]))
 }
 return [...new Set(out.map(norm).filter(Boolean))]
}
function equivalent(value:string,expected:string,g:Group,q:Question){
 if(value===expected)return true
 if(/^\d{1,3}(?:,\d{3})+(?: |$)/.test(expected)&&value===expected.replaceAll(',',''))return true
 if(!g.allowNumber)return false
 if(/^(?:[a-z]{1,2}[0-9][0-9a-z]? ?[0-9][a-z]{2}|\d[\d ]{5,17}\d)$/.test(expected)){
  return value.replaceAll(' ','')===expected.replaceAll(' ','')
 }
 if(/^\d{1,2}[.:]\d{2}$/.test(expected)&&!/(?:£|\$|€)\s*$/.test(getPrompt(g,q).split('_____')[0])&&(/time|am\b|pm\b|[ap]\.m|o.clock|start|finish|arriv|meet/i.test(getPrompt(g,q))||q.answers.some(s=>/thirty|fifteen|quarter|half/i.test(s)))){
  return value.replace(':','.')===expected.replace(':','.')
 }
 return false
}
export function checkAnswer(raw:string,q:Question,g:Group){
 const value=norm(raw)
 if(!value)return {auto:false,reason:'未作答'}
 if(!withinLimit(raw,g))return {auto:false,reason:'超出字数限制'}
 if(q.answers.some(a=>variants(a).some(expected=>equivalent(value,expected,g,q))))return {auto:true}
 return {auto:false,reason:'与参考答案不符'}
}
export function grade(p:Paper,s:Subject,ids:string[],answers:AnswerMap):Mark[]{
 const lessons=s==='L'?p.guides?.listening:p.guides?.reading
 const target=new Set(ids)
 const rows:Mark[]=[]
 for(const part of parts(p,s)){
  for(const g of part.groups){
   const qs=g.questions.filter(q=>target.has(q.id))
   if(!qs.length)continue
   const shared=isMulti(g)
   const pool=g.questions.map(q=>q.answers)
   const used=new Set<number>(),seen=new Set<string>()
   for(const q of qs){
    const answer=answers[q.id]??''
    let result=checkAnswer(answer,q,g)
    if(shared){
     const key=norm(answer)
     const match=pool.findIndex((a,i)=>!used.has(i)&&a.map(norm).includes(key))
     if(match>=0&&key&&!seen.has(key)){used.add(match);result={auto:true}}
     else result={auto:false,reason:!key?'未作答':seen.has(key)?'重复选择':'与参考选项不符'}
     seen.add(key)
    }
    const prompt=getPrompt(g,q)
    const guide=lessons?.find(l=>l.id===q.id)
    rows.push({id:q.id,part:part.n,n:q.n,answer,prompt,kind:g.kind,page:q.page,keyPage:q.keyPage,
      skill:guide?.skill,...(guide?.missing?{missing:true}:{}),expected:shared?pool.map(a=>a.join(' / ')):q.answers,group:shared?g.questions[0].id:undefined,...result})
   }
  }
 }
 return rows
}
export function scoreSummary(marks:Mark[]){
 const correct=marks.filter(effective).length,blank=marks.filter(m=>!m.answer.trim()&&!effective(m)).length
 return {correct,blank,wrong:marks.length-correct-blank,count:marks.length,accuracy:marks.length?correct/marks.length:0}
}
export function estimate(s:Subject,marks:Mark[]){
 if(s==='W'||marks.length!==40)return null
 const n=marks.filter(effective).length
 // IDP Egypt Academic reading and IDP Thailand Listening average conversion tables.
 const bands=s==='L'?[[39,9],[37,8.5],[35,8],[32,7.5],[30,7],[26,6.5],[23,6],[18,5.5],[16,5],[13,4.5],[11,4]]:
 [[39,9],[37,8.5],[35,8],[33,7.5],[30,7],[27,6.5],[23,6],[19,5.5],[15,5],[13,4.5],[10,4],[8,3.5],[6,3],[4,2.5]]
 return bands.find(([min])=>n>=min)?.[1]?.toFixed(1)??(s==='L'?'< 4.0':'< 2.5')
}
export function groupScores(marks:Mark[],by:(m:Mark)=>string){
 const groups=new Map<string,Mark[]>()
 for(const m of marks){const name=by(m);if(!groups.has(name))groups.set(name,[]);groups.get(name)!.push(m)}
 return Array.from(groups,([name,list])=>({name,...scoreSummary(list)}))
}
// Earlier exports do not include guide.missing for this known gap.
export function validNarratedMark(m:Mark){
 return !m.missing&&!/^C20-T2-L-S3-Q2[123]$/.test(m.id)
}

export function credibleAttempt(a:Attempt){
 if(!a.finished||a.silent||a.mode==='dictation'||!a.ids.length)return false
 const duration=a.subject==='L'?(a.audio?.total??1800)*1000:a.minutes*60000
 const timed=duration>0&&studyTime(a)>=duration*.8
 if(a.subject==='W'){
  return a.ids.every(id=>wordCount(a.answers[id]??'')>=(timed?2:qPart(id)===1?60:100))
 }
 const answered=a.ids.filter(k=>a.answers[k]?.trim()).length
 return answered>=a.ids.length*.75||timed&&answered>=Math.min(5,a.ids.length)
}

export const intervals=[1,3,7,14,30]
export type ScheduleState={stage:number;next:number}
// All dates are local calendar days. Positive practice before the appointment
// stays in history but cannot move the appointment. A fresh miss resets it.
export function reviewStep(state:ScheduleState,at:number,result:boolean|undefined):ScheduleState{
 if(result===undefined||result&&at<state.next)return state
 const stage=result?Math.min(state.stage+1,intervals.length):0
 return {stage,next:dayStart(at,intervals[Math.min(stage,intervals.length-1)])}
}
export function buildReviews(attempts:Attempt[],states:ReviewState[],days:DayLog[]=[]){
 const data=new Map<string,ReviewItem>(),notes=new Map(states.map(r=>[r.id,r]))
 const history=new Map<string,ReviewItem['history']>()
 for(const attempt of attempts.filter(a=>a.finished&&!a.silent&&a.mode!=='dictation').sort((a,b)=>a.finished-b.finished)){
  if(attempt.marks.length>1&&!attempt.marks.some(m=>m.answer.trim()||effective(m)))continue
  const stopped=attempt.ids.length===40&&['mock','probe'].includes(attempt.mode)&&!credibleAttempt(attempt)
  for(const mark of attempt.marks){
   if(attempt.narrated&&!validNarratedMark(mark))continue
   const {id,answer}=mark,ok=effective(mark),at=attempt.finished
   if(stopped&&!answer.trim()&&mark.manual===undefined)continue
   if(!history.has(id))history.set(id,[])
   const events=history.get(id)!
   events.push({at,ok,answer,attemptId:attempt.id,ms:attempt.times[id]||0})
   if(ok)continue
   const state:ReviewState=notes.get(id)??{id,note:''}
   const item:ReviewItem=data.get(id)??{id,attempt,mark,incorrect:0,first:at,latest:at,next:at,stage:0,history:events,state,mastered:false}
   item.attempt=attempt
   item.mark=mark
   data.set(id,item)
  }
 }
 for(const day of days){
  for(const r of day.recalls??[]){
   if(r.ok===undefined||!r.at||!r.attempt)continue
   const progress=r.ok&&(!r.next?.exact||r.transferOK===true)
   for(const id of r.groupIds??[r.id]){
    const item=data.get(id)
    if(!item||r.at<item.first)continue
    item.history.push({at:r.tested??r.at,ok:r.ok,answer:r.response??'',attemptId:day.id,ms:0,daily:true,progress,transfer:r.transferOK,comparable:r.next?.exact})
   }
  }
 }
 for(const item of data.values()){
  let schedule={stage:0,next:dayStart(item.first,1)}
  item.history.sort((a,b)=>a.at-b.at)
  for(const event of item.history){
   if(event.at<item.first)continue
   if(event.daily&&event.ok&&event.comparable&&event.transfer===undefined)continue
   schedule=reviewStep(schedule,event.at,event.progress??event.ok)
  }
  item.incorrect=item.history.filter(e=>!e.ok).length
  item.latest=item.history.at(-1)!.at
  item.next=schedule.next
  item.stage=schedule.stage
  item.mastered=item.state.mastered!==undefined&&(item.state.changed??0)>=item.latest?item.state.mastered:item.stage>=intervals.length
 }
 return [...data.values()].sort((a,b)=>Number(a.mastered)-Number(b.mastered)||a.next-b.next)
}
export function reviewIds(p:Paper,s:Subject,ids:string[]){
 const selected=new Set(ids)
 return parts(p,s).flatMap(part=>part.groups.flatMap(g=>{
  if(isMulti(g)&&g.questions.some(q=>selected.has(q.id)))return g.questions.map(q=>q.id)
  return g.questions.filter(q=>selected.has(q.id)).map(q=>q.id)
 }))
}
export function studyTime(a:Attempt,now=Date.now()){
 if(a.audio&&!a.audio.begun&&(a.mode==='mock'||a.mode==='probe'))return 0
 if(!a.deadline&&a.periods)return total(a.periods.map(([start,end])=>end-start))+(!a.finished&&!a.paused?Math.max(0,now-a.lastTick):0)
 return Math.max(0,Math.min(a.finished||now,a.deadline||Infinity)-a.started)
}
export function averageSeconds(attempts:Attempt[],marks:Mark[]){
 const idSet=new Set(marks.map(m=>m.id))
 const times=attempts.flatMap(a=>Object.entries(a.times).filter(([id])=>idSet.has(id)).map(([,v])=>v))
 return Math.round(total(times)/Math.max(1,marks.length)/1000)
}
