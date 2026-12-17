import {Component,useState,useEffect,useRef,useCallback,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {useLiveQuery} from 'dexie-react-hooks'
import type {Preferences,Route} from './core/types'
import {defaults} from './core/types'
import {currentSession,db,getPrefs,updatePrefs} from './core/db'
import {boot} from './core/local'
import {errorText} from './core/util'
import {usePWA} from './pwa'
import {AppCtx,Btn,Loading,Tool} from './ui/common'
import {Brand} from './ui/Icon'
import './ui/base.css'
import {ExamHost} from './exam/Exam'
import {Study} from './study/Study'

class Boundary extends Component<{children:ReactNode},{error?:Error}>{
 state:{error?:Error}={}
 static getDerivedStateFromError(error:Error){return {error}}
 render(){
  if(!this.state.error)return this.props.children
  return <div className="loading"><Brand/><h2>页面未能显示</h2><p>{this.state.error.message}</p><p>可重新载入本地记录，或返回首页恢复练习。</p><div className="actions"><Btn onClick={()=>location.reload()}>重新载入</Btn><Btn onClick={()=>{currentSession('');history.replaceState({page:'home'},'');location.reload()}}>返回首页</Btn></div></div>
 }
}
function App(){
 const [ready,setReady]=useState(false),[status,info]=useState('正在打开本地题库…'),[failure,fail]=useState('')
 const [route,set]=useState<Route>({page:'home'}),current=useRef(route),[toast,say]=useState(''),timer=useRef(0)
 const prefs=useLiveQuery(getPrefs,[],defaults),pwa=usePWA()
 const notify=useCallback((text:string)=>{
  clearTimeout(timer.current);say(text);timer.current=window.setTimeout(()=>say(''),6200)
 },[])
 const settings=useCallback((patch:Partial<Preferences>)=>{void updatePrefs(patch).catch(e=>notify(errorText(e)))},[notify])
 const go=useCallback((next:Route)=>{
  const previous=current.current
  const replace=previous.page==='exam'||previous.page===next.page||next.page==='home'
  if(next.page==='exam'&&next.id){say('');currentSession(next.id)}
  else currentSession('')
  history[replace?'replaceState':'pushState'](next,'')
  current.current=next;set(next);window.scrollTo(0,0)
 },[])
 useEffect(()=>{
  let alive=true
  boot(info).then(async msg=>{
   if(!alive)return
   const saved=history.state?.page==='exam'&&history.state.id||currentSession()
   const active=saved?await db.attempts.get(saved):undefined
   let next:Route=history.state?.page&&history.state.page!=='exam'?history.state:{page:'home'}
   if(active&&!active.finished&&(!history.state||history.state.page==='exam'))next={page:'exam',id:active.id}
   if(active?.finished&&history.state?.page==='exam'){
    const linked=active.series?await db.attempts.where('series').equals(active.series).filter(t=>!t.finished).first():undefined
    next=linked?{page:'exam',id:linked.id}:{page:'result',id:active.id}
   }
   current.current=next;set(next);history.replaceState(next,'');setReady(true)
   if(msg)notify(msg)
  }).catch(e=>fail(errorText(e)))
  const back=(e:PopStateEvent)=>{
   if(current.current.page==='exam'){
    history.pushState(current.current,'');window.dispatchEvent(new Event('trainer:exit'));return
   }
   const next=e.state?.page&&e.state.page!=='exam'?e.state:{page:'home'}
   current.current=next;set(next);window.scrollTo(0,0)
  }
  const problem=(e:Event)=>notify((e as CustomEvent).detail)
  window.addEventListener('popstate',back);window.addEventListener('trainer:storage',problem)
  return ()=>{alive=false;window.removeEventListener('popstate',back);window.removeEventListener('trainer:storage',problem)}
 },[])
 useEffect(()=>{
  document.title=(route.page==='exam'?'Exam':route.page==='home'?'学习首页':'个人训练')+' · IELTS TRAINER'
  document.documentElement.lang=route.page==='exam'?'en':'zh-CN'
 },[route.page])
 if(failure)return <div className="loading"><Brand/><h2>无法打开本地数据库</h2><p>{failure}</p><p>请使用普通浏览窗口，允许此站点保存本地数据。不要清除原有数据。</p><Btn onClick={()=>location.reload()}>重试</Btn></div>
 if(!ready)return <div className="boot"><Brand/><Loading>{status}</Loading></div>
 return <AppCtx.Provider value={{go,notify,settings,pwa,route,prefs}}>
  {route.page==='exam'&&route.id?<ExamHost id={route.id} key={route.id}/>:<Study/>}
  {toast&&<div className="toast" role="status">{toast}<Tool label="关闭提示" icon="cross" size={16} onClick={()=>say('')}/></div>}
 </AppCtx.Provider>
}
createRoot(document.getElementById('root')!).render(<Boundary><App/></Boundary>)
