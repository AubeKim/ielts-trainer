import strategies from './actions.json'
import type {Attempt,ReviewItem} from '../core/types.ts'
import type {Reflection} from '../core/coaching.ts'
import type {DayLog,Talk,TaskItem,Probe,DailyUnit,Recall,Carry,InputSkill} from './types.ts'
import {dateKey,dayStart,effective,distinct,total,qPart} from '../core/util.ts'
import {itemKey,planItems} from './core.ts'
import {intervals} from '../core/scoring.ts'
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
  if(a.subject==='W'||t.mastered||t.next>now)continue
  const ref=reflections.find(r=>r.attemptId===a.id&&r.questionId===t.id)
  const failures=t.history.filter(e=>!e.ok||e.comparable&&e.transfer===false).length
  const goal=selectGoal(a.subject,m.kind,m.skill,ref?.cause)
  const last=t.history.at(-1)
  const reason=last?.daily&&last.ok&&!last.progress?last.comparable?last.transfer===false?'原题已改对，换题仍错':'等待换题验证':'还缺同一目标的换题证据':ref?.blindOK===false?'当天盲改仍错':ref?.blindOK?'当天已改对，隔日验证':t.stage?'间隔复查':failures>1?'这道题再次失分':'上次未得分'
  pending({id:m.id,attempt:a.id,skill:a.subject,kind:m.kind,from:a.finished,reason,goal,failures,level:t.stage},t.next,ref?.blindOK===false?19:last?.transfer===false?23:a.flags.includes(m.id)?17:13)
 }
 const events=days.flatMap(d=>d.recalls??[]).filter(r=>!!r.at).sort((a,b)=>a.at!-b.at!)
 const seen=new Set<string>()
 const add=(base:Recall,weight:number)=>{
  let last=base.from,stage=0,failures=base.failures,deferred=false
  let reason=base.reason
  for(const r of events.filter(t=>t.id===base.id&&t.at!>base.from)){
   deferred=!!r.ok&&!!r.next&&(!r.next.exact||r.transferOK===undefined)
   if(deferred){
    reason='还缺换题验证'
   }else if(r.ok&&(!r.next||r.next.exact&&r.transferOK)){
    if(dateKey(last)!==dateKey(r.at!))stage++
    reason='间隔复查'
   }else{
    failures++
    stage=0
    reason=r.ok?r.next?.exact?'原题已改对，换题仍错':'还缺同题型的换题证据':'隔日再做仍错'
   }
   last=r.tested??r.at!
  }
  if(stage<intervals.length)pending({...base,reason,failures,level:stage},dayStart(last,deferred?1:intervals[stage]),weight)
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
  if(a.subject==='W'||a.finished>=before)continue
  const mean=total(Object.values(a.times))/Math.max(1,a.ids.length)
  for(const m of a.marks){
   const marked=a.flags.includes(m.id),slow=(a.times[m.id]??0)>Math.max(40000,mean*1.9)
   if(!effective(m)||known.has(m.id)||seen.has(m.id)||(!marked&&!slow))continue
   seen.add(m.id)
   if(events.some(r=>r.id===m.id&&r.ok&&r.transferOK))continue
   add({id:m.id,skill:a.subject,attempt:a.id,kind:m.kind,from:a.finished,reason:marked?'答对但曾标记':'答对但耗时偏长',goal:selectGoal(a.subject,m.kind,m.skill),failures:0,level:0},marked?8:4)
  }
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
   if(q.kind!==target)return
   const tag=miniGoal(s,q)
   const exact=q.goals?.includes(profile.goal)??tag===profile.goal
   const score=Number(exact)*20+Number(linked)*8+Number(tag===profile.goal)*4+Number(profile.kind===q.kind)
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
export function recommendedOutput(s:'W'|'S',info:StudyInfo,unit:number,list:DailyUnit[],now=Date.now()):Carry{
 const history:{at:number;key:string;goal:string;met:boolean;hint?:string}[]=[]
 const entry=list.find(a=>a.n===unit)
 const isChart=/Task 1|数据|图示|图表|地图|流程图/.test(entry?.output.focus??'')
 const suitable=methods.filter(a=>a.skill===s&&(s==='S'||a.tag.includes(isChart?'W1':'W2')))
 for(const day of info.days){
  const t=day.targets?.[s]
  if(day.finished&&t&&t.met!==undefined&&t.example?.trim()&&(s==='W'?day.firstWriting?.trim():day.rehearsed&&day.checked.includes('spoken'))){
   history.push({at:day.finished,key:'daily-'+day.unit,goal:t.goal,met:t.met,hint:t.example})
  }
 }
 if(s==='W')for(const a of info.history.filter(a=>a.subject==='W')){
  for(const [id,x] of Object.entries(a.self)){
   if(x.met===undefined||!a.answers[id]?.trim()||!(x.comment?.trim()||x.revised?.trim()))continue
   if(a.exposed||info.history.some(b=>b.id!==a.id&&b.started<a.started&&b.ids.includes(id)))continue
   const lowest=x.scores.map((t,i)=>({n:Number(t),i})).filter(t=>t.n>0).sort((a,b)=>a.n-b.n)[0]
   const goal=x.goal??['W-'+(qPart(id)===1?'overview':'support'),'W-sequence','W-lexis','W-grammar'][lowest?.i??0]
   history.push({at:a.finished,key:id,goal,met:!!x.met,hint:x.comment||x.revised})
  }
 }
 if(s==='S')for(const talk of info.talks){
  if(!talk.finished||!talk.goal||talk.met===undefined||!talk.rehearsed||talk.exposed||!talk.feedback.trim())continue
  if(talk.part&&!method(talk.goal).tag.includes('S'+talk.part))continue
  history.push({at:talk.finished,key:talk.topicId??talk.prompt,goal:talk.goal,met:talk.met,hint:talk.feedback})
 }
 const events=history.filter(e=>e.at<dayStart(now)).sort((a,b)=>a.at-b.at).filter((e,i,rows)=>rows.findIndex(t=>t.key===e.key)===i).reverse()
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
   if(e.met){if(failures)break;passed++}
   else{failures++;if(passed)break}
  }
  if(passed<2)options.push({goal,from:samples[0].at,hint:samples[0].hint?.slice(0,360),passed,failures})
 }
 return options.sort((a,b)=>Math.min(2,b.failures)-Math.min(2,a.failures)||b.from-a.from)[0]??{goal:suitable.find(a=>!events.some(e=>e.goal===a.id))?.id??suitable[unit%suitable.length].id,from:0,passed:0,failures:0}
}
export function populate(day:DayLog,info:StudyInfo,list:DailyUnit[],now=Date.now()):DayLog{
 return {...day,lessonDate:dateKey(now),recalls:planRecalls(day,info,list,now),
  targets:{W:recommendedOutput('W',info,day.unit,list,now),S:recommendedOutput('S',info,day.unit,list,now)}}
}
export function progressChecks(days:DayLog[]){
 const rows=days.flatMap(d=>d.recalls??[]).filter(r=>!!r.at)
 const trials=rows.filter(r=>r.next?.exact&&r.transferOK!==undefined)
 const misses=trials.filter(r=>r.ok&&!r.transferOK)
 return {rows,trials,misses,correct:trials.filter(r=>r.ok&&r.transferOK),old:rows.filter(r=>r.ok)}
}
