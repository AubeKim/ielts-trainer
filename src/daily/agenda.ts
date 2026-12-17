import strategies from './actions.json'
import type {Attempt,ReviewItem} from '../core/types.ts'
import {reflectionFor,type Reflection} from '../core/coaching.ts'
import type {DayLog,Talk,TaskItem,Probe,DailyUnit,Recall,Carry,InputSkill} from './types.ts'
import {dateKey,dayStart,effective,distinct,total,qPart} from '../core/util.ts'
import {itemKey,planItems} from './core.ts'
import {intervals,validNarratedMark,reviewStep,norm,tokens} from '../core/scoring.ts'
export const methods=strategies
export const method=(id:string)=>methods.find(a=>a.id===id)??methods[0]
export const skillTitle={R:'阅读',L:'听力',W:'写作',S:'口语'}
export type StudyInfo={history:Attempt[];reviews:ReviewItem[];reflections:Reflection[];days:DayLog[];talks:Talk[]}
export type InputProfile=Recall & {due:number;priority:number;late:number}
export const isMiniId=(id:string)=>/^MINI-(L|R)-\d+-\d+$/.test(id)
export function groupFor(kind:string){
 if(['tfng','ynng'].includes(kind))return kind
 if(['choice','multiple'].includes(kind))return 'choice'
 if(['matching','features','information','match','endings'].includes(kind))return 'match'
 if(['headings','map','diagram'].includes(kind))return kind
 return 'gap'
}
function selectGoal(s:InputSkill,kind:string,tag?:string,cause?:string){
 const keys=[cause,tag,kind,groupFor(kind)]
 if(s==='R'&&kind==='choice'&&!tag&&!cause)return 'R-logic'
 if(s==='R'&&cause==='logic'&&kind!=='tfng'&&kind!=='ynng')return 'R-logic'
 if(s==='L'&&kind==='map'&&(!cause||cause==='lost'))return 'L-direction'
 for(const key of keys)if(key){
  const found=methods.find(a=>a.skill===s&&a.tag.includes(key))
  if(found)return found.id
 }
 return s==='L'?kind==='match'?'L-pairs':kind==='gap'?'L-form':'L-trap':kind==='match'?'R-locate':kind==='gap'?'R-form':'R-logic'
}
export const material=(u:DailyUnit,s:InputSkill)=>s==='L'?u.listening:u.reading
export function unitItem(list:DailyUnit[],s:InputSkill,u?:number,i?:number){
 const unit=list.find(t=>t.n===u)
 return unit&&i!==undefined?material(unit,s).items[i]:undefined
}
export function miniGoal(s:InputSkill,item:TaskItem){
 if(item.goals?.length)return item.goals[0]
 if(s==='R'&&['tfng','ynng'].includes(item.kind)&&item.answers[0]!=='NOT GIVEN'&&/限定|范围|only|all |全部|始终|所有/.test(item.why))return 'R-scope'
 if(s==='L'&&/先说|改口|排除|后来|最后|初步|取消|改成/.test(item.why))return 'L-trap'
 return selectGoal(s,item.kind)
}
const miniId=(s:InputSkill,u:number,i:number)=>'MINI-'+s+'-'+u+'-'+i
const datesApart=(a:number,b:number)=>Math.round((dayStart(a)-dayStart(b))/86400000)
/**
 * Reconstruct due work from the immutable first attempt, separate same-day
 * feedback, and earlier delayed checks. No overdue multiplier beyond one week.
 */
export function dueProfiles(info:StudyInfo,list:DailyUnit[],now=Date.now()){
 const {reviews,days,history,reflections}=info
 const pool=new Map<string,InputProfile>(),known=new Set(reviews.map(r=>r.id))
 const before=dayStart(now)
 const pending=(r:Recall,due:number,priority:number)=>{
  if(due>now||r.from>=before||pool.has(r.id))return
  const late=Math.max(0,datesApart(now,due))
  pool.set(r.id,{...r,due,late,priority:priority+Math.min(late,7)*2+Math.min(r.failures,3)*7})
 }
 for(const t of reviews){
  const a=t.attempt,m=t.mark
  if(a.subject==='W'||a.silent||a.mode==='dictation'||a.narrated&&!validNarratedMark(m)||t.mastered||t.next>now)continue
  const ref=reflectionFor(a,m,reflections)
  const failures=t.history.filter(e=>!e.ok||e.comparable&&e.transfer===false).length
  const goal=selectGoal(a.subject,m.kind,m.skill,ref?.cause)
  const last=t.history.at(-1)
  const reason=last?.daily&&last.ok&&!last.progress?last.comparable?last.transfer===false?'原题已改对，换题仍错':'等待换题验证':'还缺同一目标的换题证据':ref?.blindOK===false?'当天盲改仍错':ref?.blindOK?'当天已改对，隔日验证':t.stage?'间隔复查':failures>1?'这道题再次失分':'上次未得分'
  pending({id:m.id,attempt:a.id,skill:a.subject,kind:m.kind,from:a.finished,reason,goal,failures,level:t.stage},t.next,ref?.blindOK===false?19:last?.transfer===false?23:a.flags.includes(m.id)?17:13)
 }
 const events=days.flatMap(d=>d.recalls??[]).filter(r=>!!r.at&&r.ok!==undefined).sort((a,b)=>a.at!-b.at!)
 const seen=new Set<string>()
 const add=(base:Recall,weight:number)=>{
  let schedule={stage:0,next:dayStart(base.from,1)},failures=base.failures
  let reason=base.reason
  for(const r of events.filter(t=>(t.id===base.id||t.groupIds?.includes(base.id))&&t.at!>base.from)){
   const pendingProbe=r.ok&&r.next?.exact&&r.transferOK===undefined
   if(pendingProbe){reason='还缺换题验证';continue}
   const ok=!!r.ok&&(!r.next?.exact||r.transferOK===true)
   schedule=reviewStep(schedule,r.tested??r.at!,ok)
   if(ok)reason=r.next?.exact?'间隔复查':'原题已改对，迁移仍待验证'
   else{
    failures++
    reason=r.ok?'原题已改对，换题仍错':'隔日再做仍错'
   }
  }
  if(schedule.stage<intervals.length)pending({...base,reason,failures,level:schedule.stage},schedule.next,weight)
 }
 for(const d of [...days].sort((a,b)=>b.updated-a.updated)){
  if(!d.finished||d.finished>=before)continue
  for(const [key,ok] of Object.entries(d.marks)){
   const s=key[0] as InputSkill,i=Number(key.slice(1))-1,id=miniId(s,d.unit,i)
   if(seen.has(id))continue
   seen.add(id)
   const q=unitItem(list,s,d.unit,i)
   if(ok||!q)continue
   add({id,skill:s,unit:d.unit,index:i,from:d.finished,kind:q.kind,reason:d.revised[key]?'微练习盲改成功，隔日验证':'微练习首答失分',goal:miniGoal(s,q),failures:1,level:0},d.revised[key]?13:17)
  }
 }
 // The new item also becomes a retrieval candidate when its first answer fails.
 for(const r of events){
  if(!r.next||r.next.linked||r.transferOK!==false||!r.tested)continue
  const {unit,index}=r.next,id=miniId(r.skill,unit,index),q=unitItem(list,r.skill,unit,index)
  if(q)add({id,unit,index,skill:r.skill,kind:q.kind,from:r.tested,reason:'上次换题失分',goal:miniGoal(r.skill,q),failures:1,level:0},15)
 }
 for(const a of history){
  if(a.subject==='W'||a.silent||a.mode==='dictation'||a.finished>=before)continue
  const mean=total(Object.values(a.times))/Math.max(1,a.ids.length)
  for(const m of a.marks){
   if(a.narrated&&!validNarratedMark(m))continue
   const marked=a.flags.includes(m.id),slow=(a.times[m.id]??0)>Math.max(40000,mean*1.9)
   if(!effective(m)||known.has(m.id)||seen.has(m.id)||(!marked&&!slow))continue
   seen.add(m.id)
   if(events.some(r=>r.id===m.id&&r.ok&&r.transferOK))continue
   add({id:m.id,skill:a.subject,attempt:a.id,kind:m.kind,from:a.finished,reason:marked?'答对但曾标记':'答对但耗时偏长',goal:selectGoal(a.subject,m.kind,m.skill),failures:0,level:0},marked?8:4)
  }
 }
 // A two-answer question has two marks but one independent retrieval.
 const byId=new Map(history.map(a=>[a.id,a]))
 const groups=new Map<string,InputProfile[]>()
 for(const t of pool.values()){
  const a=t.attempt&&byId.get(t.attempt)
  if(!a)continue
  const group=a.marks.find(m=>m.id===t.id)?.group
  if(!group)continue
  const rows=groups.get(group)??[]
  rows.push(t)
  groups.set(group,rows)
 }
 for(const rows of groups.values()){
  const [first,...rest]=rows.sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))
  first.groupIds=rows.map(t=>t.id)
  for(const row of rest)pool.delete(row.id)
 }
 const listDue=[...pool.values()]
 for(const t of listDue){
  // Boost recurrence across different items, not the number of copies of a question.
  t.priority+=Math.min(5,listDue.filter(k=>k.goal===t.goal&&k.id!==t.id).length)*2
 }
 return listDue.sort((a,b)=>b.priority-a.priority||a.due-b.due||a.id.localeCompare(b.id))
}
function newItem(s:InputSkill,profile:InputProfile,day:DayLog,list:DailyUnit[],days:DayLog[],taken:Set<string>,extra:boolean):Probe|undefined{
 const used=new Set(days.flatMap(d=>[d.unit,...(d.recalls??[]).filter(r=>r.skill===s&&r.next).map(t=>t.next!.unit)]))
 const target=groupFor(profile.kind)
 const candidates:{probe:Probe;score:number}[]=[]
 for(const unit of list){
  const linked=unit.n===day.unit&&!used.has(unit.n)
  if(!linked&&(unit.n<28||used.has(unit.n)||!extra))continue
  material(unit,s).items.forEach((q,i)=>{
   if(linked&&!planItems(day).includes(i)||taken.has(miniId(s,unit.n,i)))return
   if(q.kind!==target||profile.kind==='multiple')return
   const tag=miniGoal(s,q)
   const exact=q.goals?.includes(profile.goal)??tag===profile.goal
   if(!exact)return
   const score=Number(linked)*8+Number(tag===profile.goal)*4+Number(profile.kind===q.kind)
   candidates.push({probe:{unit:unit.n,index:i,linked,exact},score})
  })
 }
 return candidates.sort((a,b)=>b.score-a.score)[0]?.probe
}
export function planRecalls(day:DayLog,info:StudyInfo,list:DailyUnit[],now=Date.now()){
 const profiles=dueProfiles(info,list,now)
 const recalls:Recall[]=[],taken=new Set<string>()
 // One independent check per skill first. Keep time for learning new material.
 const limit=day.budget<45?2:day.budget<75?3:day.budget===75?4:6
 const ordered=distinct(profiles.map(t=>t.skill))
 const pick=(options:InputProfile[])=>{
  const candidate=options.find(t=>!recalls.some(r=>t.goal===r.goal))??options[0]
  if(!candidate)return
  const {priority,due,late,...task}=candidate
  const next=newItem(task.skill,candidate,day,list,info.days,taken,!recalls.some(r=>r.next&&!r.next.linked&&r.skill===task.skill)&&day.budget>=45)
  if(next)taken.add(miniId(task.skill,next.unit,next.index))
  recalls.push({...task,next})
 }
 for(const s of ordered)pick(profiles.filter(p=>p.skill===s))
 while(recalls.length<limit){
  const remaining=profiles.filter(t=>!recalls.some(r=>r.id===t.id))
  if(!remaining.length)break
  pick(remaining)
 }
 return recalls
}
// Text matching checks the provenance of an excerpt, never the quality of an answer.
const words=(s:string)=>tokens(norm(s)).filter(t=>/^[a-z0-9]/.test(t))
export function firstExcerpt(answer:string,note:string){
 const src=' '+words(answer).join(' ')+' ',quote=words(note)
 return quote.some((_,i)=>{
  if(i<2)return false
  const phrase=quote.slice(i-2,i+1).join(' ')
  return /[a-z]/.test(phrase)&&src.includes(' '+phrase+' ')
 })
}
export function soundEvidence(x:Pick<Talk,'firstHeard'|'listenerFeedback'>){
 return !!x.firstHeard||!!x.listenerFeedback?.trim()
}
export const spokenExcerpt=(note?:string)=>!!note&&words(note).filter(t=>/[a-z]/.test(t)).length>=3
export function writingChart(focus:string){return /Task 1|数据|图示|图表|地图|流程图/.test(focus)}
type Sample={at:number;key:string;goal:string;met:boolean;hint:string;source:'daily'|'exam'}
export function dailyEvidence(s:'W'|'S',day:DayLog){
 const t=day.targets?.[s]
 if(!t?.goal||typeof t.met!=='boolean'||!t.example?.trim())return false
 if(s==='W')return !!day.firstWriting?.trim()&&(!t.met||firstExcerpt(day.firstWriting,t.example))
 if(!day.rehearsed||day.firstSpeaking===undefined)return false
 if(t.goal==='S-extend')return !!day.followConfirmed&&!!day.firstFollowAt&&spokenExcerpt(day.firstFollow)
 if(t.goal==='S-sound'&&!soundEvidence(t))return false
 return !t.met||spokenExcerpt(day.firstOralQuote)
}
export function talkEvidence(t:Talk){
 if(!t.goal||typeof t.met!=='boolean'||!t.rehearsed)return false
 if(t.part&&!method(t.goal).tag.includes('S'+t.part))return false
 if(t.goal==='S-extend'&&(t.followConfirmed===false||!t.part&&!(t.followShown&&t.followConfirmed)))return false
 if(t.goal==='S-sound'&&!soundEvidence(t))return false
 return spokenExcerpt(t.answerNote)
}
/** Only the first encounter with a prompt can supply independent evidence.
 * Review timestamps, revision text and second recordings never substitute for it. */
export function outputSamples(s:'W'|'S',info:Pick<StudyInfo,'history'|'talks'|'days'>):Sample[]{
 const history:Sample[]=[]
 const used=new Set<string>()
 for(const day of [...info.days].sort((a,b)=>a.started-b.started)){
  const key='daily-'+day.unit,t=day.targets?.[s]
  if(used.has(key))continue
  if(s==='W'?day.firstWriting!==undefined:day.firstSpeaking!==undefined)used.add(key)
  if(!day.finished||!t||!dailyEvidence(s,day))continue
  const at=s==='W'?day.firstWrittenAt:t.goal==='S-extend'?day.firstFollowAt:day.firstSpokenAt
  history.push({at:at??day.finished,key,goal:t.goal,met:!!t.met,hint:t.example!,source:'daily'})
 }
 if(s==='W')for(const a of info.history.filter(a=>a.subject==='W')){
  for(const [id,x] of Object.entries(a.self)){
   if(!a.finished||typeof x.met!=='boolean'||!a.answers[id]?.trim()||!x.comment?.trim())continue
   if(x.met&&!firstExcerpt(a.answers[id],x.comment))continue
   if(a.exposed||info.history.some(b=>b.id!==a.id&&b.started<a.started&&b.ids.includes(id)))continue
   const lowest=x.scores.map((t,i)=>({n:Number(t),i})).filter(t=>t.n>0).sort((a,b)=>a.n-b.n)[0]
   const goal=x.goal??['W-'+(qPart(id)===1?'overview':'support'),'W-sequence','W-lexis','W-grammar'][lowest?.i??0]
   if(!method(goal).tag.includes('W'+qPart(id)))continue
   history.push({at:a.finished,key:id,goal,met:x.met,hint:x.comment,source:'exam'})
  }
 }
 if(s==='S')for(const t of [...info.talks].sort((a,b)=>a.started-b.started)){
  const key=t.topicId||norm(t.set?.prompt||t.prompt)
  if(!key||used.has(key))continue
  used.add(key)
  if(!t.finished||t.exposed||!talkEvidence(t))continue
  history.push({at:t.finished,key,goal:t.goal!,met:!!t.met,hint:[t.answerNote,t.feedback].filter(Boolean).join(' · '),source:'exam'})
 }
 return history.sort((a,b)=>a.at-b.at).filter((e,i,rows)=>rows.findIndex(t=>t.key===e.key)===i)
}
export function recommendedOutput(s:'W'|'S',info:StudyInfo,unit:number,list:DailyUnit[],now=Date.now()):Carry{
 const entry=list.find(a=>a.n===unit)
 const isChart=writingChart(entry?.output.focus??'')
 const suitable=methods.filter(a=>a.skill===s&&(s==='S'||a.tag.includes(isChart?'W1':'W2')))
 const events=outputSamples(s,info).filter(e=>e.at<dayStart(now)).reverse()
 const options:Carry[]=[]
 for(const goal of distinct(events.map(e=>e.goal))){
  if(!suitable.some(a=>a.id===goal))continue
  const samples=events.filter(e=>e.goal===goal)
  const observed=new Set<string>()
  let passed=0,failures=0
  for(const e of samples){
   const date=dateKey(e.at)
   if(observed.has(date))continue
   observed.add(date)
   if(e.met!==samples[0].met)break
   if(e.met)passed++
   else failures++
  }
  const problem=samples.find(e=>!e.met)
  if(passed<2)options.push({goal,from:samples[0].at,hint:problem?dateKey(problem.at)+' 未过 · '+problem.hint.slice(0,320):samples[0].hint.slice(0,360),passed,failures})
 }
 return options.sort((a,b)=>Math.min(2,b.failures)-Math.min(2,a.failures)||b.from-a.from)[0]??{goal:suitable.find(a=>!events.some(e=>e.goal===a.id))?.id??suitable[unit%suitable.length].id,from:0,passed:0,failures:0}
}
export function populate(day:DayLog,info:StudyInfo,list:DailyUnit[],now=Date.now()):DayLog{
 return {...day,lessonDate:dateKey(now),recalls:planRecalls(day,info,list,now),
  targets:{W:recommendedOutput('W',info,day.unit,list,now),S:recommendedOutput('S',info,day.unit,list,now)}}
}
export function progressChecks(days:DayLog[]){
 const rows=days.flatMap(d=>d.recalls??[]).filter(r=>!!r.at&&r.ok!==undefined)
 const trials=rows.filter(r=>!r.skip&&r.next?.exact&&r.tested&&r.transferOK!==undefined)
 const misses=trials.filter(r=>r.ok&&!r.transferOK)
 return {rows,trials,misses,correct:trials.filter(r=>r.ok&&r.transferOK),old:rows.filter(r=>r.ok)}
}

// A skipped blind rewrite can still have typed text. Keep it as a draft.
export function blindResult(d:DayLog,key:string){
 const submitted=Object.hasOwn(d.revised,key)
 return {
  second:submitted?d.secondTry?.[key]:undefined,
  skipped:!submitted&&d.marks[key]===false,
  draft:!submitted?d.secondTry?.[key]:undefined
 }
}
export function recallSummary(r:Recall){
 const original=r.ok===undefined?'原题未核对':r.ok?'原题正确':'原题仍错'
 const transfer=!r.next?'暂无同目标新题，迁移待证':r.transferOK===undefined?'换题待验证':
  (r.next.exact?'同目标':'同题型')+(r.transferOK?'新题正确':'新题仍错')
 return [method(r.goal).label,original,transfer,r.skip].filter(Boolean).join(' · ')
}
export function recallLines(r:Recall,units:DailyUnit[],history:Attempt[]){
 const a=history.find(t=>t.id===r.attempt),m=a?.marks.find(x=>x.id===r.id)
 function details(unit:number|undefined,index:number|undefined,answer:string|undefined,at:number|undefined){
  const u=units.find(t=>t.n===unit)
  const q=unitItem(units,r.skill,unit,index)
  const code=unit&&index!==undefined?'U'+String(unit).padStart(2,'0')+'-'+itemKey(r.skill,index):r.id
  const lines=[code+' · '+(at?dateKey(at):'待复查')+' · '+(at?'本人作答':'草稿')+'　'+(answer||'未答')]
  // Never surface a solution for a pending or skipped check.
  if(!at)return lines
  if(u&&q){
   const proof=u.listening.segments[q.proof]
   const evidence=r.skill==='R'?'段落 '+String.fromCharCode(65+q.proof)+'　'+u.reading.paragraphs[q.proof]:
    proof?'录音 '+proof.start.toFixed(1)+' 秒　'+proof.text:'时间点待核'
   const option=q.options?.find(t=>q.answers.includes(t.key))
   lines.push(q.prompt,'参考　'+q.answers.join(' / ')+(option?'　'+option.text:''),evidence,q.why)
  }else if(m){
   lines.push(m.prompt,'参考　'+m.expected.join(m.group?' + ':' / '))
  }
  return lines
 }
 const action=method(r.goal)
 return [r.reason+' · 来自 '+dateKey(r.from),
  ...details(r.unit,r.index,r.response,r.at),
  ...(r.next?details(r.next.unit,r.next.index,r.transfer,r.tested):[]),
  '下次　'+action.transfer]
}
