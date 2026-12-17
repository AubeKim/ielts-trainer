import {useEffect,useMemo,useState} from 'react'
import {useLiveQuery} from 'dexie-react-hooks'
import {db} from '../core/db'
import {buildReviews} from '../core/scoring'
import {resultVisible} from '../core/session'
import {expirePending} from '../core/local'
import {errorText} from '../core/util'
import type {Page,Route} from '../core/types'
import {Brand,Icon} from '../ui/Icon'
import {Loading,StudyCtx,useApp} from '../ui/common'
import {Home} from './Home'
import {Library,Settings,AudioManager} from './Library'
import {Setup} from './Setup'
import {Essays,History,Result,Review} from './Records'
import {Statistics} from './Statistics'
import {Daily,Materials} from '../daily/Daily'
import {Training} from '../daily/MonthView'
import {Speaking} from '../daily/Speaking'
import './study.css'
import '../daily/daily.css'
const tabs:[Page,string][]=[['home','学习首页'],['training','专项训练'],['library','题库训练'],['review','错题本'],['materials','素材本'],['essays','作文'],['history','训练记录'],['statistics','学习统计']]
export function Study(){
 const app=useApp()
 const {route,go,pwa,notify}=app
 const data=useLiveQuery(async()=>{
  const [library,media,records,reviewStates]=await Promise.all([db.library.toArray(),db.media.toArray(),db.attempts.orderBy('updated').reverse().toArray(),db.reviews.toArray()])
  library.sort((a,b)=>a.book.localeCompare(b.book)||a.test-b.test)
  const history=records.filter(a=>resultVisible(a,records)).sort((a,b)=>b.finished-a.finished)
  const active=records.filter(a=>!a.finished)
  return {library,media,records,history,active,reviewStates}
 },[])
 const mini=useLiveQuery(async()=>{
  const [days,cards,talks,reflections]=await Promise.all([db.days.orderBy('updated').reverse().toArray(),db.cards.orderBy('next').toArray(),db.talks.orderBy('updated').reverse().toArray(),db.reflections.toArray()])
  return {days,cards,talks,reflections}
 },[])
 const reviews=useMemo(()=>data?buildReviews(data.history,data.reviewStates,mini?.days):[],[data,mini?.days])
 const paperId=route.id&&['setup','audio'].includes(route.page)?route.id:route.id&&['result','essays'].includes(route.page)?data?.records.find(a=>a.id===route.id)?.paperId:undefined
 const paper=useLiveQuery(async()=>paperId?await db.papers.get(paperId):undefined,[paperId])
 const [online,setOnline]=useState(navigator.onLine)
 useEffect(()=>{
  let running=false
  const check=async()=>{if(running)return;running=true;try{await expirePending()}catch(e){notify(errorText(e))}finally{running=false}}
  const sync=()=>{setOnline(navigator.onLine);void check()}
  window.addEventListener('online',sync);window.addEventListener('offline',sync);window.addEventListener('focus',sync)
  const t=setInterval(check,2200)
  void check()
  return ()=>{clearInterval(t);window.removeEventListener('online',sync);window.removeEventListener('offline',sync);window.removeEventListener('focus',sync)}
 },[])
 if(!data||!mini)return <Loading/>
 const selected=route.page==='daily'?'home':route.page==='speaking'?'training':route.page==='setup'||route.page==='audio'?'library':route.page==='result'?'history':route.page
 const canStudy=route.page!=='setup'&&route.page!=='audio'||paper?.id===route.id
 return <StudyCtx.Provider value={{...app,...data,...mini,reviews,paper:paper?.id===paperId?paper:undefined}}>
  <div className="studio">
   <header className="study-header"><div>
    <button className="home-link" aria-label="IELTS TRAINER 首页" onClick={()=>go({page:'home'})}><Brand/></button>
    <nav aria-label="主导航">{tabs.map(([page,name])=><button key={page} className={selected===page?'selected':''} aria-current={selected===page?'page':undefined} onClick={()=>go({page})}>{name}</button>)}</nav>
    <button className={'settings-link'+(route.page==='settings'?' selected':'')} onClick={()=>go({page:'settings'})} aria-label="设置与备份">
     <span className={'net '+(pwa.cached?'cached':'')}><i/>{pwa.cached?online?'离线就绪':'离线使用中':pwa.progress!==undefined?'缓存 '+pwa.progress+'%':pwa.error?'缓存待查':pwa.secure?'本机存储':'局域网体验'}</span><Icon name="settings" size={20}/>
    </button>
   </div></header>
   <main className="study-body" key={JSON.stringify(route)}>
    {!canStudy?(data.library.some(p=>p.id===route.id)?<Loading/>:<div className="loading">请先在题库中导入这套试卷。<button onClick={()=>go({page:'library'})}>返回题库</button></div>)
    :route.page==='daily'?<Daily/>:route.page==='training'?<Training/>:route.page==='materials'?<Materials/>:route.page==='speaking'?<Speaking/>:route.page==='library'?<Library/>:route.page==='setup'?<Setup/>:route.page==='review'?<Review/>:route.page==='settings'?<Settings/>:route.page==='audio'?<AudioManager/>:route.page==='history'?<History/>:route.page==='result'?<Result/>:route.page==='essays'?<Essays/>:route.page==='statistics'?<Statistics/>:<Home/>}
   </main>
   <footer className="study-foot"><span>IELTS TRAINER　·　个人机考训练工具，与 IELTS 官方机构无隶属关系</span><button onClick={()=>go({page:'settings'})}>本地数据与备份 <Icon name="next" size={14}/></button></footer>
  </div>
 </StudyCtx.Provider>
}
