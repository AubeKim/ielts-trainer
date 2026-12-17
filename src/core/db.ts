import type {Reflection} from './coaching.ts'
import type {Card,DayLog,Talk,Clip} from '../daily/types.ts'
import Dexie,{type Table} from 'dexie'
import type {Paper} from '../bank.ts'
import type {Attempt,CatalogPaper,Preferences,ReviewState,Rubrics,Track,TrackInfo} from './types.ts'
import {defaults} from './types.ts'
import {asInfo,checkTrack,checkDuplicates} from './media.ts'
import {tick} from './session.ts'
import {errorText} from './util.ts'

export class TrainerDB extends Dexie{
 reflections!:Table<Reflection,string>
 days!:Table<DayLog,string>
 cards!:Table<Card,string>
 talks!:Table<Talk,string>
 clips!:Table<Clip,string>
 papers!:Table<Paper,string>
 library!:Table<CatalogPaper,string>
 attempts!:Table<Attempt,string>
 tracks!:Table<Track,string>
 media!:Table<TrackInfo,string>
 reviews!:Table<ReviewState,string>
 prefs!:Table<Preferences,string>
 meta!:Table<{id:string;value:string|Rubrics},string>
 constructor(name='ielts-trainer'){
  super(name)
  this.version(1).stores({papers:'id,book',attempts:'id,paperId,started,finished',tracks:'id,paperId,hash',reviews:'id',prefs:'id',meta:'id'})
  this.version(2).stores({library:'id,book',media:'id,paperId,hash',attempts:'id,paperId,started,finished,series,updated'}).upgrade(async tx=>{
   const media=await tx.table('tracks').toArray()
   await tx.table('media').bulkPut(media.map(asInfo))
   await tx.table('attempts').toCollection().modify((a:Attempt)=>{a.revision??=1;a.dictation??={};a.positions??={};a.self??={};a.notes??=[];a.updated??=a.finished||a.started})
  })
  this.version(3).stores({reflections:'id,attemptId,questionId,updated,cause',days:'id,started,updated,finished,unit',cards:'id,added,next,unit',talks:'id,updated,finished,unit',clips:'id,updated'})
 }
}
export const db=new TrainerDB()
export async function getPrefs(){return {...defaults,...await db.prefs.get('prefs')}}
export async function updatePrefs(patch:Partial<Preferences>){
 return db.transaction('rw',db.prefs,async()=>{
  const next={...await getPrefs(),...patch}
  await db.prefs.put(next);return next
 })
}
const prefix='ielts:v2:'
export const resumeKey=prefix+'current'
export function currentSession(id?:string){
 try{if(id)localStorage.setItem(resumeKey,id);else if(id==='')localStorage.removeItem(resumeKey);return localStorage.getItem(resumeKey)}catch{return null}
}
// A tiny synchronous journal closes the gap between a keystroke and an IndexedDB commit.
// No bank, image, audio or answer key goes into the journal.
let queue=Promise.resolve()
function saveJournal(a:Attempt){
 if(a.finished)return
 try{localStorage.setItem(prefix+'draft:'+a.id,JSON.stringify(a))}catch{/* IDB remains the primary store */}
}
export async function flush(){await queue}
export function persist(a:Attempt){
 saveJournal(a)
 const work=queue.then(()=>db.transaction('rw',db.attempts,async()=>{
  const prior=await db.attempts.get(a.id)
  if(prior?.finished&&!a.finished)return
  if(prior&&prior.revision>a.revision)return
  await db.attempts.put(a)
 })).then(()=>{
  try{
   const key=prefix+'draft:'+a.id,raw=localStorage.getItem(key)
   if(raw&&JSON.parse(raw).revision<=a.revision)localStorage.removeItem(key)
  }catch{/* Recovery ignores stale copies */}
 })
 queue=work.catch(e=>void window.dispatchEvent(new CustomEvent('trainer:storage',{detail:'自动保存失败 · '+errorText(e)})))
 return work
}
export async function recover(){
 const drafts:Attempt[]=[]
 try{
  for(const k of Object.keys(localStorage))if(k.startsWith(prefix+'draft:')){
   try{const a=JSON.parse(localStorage.getItem(k)!) as Attempt
    if(a?.id&&k.endsWith(a.id)&&Number.isFinite(a.updated)&&Array.isArray(a.ids)&&!a.finished)drafts.push(a)
   }catch{/* ignore an interrupted write */}
  }
 }catch{/* disabled by device */}
 for(const a of drafts){
  const b=await db.attempts.get(a.id)
  if((!b||!b.finished&&a.revision>b.revision)&&await db.library.get(a.paperId))await db.attempts.put(a)
  try{localStorage.removeItem(prefix+'draft:'+a.id)}catch{/* optional */}
 }
}
export async function commitSection(a:Attempt,next?:Attempt){
 await flush()
 return db.transaction('rw',db.attempts,async()=>{
   const stored=await db.attempts.get(a.id)
   if(stored?.finished)return a.series?db.attempts.where('series').equals(a.series).filter(s=>!s.finished).first():undefined
   await db.attempts.put(a)
   if(next)await db.attempts.put(next)
   return next
 })
}
export async function updateResult(id:string,patch:Partial<Attempt>){
 return db.transaction('rw',db.attempts,async()=>{
  const a=await db.attempts.get(id);if(!a?.finished)throw Error('记录不存在')
  await db.attempts.put(tick(a,{...patch,times:a.times,lastTick:a.lastTick}))
 })
}
export async function putTracks(tracks:Track[],remove:string[]=[]){
 return db.transaction('rw',[db.attempts,db.tracks,db.library,db.media],async()=>{
  const active=await db.attempts.where('finished').equals(0).toArray()
  const changed=[...remove,...tracks.map(t=>t.id)]
  if(active.some(a=>a.audio?.trackIds.some(id=>changed.includes(id))))throw Error('有未完成的练习正在使用这段录音，请先交卷')
  for(const t of tracks){checkTrack(t);if(!await db.library.get(t.paperId))throw Error('请先安装对应试卷')}
  if(new Set(tracks.map(t=>t.id)).size!==tracks.length)throw Error('多段录音指向同一个位置，请调整分段')
  const existing=await db.media.toArray()
  checkDuplicates([...existing.filter(t=>!changed.includes(t.id)),...tracks])
  await db.tracks.bulkDelete(remove);await db.media.bulkDelete(remove)
  await db.tracks.bulkPut(tracks);await db.media.bulkPut(tracks.map(asInfo))
 })
}
export async function removeBook(book:string){
 return db.transaction('rw',[db.library,db.papers,db.attempts,db.tracks,db.media,db.meta],async()=>{
  const ids=(await db.library.where('book').equals(book).toArray()).map(t=>t.id)
  if(await db.attempts.where('paperId').anyOf(ids).filter(a=>!a.finished).count())throw Error('该教材还有未交卷的练习，请先完成练习')
  await db.tracks.where('paperId').anyOf(ids).delete()
  await db.media.where('paperId').anyOf(ids).delete()
  await db.papers.bulkDelete(ids);await db.library.bulkDelete(ids)
  await db.meta.put({id:'removed:'+book,value:'yes'})
 })
}
