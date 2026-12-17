import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import {describe,it,expect,vi,beforeAll,afterAll,beforeEach} from 'vitest'
import {strToU8,zipSync,unzipSync} from 'fflate'
import {TrainerDB,db,currentSession,recover,flush,persist,commitSection,getPrefs,putTracks,removeBook,updatePrefs,updateResult} from '../src/core/db'
import {defaultPlan,type FullBank} from '../src/core/types'
import {exportData,install,readPackage,recheck} from '../src/core/portable'
import {audit} from '../src/core/audit'
import {createSession,finish,tick,following} from '../src/core/session'
import {expirePending} from '../src/core/local'
import {example,paper,id,t0,mockTracks} from './fixtures'
const local={getItem:(key:string)=>(local as any)[key]??null,setItem:(key:string,value:string)=>{(local as any)[key]=value},removeItem:(key:string)=>{delete (local as any)[key]}}
const bank:FullBank={version:1,title:'Fixture',papers:[paper]}
function blob(data:Uint8Array){return new Blob([new Uint8Array(data).buffer])}
beforeAll(async()=>{
 vi.stubGlobal('localStorage',local)
 vi.stubGlobal('window',new EventTarget())
 vi.stubGlobal('Image',class{naturalWidth=512;naturalHeight=256;decode(){return Promise.resolve()}})
 await db.open()
})
beforeEach(async()=>{
 await flush();await Promise.all(db.tables.map(t=>t.clear()))
 for(const k of Object.keys(local))if(k.startsWith('ielts:'))local.removeItem(k)
 await install({bank,tracks:[]})
})
afterAll(async()=>{await flush();await db.delete();vi.unstubAllGlobals()})
describe('Transactional autosave and recovery',()=>{
 it('serializes competing writes and discards a late stale draft',async()=>{
  const a=example(),b=tick(a,{answers:{[a.active]:'FIRST'}},t0+100)
  const c=tick(b,{answers:{[a.active]:'LATEST'}},t0+120)
  await Promise.all([persist(a),persist(c),persist(b)])
  expect((await db.attempts.get(a.id))?.answers[a.active]).toBe('LATEST')
  expect(Object.keys(local).filter(k=>k.includes('draft:'))).toEqual([])
 })
 it('replays a newer journal but never reopens a submitted paper',async()=>{
  const a=example('W')
  await persist(a)
  const next=tick(a,{answers:{[a.active]:'This is my essay.'}},t0+100)
  const key='ielts:v2:draft:'+a.id
  local.setItem(key,JSON.stringify(next));local.setItem('ielts:v2:draft:bad','invalid{')
  currentSession(a.id)
  await recover()
  expect(await db.attempts.get(a.id)).toEqual(next)
  expect(currentSession()).toBe(a.id)
  const final=finish(next,paper,'user',t0+150)
  await commitSection(final)
  local.setItem(key,JSON.stringify({...next,revision:99}))
  await recover()
  expect(await db.attempts.get(a.id)).toEqual(final)
  expect(currentSession('')).toBeNull()
 })
 it('creates only one next section on double submission',async()=>{
  const a={...example('R'),series:'one',full:true}
  await persist(a)
  const result=finish(a,paper,'user',t0+30000)
  const first=await commitSection(result,following(result,paper))
  const again=await commitSection(result,following(result,paper))
  expect(again?.id).toBe(first?.id)
  expect(await db.attempts.count()).toBe(2)
  await persist({...a,revision:40})
  expect((await db.attempts.get(a.id))?.finished).toBe(result.finished)
 })
 it('closes overdue sections even when there was no open window',async()=>{
  const a={...example('R'),series:'interrupted',full:true}
  await db.attempts.put(a);await expirePending()
  const records=await db.attempts.orderBy('started').toArray()
  expect(records.map(a=>a.subject)).toEqual(['R','W'])
  expect(records.map(a=>a.finished)).toEqual([t0+3600000,t0+7200000])
  expect(records.every(a=>a.submittedBy==='timeout')).toBe(true)
 })
 it('protects active media and papers, removes offline assets without erasing results',async()=>{
  await putTracks(mockTracks)
  const a=example('L')
  await db.attempts.put(a)
  await expect(putTracks([],[mockTracks[0].id])).rejects.toThrow(/未完成/)
  await expect(removeBook(paper.book)).rejects.toThrow(/未交卷/)
  expect(await db.tracks.count()).toBe(4)
  const closed=finish(a,paper,'user',t0+150)
  await commitSection(closed)
  await removeBook(paper.book)
  expect(await db.papers.count()).toBe(0)
  expect(await db.library.count()).toBe(0)
  expect(await db.media.count()).toBe(0)
  expect(await db.tracks.count()).toBe(0)
  expect(await db.attempts.get(a.id)).toEqual(closed)
 })
 it('revokes an offline badge after corruption until a full recheck succeeds',async()=>{
  await db.papers.update(id,{title:'damaged'})
  await expect(recheck(id)).rejects.toThrow(/题库已损坏/)
  expect((await db.library.get(id))?.resourceError).toContain('题库已损坏')
  await db.papers.put(paper)
  await recheck(id,[])
  expect((await db.library.get(id))?.resourceError).toBeTruthy()
  await recheck(id)
  expect((await db.library.get(id))?.resourceError).toBeUndefined()
  await putTracks(mockTracks)
  await db.tracks.delete(mockTracks[0].id)
  await expect(recheck(id)).rejects.toThrow(/音频缺失或损坏/)
  expect((await db.library.get(id))?.resourceError).toBeTruthy()
 })
 it('restores a narrated retry yet refuses to use the same material for a mock or a publisher slot',async()=>{
  const keys=example('L').ids.slice(0,1)
  const spec={mode:'review' as const,paperId:id,subject:'L' as const,minutes:0,ids:keys,narrated:true}
  const seg={id:id+'-N1',part:1,begin:0,end:64,from:0,to:64}
  const a=createSession(paper,spec,[seg],0,t0)
  expect(()=>createSession(paper,{...spec,mode:'mock'},[seg],0,t0)).toThrow()
  expect(()=>createSession(paper,{...spec,narrated:false},[seg],0,t0)).toThrow()
  expect(()=>createSession(paper,spec,[{...seg,id:id+'-A1'}],0,t0)).toThrow()
  const b=finish(tick(a,{answers:{[keys[0]]:'retry'}},t0+1000),paper,'user',t0+3000)
  await db.attempts.put(b)
  const backup=await readPackage(await exportData('history',undefined,false))
  await db.attempts.clear()
  await install(backup,true)
  expect(await db.attempts.get(b.id)).toMatchObject({mode:'review',narrated:true,audio:{trackIds:[id+'-N1']}})
 })
 it('refuses to swap the active paper out from under an exam',async()=>{
  const a=example();await db.attempts.put(a)
  const changed=structuredClone(bank);changed.papers[0].title='Changed'
  await expect(install({bank:changed,tracks:[]})).rejects.toThrow(/旧版试卷/)
  expect((await db.papers.get(id))?.title).toBe(paper.title)
 })
})
describe('Portable backups',()=>{
 it('reimports paper, answers, flags, annotations, review notes, essays, appraisal and settings',async()=>{
  const a=example(),essay=example('W')
  const note={id:'annotation',part:1,key:'text',start:0,end:3,text:'The',note:'check the verb',set:'one'}
  const attempt=finish({...a,answers:{[a.active]:'Wrong'},notes:[note],flags:[a.active]},paper,'user',t0+20000)
  const draft={...essay,answers:{[essay.active]:'My work in progress.'}}
  await db.attempts.bulkPut([attempt,draft])
  await db.reviews.put({id:a.active,note:'do this again',mastered:true,changed:t0})
  await updatePrefs({size:20,plan:{...defaultPlan,review:18}})
  const archive=await exportData('all',undefined,false)
  const pkg=await readPackage(archive)
  expect(pkg.history?.attempts).toHaveLength(2)
  await Promise.all(db.tables.map(t=>t.clear()))
  await install(pkg,true)
  expect(await db.attempts.get(essay.id)).toEqual(draft)
  expect((await db.attempts.get(a.id))?.notes[0]).toEqual(note)
  expect((await db.attempts.get(a.id))?.flags).toEqual([a.active])
  expect((await db.reviews.get(a.active))?.mastered).toBe(true)
  expect((await getPrefs()).plan.review).toBe(18)
  expect((await db.library.get(id))?.hash).toBe(audit(paper).hash)
  await install(pkg,true);expect(await db.attempts.count()).toBe(2)
 })
 it('preserves local corrections when merging an older backup',async()=>{
  const a=finish(example(),paper,'user',t0+30000)
  await db.attempts.put(a)
  const old=await readPackage(await exportData('history',undefined,false))
  await updateResult(a.id,{marks:a.marks.map(m=>({...m,manual:true}))})
  await install(old,true)
  expect((await db.attempts.get(a.id))?.marks.every(m=>m.manual)).toBe(true)
 })
 it('merges sprint evidence by date and keeps the newest work even across older schema backups',async()=>{
  const note=(at:number)=>({at,notes:{L:'听力原句',R:'原文',S:'录音',W:'草稿 '+at}})
  const legacy=await readPackage(await exportData('history',undefined,false))
  await updatePrefs({sprintReviews:{'2026-12-18':note(1),'2026-12-19':note(5)},lastBackup:1})
  const incoming=await readPackage(await exportData('history',undefined,false))
  await updatePrefs({sprintReviews:{'2026-12-18':note(2),'2026-12-20':note(3)},lastBackup:6})
  await install(incoming,true)
  await install(legacy,true)
  expect((await getPrefs()).sprintReviews).toEqual({'2026-12-18':note(2),'2026-12-19':note(5),'2026-12-20':note(3)})
  expect((await getPrefs()).lastBackup).toBe(6)
 })
 it('rolls back the entire import if an unfinished attempt lacks required resources',async()=>{
  const draft=example()
  await db.attempts.put(draft)
  const pkg=await readPackage(await exportData('all',undefined,false))
  pkg.bank!.papers[0].title='New title'
  pkg.history!.attempts[0].ids.push(id+'-R-P1-Q90')
  await db.attempts.clear()
  await expect(install(pkg,true)).rejects.toThrow(/对应题库/)
  expect((await db.papers.get(id))?.title).toBe(paper.title)
  expect(await db.attempts.count()).toBe(0)
 })
 it('detects damaged files and mismatched or empty imports',async()=>{
  const backup=await exportData('history',undefined,false)
  const files=unzipSync(new Uint8Array(await backup.arrayBuffer()))
  files['history.json']=strToU8('{}')
  await expect(readPackage(blob(zipSync(files)))).rejects.toThrow(/完整性/)
  await expect(readPackage(new Blob([]))).rejects.toThrow(/空/)
  await expect(readPackage(new Blob(['{"version":1,"papers":[]}']))).rejects.toThrow()
  await expect(readPackage(blob(zipSync({'../history.json':strToU8('{}')})))).rejects.toThrow()
  await expect(install(await readPackage(backup))).rejects.toThrow(/恢复/)
 })
 it('migrates version one progress and media metadata into the current schema',async()=>{
  const name='trainer-migration-test'
  const old=new Dexie(name)
  old.version(1).stores({papers:'id,book',attempts:'id,paperId,started,finished',tracks:'id,paperId,hash',reviews:'id',prefs:'id',meta:'id'})
  const a=example('W')
  await old.table('attempts').put({id:a.id,paperId:id,started:t0,finished:0,answers:{[a.active]:'Saved text.'}})
  await old.table('tracks').put(mockTracks[0]);old.close()
  const current=new TrainerDB(name);await current.open()
  const restored=await current.attempts.get(a.id)
  expect(restored).toMatchObject({revision:1,notes:[],self:{},updated:t0})
  expect(restored?.answers[a.active]).toBe('Saved text.')
  expect((await current.media.toArray())[0].bytes).toBe(1)
  await current.delete()
 })
})
