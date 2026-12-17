import {describe,it,expect,vi,afterEach} from 'vitest'
import {audioCheckpoint,checkingTime,expectedPosition,createSession,expired,remaining,tick,beginPlayback,finish,following,resultVisible} from '../src/core/session'
import {currentBand,activity,activityOn,completion,planPercent,streak,calendar,period,resolvedScores} from '../src/core/stats'
import {studyTime} from '../src/core/scoring'
import {defaultPlan} from '../src/core/types'
import {clock,allIds,dateKey} from '../src/core/util'
import {guessTrack,checkTrack,checkDuplicates,parseSeconds,timeline,locate,asInfo} from '../src/core/media'
import {example,t0,paper,id,mockTracks} from './fixtures'
afterEach(()=>{vi.useRealTimers()})
describe('Wall clock deadlines and exam hand-off',()=>{
 it('starts reading and writing at 60 minutes and survives no intermediate ticks',()=>{
  vi.useFakeTimers();vi.setSystemTime(t0)
  for(const s of ['R','W'] as const){
   vi.setSystemTime(t0)
   const initial=example(s)
   expect(clock(remaining(initial))).toBe('01:00:00')
   vi.setSystemTime(t0+1_800_000)
   const a=JSON.parse(JSON.stringify(initial))
   expect(clock(remaining(a))).toBe('30:00')
   vi.setSystemTime(t0+3_599_999)
   expect(clock(remaining(a))).toBe('00:01');expect(expired(a)).toBe(false)
   vi.setSystemTime(t0+4_100_000)
   expect(expired(a)).toBe(true);expect(remaining(a)).toBe(0)
   const result=finish(a,paper,'timeout')
   expect(result.finished).toBe(t0+3_600_000)
   expect(finish(result,paper)).toBe(result)
   expect(studyTime(result)).toBe(3_600_000)
  }
 })
 it('counts exact elapsed time per active item and caps at deadline',()=>{
  const a=example(),b=tick(a,{active:a.ids[1]},t0+10000)
  const c=tick(b,{active:a.ids[2]},t0+10500)
  const d=finish(c,paper,'timeout',t0+4_600_000)
  expect(d.times).toEqual({[a.ids[0]]:10000,[a.ids[1]]:500,[a.ids[2]]:3_589_500})
  expect(d.periods).toEqual([[t0,t0+3600000]])
 })
 it('pauses study counters while saved, without pausing timed exam deadlines',()=>{
  for(const mode of ['mock','practice'] as const){
   const a=example('R',mode)
   const paused=tick(a,{paused:true},t0+12000)
   const returning=tick(paused,{paused:false},t0+112000)
   const result=finish(returning,paper,'user',t0+140000)
   expect(result.times[a.ids[0]]).toBe(40000)
   expect(activityOn(result,t0)).toBe(40000)
   expect(studyTime(result)).toBe(mode==='mock'?140000:40000)
   expect(remaining(returning,t0+112000)).toBe(mode==='mock'?3488000:Infinity)
  }
 })
 it('uses the selected span in high-pressure training',()=>{
  const ids=allIds(paper,'W').slice(0,1)
  const a=createSession(paper,{ids,mode:'intensive',paperId:id,minutes:15,subject:'W'},[],120,t0)
  expect(remaining(a,t0)).toBe(900000)
  const b=finish(tick(a,{answers:{[ids[0]]:'A long-term study.'}},t0+50000),paper,'user',t0+65000)
  expect(b.wordCounts).toEqual({[ids[0]]:3});expect(b.prompts![ids[0]].length).toBeGreaterThan(30)
  expect(b.marks).toHaveLength(0)
 })
 it('starts strict listening only when playing and does not reset elapsed time on resume',()=>{
  const a=example('L'),start=t0+8000
  expect(a.deadline).toBe(0)
  expect(remaining(a,start)).toBe(360000)
  const b=tick(a,beginPlayback(a,start),start)
  expect(b.started).toBe(start);expect(b.deadline).toBe(start+360000)
  expect(b.times).toEqual({});expect(beginPlayback(b,start+100000)).toEqual({})
  expect(remaining(b,start+240000)).toBe(120000)
 })
 it('does not duplicate review already present at the end of recordings',()=>{
  const ids=allIds(paper,'L')
  for(const review of [0,60,120]){
   const a=createSession(paper,{paperId:id,subject:'L',mode:'mock',minutes:0,ids},timeline(mockTracks,ids).segments,review,t0)
   expect(remaining(a,t0)).toBe((240+review)*1000)
  }
 })
 it('prevents missing media in listening mock and prohibits silent full tests',()=>{
  const config={subject:'L' as const,paperId:id,minutes:0,ids:allIds(paper,'L')}
  expect(()=>createSession(paper,{...config,mode:'mock'})).toThrow()
  expect(()=>createSession(paper,{...config,mode:'mock',silent:true})).toThrow()
  expect(()=>createSession(paper,{...config,mode:'practice',silent:true,full:true})).toThrow()
  const a=createSession(paper,{...config,mode:'practice',silent:true},[],0,t0)
  expect(a.audio).toBeUndefined()
  const result=finish(a,paper,'user',t0+5000)
  expect(currentBand([result],'L')).toBeNull()
  expect(resolvedScores([result],'L')).toHaveLength(0)
  expect(completion([result],result.finished).listening).toBe(0)
 })
 it('hands off all three components from the actual finish timestamp and hides interim keys',()=>{
  const a={...example('L'),full:true,series:'whole'}
  const started=tick(a,beginPlayback(a,t0),t0)
  const l=finish(started,paper,'timeout',t0+12000000)
  const r=following(l,paper)!
  expect(r.started).toBe(l.deadline)
  expect(resultVisible(l,[l,r])).toBe(false)
  const r2=finish(r,paper,'timeout',t0+12000000),w=following(r2,paper)!
  expect(w.subject).toBe('W');expect(w.series).toBe('whole')
  expect(resultVisible(r2,[l,r2,w])).toBe(false)
  const w2=finish(w,paper,'timeout',t0+12000000)
  expect(w2.finished).toBe(t0+7560000)
  const all=[l,r2,w2]
  expect(all.every(a=>resultVisible(a,all))).toBe(true)
  expect(following(w2,paper)).toBeUndefined()
 })
})
describe('Device-local media mapping and seeking',()=>{
 const ids=allIds(paper,'L')
 it('identifies book, test and track from file names without matching the t of Part',()=>{
  for(const [name,target,n] of [
   ['Cambridge IELTS 20 Test 2 Part 1.mp3','C20-T2',1],['C21-T4-S2.M4A','C21-T4',2],
   ['剑桥19 第3套 第4部分.wav','C19-T3',4],['Part 2.mp3','C18-T1',2],['Test 03.mp3','C18-T3',0],
   ['C18-T1-P03.flac','C18-T1',3],['04.ogg','C18-T1',4],['full recording.aac','C18-T1',0]
  ] as const)expect(guessTrack(name,'C18-T1'),name).toMatchObject({part:n,paperId:target})
 })
 it('parses millisecond cut points and rejects invalid seconds',()=>{
  expect(parseSeconds('1:02:03.5')).toBe(3723.5)
  expect(parseSeconds('32:20')).toBe(1940);expect(parseSeconds('62.7')).toBe(62.7)
  for(const s of ['','0:60','1:65:00','NaN','-1','a'])expect(Number.isNaN(parseSeconds(s))).toBe(true)
 })
 it('plays trimmed segments in order and seeks across track boundaries',()=>{
  const x=timeline([...mockTracks].reverse(),ids,true)
  expect(x.duration).toBe(240)
  expect(locate(x.segments,60)).toMatchObject({segment:{part:2},position:3})
  expect(locate(x.segments,233)).toMatchObject({segment:{part:4},position:56})
  expect(locate(x.segments,-2).position).toBe(3)
  expect(locate(x.segments,245).position).toBe(63)
  expect(timeline(mockTracks,ids.slice(20,30)).segments.map(s=>s.part)).toEqual([3])
 })
 it('handles a single long track, both manual and timestamp-aligned part changes',()=>{
  const t={...mockTracks[0],id:id+'-A0',part:0,duration:900,start:10,end:820}
  expect(timeline([t],ids).manual).toBe(true)
  expect(timeline([t],ids.slice(0,10)).missing).toBe(true)
  const x=timeline([{...t,breaks:[200,400,610]}],ids)
  expect(x.duration).toBe(810)
  expect(locate(x.segments,390)).toMatchObject({segment:{part:3},position:400})
  expect(()=>checkTrack({...t,breaks:[200,610,400]})).toThrow()
  expect(()=>checkTrack({...t,breaks:[200,400]})).toThrow()
 })
 it('rejects repeated audio, invalid times, missing segments and unconfirmed strict tracks',()=>{
  const t=mockTracks[0]
  expect(()=>checkTrack({...t,end:90})).toThrow()
  expect(()=>checkTrack({...t,review:190})).toThrow()
  expect(()=>checkDuplicates([t,{...mockTracks[1],hash:t.hash}])).toThrow()
  expect(timeline(mockTracks.slice(1),ids,true).missing).toBe(true)
  expect(timeline(mockTracks.map(t=>({...asInfo(t),verified:false})),ids,true).missing).toBe(true)
  expect(asInfo(t)).not.toHaveProperty('blob')
 })
})
describe('Local calendar and learning goals',()=>{
 it('isolates dates across midnight and reports real empty states',()=>{
  const midnight=new Date(2026,1,1,23,59).getTime()
  const a=finish(example('R','practice',midnight),paper,'user',midnight+120000)
  expect(activity([a],midnight).time).toBe(60000)
  expect(activity([a],midnight+120000).time).toBe(60000)
  expect(activity([a],midnight).count).toBe(0)
  expect(activity([a],midnight+120000).count).toBe(40)
  expect(streak([a],midnight+120000)).toBe(2)
  expect(activity([],midnight)).toMatchObject({correct:0,count:0,blank:0,time:0})
  expect(streak([],midnight)).toBe(0)
 })
 it('filters 7/30/90/all, measures task counts and respects disabled goals',()=>{
  const records=[0,5,10,35,100].map(days=>{
   const t=t0-days*86400000
   const a=example('W','practice',t)
   return finish({...a,answers:{[a.ids[0]]:'One sentence.'}},paper,'user',t+500)
  })
  expect([7,30,90,0].map(n=>period(records,n,t0+1000).length)).toEqual([2,3,4,5])
  const counts=completion(records,t0+1000)
  expect(counts).toMatchObject({task1:1,task2:0})
  expect(planPercent(counts,defaultPlan)).toBe(17)
  expect(planPercent(counts,{...defaultPlan,listening:0,reading:0,task2:0,dictation:0,review:0})).toBe(100)
  expect(calendar(records,7,t0+1000).at(-1)?.date).toBe(dateKey(t0))
 })
})

describe('Final listening check is timed from real playback',()=>{
 function started(){
  const initial=example('L')
  return tick(initial,beginPlayback(initial,t0),t0)
 }
 it('absorbs visible, uninterrupted decoder delays and provides exactly 120 seconds after actual end',()=>{
  const a=started()
  const b=tick(a,audioCheckpoint(a,60,true,t0+91000),t0+91000)
  expect(b.deadline).toBe(a.deadline+31000)
  expect(expectedPosition(b,t0+97000)).toBe(66)
  const end=t0+271137,review=tick(b,checkingTime(b,true,end),end)
  expect(review.deadline).toBe(end+120000)
  expect(remaining(review,end)).toBe(120000)
  expect(checkingTime(review,true,end+1000)).toEqual({})
 })
 it('never restores time spent away or during an interruption',()=>{
  const a=started(),late=t0+310000
  expect(audioCheckpoint(a,1,false,t0+35000).deadline).toBeUndefined()
  expect(audioCheckpoint({...a,paused:true},1,true,t0+35000).deadline).toBeUndefined()
  expect(expectedPosition(a,late)).toBe(310)
  expect(checkingTime(a,false,late).deadline).toBe(a.deadline)
  expect(checkingTime(a,true,a.deadline+1)).toEqual({})
 })
 it('honours recordings with no extra review or a partial check',()=>{
  for(const s of [0,30,90]){
   const a=started()
   const now=t0+240073
   const x=checkingTime({...a,audio:{...a.audio!,review:s}},true,now)
   expect(x.deadline).toBe(now+s*1000)
  }
 })
})
