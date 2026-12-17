import plan from './month.json'
import type {Attempt,CatalogPaper,Preferences,Route,TrackInfo} from '../core/types.ts'
import type {DayLog,Skill,Talk} from './types.ts'
import {dateKey,dayStart,qPart,effective} from '../core/util.ts'
import {dayStatus,dailyRequired} from './core.ts'
import {reflectionFor} from '../core/coaching.ts'
import {wordCount,credibleAttempt,validNarratedMark} from '../core/scoring.ts'
export {credibleAttempt}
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
function missingParts(media:TrackInfo[],id:string,narrated=false){
 const tracks=media.filter(t=>t.paperId===id&&(narrated?t.narrated:t.verified&&!t.narrated))
 return tracks.some(t=>t.part===0)?[]:[1,2,3,4].filter(n=>!tracks.some(t=>t.part===n))
}
export function audioComplete(media:TrackInfo[],id:string,narrated=false){
 return !missingParts(media,id,narrated).length
}
function paperOptions(entry:DayPlan,library:CatalogPaper[]){
 return [entry.actions[0]?.paper||'C20-T1',...plan.reserve].filter(id=>library.some(p=>p.id===id))
}
export function choosePaper(entry:DayPlan,library:CatalogPaper[],records:Attempt[],talks:Talk[]){
 const options=paperOptions(entry,library)
 // A later review or a make-up for just one skill must not change the other three.
 const started=[...records,...talks].filter(r=>r.planDate===entry.date&&options.includes(r.paperId??'')).sort((a,b)=>a.started-b.started)[0]?.paperId
 if(started)return started
 const clear=(id:string)=>!records.some(r=>r.paperId===id)&&!talks.some(r=>r.paperId===id)
 return options.find(clear)??options[0]??library.find(t=>t.source==='original')?.id??library[0]?.id
}
export function credibleTalk(t:Talk){
 return !!t.finished&&t.rehearsed&&t.seconds>=(!t.part?480:t.part===2?60:90)
}
export function assessmentItems(entry:DayPlan|undefined,library:CatalogPaper[],records:Attempt[],media:TrackInfo[],talks:Talk[]){
 if(!entry||!isCheckpoint(entry))return []
 const assigned=choosePaper(entry,library,records,talks)
 if(!assigned)return []
 const options=paperOptions(entry,library)
 const hasOriginal=library.some(p=>p.id==='ORIG-T1')
 const used=(id:string)=>[...records,...talks].some(t=>t.paperId===id&&t.planDate!==entry.date)
 const exhausted=options.length>0&&options.every(used)
 return entry.actions.filter(a=>a.skill!=='X').map(action=>{
  const skill=action.skill as Skill
  const samples:(Talk|Attempt)[]=skill==='S'?talks.filter(r=>r.planDate===entry.date&&r.part===0):
    records.filter(a=>a.planDate===entry.date&&a.subject===skill&&(a.mode==='mock'||a.mode==='probe')&&a.ids.length===(a.subject==='W'?2:40))
  samples.sort((a,b)=>b.started-a.started)
  const credible=(s:Talk|Attempt)=>'answers' in s?credibleAttempt(s):credibleTalk(s)
  const best=samples.find(t=>t.paperId!=='ORIG-T1'&&credible(t))
  const past=samples.find(t=>!t.finished)??best??samples.find(credible)??samples[0]
  const present=!!past&&credible(past)
  const aborted=!!past?.finished&&!present
  const active=past&&!aborted?past:undefined
  const prior=(paper:string)=>skill==='S'?talks.some(t=>t.paperId===paper&&(!active||t.started<active.started)):
    records.some(a=>a.paperId===paper&&a.subject===skill&&(!active||a.started<active.started))
  const available=(id:string)=>audioComplete(media,id)||entry.day!==1&&audioComplete(media,id,true)
  // After an aborted paper offer a fresh subject while retaining all other assignments.
  const retry=aborted&&skill!=='S'&&prior(assigned)?options.find(id=>!prior(id)&&(skill!=='L'||available(id))):undefined
  const target=retry??assigned
  const fallbackNeeded=skill==='L'&&hasOriginal&&!available(target)
  const nextPaper=fallbackNeeded?'ORIG-T1':target
  const paper=active?.paperId??nextPaper
  const fallback=skill==='L'&&paper==='ORIG-T1'
  const spoken=skill==='L'&&(active?'narrated' in active&&!!active.narrated:!fallback&&!audioComplete(media,paper)&&entry.day!==1&&audioComplete(media,paper,true))
  const seen=!!active?.exposed||prior(paper)
  const listening=(id:string,narrated:boolean):Route=>({page:'setup',id,subject:'L',mode:narrated?'probe':'mock',narrated,planDate:entry.date})
  const next:Route=skill==='S'?{page:'speaking',paperId:paper,part:0,planDate:entry.date}:
    skill==='L'?listening(paper,spoken):{page:'setup',id:paper,mode:'mock',subject:skill,planDate:entry.date}
  const route:Route=!active?next:skill==='S'?{page:'speaking',id:active.id}:{page:active.finished?'result':'exam',id:active.id}
  const makeup=present&&fallback&&assigned!=='ORIG-T1'&&available(assigned)?listening(assigned,!audioComplete(media,assigned)):undefined
  const audioGap=skill==='L'&&assigned!=='ORIG-T1'&&!available(assigned)
  const missing=audioGap?missingParts(media,assigned,true):[]
  const nativeMissing=audioGap?missingParts(media,assigned):[]
  const measurement=present&&!!active&&'marks' in active&&freshMock(active,records)
  return {skill,action,aborted,paper,route,present,done:present,partial:!!active&&!active.finished,spoken,fallback,assigned,entry,
    seen,exhausted,missing,nativeMissing,makeup,measurement,retry}
 })
}
export function transferDrill(a:Attempt){
 return !!a.transfer&&!a.exposed&&a.mode==='practice'&&credibleAttempt(a)&&
  a.marks.some(m=>m.answer.trim()&&(!a.narrated||validNarratedMark(m)))
}
export function transferProgress(entry:DayPlan,history:Attempt[],days:DayLog[]){
 const drills=history.filter(a=>transferDrill(a)&&dateKey(a.finished)===entry.date)
 const checks=progressChecks(days).trials.filter(r=>r.tested&&r.at!>=dayStart(r.from,1)&&dateKey(r.tested)===entry.date)
 const passed=checks.filter(r=>r.ok&&r.transferOK).length
 return {done:!!(drills.length||checks.length),drills:drills.length,exact:checks.length,passed}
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
import {method,progressChecks,outputSamples} from './agenda.ts'
export function distribution(info:StudyPlan,budget:Budget,now=Date.now()){
 const {history,days,reviews,reflections}=info
 const recent=dayStart(now,-6)
 const evidence=steps.map(skill=>{
  const attempts=history.filter(a=>a.subject===skill&&a.finished>=recent&&a.finished<=now&&!a.silent&&a.mode!=='dictation'&&a.mode!=='review'&&Object.values(a.answers).some(v=>v.trim()))
  const accountable=days.filter(d=>d.finished>=recent&&d.finished<=now)
  const why:string[]=[]
  let priority=0
  if(skill==='L'||skill==='R'){
   const stopped=(a:Attempt)=>a.ids.length===40&&['mock','probe'].includes(a.mode)&&!credibleAttempt(a)
   const recentFlags=attempts.flatMap(a=>a.flags.filter(k=>(!stopped(a)||a.answers[k]?.trim())&&(!a.narrated||a.marks.some(m=>m.id===k&&validNarratedMark(m))))).length
   const exams=attempts.filter(a=>freshMock(a,history)).sort((a,b)=>b.finished-a.finished)
   const errors=attempts.flatMap(a=>{
    const excludeBlank=stopped(a)
    return a.marks.filter(m=>!effective(m)&&(!a.narrated||validNarratedMark(m))&&(!excludeBlank||m.answer.trim()||m.manual!==undefined)).map(m=>({a,m}))
   })
   const loss=exams[0]?40-exams[0].marks.filter(effective).length:0
   if(exams[0]&&loss>8){
    why.push('最近首次整卷 '+(40-loss)+'/40')
    priority+=Math.min(4,Math.ceil((loss-8)/4))
   }
   const due=reviews.filter(r=>!r.mastered&&r.next<=now&&r.attempt.subject===skill)
   const missed=accountable.flatMap(a=>Object.entries(a.marks).filter(([k,ok])=>k.startsWith(skill)&&!ok))
   const failed=progressChecks(accountable).misses.filter(r=>r.skill===skill)
   const recentBlinds=reflections.filter(r=>r.updated>=recent&&r.updated<=now&&r.blindOK===false)
   const stuck=new Set(errors.flatMap(({a,m})=>{
    const ref=reflectionFor(a,m,recentBlinds)
    return ref?[ref.id]:[]
   })).size
   if(failed.length){priority+=4;why.push(failed.length+' 道原题改对后换题仍错')}
   if(stuck){priority+=2;why.push(stuck+' 道盲改仍错')}
   if(due.length){priority+=Math.min(3,Math.ceil(due.length/5));why.push(due.length+' 道到期')}
   if(missed.length){priority+=Math.min(3,Math.ceil(missed.length/3));why.push('微练习失分 '+missed.length+' 次')}
   if(recentFlags>2||errors.length>0){priority+=1;if(!why.length)why.push('有未复查的首答或标记题')}
  }else{
   const samples=outputSamples(skill,info).filter(s=>s.at>=recent&&s.at<=now).reverse()
   const failed=samples.find((s,i)=>!s.met&&!samples.slice(0,i).some(newer=>newer.goal===s.goal))
   if(failed){
    const previous=samples.find(s=>s.goal===failed.goal&&dateKey(s.at)!==dateKey(failed.at))
    priority+=previous&&!previous.met?7:4
    why.push('上次自评未过 · '+method(failed.goal).label)
   }
   if(skill==='W'){
    const short=attempts.flatMap(a=>a.ids.filter(k=>wordCount(a.answers[k]??'')<(qPart(k)===1?150:250)))
    if(short.length){priority+=3;why.push(short.length+' 篇未达到建议词数')}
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
