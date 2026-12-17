import plan from './month.json'
import type {Attempt,CatalogPaper,Preferences,Route,TrackInfo} from '../core/types.ts'
import type {DayLog,Skill,Talk} from './types.ts'
import {dateKey,dayStart,distinct,qPart,effective} from '../core/util.ts'
import {dayStatus,dailyRequired} from './core.ts'
import {wordCount,studyTime} from '../core/scoring.ts'
export type Assignment={skill:string;paper:string|null;part:number|null;mode:string;minutes:number;label:string;goal:string}
export type DayPlan={date:string;day:number;active:number|null;type:string;phase:string;title:string;minutes:number;coreMin:number;unit:number|null;topic:string|null;actions:Assignment[];carry:string;exit:string}
export const protectedPapers=[...Object.values(plan.checks),...plan.reserve]
export const isCheckpoint=(entry?:DayPlan)=>entry?.type==='baseline'||entry?.type==='checkpoint'
export const localStart=(day:string)=>new Date(day+'T00:00:00').getTime()
const calendarValue=(ms:number)=>Date.parse(dateKey(ms)+'T00:00:00Z')
export function month(prefs:Preferences,now=Date.now()){
 const from=localStart(prefs.sprintStart??plan.start)
 const offset=Math.round((calendarValue(now)-calendarValue(from))/86400000)
 const entries:DayPlan[]=plan.days.map((d,i)=>({...d,date:dateKey(dayStart(from,i))}))
 const entry=entries[offset] as DayPlan|undefined
 return {from,entries,number:offset+1,entry,assessment:isCheckpoint(entry),rest:entry?.type==='rest',early:offset<0,finished:offset>=entries.length,summary:dateKey(dayStart(from,entries.length))}
}
export function audioComplete(media:TrackInfo[],id:string,narrated=false){
 const tracks=media.filter(t=>t.paperId===id&&(narrated?t.narrated:t.verified&&!t.narrated))
 return tracks.some(t=>t.part===0)||[1,2,3,4].every(n=>tracks.some(t=>t.part===n))
}
export function choosePaper(entry:DayPlan,library:CatalogPaper[],records:Attempt[],talks:Talk[]){
 const date=entry.date,normal=entry.actions[0]?.paper||'C20-T1'
 const options=[normal,...plan.reserve].filter(id=>library.some(p=>p.id===id))
 const started=records.find(r=>r.planDate===date&&options.includes(r.paperId))?.paperId??talks.find(t=>t.planDate===date&&options.includes(t.paperId??''))?.paperId
 if(started)return started
 const clear=(id:string)=>!records.some(r=>r.paperId===id)&&!talks.some(r=>r.paperId===id)
 return options.find(clear)??options[0]??library.find(t=>t.source==='original')?.id??library[0]?.id
}
// A submitted file is preserved regardless of size. Aborted attempts do not
// become proficiency samples. A person who runs out of time can still qualify.
export function credibleAttempt(a:Attempt){
 if(!a.finished||a.silent||a.mode==='dictation')return false
 const duration=a.subject==='L'?(a.audio?.total??1800)*1000:a.minutes*60000
 const timed=duration>0&&studyTime(a)>=duration*.8
 if(a.subject==='W'){
  const nums=a.ids.map(id=>wordCount(a.answers[id]??''))
  return nums.every((n,i)=>n>0&&(timed||n>=(qPart(a.ids[i])===1?60:100)))
 }
 const answered=a.ids.filter(k=>a.answers[k]?.trim()).length
 return answered>=a.ids.length*.75||timed&&answered>=Math.min(5,a.ids.length)
}
export function credibleTalk(t:Talk){
 return !!t.finished&&t.rehearsed&&t.seconds>=(!t.part?480:t.part===2?60:90)
}
export function assessmentItems(entry:DayPlan|undefined,library:CatalogPaper[],records:Attempt[],media:TrackInfo[],talks:Talk[]){
 if(!entry||!isCheckpoint(entry))return []
 const assigned=choosePaper(entry,library,records,talks)
 if(!assigned)return []
 return entry.actions.filter(a=>a.skill!=='X').map(action=>{
  const skill=action.skill as Skill
  const alt=skill==='L'&&!audioComplete(media,assigned)
  const spoken=alt&&entry.day!==1&&audioComplete(media,assigned,true)
  const paper=alt&&!spoken&&library.some(p=>p.id==='ORIG-T1')?'ORIG-T1':assigned
  const past=skill==='S'?talks.find(r=>r.planDate===entry.date&&r.part===0):
    records.find(a=>a.planDate===entry.date&&a.subject===skill&&(a.mode==='mock'||a.mode==='probe')&&a.ids.length===(a.subject==='W'?2:40))
  const next:Route=skill==='S'?{page:'speaking',paperId:paper,part:0,planDate:entry.date}:{page:'setup',id:paper,mode:spoken?'probe':'mock',subject:skill,narrated:spoken,planDate:entry.date}
  const present=!!past&&('answers' in past?credibleAttempt(past):credibleTalk(past))
  const done=present
  const route:Route=!past||past.finished&&!present?next:skill==='S'?{page:'speaking',id:past.id}:{page:past.finished?'result':'exam',id:past.id}
  return {skill,action,aborted:!!past?.finished&&!present,paper:past?.paperId??paper,route,present,done,partial:!!past&&!past.finished,spoken:spoken||!!past&&'narrated'in past&&past.narrated,fallback:alt,assigned,entry}
 })
}
export function requiresFour(prefs:Preferences,days:DayLog[],into:Route,passed:boolean,now=Date.now()){
 const info=month(prefs,now)
 if(info.rest||info.early||info.finished||passed||into.planDate&&info.assessment&&into.planDate===info.entry?.date)return false
 return prefs.dailyFirst!==false&&(into.mode==='probe'||into.mode==='practice'&&into.silent)&&!dayStatus(days,now).done||dailyRequired(prefs,days,into,now)
}
export function actionProgress(entry:DayPlan,task:Assignment,history:Attempt[],talks:Talk[]){
 if(task.mode==='speak')return talks.some(t=>credibleTalk(t)&&dateKey(t.finished)===entry.date&&(!task.part||task.part===t.part))
 if(task.skill==='X'||task.mode==='repair')return false
 return history.some(a=>{
  if(!a.finished||dateKey(a.finished)!==entry.date||a.paperId!==task.paper||task.skill!==a.subject||a.silent||a.mode==='dictation'||a.mode==='review')return false
  const ids=a.ids.filter(id=>!task.part||qPart(id)===task.part)
  if(a.subject==='W')return !!ids.length&&credibleAttempt(a)
  return ids.length>=(task.part?a.subject==='L'?10:12:40)&&(!a.scope||!a.scope.kind&&!a.scope.limit)&&credibleAttempt(a)
 })
}
export function freshMock(a:Attempt,list:Attempt[]){
 return credibleAttempt(a)&&a.source==='cambridge'&&a.marks.length===40&&a.mode==='mock'&&!a.silent&&!a.narrated&&!a.exposed&&!list.some(b=>b.id!==a.id&&b.paperId===a.paperId&&b.subject===a.subject&&b.started<a.started)
}
export function studyStreak(records:Attempt[],days:DayLog[],talks:Talk[],prefs:Preferences,now=Date.now()){
 const seen=new Set<string>()
 for(const item of records){
  if(item.finished)seen.add(dateKey(item.finished))
  for(const [a,b] of item.periods??[])if(b>a){seen.add(dateKey(a));seen.add(dateKey(b-1))}
 }
 for(const d of [...days,...talks]){
  if(d.finished)seen.add(dateKey(d.finished))
  for(const [date,value] of Object.entries(d.times))if(value>0)seen.add(date)
 }
 const rest=new Set(month(prefs,now).entries.filter(t=>t.type==='rest').map(d=>d.date))
 let sum=0
 for(let i=0;i<seen.size+rest.size+2;i++){
  const k=dateKey(dayStart(now,-i))
  if(seen.has(k))sum++
  else if(i&&!rest.has(k))break
 }
 return sum
}
export type StudyPlan={history:Attempt[];talks:Talk[];days:DayLog[];reviews:import('../core/types').ReviewItem[];reflections:import('../core/coaching').Reflection[]}
import {schedule,steps,type Budget} from './types.ts'
import {skillTitle,method} from './agenda.ts'
export function distribution(info:StudyPlan,budget:Budget,now=Date.now()){
 const {history,days,talks,reviews,reflections}=info
 const recent=dayStart(now,-7)
 const evidence=steps.map(skill=>{
  const attempts=history.filter(a=>a.subject===skill&&a.finished>=recent&&!a.silent&&a.mode!=='dictation'&&a.mode!=='review'&&Object.values(a.answers).some(v=>v.trim()))
  const accountable=days.filter(d=>d.finished>=recent)
  const why:string[]=[]
  let priority=0
  if(skill==='L'||skill==='R'){
   const recentFlags=attempts.flatMap(a=>a.flags).length
   const exams=attempts.filter(a=>a.ids.length===40&&['mock','probe'].includes(a.mode)&&credibleAttempt(a)&&!a.exposed)
   const errors=attempts.flatMap(a=>a.marks.filter(m=>!effective(m)))
   const loss=exams[0]?40-exams[0].marks.filter(effective).length:0
   if(exams[0]&&loss>8){
    why.push((exams[0].narrated||exams[0].source==='original'?'合成材料':'最近首次整卷')+' '+(40-loss)+'/40')
    priority+=Math.min(4,Math.ceil((loss-8)/4))
   }
   const due=reviews.filter(r=>!r.mastered&&r.next<=now&&r.attempt.subject===skill)
   const missed=accountable.flatMap(a=>Object.entries(a.marks).filter(([k,ok])=>k.startsWith(skill)&&!ok))
   const failed=accountable.flatMap(d=>d.recalls??[]).filter(r=>r.skill===skill&&r.ok&&r.next?.exact&&r.transferOK===false)
   const stuck=reflections.filter(r=>r.updated>=recent&&r.blindOK===false&&errors.some(m=>m.id===r.questionId)).length
   if(failed.length){priority+=4;why.push(failed.length+' 道原题改对后换题仍错')}
   if(stuck){priority+=2;why.push(stuck+' 道盲改仍错')}
   if(due.length){priority+=Math.min(3,Math.ceil(due.length/5));why.push(due.length+' 道到期')}
   if(missed.length){priority+=Math.min(3,Math.ceil(missed.length/3));why.push('微练习失分 '+missed.length+' 次')}
   if(recentFlags>2||errors.length>0){priority+=1;if(!why.length)why.push('有未复查的首答或标记题')}
  }else{
   const carry=accountable.find(d=>d.targets?.[skill])?.targets?.[skill]
   if(carry&&carry.met===false){priority+=carry.failures>=1?7:4;why.push('上次自评未过 · '+method(carry.goal).label)}
   if(skill==='W'){
    const short=attempts.flatMap(a=>a.ids.filter(k=>wordCount(a.answers[k]??'')<(qPart(k)===1?150:250)))
    if(short.length){priority+=3;why.push(short.length+' 篇未达到建议词数')}
    const flagged=attempts.flatMap(a=>Object.values(a.self)).find(v=>v.goal&&v.met===false)
    if(flagged?.goal){priority+=3;why.push(method(flagged.goal).label)}
   }else{
    const t=talks.find(t=>t.finished>=recent&&t.goal)
    if(t?.goal&&t.met===false){priority+=4;why.push(method(t.goal).label)}
   }
  }
  return {skill,priority,why}
 }).sort((a,b)=>b.priority-a.priority)
 const minutes={...schedule[budget]}
 const focus=evidence[0].priority>0?evidence[0]:undefined
 // Redistribute a small part of the existing budget. Do not drop a subject or add debt.
 if(focus&&evidence.at(-1)!.priority<focus.priority&&budget>=45){
  const shift=budget>=75?3:2
  for(const t of evidence.slice(2)){
   if(t.priority>=focus.priority)continue
   const diff=Math.min(shift,minutes[t.skill]-7)
   minutes[t.skill]-=diff;minutes[focus.skill]+=diff
  }
 }
 return {focus,minutes,evidence}
}
