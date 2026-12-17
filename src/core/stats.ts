import {freshMock} from '../daily/sprint.ts'
import type {Attempt,DailyPlan,Mark} from './types.ts'
import type {Subject} from '../bank.ts'
import {dateKey,dayStart,effective,clamp,total} from './util.ts'
import {estimate,studyTime,scoreSummary} from './scoring.ts'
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
 const regular=today.filter(a=>a.marks.length===40&&!a.silent&&!a.narrated&&a.mode!=='review')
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
