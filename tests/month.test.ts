import {describe,expect,it} from 'vitest'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {defaults,type Attempt,type CatalogPaper,type TrackInfo,type Preferences} from '../src/core/types'
import {saneHistory} from '../src/core/history'
import {currentBand,evidenceSummary} from '../src/core/stats'
import {buildReviews} from '../src/core/scoring'
import {dateKey} from '../src/core/util'
import {StudyCtx,type StudyContext} from '../src/ui/common'
import {routeFor,SprintPanel} from '../src/daily/MonthView'
import {addTime,dayStatus,newDay} from '../src/daily/core'
import type {DailyUnit,DayLog,Talk} from '../src/daily/types'
import {ready} from '../src/daily/journal'
import {month,actionProgress,assessmentItems,choosePaper,distribution,freshMock,requiresFour,studyStreak,transferProgress} from '../src/daily/sprint'
import {planRecalls} from '../src/daily/agenda'
import {makeTalk} from '../src/daily/talking'
import {example,mockTracks} from './fixtures'
import {readFileSync} from 'node:fs'

const date=(n:number,h=12,m=0)=>new Date(2026,11,17+n,h,m).getTime()
const plan=month(defaults,date(1)).entries
const library=['ORIG-T1','C20-T1','C19-T1','C19-T3','C21-T1','C21-T3','C21-T4','C21-T2'].map(id=>({id,source:id==='ORIG-T1'?'original':'cambridge'} as CatalogPaper))
function recording(paperId:string,narrated=false):TrackInfo[]{
 return mockTracks.map(t=>({...t,bytes:1024,paperId,narrated,verified:!narrated,synthetic:narrated}))
}
function attempt(n:number,subject:Attempt['subject']='R',answers=40,paperId='C20-T1',minutes=1):Attempt{
 const a=example(subject,'mock',date(n))
 a.paperId=paperId
 a.planDate=dateKey(date(n))
 a.source=paperId==='ORIG-T1'?'original':'cambridge'
 a.finished=a.updated=date(n)+minutes*60000
 a.ids=a.ids.map(id=>id.replace('ORIG-T1',paperId))
 a.active=a.ids[0]
 if(a.audio)a.audio.begun=true
 a.answers=Object.fromEntries(a.ids.slice(0,answers).map(id=>[id,subject==='W'?'word '.repeat(125):'yes']))
 if(subject!=='W')a.marks=a.ids.map((id,i)=>({id,n:i+1,part:1,kind:'tfng',answer:a.answers[id]??'',expected:['yes'],auto:i<answers,page:1,keyPage:2,prompt:'Question'}))
 return a
}
function daily(n:number):DayLog{
 return {...newDay(n,75,date(n)),step:'S',lessonDate:dateKey(date(n)),finished:date(n,13),complete:['L','R','W','S']}
}
const track=(n:number,records:Attempt[]=[],audio:TrackInfo[]=[],talks:Talk[]=[])=>assessmentItems(plan[n-1],library,records,audio,talks)
const context=(changes:Partial<StudyContext>={})=>({prefs:defaults,library,route:{page:'home'},records:[],history:[],talks:[],media:[],reviews:[],days:[],reflections:[],cards:[],...changes} as StudyContext)
function panel(n:number,changes:Partial<StudyContext>={}){
 const value=context(changes)
 return renderToStaticMarkup(createElement(StudyCtx.Provider,{value},createElement(SprintPanel,{now:date(n)})))
}
describe('M01–M08 · sprint calendar and assessment evidence',()=>{
 it('M01 schedules exactly five assessments, four free days and a 31-day cycle',()=>{
  expect(month(defaults,date(0)).early).toBe(true)
  expect(plan.filter(t=>month(defaults,date(t.day)).assessment).map(t=>t.day)).toEqual([1,8,15,22,29])
  expect(plan.filter(t=>month(defaults,date(t.day)).rest).map(t=>t.day)).toEqual([7,14,21,28])
  expect(month(defaults,date(31)).finished).toBe(false)
  expect(month(defaults,date(32))).toMatchObject({finished:true,summary:'2027-01-18'})
  expect(requiresFour(defaults,[],{page:'setup',mode:'practice'},false,date(7))).toBe(false)
  expect(requiresFour(defaults,[],{page:'setup',mode:'practice'},false,date(8))).toBe(true)
  expect(requiresFour(defaults,[],{page:'setup',mode:'practice'},true,date(8))).toBe(false)
  expect(studyStreak([attempt(8)], [daily(6)],[],defaults,date(8))).toBe(2)
 })
 it('M01 keeps a D6 miss available after rest and assessment, with a daily cap',()=>{
  const units=JSON.parse(readFileSync('public/daily/modules.json','utf8')) as DailyUnit[]
  const info=context({days:[{...daily(6),marks:{R1:false}}]})
  const recalls=planRecalls(newDay(7,30,date(9)),info,units,date(9))
  expect(recalls.some(r=>r.id==='MINI-R-6-0')).toBe(true)
  expect(recalls.length).toBeLessThanOrEqual(2)
 })
 it.each([3,14])('M02 divides midnight at D%i and does not complete an unstarted checkpoint',n=>{
  const d={...daily(n),started:date(n,23,55),finished:date(n+1,0,5)}
  expect(addTime({...d,finished:0},d.started,d.finished)).toEqual({[dateKey(d.started)]:300000,[dateKey(d.finished)]:300000})
  expect(dayStatus([d],d.started).done).toBeUndefined()
  expect(dayStatus([d],d.finished).done).toBe(d)
  if(n===14){
   const info=context({days:[d],media:recording('C19-T3')})
   expect(ready(info,d.finished).passed).toBe(false)
   const markup=panel(15,info)
   expect(markup).toContain('开始听力复测')
   expect(markup).not.toContain('逐科复盘')
   expect(markup).toContain('回看今日四练')
   expect(markup).toContain('已完成 0 / 27')
  }
 })
 it('M03 routes by audio source, preserving the original and probe categories',()=>{
  expect(track(1).map(t=>t.paper)).toEqual(['ORIG-T1','C20-T1','C20-T1','C20-T1'])
  expect(track(1,[],recording('C20-T1'))[0].route).toMatchObject({id:'C20-T1',mode:'mock'})
  expect(track(8,[],recording('C19-T1',true))[0].route).toMatchObject({id:'C19-T1',mode:'probe',narrated:true})
  const orig=attempt(1,'L',40,'ORIG-T1')
  const probe={...attempt(8,'L',40,'C19-T1'),narrated:true,mode:'probe' as const}
  expect(freshMock(orig,[orig])).toBe(false)
  expect(freshMock(probe,[probe])).toBe(false)
  expect(currentBand([orig,probe],'L')).toBeNull()
  expect(track(8,[probe],recording('C19-T1'))[0].spoken).toBe(true)
 })
 it('M04 protects future checkpoints, sticks to the started paper, and marks exhausted options by skill',()=>{
  const rec=['C20-T1','C21-T1','C21-T3'].map(id=>attempt(0,'R',40,id))
  expect([0,1,2,3].map(i=>choosePaper(plan[0],library,rec.slice(0,i),[]))).toEqual(['C20-T1','C21-T1','C21-T3','C20-T1'])
  const started={...attempt(1,'R',5,'C21-T1'),finished:0}
  expect(track(1,[started])[2].paper).toBe('C21-T1')
  expect(track(1,[started])[1].route).toMatchObject({id:started.id,page:'exam'})
  expect(track(1,rec).map(t=>t.seen)).toEqual([false,true,false,false])
  expect(panel(1,{records:rec})).toContain('备用卷')
  expect(panel(1,{records:rec})).toContain('已见复练')
 })
 it.each([0,3])('M05 prevents repeat baseline on D8 with %i narration tracks and supports make-up',count=>{
  const orig=attempt(1,'L',40,'ORIG-T1'),audio=recording('C19-T1',true).slice(0,count)
  const items=track(8,[orig],audio)
  expect(items[0]).toMatchObject({seen:true,fallback:true,done:false,paper:'ORIG-T1',missing:[1,2,3,4].slice(count)})
  expect(items.slice(1).map(t=>t.paper)).toEqual(['C19-T1','C19-T1','C19-T1'])
  const markup=panel(8,{records:[orig],media:audio})
  expect(markup).toContain('流程复练')
  expect(markup).not.toContain('原创合成首测')
  expect(markup).toContain('开始阅读复测')
  expect(markup).toContain('补装录音')
  const repeat=attempt(8,'L',40,'ORIG-T1')
  expect(track(8,[orig,repeat],audio)[0]).toMatchObject({done:true,seen:true,fallback:true,measurement:false})
  expect(track(8,[orig,repeat],recording('C19-T1'))[0].makeup).toMatchObject({id:'C19-T1',mode:'mock'})
  const measured=attempt(8,'L',40,'C19-T1')
  expect(track(8,[orig,repeat,measured],recording('C19-T1'))[0]).toMatchObject({done:true,fallback:false,measurement:true,paper:'C19-T1'})
 })
 it.each(['timeout','user'] as const)('M06 preserves blank %s in history but excludes it from daily decisions',source=>{
  const a={...attempt(1,'R',0,'C20-T1',source==='timeout'?60:1),submittedBy:source}
  expect(a.marks).toHaveLength(40)
  expect(buildReviews([a],[])).toHaveLength(0)
  expect(currentBand([a],'R')).toBeNull()
  expect(distribution(context({history:[a]}),75,date(2)).focus).toBeUndefined()
  expect(track(1,[a])[1]).toMatchObject({aborted:true,done:false,route:{page:'setup',id:'C21-T1'}})
  expect(track(1,[a])[2].paper).toBe('C20-T1')
 })
 it('M07 skips abandoned blanks, preserves answered errors and real timed omissions',()=>{
  const a=attempt(1,'R',1)
  expect(freshMock(a,[a])).toBe(false)
  expect(buildReviews([a],[])).toHaveLength(0)
  expect(distribution(context({history:[a]}),75,date(2)).focus).toBeUndefined()
  a.marks[0].auto=false
  expect(buildReviews([a],[]).map(r=>r.id)).toEqual([a.ids[0]])
  for(const n of [8,32]){
   const timed=attempt(1,'R',n,'C20-T1',60)
   expect(freshMock(timed,[timed])).toBe(true)
   expect(buildReviews([timed],[])).toHaveLength(40-n)
  }
  expect(track(1,[attempt(1,'W',1)])[2].done).toBe(false)
  const short=attempt(1,'W',2)
  short.ids.forEach(id=>short.answers[id]='one')
  expect(track(1,[short])[2].done).toBe(false)
 })
 it('M08 separates D30 repair, D31 transfer activity and exact-goal success from the summary',()=>{
  const w=attempt(29,'W',2,'C21-T4')
  w.self[w.ids[0]]={scores:['','','',''],comment:'draft',changed:date(30),revised:'I compared the largest groups.'}
  const d=daily(31)
  d.recalls=[{id:'x',skill:'L',kind:'choice',from:date(30),reason:'',goal:'L-trap',failures:1,level:0,ok:true,at:date(31),tested:date(31),next:{unit:36,index:2,exact:false},transferOK:true}]
  expect(transferProgress(plan[30],[],[d]).done).toBe(false)
  const drill={...attempt(31,'R',40,'C18-T1'),mode:'practice' as const,transfer:true}
  expect(transferProgress(plan[30],[drill],[d])).toMatchObject({done:true,drills:1,exact:0,passed:0})
  expect(transferProgress(plan[29],[drill],[d]).done).toBe(false)
  expect(transferProgress(plan[30],[{...drill,exposed:true}],[d]).done).toBe(false)
  const gap={...attempt(31,'L',40,'C20-T2'),mode:'practice' as const,transfer:true,narrated:true}
  gap.marks=gap.marks.slice(20,23).map(m=>({...m,missing:true}))
  gap.ids=gap.marks.map(m=>m.id)
  expect(transferProgress(plan[30],[gap],[d]).done).toBe(false)
  d.recalls[0].next!.exact=true
  expect(transferProgress(plan[30],[],[d])).toMatchObject({done:true,exact:1,passed:1})
  d.recalls[0].transferOK=false
  expect(transferProgress(plan[30],[],[d])).toMatchObject({done:true,exact:1,passed:0})
  const task=plan[29].actions.find(a=>a.skill==='W')!
  const info=context({records:[w],history:[w]})
  expect(routeFor(info,plan[29],task)).toMatchObject({done:true,route:{id:w.id,page:'result'}})
  expect(routeFor(info,plan[30],plan[30].actions[1]).done).toBe(false)
  expect(panel(32)).toContain('本轮冲刺总结')
  expect(currentBand([w,drill],'L')).toBeNull()
 })

 it('M08 includes three fresh reading exams, keeping narration outside official listening',()=>{
  const exams=[attempt(1),attempt(8,'R',40,'C19-T1'),attempt(29,'R',40,'C21-T4')]
  const probe={...attempt(8,'L',40,'C19-T1'),narrated:true,mode:'probe' as const}
  const out=evidenceSummary({history:[...exams,probe],active:[],prefs:defaults,days:[],talks:[],reflections:[]},'sprint',date(32))
  expect(out.series).toHaveLength(31)
  expect(out.R.tests).toHaveLength(3)
  expect(out.L.tests).toHaveLength(0)
  expect(out.L.probe.count).toBe(40)
 })
 it('M08 records a debrief only for the chosen day, with all four notes',()=>{
  const entry=plan[30],review=entry.actions[1]
  const notes={L:'缺配套原声，下次补首听',R:'定位题号',W:'增加例证',S:'再练追问'}
  const prefs:Preferences={...defaults,sprintReviews:{[entry.date]:{at:date(31),notes}}}
  const record={version:2 as const,created:date(31),prefs,attempts:[],reviews:[]}
  expect(()=>saneHistory(record)).not.toThrow()
  expect(routeFor(context({prefs}),entry,review).done).toBe(true)
  expect(routeFor(context({prefs}),plan[28],plan[28].actions[4]).done).toBe(false)
  expect(()=>saneHistory({...record,prefs:defaults})).not.toThrow()
  notes.W='   '
  expect(()=>saneHistory(record)).toThrow('四科复盘记录无效')
 })
 it('M04 handles speaking-only exposure and retains a selected reserve across later make-up',()=>{
  const talk=makeTalk({first:['A'],prompt:'B',cues:['C'],last:['D']},0,1,'talk','C20-T1',undefined,date(0))
  expect(choosePaper(plan[0],library,[],[talk])).toBe('C21-T1')
  const exam=attempt(1,'R',0,'C21-T1')
  const replacement=attempt(1,'R',40,'C21-T3')
  replacement.started+=300000
  expect(choosePaper(plan[0],library,[replacement,exam],[talk])).toBe('C21-T1')
 })
 it('M07 does not silently count unfinished writing and silent listening toward a normal day',()=>{
  const day=plan[1],task=day.actions.find(t=>t.skill==='L'&&t.mode==='practice')!
  const a=attempt(2,'L',40,task.paper!)
  expect(actionProgress(day,task,[{...a,silent:true}],[])).toBe(false)
  expect(actionProgress(day,task,[{...a,finished:0}],[])).toBe(false)
  expect(actionProgress(day,task,[a],[])).toBe(true)
  const tiny=attempt(1,'W',2,'C20-T1',60)
  tiny.ids.forEach(id=>tiny.answers[id]='one')
  expect(track(1,[tiny])[2].done).toBe(false)
 })

 it('M03 ignores unavailable transcript evidence in the next allocation',()=>{
  const a={...attempt(8,'L',40,'C20-T2'),mode:'probe' as const,narrated:true}
  for(const mark of a.marks.slice(20,23)){mark.auto=false;mark.missing=true}
  a.flags=a.marks.slice(20,23).map(m=>m.id)
  expect(distribution(context({history:[a]}),75,date(9)).focus).toBeUndefined()
  a.marks[0].auto=false
  expect(distribution(context({history:[a]}),75,date(9)).focus?.skill).toBe('L')
 })
 it('M01 shifts only the chosen budget and does not reward crossing midnight twice',()=>{
  const a=attempt(6,'R',32)
  for(const budget of [30,45,60,75,90] as const){
   const {focus,minutes}=distribution(context({history:[a]}),budget,date(9))
   expect(focus?.skill).toBe('R')
   expect(Object.values(minutes).reduce((a,b)=>a+b)).toBe(budget)
  }
  const d=daily(31)
  d.recalls=[{id:'y',skill:'R',kind:'choice',from:date(31),reason:'',goal:'R-logic',failures:1,level:0,ok:true,at:date(31),tested:date(31),next:{unit:36,index:2,exact:true},transferOK:true}]
  expect(transferProgress(plan[30],[],[d]).done).toBe(false)
 })
})
