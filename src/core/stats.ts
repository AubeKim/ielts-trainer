import type {DayLog,Talk,InputSkill} from '../daily/types.ts'
import type {Reflection} from './coaching.ts'
import {month,credibleAttempt,freshMock} from '../daily/sprint.ts'
import {miniTime} from '../daily/core.ts'
import {progressChecks,outputSamples} from '../daily/agenda.ts'
import type {Attempt,DailyPlan,Mark,Preferences} from './types.ts'
import type {Subject} from '../bank.ts'
import {dateKey,dayStart,effective,clamp,total} from './util.ts'
import {estimate,scoreSummary,validNarratedMark} from './scoring.ts'
export {validNarratedMark}
export function currentBand(list:Attempt[],s:Subject){
 const last=list.filter(a=>a.subject===s&&freshMock(a,list)).sort((a,b)=>b.finished-a.finished)[0]
 return last?estimate(s,last.marks):null
}
export function activityOn(a:Attempt,ms:number,now=Date.now()){
 const from=Math.max(dayStart(ms),a.started),to=Math.min(dayStart(ms,1),a.finished||now,a.deadline||Infinity)
 if(a.periods)return total(a.periods.map(([start,end])=>Math.max(0,Math.min(end,to)-Math.max(start,from))))
 return Math.max(0,to-from)
}
export function activity(list:Attempt[],ms=Date.now(),now=Date.now()){
 const today=list.filter(a=>a.finished&&dateKey(a.finished)===dateKey(ms))
 const marks=today.flatMap(a=>a.marks)
 const time=total(list.map(a=>activityOn(a,ms,now)))
 const count=today.filter(a=>a.subject==='W').flatMap(a=>a.ids.filter(id=>a.answers[id]?.trim())).length
 return {time,...scoreSummary(marks),tasks:count,marks}
}
export function completion(list:Attempt[],ms=Date.now()):DailyPlan{
 const today=list.filter(a=>a.finished&&dateKey(a.finished)===dateKey(ms))
 const regular=today.filter(a=>a.marks.length===40&&credibleAttempt(a)&&!a.narrated&&a.mode!=='review')
 const goals=(s:Subject)=>regular.filter(a=>a.subject===s).length
 const tasks=(n:number)=>today.filter(a=>a.subject==='W'&&a.ids.some(id=>id.endsWith('TASK'+n)&&a.answers[id]?.trim())).length
 const minutes=(mode:string)=>Math.floor(total(list.filter(a=>a.mode===mode).map(a=>activityOn(a,ms,ms)))/60000)
 return {reading:goals('R'),listening:goals('L'),task1:tasks(1),task2:tasks(2),review:minutes('review'),dictation:minutes('dictation')}
}
export function planPercent(counts:DailyPlan,plan:DailyPlan){
 const keys=(Object.keys(plan) as (keyof DailyPlan)[]).filter(k=>plan[k]>0)
 return keys.length?Math.round(100*total(keys.map(k=>clamp(counts[k]/plan[k],0,1)))/keys.length):0
}
export function streak(list:Attempt[],now=Date.now()){
 const days=new Set<string>()
 for(const a of list){
  if(a.finished)days.add(dateKey(a.finished))
  for(const [from,to] of a.periods??[])if(to>from){days.add(dateKey(from));days.add(dateKey(to-1))}
 }
 const start=days.has(dateKey(now))?0:1
 let result=0
 while(days.has(dateKey(dayStart(now,-start-result))))result++
 return result
}
export function resolvedScores(list:Attempt[],s:Subject){
 const tests=list.filter(a=>a.subject===s&&freshMock(a,list)).sort((a,b)=>a.finished-b.finished)
 return tests.map(a=>({when:a.finished,title:a.paperTitle,band:estimate(s,a.marks)!,raw:a.marks.filter(effective).length}))
}
export function period(list:Attempt[],days:number,now=Date.now()){
 const lower=days?dayStart(now,1-days):0
 return list.filter(a=>(a.finished||a.started)>=lower)
}
export function calendar(list:Attempt[],days:number,now=Date.now()){
 const max=days||Math.max(1,Math.round((dayStart(now)-Math.min(dayStart(now),...list.map(a=>dayStart(a.started))))/86400000)+1)
 return Array.from({length:max},(_,i)=>{
  const t=dayStart(now,i-max+1)
  const {time,marks,count}=activity(list,t,now)
  return {date:dateKey(t),time,count,R:scoreSummary(marks.filter(m=>m.id.includes('-R-P'))),L:scoreSummary(marks.filter(m=>m.id.includes('-L-S')))}
 })
}

// Keep the date axis independent of the dates of score-bearing submissions.
// A crossed midnight may contain minutes without a new score, or vice versa.
export type StatsSpan='sprint'|'7'|'30'|'90'|'0'
type Records={history:Attempt[];active:Attempt[];days:DayLog[];talks:Talk[];reflections:Reflection[];prefs:Preferences}

function spanDates(info:Records,span:StatsSpan,now:number){
 if(span==='sprint'){
  const {from,entries}=month(info.prefs,now)
  return entries.map((_,i)=>dayStart(from,i))
 }
 let start=dayStart(now)
 if(span==='0'){
  for(const record of [...info.history,...info.active,...info.talks,...info.days]){
   if(record.started>0)start=Math.min(start,dayStart(record.started))
  }
 }else start=dayStart(now,1-Number(span))
 const dates:number[]=[]
 for(let d=start;d<=now;d=dayStart(d,1)) dates.push(d)
 return dates
}

export function measurableMarks(a:Attempt){
 if(!a.finished||a.mode==='dictation')return []
 const credible=credibleAttempt(a)
 return a.marks.filter(m=>(credible||!!m.answer.trim()||effective(m))&&(!a.narrated||validNarratedMark(m)))
}
function ratio(values:boolean[]){
 return {correct:values.filter(Boolean).length,count:values.length}
}
function mini(m:DayLog[],skill:InputSkill,retry=false){
 return m.flatMap(d=>Object.entries(retry?d.revised:d.marks)
  .filter(([key])=>key.startsWith(skill)&&(!retry||d.marks[key]===false)).map(([,ok])=>ok))
}

export function inputPractice(a:Attempt){
 return !a.silent&&!a.narrated&&a.mode!=='review'&&a.mode!=='dictation'
}
export function evidenceSummary(info:Records,span:StatsSpan,now=Date.now()){
 const {history,active,days,talks,reflections}=info
 const dates=spanDates(info,span,now),start=dates[0],end=dayStart(dates[dates.length-1],1)
 const inside=(at?:number)=>!!at&&at>=start&&at<end&&at<=now
 const list=history.filter(a=>inside(a.finished))
 const lessons=days.filter(d=>inside(d.finished))
 const speech=talks.filter(t=>inside(t.finished)&&t.rehearsed)
 const sourceById=new Map(history.map(a=>[a.id,a]))
 // The score window may begin after the very first encounter, including an
 // unfinished trial or a silent look at the same questions on another day.
 const earliest=new Map<string,number>()
 for(const a of [...history,...active])for(const id of a.ids){
  earliest.set(id,Math.min(earliest.get(id)??Infinity,a.started))
 }
 const submitted=list.map(a=>({a,marks:measurableMarks(a),
  repeat:a.mode==='review'||a.exposed||a.ids.some(id=>earliest.get(id)!<a.started)}))
 const regular=submitted.filter(({a})=>inputPractice(a))
 const marks=regular.flatMap(x=>x.marks)
 const scoredMS=total(regular.flatMap(({a,marks})=>marks.map(m=>a.times[m.id]??0)))
 const checks=progressChecks(days)
 const planned=submitted.filter(({a,marks})=>a.transfer&&!a.exposed&&a.mode==='practice'&&!a.silent&&marks.some(m=>m.answer.trim())&&credibleAttempt(a))
 const feedbackKeys=new Set<string>()
 const feedback=reflections.filter(r=>{
  const a=sourceById.get(r.attemptId)
  if(!a||a.silent||a.mode==='dictation'||!inside(r.seen??r.updated))return false
  const mark=a.marks.find(m=>m.id===r.questionId)
  if(!mark||r.blindOK===undefined||a.narrated&&!validNarratedMark(mark))return false
  const group=a.id+':'+(mark.group??mark.id)
  if(feedbackKeys.has(group))return false
  feedbackKeys.add(group)
  return true
 })
 function input(skill:InputSkill){
  // Detect earlier exposures against the full history before applying the filter.
  const tests=resolvedScores([...history,...active],skill).filter(t=>inside(t.when))
  const examBlind=feedback.filter(r=>sourceById.get(r.attemptId)?.subject===skill&&r.blindOK!==undefined)
  const old=checks.rows.filter(r=>r.skill===skill&&inside(r.at)&&r.ok!==undefined&&r.at!>=dayStart(r.from,1))
  const trials=checks.trials.filter(r=>r.skill===skill&&inside(r.tested)&&r.at!>=dayStart(r.from,1)&&!r.skip)
  const practice=submitted.filter(({a})=>a.subject===skill)
  const pool=(filter:(a:Attempt,repeat:boolean)=>boolean)=>scoreSummary(practice.filter(x=>filter(x.a,!!x.repeat)).flatMap(x=>x.marks))
  return {tests,drills:planned.filter(({a})=>a.subject===skill).length,
   unseen:pool((a,repeat)=>inputPractice(a)&&!repeat),
   repeat:pool((a,repeat)=>inputPractice(a)&&repeat),
   probe:pool((a,repeat)=>!!a.narrated&&a.mode==='probe'&&!repeat&&credibleAttempt(a)),
   original:pool(a=>a.source==='original'&&!a.silent&&a.mode!=='review'&&!a.narrated),
   textbook:pool(a=>a.source==='cambridge'&&!a.silent&&!a.narrated&&a.mode!=='review'),
   narrated:pool(a=>!!a.narrated),silent:pool(a=>!!a.silent),review:pool(a=>a.mode==='review'&&!a.silent&&!a.narrated),
   unavailable:practice.filter(x=>x.a.narrated).flatMap(x=>x.a.marks.filter(m=>!validNarratedMark(m))).length,
   mini:ratio(mini(lessons,skill)),blind:ratio([...mini(lessons,skill,true),...examBlind.map(r=>!!r.blindOK)]),
   retained:ratio(old.map(r=>!!r.ok)),transfer:ratio(trials.map(r=>!!r.transferOK)),
   mismatch:trials.filter(r=>r.ok&&!r.transferOK).length,
   pending:old.filter(r=>r.ok&&(!r.next?.exact||r.transferOK===undefined||!inside(r.tested))).length,
   breakdown:trials
  }
 }
 const sessions=[...history,...active],short=[...days,...talks]
 const series=dates.map(d=>{
  const date=dateKey(d)
  const time=total(sessions.map(a=>activityOn(a,d,now)))+miniTime(short,d)
  const daily=lessons.filter(l=>dateKey(l.finished)===date)
  const onDate=regular.filter(({a})=>dateKey(a.finished)===date)
  const bySkill=(s:InputSkill)=>{
   const marks=onDate.filter(({a})=>a.subject===s).flatMap(x=>x.marks)
   const {count,correct}=ratio([...marks.map(effective),...mini(daily,s)])
   return {count,correct,accuracy:count?correct/count:0}
  }
  const R=bySkill('R'),L=bySkill('L')
  return {date,time,R,L,count:R.count+L.count}
 })
 const time=total(series.map(d=>d.time))
 const correct=total(series.map(d=>d.L.correct+d.R.correct)),count=total(series.map(d=>d.count))
 const perItem=marks.length&&scoredMS?Math.round(scoredMS/marks.length/1000):null
 const archive=Object.entries(info.prefs.sprintReviews??{}).filter(([date])=>date>=dateKey(start)&&date<dateKey(end)&&date<=dateKey(now)).sort(([a],[b])=>b.localeCompare(a))
 const W=independentOutputs(outputSamples('W',info),inside)
 const S=independentOutputs(outputSamples('S',info),inside)
 return {start,end,inside,series,archive,list,lessons,speech,time,count,correct,marks,perItem,L:input('L'),R:input('R'),W,S}
}

// A second topic on the same day is useful practice but cannot demonstrate
// next-day transfer. The first observed date for each goal is the baseline.
type Sample={at:number;goal:string;met:boolean;hint:string;key:string;source:'daily'|'exam'}
export function independentOutputs(rows:Sample[],inside:(at:number)=>boolean){
 const samples=rows.filter(r=>inside(r.at)).sort((a,b)=>a.at-b.at)
 const groups=new Map<string,Map<string,Sample>>()
 for(const sample of samples){
  const dates=groups.get(sample.goal)??new Map<string,Sample>()
  dates.set(dateKey(sample.at),sample)
  groups.set(sample.goal,dates)
 }
 const transfer=[...groups.values()].flatMap(dates=>[...dates.values()].slice(1))
 return {samples,transfer:ratio(transfer.map(s=>s.met)),latest:samples.at(-1)}
}
