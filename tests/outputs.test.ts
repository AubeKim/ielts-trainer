import {describe,it,expect} from 'vitest'
import {readFileSync} from 'node:fs'
import {createElement as el} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {StudyCtx,type StudyContext} from '../src/ui/common'
import {recommendedOutput,outputSamples,dailyEvidence,talkEvidence,firstExcerpt,writingChart,type StudyInfo} from '../src/daily/agenda'
import {newDay,validateMini} from '../src/daily/core'
import type {DailyUnit,Talk,DayLog} from '../src/daily/types'
import type {Attempt} from '../src/core/types'
import {DailyWriting,DailySpeaking} from '../src/daily/outputs'
import {makeTalk} from '../src/daily/talking'
import {example} from './fixtures'

const date=(n:number,h=12)=>new Date(2026,11,17+n,h).getTime()
const units:DailyUnit[]=JSON.parse(readFileSync('public/daily/modules.json','utf8'))
const w='C18-T1-W-TASK2'
const quote='A direct consequence is that workers spend less on travel.'
function essay(day:number,paper:number,met:boolean,comment=met?quote:'只列了结果，下次补足因果。',changed=day):Attempt{
 const key=w.replace('T1-', 'T'+paper+'-')
 return {...example('W','mock',date(day,10)),id:day+'-W-'+paper,ids:[key],answers:{[key]:quote+' Children also benefit.'},finished:date(day),
 self:{[key]:{scores:['','','',''],met,comment,goal:'W-support',changed:date(changed),revised:quote}}}
}
function oral(day:number,paper:number,met:boolean):Talk{
 const prompt='Describe place '+paper
 const a=makeTalk({prompt,first:['Tell me about home.'],last:['Should towns pay?'],cues:[]},2,1,prompt,undefined,undefined,date(day,10))
 return {...a,topicId:'card-'+paper,finished:date(day),goal:'S-grammar',met,feedback:'第二遍时态改对了',rehearsed:true,answerNote:'I took the bus yesterday.'}
}
const info=(history:Attempt[]=[],talks:Talk[]=[],days:DayLog[]=[]):StudyInfo=>({history,talks,days,reviews:[],reflections:[]})
const choose=(s:'W'|'S',data:StudyInfo,n=5)=>recommendedOutput(s,data,n,units,date(6))
const initial=essay(1,1,false),first=essay(2,2,true),next=essay(3,3,true)
const spoken=[oral(1,1,false),oral(2,2,true)]
const sample:DayLog={...newDay(1,75,date(1)),firstSpeaking:'my village',rehearsed:true,finished:date(2),firstSpokenAt:date(1),checked:['spoken'],
 targets:{S:{goal:'S-extend',from:0,met:true,example:'I gave a reason',failures:0,passed:0}}}
function page(kind:'W'|'S',view:DayLog){
 return renderToStaticMarkup(el(StudyCtx.Provider,{value:{cards:[]} as unknown as StudyContext},el(kind==='W'?DailyWriting:DailySpeaking,{view,unit:units[0],patch:()=>{},advance:()=>{}})))
}
describe('O01–07 首答证据与跨日验证',()=>{
 it('O01 keeps the failed essay goal across an incompatible chart and checks all 42 sources',()=>{
  const focuses=readFileSync('scripts/daily/output/lessons.txt','utf8').trim().split(/^## /mu).filter(Boolean).map(s=>s.split('\n')[2])
  expect(focuses).toHaveLength(42)
  expect(focuses.filter(writingChart)).toHaveLength(14)
  expect(choose('W',info([initial]),3).goal).toBe('W-overview')
  expect(choose('W',info([initial]))).toMatchObject({goal:'W-support',failures:1,hint:expect.stringContaining('只列')})
 })
 it('O02 counts first-submission days, rejecting rework and delayed appraisal',()=>{
  for(const third of [{...essay(3,2,true),exposed:true},essay(3,2,true),essay(2,3,true,quote,3)]){
   expect(choose('W',info([initial,first,third]))).toMatchObject({goal:'W-support',passed:1,failures:0})
  }
  expect(choose('W',info([initial,first,next])).goal).toBe('W-coverage')
  const d={...sample,firstWriting:quote,firstWrittenAt:date(2),finished:date(3),targets:{W:{...sample.targets!.S!,example:quote,goal:'W-support'}}}
  expect(choose('W',info([initial,first],[],[d]))).toMatchObject({passed:1,failures:0})
 })
 it('O03 deduplicates oral cards across new recording IDs, including legacy cards',()=>{
  for(const topics of [[...spoken,oral(3,2,true)],[...spoken,oral(3,2,true)].map(a=>({...a,topicId:undefined}))]){
   expect(choose('S',info([],topics))).toMatchObject({goal:'S-grammar',passed:1,failures:0})
  }
  expect(choose('S',info([],[...spoken,oral(3,3,true)])).goal).toBe('S-flow')
 })
 it('O04 rejects revised-only, unquoted, unspoken or second-recording evidence',()=>{
  expect(firstExcerpt(quote,'笔记 “WORKERS spend less”')).toBe(true)
  expect(firstExcerpt(quote,'different thesis and example')).toBe(false)
  expect(firstExcerpt('1990 2000 2010','1990 2000 2010')).toBe(false)
  const noEvidence=[essay(2,2,true,''),essay(3,3,true,'二稿更好了')]
  expect(outputSamples('W',info(noEvidence))).toEqual([])
  const t=oral(2,2,true)
  expect(outputSamples('S',info([],[{...t,answerNote:''},{...oral(3,3,true),rehearsed:false}]))).toEqual([])
  expect(talkEvidence(t)).toBe(true)
  const sound={...t,goal:'S-sound'}
  expect(talkEvidence(sound)).toBe(false)
  expect(talkEvidence({...sound,firstHeard:true})).toBe(true)
  expect(talkEvidence({...sound,listenerFeedback:'听者指出 bus 的尾音清楚'})).toBe(true)
 })
 it('O04 keeps incomplete assessments as pending and allows training to continue',()=>{
  const base={...sample,firstWriting:quote,writing:quote,firstFollowAt:date(2),firstFollow:'',intention:'Give a reason.',rewrite:'Workers can spend their savings on essential items such as groceries.'}
  const value={...sample.targets!.S!,example:''}
  const d={...base,targets:{W:{...value,goal:'W-support'},S:value}}
  for(const s of ['W','S'] as const){
   expect(dailyEvidence(s,d)).toBe(false)
   expect(outputSamples(s,info([],[],[d]))).toEqual([])
   const html=page(s,d)
   expect(html).toContain('待证。')
   expect(html).toMatch(/<button type="button" class="btn primary "[^>]*>(?:<svg[^>]*>.*?<\/svg>)?(?:继续口语|完成今日四练)<\/button>/)
  }
 })
 it('O05 requires a Part 3 answer and blocks examples before the independent follow-up',()=>{
  const t={...oral(2,2,true),goal:'S-extend'}
  for(const part of [0,1,2] as const)expect(talkEvidence({...t,part})).toBe(false)
  expect(talkEvidence({...t,part:3})).toBe(true)
  expect(talkEvidence({...t,part:0,followShown:true,followConfirmed:true})).toBe(true)
  const d={...sample,firstOralQuote:'I used to take the bus.'}
  expect(dailyEvidence('S',d)).toBe(false)
  expect(page('S',d)).toContain('锁定追问，看示例')
  expect(page('S',d)).not.toContain('一个说法 · 示例片段')
  const done={...d,followConfirmed:true,firstFollowAt:date(2),firstFollow:'Residents know local needs.'}
  expect(page('S',done)).toContain('一个说法 · 示例片段')
  expect(outputSamples('S',info([],[],[done]))[0].at).toBe(date(2))
 })
 it('O06 resets consecutive failures, preserves the cause and reduces scope on two misses',()=>{
  const carry=choose('W',info([initial,first]))
  expect(carry).toMatchObject({passed:1,failures:0,hint:expect.stringContaining('补足因果')})
  const misses=choose('W',info([initial,essay(2,2,false)]))
  expect(misses).toMatchObject({failures:2,passed:0})
  expect(page('W',{...sample,targets:{W:misses}})).toContain('谁发生了什么变化')
  expect(choose('S',info([],spoken))).toMatchObject({passed:1,failures:0})
  expect(choose('W',info([initial,first,{...essay(2,3,false),finished:date(2,18)}]))).toMatchObject({passed:0,failures:2})
 })
 it('O07 locks both targets and accepts three distinct clips in a portable record',()=>{
  const d={...sample,firstWriting:quote,step:'S' as const,complete:['L','R','W','S'] as DayLog['complete']}
  for(const skill of ['W','S'] as const)expect(page(skill,d)).toContain('aria-label="本轮改进目标" disabled')
  const clips=['','-again','-follow'].map(s=>({id:d.id+s,duration:1,bytes:1024,updated:date(2),type:'audio/webm',hash:'a'.repeat(64)}))
  expect(()=>validateMini({days:[d],talks:[],cards:[],clips})).not.toThrow()
  expect(()=>validateMini({days:[{...d,firstFollow:12 as unknown as string}],talks:[],cards:[],clips})).toThrow()
  expect(()=>validateMini({days:[d],talks:[],cards:[],clips:[{...clips[0],id:d.id+'-fake'}]})).toThrow()
 })
})
