import {useEffect,useRef,useState} from 'react'
import {db} from '../core/db'
import {dateKey,dayStart,errorText,pad,total} from '../core/util'
import type {Route} from '../core/types'
import {useStudy,type StudyContext,Modal,Loading,Btn} from '../ui/common'
import type {DailyUnit,DayLog,Talk} from './types'
import {addTime,dayStatus,newDay,unitFor} from './core'
import {populate} from './agenda'
import {assessmentItems,month,requiresFour,distribution} from './sprint'
let loading:Promise<DailyUnit[]>|undefined
export function loadModules(){
 return loading??=fetch(new URL('daily/modules.json',document.baseURI)).then(async r=>{
  if(!r.ok)throw Error('暂时无法访问每日练习，请先连接本地安装地址完成离线缓存。')
  const rows=await r.json() as DailyUnit[]
  if(!Array.isArray(rows)||!rows.every((t,i)=>t.n===i+1&&t.listening?.items?.length===6&&t.reading?.items?.length===6&&t.output?.speak?.follow))throw Error('每日题库校验失败，请更新本地应用。')
  return rows
 }).catch(e=>{loading=undefined;throw e})
}
export const dailySrc=(n:number)=>new URL('daily/'+pad(n)+'.mp3',document.baseURI).href
export function useUnits(){
 const [units,show]=useState<DailyUnit[]>(),[error,fail]=useState(''),[tick,retry]=useState(0)
 useEffect(()=>{let on=true;void loadModules().then(r=>{if(on)show(r)}).catch(e=>{if(on)fail(errorText(e))});return ()=>{on=false}},[tick])
 return {units,waiting:error?<section className="panel"><p className="alert">{error}</p><Btn onClick={()=>{fail('');retry(tick+1)}}>重试</Btn></section>:<Loading>正在载入今日练习…</Loading>}
}
export function ready(info:StudyContext,now=Date.now()){
 const {prefs,library,records,media,talks,days}=info
 const plan=month(prefs,now),assessment=assessmentItems(plan.entry,library,records,media,talks)
 const passed=assessment.length===4&&assessment.every(t=>t.done)
 const status=dayStatus(days,now)
 return {plan,passed,status,assessment,required:(next:Route)=>requiresFour(prefs,days,next,passed,now)}
}
let creating=false
export async function beginDay(info:StudyContext,next?:Route,now=Date.now()){
 if(creating)return
 creating=true
 try{
  const {plan}=ready(info,now)
  const list=await loadModules()
  const id=await db.transaction('rw',db.days,async()=>{
   const all=await db.days.orderBy('updated').reverse().toArray()
   const {done,open,ordinal}=dayStatus(all,now)
   if(done)return done.id
   if(open){
    if(next)await db.days.update(open.id,{next,updated:now,revision:open.revision+1})
    return open.id
   }
   const budget=plan.entry?.type==='taper'&&info.prefs.dailyMinutes===75?45:info.prefs.dailyMinutes??75
   // Days with tests and rest do not create a backlog of compulsory lessons.
   let index=plan.entry?.unit??ordinal
   while(index<ordinal+27&&all.some(d=>d.unit===unitFor(index))&&all.length<27)index++
   const d=populate(newDay(index,budget,now),{...info,days:all},list,now)
   if(!list.some(t=>t.n===d.unit))throw Error('本单元尚未安装，请先更新应用。')
   await db.days.add({...d,next,allocation:distribution(info,budget,now).minutes})
   return d.id
  })
  info.go({page:'daily',id})
 }catch(e){info.notify(errorText(e))}finally{creating=false}
}
export function DailyGate({next,close}:{next:Route;close:()=>void}){
 const info=useStudy()
 const {plan,status}=ready(info)
 return <Modal title="先完成今天的四科训练" close={close} actions={<><Btn onClick={close}>返回</Btn>
  {plan.assessment&&<Btn onClick={()=>info.go({page:'home'})}>做四科测评</Btn>}
  <Btn styleType="primary" icon="play" onClick={()=>void beginDay(info,next)}>{status.open?'继续今日四练':'开始今日四练'}</Btn></>}>
  <p>{plan.assessment?'今天是测评日。完成四科测评即可进入其他专项，也可以选择做一轮原创四练。':'听、读、写、说各做一小段，再集中练一个专项。'}已选的教材、题型和限时会随练习保留。</p>
  <p className="hint">计时模考、复习和已开始的训练可直接进入。特殊情况可在设置中关闭四练优先。</p>
 </Modal>
}
type Period=DayLog|Talk
type Delta<T extends Period>=Partial<T>|((previous:T)=>Partial<T>)
export type Patch<T extends Period>=(change:Delta<T>)=>void
const prefix='ielts:lesson:'
let saving=Promise.resolve()
function save<T extends Period>(v:T){
 const name=prefix+v.id
 try{localStorage.setItem(name,JSON.stringify(v))}catch{/* IDB remains primary */}
 const work=saving.then(()=>db.transaction('rw',[db.days,db.talks],async()=>{
  const existing='step' in v?await db.days.get(v.id):await db.talks.get(v.id)
  if(existing&&(existing.finished&&!v.finished||existing.revision>v.revision))return
  if('step' in v)await db.days.put(v)
  else await db.talks.put(v)
 })).then(()=>{try{const raw=localStorage.getItem(name);if(raw&&JSON.parse(raw).revision<=v.revision)localStorage.removeItem(name)}catch{/* journal may be disabled */}})
 saving=work.catch(e=>void window.dispatchEvent(new CustomEvent('trainer:storage',{detail:'本地保存失败 · '+errorText(e)})))
}
export async function flushMini(){await saving}
export async function recoverMini(){
 let names:string[]=[]
 try{names=Object.keys(localStorage).filter(k=>k.startsWith(prefix))}catch{return}
 for(const name of names){
  try{
   const v=JSON.parse(localStorage.getItem(name)!) as Period
   if(!v?.id||name!==prefix+v.id||!Number.isInteger(v.revision)||!v.times)continue
   const old='step' in v?await db.days.get(v.id):await db.talks.get(v.id)
   if(old&&old.revision<v.revision&&(!old.finished||v.finished))save(v)
   else localStorage.removeItem(name)
  }catch{/* ignore incomplete journal */}
 }
 await saving
}
export function useJournal<T extends Period>(initial:T){
 const [view,set]=useState(initial)
 const ref=useRef(initial),last=useRef(document.hidden?0:Date.now())
 function patch(change:Delta<T>,quiet=false){
  const now=Date.now(),v=ref.current
  const times=addTime(v,last.current,now)
  const diff=total(Object.values(times))-total(Object.values(v.times))
  const bump='step' in v&&diff?{stepTime:{...v.stepTime,[v.step]:(v.stepTime?.[v.step]??0)+diff}}:{}
  const merged={...v,...bump,times,updated:now,revision:v.revision+1,...(typeof change==='function'?change(v):change)}
  last.current=document.hidden||merged.finished?0:now
  ref.current=merged
  if(!quiet)set(merged)
  save(merged)
 }
 useEffect(()=>{
  const stamp=()=>{if(ref.current.finished)return;if(last.current)patch({} as Partial<T>);else if(!document.hidden)last.current=Date.now()}
  const hide=()=>{if(!ref.current.finished&&last.current)patch({} as Partial<T>,true);last.current=0}
  const timer=setInterval(stamp,7000)
  document.addEventListener('visibilitychange',stamp);window.addEventListener('pagehide',hide);window.addEventListener('pageshow',stamp)
  return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',stamp);window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',stamp);hide()}
 },[])
 return {view,patch,ref}
}
