import {describe,expect,it} from 'vitest'
import type {Attempt} from '../src/core/types'
import {defaults} from '../src/core/types'
import {dateKey,dayStart} from '../src/core/util'
import {evidenceSummary,measurableMarks} from '../src/core/stats'
import {finish} from '../src/core/session'
import {grade} from '../src/core/scoring'
import {newDay} from '../src/daily/core'
import type {Recall,Talk} from '../src/daily/types'
import {example,paper,privatePapers} from './fixtures'

const start=new Date(2026,11,18,0).getTime()
const day=(n:number)=>dayStart(start,n-1)+3600000
const report=(opts:Partial<Parameters<typeof evidenceSummary>[0]>={},span:Parameters<typeof evidenceSummary>[1]='sprint',now=day(32)+120000)=>
 evidenceSummary({prefs:defaults,history:[],active:[],talks:[],days:[],reflections:[],...opts},span,now)

function exam(n:number,s:'L'|'R',id:string,filled=40){
 const a=example(s,'mock',day(n))
 a.answers=Object.fromEntries(a.ids.slice(0,filled).map(k=>[k,'answer']))
 const b=finish(a,paper,'user',a.started+10000)
 b.marks.forEach((m,i)=>{m.auto=i<Math.min(30,filled)})
 return {...b,source:'cambridge',paperId:id} as Attempt
}
function talk(n:number,key:string):Talk{
 const at=day(n)
 return {id:key+n,updated:at,unit:n,part:2,started:at-90000,finished:at,revision:1,topic:key,prompt:key,notes:'',topicId:key,seconds:90,ratings:[],feedback:'',rehearsed:true,goal:'S-flow',met:true,answerNote:'We arrived before sunset',times:{[dateKey(at)]:90000}}
}
describe('M08 · evidence for the selected sprint',()=>{
 it('starts on December 18, includes January 17, and excludes January 18 and other months',()=>{
  const history=[exam(0,'R','old'),exam(1,'R','first'),exam(15,'R','mid'),exam(29,'R','last'),exam(32,'R','next')]
  const notes={at:day(31),notes:{R:'proof',L:'flow',W:'cause',S:'quote'}}
  const prefs={...defaults,sprintReviews:{'2027-01-17':notes,'2027-01-18':{...notes,at:day(32)}}}
  const out=report({history,prefs})
  expect(out.series).toHaveLength(31)
  expect(out.series[0].date).toBe('2026-12-18')
  expect(out.series.at(-1)?.date).toBe('2027-01-17')
  expect(out.archive.map(([date])=>date)).toEqual(['2027-01-17'])
  expect(out.list.map(a=>a.paperId)).toEqual(['first','mid','last'])
  expect(out.R.tests).toHaveLength(3)
  expect(out.R.tests[0]).toMatchObject({raw:30,band:'7.0'})
  expect(out.L.tests).toEqual([])
  expect(out.W.latest).toBeUndefined()
  expect(out.S.latest).toBeUndefined()
  expect(report({history},'30').list.map(a=>a.paperId)).toEqual(['mid','last','next'])
 })
 it('counts earlier exposure even if it lies outside the selected period',()=>{
  const earlier=exam(0,'L','seen')
  const history=[{...earlier,silent:true,mode:'practice' as const},exam(3,'L','seen')]
  expect(report({history}).L.tests).toEqual([])
  expect(report({history},'7',day(8)).L.tests).toEqual([])
  expect(report({history}).L.silent.count).toBe(0)
  expect(report({history}).L.repeat.count).toBe(40)
  expect(report({history}).L.unseen.count).toBe(0)
 })
 it('uses day buckets for time but submission dates for scores and spoken work',()=>{
  const after=dayStart(start,31)
  const crossing=finish(example('R','practice',after-120000),paper,'user',after+120000)
  const d={...newDay(1,75,day(1)),finished:day(1)+60000,times:{'2026-12-18':60000},marks:{L1:true,R1:false},revised:{R1:true}}
  const out=report({days:[d],talks:[talk(31,'demo')],history:[crossing]})
  expect(out.time).toBe(270000)
  expect(out.series.at(-1)?.time).toBe(210000)
  expect(out.list).toHaveLength(0)
  expect(out.count).toBe(2)
  expect(out.correct).toBe(1)
  expect(out.R.mini).toEqual({correct:0,count:1})
  expect(out.R.blind).toEqual({correct:1,count:1})
  expect(out.speech).toHaveLength(1)
  expect(report({talks:[talk(1,'demo')]},'0').series[0].date).toBe('2026-12-18')
 })
 it('keeps individual sessions and independent checks separate',()=>{
  const drill={...exam(31,'R','transfer'),mode:'practice' as const,transfer:true}
  const r:Recall={id:'old',skill:'R',kind:'tfng',goal:'R-absence',from:day(27),at:day(31),ok:true,reason:'',failures:1,level:0,next:{exact:false,unit:28,index:0},tested:day(31),transferOK:true}
  const lesson={...newDay(27,75,day(31)),finished:day(31)+500,recalls:[r],secondTry:{R1:'unsubmitted'},marks:{R1:false}}
  const out=report({history:[drill],days:[lesson]})
  expect(out.R).toMatchObject({drills:1,retained:{count:1},transfer:{count:0},pending:1,blind:{count:0}})
  const exact={...r,next:{exact:true,unit:28,index:1}}
  const events=[{...exact,transferOK:false},{...exact,id:'pending',tested:undefined,transferOK:undefined},{...exact,id:'same',from:day(31)},{...exact,id:'miss',at:undefined,skip:'audio'}]
  expect(report({days:[{...lesson,recalls:events}]}).R).toMatchObject({mismatch:1,transfer:{count:1,correct:0},retained:{count:2},pending:1})
 })
 it('does not convert repeated readings, narrated probes, silent study or original audio into a listening band',()=>{
  const narration={...exam(8,'L','C20-T2'),mode:'probe' as const,narrated:true}
  for(const n of [21,22,23])narration.marks[n-1].id='C20-T2-L-S3-Q'+n
  const history=[narration,{...exam(10,'L','self'),mode:'practice' as const,silent:true},
   {...exam(15,'L','orig'),source:'original' as const},{...exam(16,'L','rev'),mode:'review' as const}]
  const out=report({history})
  expect(out.L).toMatchObject({tests:[],unavailable:3,probe:{count:37,correct:27},narrated:{count:37,correct:27},silent:{count:40},original:{count:40},review:{count:40}})
  expect(out.count).toBe(40)
  expect(measurableMarks({...narration,narrated:false})).toHaveLength(40)
 })
 it('counts a double-choice blind correction by decision without changing the two raw marks',()=>{
  const a=exam(1,'R','group')
  const ids=a.ids.slice(35,37)
  const reflections=ids.map(id=>({id,attemptId:a.id,questionId:id,seen:day(2),updated:day(2),blind:'A,C',blindOK:true}))
  for(const m of a.marks)if(ids.includes(m.id))m.group=ids[0]
  const out=report({history:[a],reflections})
  expect(out.R.blind).toEqual({count:1,correct:1})
  expect(out.R.textbook).toMatchObject({count:40,correct:30})
 })
 it('does not promote a blank or abandoned attempt into 40 lost items',()=>{
  const history=[exam(1,'R','blank',0),exam(2,'R','stop',1),exam(3,'R','real',32)]
  const out=report({history})
  expect(out.R.textbook).toMatchObject({count:41,blank:8})
  expect(out.R.tests).toHaveLength(1)
  expect(out.list).toHaveLength(3)
 })
 it('requires independent first-attempt evidence, a new prompt and a new date for a transfer',()=>{
  const talks=[talk(1,'one'),talk(2,'one'),talk(2,'two'),talk(2,'three'),{...talk(3,'no-evidence'),answerNote:''},{...talk(4,'silent'),rehearsed:false}]
  const days=[1,2,4].map(n=>({...newDay(n,75,day(n)),finished:day(n)+1000,
   firstWriting:'Cycling saves commuters money.',targets:{W:{from:0,met:true,example:n===4?'Only my revised sentence.':'Cycling saves commuters money.',goal:'W-support',passed:0,failures:0}}}))
  const out=report({talks,days})
  expect(out.S.samples).toHaveLength(3)
  expect(out.W.samples).toHaveLength(2)
  expect(out.S.transfer).toEqual({count:1,correct:1})
  expect(out.W.transfer).toEqual({count:1,correct:1})
 })
 it('honours a moved start and 31 local days even across the DST boundary',()=>{
  const r=report({prefs:{...defaults,sprintStart:'2027-03-15'}},'sprint',new Date(2027,3,20).getTime())
  expect(r.series).toHaveLength(31)
  expect(r.series.at(-1)?.date).toBe('2027-04-14')
  expect(r).toMatchObject({count:0,correct:0,time:0,perItem:null})
 })
 it.skipIf(!privatePapers.length)('retains the source gap flag on all three original C20-T2 marks',()=>{
  const p=privatePapers.find(q=>q.id==='C20-T2')!
  const ids=p.listening.flatMap(p=>p.groups.flatMap(g=>g.questions.map(q=>q.id)))
  expect(grade(p,'L',ids,{}).filter(m=>m.missing).map(m=>m.n)).toEqual([21,22,23])
 })
})
