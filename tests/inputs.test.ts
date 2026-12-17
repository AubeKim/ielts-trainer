import {describe,it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {advanceDay,deferListening,newDay,planItems,validateMini} from '../src/daily/core'
import type {DailyUnit,DayLog,Recall,Budget} from '../src/daily/types'
import {blindResult,dueProfiles,planRecalls,progressChecks,recallLines,type StudyInfo} from '../src/daily/agenda'
import {distribution,freshMock,month} from '../src/daily/sprint'
import {buildReviews,grade} from '../src/core/scoring'
import {dateKey,dayStart} from '../src/core/util'
import {defaults,type Attempt} from '../src/core/types'
import {example,paper} from './fixtures'

const get=(file:string)=>JSON.parse(readFileSync('scripts/daily/'+file+'.json','utf8'))
const goals=get('competencies')
const list:DailyUnit[]=Array.from({length:42},(_,i)=>{
 const k=String(i+1).padStart(2,'0')
 const section=(name:string,skill:string)=>{
  const raw=get(name+'/'+k)
  raw.items.forEach((v:{goals:string[]},j:number)=>v.goals=goals[k][skill][j])
  return raw
 }
 return {n:i+1,reading:section('reading','R'),listening:section('listening','L')} as DailyUnit
})
const time=(day:number,h=12)=>new Date(2026,11,day+17,h).getTime()
const info=(d:Partial<StudyInfo>={}):StudyInfo=>({days:[],talks:[],reviews:[],history:[],reflections:[],...d})
const log=(n:number,s:Partial<DayLog>={}):DayLog=>({...newDay(n,75,time(n)),step:'S',complete:['L','R','W','S'],finished:time(n),...s})
const tomorrow=(days:DayLog[],day=2,budget:Budget=75)=>planRecalls(newDay(day,budget,time(day)),info({days}),list,time(day))
const old=log(1,{marks:{R1:false},revised:{R1:true}})
const trial=(change:Partial<Recall>={}):Recall=>({...tomorrow([old])[0],ok:true,at:time(2),transferOK:true,tested:time(2),...change})
const pair=(changes:Partial<Recall>={})=>[old,log(2,{recalls:[trial(changes)]})]
function miss(subject:'R'|'L',number=1):Attempt{
 const a=example(subject,'mock',time(1,11))
 a.finished=time(1)
 a.ids.forEach(id=>a.answers[id]='test')
 a.marks=grade(paper,subject,a.ids,a.answers).map((mark,i)=>({...mark,auto:i>=number}))
 return a
}
describe('daily input coaching',()=>{
 it('I01 preserves skipped drafts without scoring them',()=>{
  const d=log(1,{marks:{L1:false},answers:{L1:'first'},secondTry:{L1:'draft'}})
  expect(blindResult(d,'L1')).toEqual({skipped:true,draft:'draft',second:undefined})
  d.revised.L1=false
  expect(blindResult(d,'L1')).toMatchObject({skipped:false,second:'draft'})
  expect(d.answers.L1).toBe('first')
 })
 it('I02 checks retention and a different matching passage twice',()=>{
  expect(tomorrow([old],1)).toHaveLength(0)
  expect(trial()).toMatchObject({id:'MINI-R-1-0',goal:'R-absence',next:{unit:28,index:1,exact:true}})
  expect(tomorrow(pair(),3)).toHaveLength(0)
  expect(tomorrow(pair(),5)[0]).toMatchObject({id:'MINI-R-1-0',goal:'R-absence',next:{unit:30,index:1,exact:true}})
 })
 it('I03 keeps a transfer miss separate and resets the old appointment',()=>{
  const days=pair({transferOK:false})
  expect(progressChecks(days).misses).toHaveLength(1)
  expect(progressChecks(days).correct).toHaveLength(0)
  const rows=tomorrow(days,3)
  expect(rows.find(t=>t.id==='MINI-R-1-0')).toMatchObject({failures:2,level:0})
  expect(rows.find(t=>t.id==='MINI-R-28-1')).toMatchObject({failures:1,level:0})
 })
 it('I04 does not count an interrupted second check as a failure or a success',()=>{
  const days=pair({transferOK:undefined,tested:undefined})
  expect(progressChecks(days).trials).toHaveLength(0)
  expect(progressChecks(days).old).toHaveLength(1)
  expect(tomorrow(days,3)[0]).toMatchObject({failures:1,level:0})
 })
 it.each([['R','blank','R-pace'],['L','sound','L-sound']] as const)('I05 keeps %s retention visits spaced when that goal has no matching probe',(s,cause,goal)=>{
  const a=miss(s)
  a.marks[0].kind=s==='R'?'summary':'note'
  const state=info({history:[a],reflections:[{attemptId:a.id,questionId:a.ids[0],cause,id:'reason',updated:a.finished}]})
  const checks:number[]=[]
  for(const entry of month(defaults,time(1)).entries){
   if(!entry.active||!entry.unit||['baseline','checkpoint'].includes(entry.type))continue
   const n=entry.day
   state.reviews=buildReviews([a],[],state.days)
   const tasks=planRecalls(newDay(entry.unit,75,time(n)),state,list,time(n))
   for(const r of tasks){
    expect(r.goal).toBe(goal)
    expect(r.next).toBeUndefined()
    checks.push(n)
   }
   state.days.push(log(entry.unit,{finished:time(n),recalls:tasks.map(t=>({...t,ok:true,at:time(n)}))}))
  }
  expect(checks).toEqual([2,5,12,26])
  expect(progressChecks(state.days).trials).toHaveLength(0)
 })
 it('I05 imported non-matching probes cannot count against transfer',()=>{
  const days=pair({next:{...trial().next!,exact:false},transferOK:false})
  expect(progressChecks(days).trials).toHaveLength(0)
  expect(tomorrow(days,3).some(r=>r.id==='MINI-R-1-0')).toBe(false)
  expect(tomorrow(days,5).find(r=>r.id==='MINI-R-1-0')).toMatchObject({failures:1,level:1})
 })
 it('I06 preserves an early practice event and the original due date, but advances rescue after a miss',()=>{
  const a=miss('R')
  const good=(n:number):Attempt=>({...a,id:'repeat-'+n,finished:time(n,16),marks:[{...a.marks[0],auto:true}]})
  const history=[a,good(1)]
  expect(buildReviews(history,[])[0].stage).toBe(0)
  history.push(good(2),good(3))
  const r=buildReviews(history,[])[0]
  expect(r.history).toHaveLength(4)
  expect(r).toMatchObject({stage:1,next:dayStart(time(5))})
  const again={...good(3),id:'miss-3',finished:time(3,17),marks:[a.marks[0]]}
  expect(buildReviews([...history,again],[])[0]).toMatchObject({stage:0,next:dayStart(time(4))})
 })
 it('I07 stays inside each budget and only assigns items learners can see',()=>{
  const days=[log(1,{marks:{L1:false,L2:false,L3:false,L4:false,L5:false,L6:false,R1:false,R2:false}})]
  for(const [budget,limit] of [[30,2],[45,3],[60,3],[75,4],[90,6]] as const){
   const tasks=tomorrow(days,2,budget)
   expect(tasks).toHaveLength(limit)
   for(const s of ['L','R']){
    const rows=tasks.filter(t=>t.skill===s)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.filter(t=>t.next&&!t.next.linked).length).toBeLessThanOrEqual(1)
   }
   expect(tasks.every(t=>!t.next?.linked||planItems(newDay(2,budget,time(2))).includes(t.next.index))).toBe(true)
   const {minutes}=distribution(info({days}),budget,time(2))
   expect(Object.values(minutes).reduce((a,b)=>a+b)).toBe(budget)
  }
 })
 it('I08 defers a missing track, preserves drafts and keeps backup order valid until listening is done',()=>{
  const d=newDay(1,75,time(1))
  d.answers={L1:'draft'}
  Object.assign(d,deferListening(d))
  for(const step of ['R','W','S','L']){
   expect(d.step).toBe(step)
   expect(d.finished).toBe(0)
   validateMini({days:[d],talks:[],clips:[],cards:[]})
   Object.assign(d,advanceDay(d,time(2)))
  }
  validateMini({days:[d],talks:[],clips:[],cards:[]})
  expect(d.answers.L1).toBe('draft')
  expect(d.finished).toBe(time(2))
  const deferred=pair({skip:'资料待恢复',at:undefined,ok:undefined,tested:undefined,transferOK:undefined})
  expect(progressChecks(deferred).trials).toHaveLength(0)
  expect(tomorrow(deferred,3)[0].failures).toBe(1)
 })
 it('I09 exports original and reserved probe evidence including individual dates, without revealing an unsubmitted answer',()=>{
  const answer=trial({response:'TRUE',transfer:'FALSE',tested:time(3)})
  const rows=recallLines(answer,list,[]).join(' ')
  const q=list[27].reading.items[1]
  for(const token of ['U01-R1','U28-R2','TRUE','FALSE',dateKey(time(2)),dateKey(time(3)),q.prompt,q.answers[0],q.why,list[27].reading.paragraphs[q.proof]])expect(rows).toContain(token)
  expect(recallLines({...answer,tested:undefined},list,[]).join(' ')).not.toContain(q.why)
 })
 it('I10 excludes text-only and dictation from actual listening priorities, even when marked or slow',()=>{
  const a=miss('L',8)
  for(const row of [{...a,mode:'practice' as const,silent:true},{...a,mode:'dictation' as const}]){
   row.flags=[a.ids[9]];row.times={[a.ids[10]]:140000}
   const state=info({history:[row],reviews:buildReviews([row],[])})
   expect(state.history).toHaveLength(1)
   expect(state.reviews).toHaveLength(0)
   expect(freshMock(row,[row])).toBe(false)
   expect(dueProfiles(state,list,time(2))).toHaveLength(0)
   expect(distribution(state,75,time(2)).focus).toBeUndefined()
  }
 })
 it('I10 excludes absent audio evidence in both historic and current narrated material',()=>{
  const a=miss('L',2)
  a.narrated=true
  a.marks[0].missing=true
  a.marks[1].id='C20-T2-L-S3-Q22'
  a.marks[2].id='C20-T2-L-S3-Q23'
  a.flags=[a.marks[2].id]
  expect(buildReviews([a],[])).toHaveLength(0)
  expect(dueProfiles(info({history:[a]}),list,time(2))).toHaveLength(0)
  a.narrated=false
  expect(buildReviews([a],[])).toHaveLength(2)
 })
 it('I08 rejects malformed imported recall results and invalid group entries',()=>{
  const d=log(2,{recalls:[trial()]})
  const restored={days:[d],talks:[],clips:[],cards:[]}
  validateMini(restored)
  d.recalls=[trial({next:{unit:28,index:7,exact:true}})]
  expect(()=>validateMini(restored)).toThrow()
  d.recalls=[trial({groupIds:['different']})]
  expect(()=>validateMini(restored)).toThrow()
 })
 it('replays a multi-answer decision once and retains both independent marks',()=>{
  const a=miss('R',2)
  for(const m of a.marks.slice(0,2)){m.kind='multiple';m.group=a.ids[0]}
  const state=info({history:[a],reviews:buildReviews([a],[])})
  const tasks=planRecalls(newDay(2,75,time(2)),state,list,time(2))
  expect(tasks).toHaveLength(1)
  expect(tasks[0].next).toBeUndefined()
  const day=log(2,{recalls:[{...tasks[0],ok:true,at:time(2),response:'A,B'}]})
  expect(buildReviews([a],[],[day]).map(r=>r.stage)).toEqual([1,1])
 })
})
