import type {Budget,DayLog,Skill,TaskItem,Talk,Card,MiniHistory} from './types.ts'
import {steps} from './types.ts'
import type {Preferences,Route} from '../core/types.ts'
import {safeId} from '../core/audit.ts'
import {norm,wordCount,variants,intervals} from '../core/scoring.ts'
import {dateKey,dayStart,uid} from '../core/util.ts'
export const cycle=27
export const availableUnits=42
export const unitFor=(number:number)=>1+(number-1)%cycle
export const itemKey=(s:'R'|'L',i:number)=>s+String(i+1)
export const planItems=(a:Pick<DayLog,'budget'|'ordinal'>)=>a.budget===30?(Math.floor((a.ordinal-1)/cycle)%2?[0,2,4,5]:[0,1,3,5]):[0,1,2,3,4,5]
export function dayStatus(days:DayLog[],now=Date.now()){
 const ordered=[...days].sort((a,b)=>b.updated-a.updated)
 const finished=ordered.filter(d=>d.finished>0),dates=new Set(finished.map(d=>dateKey(d.finished)))
 const done=finished.find(d=>dateKey(d.finished)===dateKey(now))
 const open=ordered.find(d=>!d.finished)
 const latest=done??open
 const ordinal=latest?.ordinal??1+Math.max(0,...finished.map(a=>a.ordinal))
 const start=done?0:1
 let streak=0
 while(dates.has(dateKey(dayStart(now,-streak-start))))streak++
 return {done,open,latest,ordinal,unit:latest?.unit??unitFor(ordinal),streak,count:dates.size}
}
export function dailyRequired(prefs:Preferences,days:DayLog[],next:Route,now=Date.now()){
 if(prefs.dailyFirst===false||dayStatus(days,now).done)return false
 if(next.page==='speaking')return !next.id
 return next.page==='setup'&&['practice','intensive','dictation'].includes(next.mode??'')
}
export function newDay(ordinal:number,budget:Budget,now=Date.now()):DayLog{
 return {id:uid(),ordinal,unit:unitFor(ordinal),budget,started:now,updated:now,finished:0,times:{},revision:1,step:'L',complete:[],
  answers:{},marks:{},revised:{},listenAt:0,heard:false,dictation:'',evidence:'',writing:'',speaking:'',rehearsed:false,applied:[],checked:[],intention:''}
}
export function markMini(q:TaskItem,v:string){
 if(!norm(v))return false
 if(q.kind==='gap'&&q.limit&&!q.allowNumber&&wordCount(v)>q.limit)return false
 return q.answers.some(a=>variants(a).includes(norm(v)))
}
export function readyToContinue(a:DayLog,journal:boolean){
 switch(a.step){
  case 'L':return a.heard&&planItems(a).every(i=>a.answers[itemKey('L',i)]?.trim())&&(a.budget<60||a.dictation.trim().length>0)
  case 'R':return planItems(a).every(i=>a.answers[itemKey('R',i)]?.trim())&&(a.budget<60||a.evidence.trim().length>0)
  case 'W':return wordCount(a.writing)>=(a.budget===30?6:a.budget===45?10:15)
  case 'S':return (a.rehearsed||journal||a.speaking.trim().length>=5)&&a.checked.length>0
 }
}
export const lessonOrder=(a:Pick<DayLog,'listeningDeferred'>):readonly Skill[]=>a.listeningDeferred?['R','W','S','L']:steps
export function deferListening(a:DayLog):Partial<DayLog>{
 if(a.finished||a.step!=='L'||a.listeningDeferred||a.complete.length)return {}
 return {listeningDeferred:true,listeningStage:a.stage,stage:undefined,step:'R'}
}
export function advanceDay(a:DayLog,now=Date.now()):Partial<DayLog>{
 if(a.finished||a.complete.includes(a.step))return {}
 const complete=[...a.complete,a.step],step=lessonOrder(a)[complete.length]
 return {complete,step:step??a.step,stage:step==='L'?a.listeningStage:undefined,finished:step?0:now}
}
export function reviewCard(c:Card,remember:boolean,now=Date.now()):Card{
 const level=remember?Math.min(c.level+1,intervals.length):0
 return {...c,level,next:now+(remember?intervals[level-1]*86400000:10*60000),updated:now}
}
export function addTime<T extends DayLog|Talk>(state:T,from:number,to:number){
 if(state.finished||!from||to<=from)return state.times
 const times={...state.times}
 let start=from
 while(start<to){
  const k=dateKey(start),stop=Math.min(dayStart(start,1),to)
  times[k]=(times[k]??0)+stop-start
  start=stop
 }
 return times
}
export function miniTime(list:(DayLog|Talk)[],now=Date.now()){
 return list.reduce((sum,d)=>sum+(d.times[dateKey(now)]||0),0)
}
export const isSkill=(s:string):s is Skill=>(steps as readonly string[]).includes(s)
export function validateMini(h:MiniHistory){
 const texts=(obj:Record<string,unknown>)=>obj&&typeof obj==='object'&&Object.values(obj).every(x=>typeof x==='string')
 const stringArray=(a:string[])=>Array.isArray(a)&&a.every(s=>typeof s==='string')
 const valid=(n:number)=>Number.isFinite(n)&&n>=0
 const optionalText=(v:unknown)=>v===undefined||typeof v==='string'
 const optionalFlag=(v:unknown)=>v===undefined||typeof v==='boolean'
 const unit=(n:number)=>Number.isInteger(n)&&n>=1&&n<=availableUnits
 const ok=(v:unknown)=>{if(!v)throw Error('每日、口语或素材记录异常')}
 for(const list of [h.days,h.cards,h.talks,h.clips]){
  ok(Array.isArray(list)&&new Set(list.map(a=>a.id)).size===list.length&&list.every(a=>safeId(a.id)&&valid(a.updated)))
 }
 for(const a of [...h.days,...h.talks]){
  ok(unit(a.unit)&&a.times&&Object.values(a.times).every(valid)&&[a.started,a.finished,a.revision].every(valid)&&typeof a.rehearsed==='boolean')
 }
 for(const d of h.days){
  ok([30,45,60,75,90].includes(d.budget)&&isSkill(d.step)&&d.ordinal>0&&Number.isInteger(d.ordinal)&&unitFor(d.ordinal)===d.unit)
  const order=lessonOrder(d)
  ok([d.firstWriting,d.rewrite,d.firstSpeaking,d.firstOralQuote,d.followQuote,d.firstFollow].every(optionalText))
  ok(optionalFlag(d.followConfirmed)&&[d.firstWrittenAt,d.firstSpokenAt,d.firstFollowAt].every(t=>t===undefined||valid(t)))
  for(const s of ['W','S'] as const){
   const t=d.targets?.[s]
   if(t)ok(typeof t.goal==='string'&&t.goal.startsWith(s+'-')&&[t.hint,t.example,t.listenerFeedback].every(optionalText)&&optionalFlag(t.met)&&optionalFlag(t.firstHeard))
  }
  ok(optionalFlag(d.listeningDeferred)&&optionalText(d.listeningStage)&&optionalText(d.stage))
  ok(d.secondTry===undefined||texts(d.secondTry))
  if(d.recalls!==undefined){
   ok(Array.isArray(d.recalls)&&new Set(d.recalls.map(r=>r.id)).size===d.recalls.length)
   const itemIndex=(n?:number)=>n!==undefined&&Number.isInteger(n)&&n>=0&&n<6
   for(const r of d.recalls){
    ok(safeId(r.id)&&['L','R'].includes(r.skill)&&stringArray([r.reason,r.kind,r.goal]))
    ok([r.level,r.from,r.failures].every(valid)&&[r.at,r.tested].every(v=>v===undefined||valid(v)))
    ok([r.ok,r.transferOK,r.revealed,r.testedReveal].every(optionalFlag)&&[r.skip,r.response,r.transfer].every(optionalText))
    if(r.groupIds!==undefined)ok(stringArray(r.groupIds)&&r.groupIds.includes(r.id)&&r.groupIds.every(safeId)&&new Set(r.groupIds).size===r.groupIds.length)
    if(r.attempt!==undefined)ok(safeId(r.attempt))
    if(r.unit!==undefined)ok(unit(r.unit)&&itemIndex(r.index))
    if(r.next!==undefined)ok(unit(r.next.unit)&&itemIndex(r.next.index)&&optionalFlag(r.next.linked)&&typeof r.next.exact==='boolean')
   }
  }
  ok(Array.isArray(d.complete)&&d.complete.every((s,i)=>s===order[i])&&d.complete.length===(d.finished?4:order.indexOf(d.step)))
  ok(texts(d.answers)&&d.marks&&d.revised&&[...Object.values(d.marks),...Object.values(d.revised)].every(x=>typeof x==='boolean'))
  ok(stringArray([d.writing,d.speaking,d.evidence,d.dictation,d.intention])&&stringArray(d.checked)&&stringArray(d.applied)&&valid(d.listenAt)&&typeof d.heard==='boolean')
  if(d.next)ok(['setup','training','speaking','library'].includes(d.next.page)&&(!d.next.id||safeId(d.next.id)))
 }
 for(const c of h.cards)ok(unit(c.unit)&&[c.next,c.added,c.level].every(valid)&&c.level<=5&&stringArray([c.topic,c.phrase,c.meaning,c.example,c.own]))
 for(const t of h.talks)ok([t.answerNote,t.listenerFeedback,t.goal,t.topicId].every(optionalText)&&[t.followShown,t.followConfirmed,t.firstHeard,t.met].every(optionalFlag)&&[0,1,2,3].includes(t.part)&&valid(t.seconds)&&stringArray([t.topic,t.prompt,t.notes,t.feedback])&&stringArray(t.ratings))
 for(const c of h.clips)ok(/^audio\/(webm|mp4|ogg)(;.*)?$/.test(c.type)&&valid(c.duration)&&valid(c.bytes)&&/^[a-f0-9]{64}$/.test(c.hash)&&[...h.days,...h.talks].some(t=>t.id===c.id||t.id+'-again'===c.id||('step' in t&&t.id+'-follow'===c.id)))
}
