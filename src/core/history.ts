import type {MiniHistory} from '../daily/types.ts'
import {validateMini} from '../daily/core.ts'
import {causes,reflectionId,type Reflection} from './coaching.ts'
import {safeId} from './audit.ts'
import {defaultPlan,kinds,modes,type Attempt,type Preferences,type ReviewState} from './types.ts'
export type History={version:2;created:number;prefs:Preferences;reviews:ReviewState[];attempts:Attempt[];extension?:MiniHistory;reflections?:Reflection[]}
const unique=(values:string[])=>new Set(values).size===values.length
const natural=(x:number)=>Number.isFinite(x)&&x>=0
const isString=(x:unknown)=>typeof x==='string'
const isBool=(x:unknown)=>typeof x==='boolean'
const maybeBool=(x:unknown)=>x===undefined||isBool(x)
const mapValues=<T>(obj:Record<string,T>,check:(x:T)=>boolean)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.values(obj).every(check)
function ensure(ok:unknown,issue:string):asserts ok{
 if(!ok)throw Error('学习备份校验失败 · '+issue)
}
export function saneHistory(h:History){
 const p=h?.prefs
 if(h?.extension)validateMini(h.extension)
 if(h?.reflections){
  ensure(Array.isArray(h.reflections)&&unique(h.reflections.map(r=>r.id)),'反思记录重复')
  for(const r of h.reflections){
   ensure(r.id===reflectionId(r.attemptId,r.questionId)&&safeId(r.attemptId)&&safeId(r.questionId)&&natural(r.updated)&&(!r.cause||Object.hasOwn(causes,r.cause)),'反思标识无效')
   ensure([r.thought,r.blind,r.action,r.followUp].every(v=>v===undefined||isString(v))&&maybeBool(r.blindOK)&&maybeBool(r.resolved)&&(r.seen===undefined||natural(r.seen)),'反思内容无效')
  }
 }
 ensure(h?.version===2&&natural(h.created)&&Array.isArray(h.attempts)&&Array.isArray(h.reviews)&&p?.id==='prefs'&&p.plan,'版本或结构不正确')
 ensure((p.dailyMinutes===undefined||[30,45,60,75,90].includes(p.dailyMinutes))&&maybeBool(p.dailyFirst)&&(p.target===undefined||p.target>=4&&p.target<=9&&Number.isFinite(p.target)),'冲刺目标无效')
 ensure((p.sprintStart===undefined||/^\d{4}-\d{2}-\d{2}$/.test(p.sprintStart)&&Number.isFinite(Date.parse(p.sprintStart)))&&(p.restIndex===undefined||Number.isInteger(p.restIndex)&&p.restIndex>=1&&p.restIndex<=7),'冲刺日期无效')
 if(p.sprintReviews!==undefined){
  ensure(mapValues(p.sprintReviews,r=>r&&natural(r.at)&&mapValues(r.notes,v=>typeof v==='string'&&v.trim().length>0&&v.length<=1200)&&Object.keys(r.notes).sort().join('')==='LRSW'),'四科复盘记录无效')
  ensure(Object.keys(p.sprintReviews).every(k=>/^\d{4}-\d{2}-\d{2}$/.test(k)&&Number.isFinite(Date.parse(k))),'四科复盘日期无效')
 }
 ensure([16,18,20].includes(p.size)&&['light','dark','yellow','paper'].includes(p.contrast)&&natural(p.volume)&&p.volume<=1&&isBool(p.wake),'显示或声音设置无效')
 ensure(Object.keys(p.plan).length===Object.keys(defaultPlan).length&&Object.entries(p.plan).every(([k,n])=>Object.hasOwn(defaultPlan,k)&&Number.isInteger(n)&&n>=0&&n<=1440),'每日计划无效')
 ensure((p.name===undefined||isString(p.name))&&(p.preferred===undefined||safeId(p.preferred))&&(p.lastBackup===undefined||natural(p.lastBackup)),'偏好设置无效')
 ensure(unique(h.attempts.map(a=>a.id))&&unique(h.reviews.map(r=>r.id)),'练习或复习记录重复')
 for(const a of h.attempts){
  ensure(safeId(a.id)&&safeId(a.paperId)&&isString(a.paperTitle)&&isString(a.book)&&['L','R','W'].includes(a.subject)&&Object.hasOwn(modes,a.mode)&&['cambridge','original','custom'].includes(a.source),'无效的练习')
  ensure(Array.isArray(a.ids)&&a.ids.length&&unique(a.ids)&&a.ids.includes(a.active)&&a.ids.every(id=>safeId(id)&&id.startsWith(a.paperId+'-'+a.subject+'-')),'练习题号不一致')
  ensure([a.started,a.finished,a.deadline,a.updated,a.lastTick,a.revision,a.minutes].every(natural)&&Number.isInteger(a.revision)&&a.split>=25&&a.split<=75&&Number.isFinite(a.split),'时间或面板设置无效')
  ensure(!a.periods||Array.isArray(a.periods)&&a.periods.every(t=>Array.isArray(t)&&t.length===2&&t.every(natural)&&t[0]<=t[1]),'计时区间无效')
  ensure(Array.isArray(a.flags)&&a.flags.every(id=>a.ids.includes(id))&&mapValues(a.answers,isString)&&mapValues(a.times,natural)&&mapValues(a.positions,Number.isFinite)&&mapValues(a.dictation,isString),'答案或计时记录无效')
  ensure(Array.isArray(a.notes)&&a.notes.every(n=>[n.id,n.set,n.key,n.text,n.note].every(isString)&&Number.isInteger(n.part)&&natural(n.start)&&natural(n.end)&&n.end>n.start&&n.text.length===n.end-n.start&&maybeBool(n.attached)),'标注内容或位置无效')
  ensure(Array.isArray(a.marks)&&a.marks.every(m=>a.ids.includes(m.id)&&Object.hasOwn(kinds,m.kind)&&Array.isArray(m.expected)&&m.expected.length&&m.expected.every(isString)&&isString(m.prompt)&&isString(m.answer)&&isBool(m.auto)&&maybeBool(m.manual)&&[m.page,m.keyPage,m.n,m.part].every(natural))&&unique(a.marks.map(m=>m.id)),'作答结果异常')
  ensure(mapValues(a.self,x=>Array.isArray(x.scores)&&x.scores.length===4&&x.scores.every(isString)&&isString(x.comment))&&(!a.wordCounts||mapValues(a.wordCounts,natural))&&(!a.prompts||mapValues(a.prompts,isString)),'写作自评或题目无效')
  ensure([a.silent,a.full,a.paused].every(maybeBool)&&(!a.full||a.mode==='mock'&&safeId(a.series))&&(!a.silent||a.subject==='L'&&['practice','review'].includes(a.mode)),'练习模式无效')
  ensure(maybeBool(a.narrated)&&(!a.narrated||!a.silent&&a.subject==='L'&&['practice','dictation','probe','review'].includes(a.mode)),'朗读训练类型不符')
  ensure(maybeBool(a.exposed)&&(!a.planDate||/^\d{4}-\d{2}-\d{2}$/.test(a.planDate)),'测评日期异常')
  ensure(a.mode!=='probe'||a.narrated&&a.subject==='L','首听记录不符')
  if(a.scope)ensure([a.scope.limit,a.scope.ratio,a.scope.part].every(natural)&&isBool(a.scope.custom)&&(!a.scope.kind||Object.hasOwn(kinds,a.scope.kind)),'练习范围异常')
  const audio=a.audio
  ensure(!!audio===(a.subject==='L'&&!a.silent),'与听力录音不对应')
  if(audio){
   ensure(Array.isArray(audio.trackIds)&&audio.trackIds.length&&unique(audio.trackIds)&&audio.trackIds.every(t=>isString(t)&&t.startsWith(a.paperId+(a.narrated?'-N':'-A'))&&/-[NA][0-4]$/.test(t)),'录音编号异常')
   ensure([audio.total,audio.at,audio.review].every(natural)&&audio.total>0&&audio.at<=audio.total+.1&&audio.review<=120&&maybeBool(audio.begun)&&(audio.ended===undefined||natural(audio.ended)),'录音进度异常')
  }
 }
 ensure(h.reviews.every(r=>safeId(r.id)&&isString(r.note)&&maybeBool(r.mastered)&&(r.changed===undefined||natural(r.changed))&&(r.updated===undefined||natural(r.updated))),'错题记录无效')
}
