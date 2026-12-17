import type {Paper} from '../bank.ts'
import type {Attempt,SectionSpec,Segment} from './types.ts'
import {allIds,blocksText,uid} from './util.ts'
import {grade,wordCount} from './scoring.ts'
export function createSession(paper:Paper,spec:SectionSpec,segments:Segment[]=[],review=120,now=Date.now(),series?:string):Attempt{
 const total=segments.at(-1)?.to??0
 const listening=spec.subject==='L',strict=listening&&(spec.mode==='mock'||spec.mode==='probe')
 if(!spec.ids.length)throw Error('请先选择练习内容')
 if(spec.silent&&(!listening||spec.full||!['practice','review'].includes(spec.mode)))throw Error('无音频自习仅限听力专项和错题复习')
 if(spec.mode==='probe'&&(!spec.narrated||!listening||spec.full))throw Error('首听测量需要精听朗读并单独进行')
 if(spec.narrated&&(spec.silent||!listening||spec.full||!['practice','dictation','probe','review'].includes(spec.mode)))throw Error('合成朗读可用于专项、听写、错题复习和单遍练习')
 if(listening&&!spec.silent&&segments.some(s=>/-N[1-4]$/.test(s.id)!==!!spec.narrated))throw Error('录音和训练类型不一致')
 if(listening&&!spec.silent&&!total)throw Error('当前选择缺少录音，请先导入对应音频')
 const ms=strict?(total+review)*1000:spec.minutes*60000
 return {...spec,id:uid(),paperTitle:paper.title,book:paper.book,source:paper.source,series:series??(spec.full?uid():undefined),
  started:now,deadline:strict?0:ms>0?now+ms:0,finished:0,updated:now,revision:1,active:spec.ids[0],
  answers:{},flags:[],notes:[],times:{},split:50,positions:{},periods:[],lastTick:now,marks:[],self:{},dictation:{},
  audio:listening&&!spec.silent?{at:0,total,review,trackIds:[...new Set(segments.map(s=>s.id))]}:undefined}
}
export function remaining(a:Attempt,now=Date.now()){
 if(a.finished)return 0
 if(a.deadline)return Math.max(0,a.deadline-now)
 if((a.mode==='mock'||a.mode==='probe')&&a.audio)return (a.audio.total+a.audio.review)*1000
 return Infinity
}
export function expired(a:Attempt,now=Date.now()){return !a.finished&&!!a.deadline&&now>=a.deadline}
export function tick(a:Attempt,change:Partial<Attempt>,now=Date.now()):Attempt{
 const t=Math.max(a.lastTick,Math.min(now,a.deadline||now))
 const duration=a.finished||a.paused||a.audio&&!a.audio.begun&&(a.mode==='mock'||a.mode==='probe')?0:t-a.lastTick
 const periods=a.periods?.slice()
 if(periods&&duration){
  const last=periods.at(-1)
  if(last&&last[1]===a.lastTick)periods[periods.length-1]=[last[0],t]
  else periods.push([a.lastTick,t])
 }
 const times=duration?{...a.times,[a.active]:(a.times[a.active]||0)+duration}:a.times
 return {...a,times,periods,lastTick:t,...change,revision:a.revision+1,updated:now}
}
export function beginPlayback(a:Attempt,now=Date.now()):Partial<Attempt>{
 if(!a.audio||a.audio.begun)return {}
 return {audio:{...a.audio,begun:true},...((a.mode==='mock'||a.mode==='probe')?{started:now,deadline:now+Math.round((a.audio.total+a.audio.review)*1000)}:{})}
}
export function finish(a:Attempt,paper:Paper,reason:Attempt['submittedBy']='user',now=Date.now()):Attempt{
 if(a.finished)return a
 const end=Math.min(now,a.deadline||now)
 const marks=a.mode==='dictation'?[]:grade(paper,a.subject,a.ids,a.answers)
 const answers={...a.answers},wordCounts:Record<string,number>={},prompts:Record<string,string>={}
 if(a.subject==='W')for(const task of paper.writing.filter(t=>a.ids.includes(t.id))){
  wordCounts[task.id]=wordCount(answers[task.id]??'')
  prompts[task.id]=blocksText(task.prompt)
 }
 return tick(a,{finished:end,marks,wordCounts,prompts,submittedBy:reason,answers},end)
}
export function following(a:Attempt,paper:Paper):Attempt|undefined{
 if(!a.full||a.subject==='W'||!a.finished)return
 const subject=a.subject==='L'?'R':'W'
 return createSession(paper,{paperId:paper.id,subject,minutes:60,mode:'mock',full:true,ids:allIds(paper,subject)},[],0,a.finished,a.series)
}
export function resultVisible(a:Attempt,all:Attempt[]){
 return !!a.finished&&(!a.full||all.some(b=>b.series===a.series&&b.subject==='W'&&!!b.finished))
}

// The initial listening deadline is a forecast while natural playback is
// underway. A measured foreground decoder delay must never consume the final
// check period. Time away from the test is charged against the saved deadline.
export function expectedPosition(a:Attempt,now=Date.now()){
 const media=a.audio
 if(!media||!media.begun||!a.deadline)return media?.at??0
 return Math.max(media.at,media.total+media.review-(a.deadline-now)/1000)
}
export function audioCheckpoint(a:Attempt,at:number,continuous:boolean,now=Date.now()):Partial<Attempt>{
 const media=a.audio!
 const patch:Partial<Attempt>={audio:{...media,at}}
 if(!continuous||a.paused||a.mode!=='mock'&&a.mode!=='probe'||!a.deadline||!media.begun||media.ended||expired(a,now))return patch
 const aligned=now+Math.round((media.total-at+media.review)*1000)
 if(aligned-a.deadline>=1500)patch.deadline=aligned
 return patch
}
export function checkingTime(a:Attempt,continuous:boolean,now=Date.now()):Partial<Attempt>{
 const media=a.audio!
 if(media.ended||expired(a,now))return {}
 const end=continuous&&!a.paused?now:Math.min(now,a.deadline-media.review*1000)
 return {deadline:end+media.review*1000,audio:{...media,at:media.total,ended:end}}
}
