import {useCallback,useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type PointerEvent} from 'react'
import type {Paper} from '../bank'
import type {AnswerMap,Attempt,Track} from '../core/types'
import {db,commitSection,currentSession,flush,persist} from '../core/db'
import {expired,finish,following,remaining,tick} from '../core/session'
import {clamp,errorText,qNum,qPart,parts} from '../core/util'
import {Icon} from '../ui/Icon'
import {Btn,Loading,Modal,useApp} from '../ui/common'
import {Questions} from './Questions'
import {Line,NotesContext,useNotes} from './Annotations'
import {Blocks} from './Blocks'
import {Writer} from './Writing'
import {Player} from './Audio'
import {Confirm,Navigation,Options,ReviewPage,Top,type Popup} from './Chrome'
import './exam.css'

type Loaded={initial:Attempt;paper:Paper;tracks:Track[]}
export function ExamHost({id}:{id:string}){
 const {go}=useApp()
 const [data,set]=useState<Loaded>(),[error,fail]=useState(''),[locked,deny]=useState(false)
 useEffect(()=>{
  let done=false,release:()=>void=()=>{}
  const load=async()=>{
   await flush()
   const initial=await db.attempts.get(id)
   if(!initial)throw Error('练习不存在，请重新选择试卷')
   if(initial.finished){if(!done)go({page:'result',id});return}
   const paper=await db.papers.get(initial.paperId)
   if(!paper)throw Error('请先恢复相应题库。已保存的作答仍在本机。')
   const tracks=(await db.tracks.bulkGet(initial.audio?.trackIds??[])).filter((t):t is Track=>!!t)
   if(initial.audio&&tracks.length!==initial.audio.trackIds.length)throw Error('未找到练习所需录音，请恢复备份。')
   if(!done){currentSession(id);set({initial:{...initial,lastTick:Math.min(Date.now(),initial.deadline||Infinity),paused:false},paper,tracks})}
  }
  if(navigator.locks)navigator.locks.request('ielts-'+id,{ifAvailable:true},async lock=>{
   if(done)return
   if(!lock){deny(true);return}
   const held=new Promise<void>(r=>{release=r})
   await load().catch(e=>fail(errorText(e)))
   if(!done)await held
  }).catch(e=>fail(errorText(e)))
  else load().catch(e=>fail(errorText(e)))
  return ()=>{done=true;release()}
 },[id])
 if(locked||error)return <div className="loading"><p>{error||'该练习已在另一个窗口打开，请先关闭原窗口。'}</p><Btn onClick={()=>go({page:'home'})}>返回首页</Btn></div>
 if(!data)return <Loading>正在恢复答题进度…</Loading>
 return <Exam key={data.initial.id} {...data}/>
}

function Exam({initial,paper,tracks}:Loaded){
 const {prefs,go,notify}=useApp()
 const [a,render]=useState(initial),latest=useRef(initial)
 const [screen,pop]=useState<Popup>(''),[busy,wait]=useState(false),[warning,warn]=useState(''),[fullscreen,full]=useState(!!document.fullscreenElement)
 const [short,resize]=useState(false),[playing,showPlayback]=useState(false),[gated,restrict]=useState(!!(initial.audio&&(initial.mode==='mock'||initial.mode==='probe')&&!initial.audio.ended))
 const root=useRef<HTMLDivElement>(null),body=useRef<HTMLDivElement>(null),left=useRef<HTMLElement>(null),right=useRef<HTMLElement>(null)
 const ending=useRef(false),dragging=useRef(false),scroll=useRef(initial.positions),pending=useRef(''),lastPart=useRef(0)
 const part=qPart(a.active),section=parts(paper,a.subject).find(s=>s.n===part),task=a.subject==='W'?paper.writing.find(t=>t.n===part):undefined
 const headingPairs=section?.groups.filter(g=>g.kind==='headings'&&g.control==='match').flatMap(g=>g.questions.filter(q=>a.ids.includes(q.id)).map(q=>[q.prompt?.match(/\b([A-Z])$/)?.[1]??'',q.id]))
 const headings=headingPairs?.length?Object.fromEntries(headingPairs):undefined
 const ids=a.ids.filter(id=>qPart(id)===part),first=qNum(ids[0]),last=qNum(ids.at(-1)!)
 const l=a.subject==='L',w=a.subject==='W',practiceAudio=!!a.audio&&a.mode!=='mock'&&a.mode!=='probe'
 const update=useCallback((patch:Partial<Attempt>)=>{
  const a=latest.current
  if(a.finished||ending.current||expired(a))return
  const b=tick(a,{...patch,positions:{...scroll.current}})
  latest.current=b;render(b);void persist(b)
 },[])
 const focus=useCallback((id:string)=>{if(latest.current.active!==id)update({active:id})},[update])
 const answer=useCallback((id:string,delta:AnswerMap)=>{
  if(latest.current.ids.includes(id))update({answers:{...latest.current.answers,...delta},active:id})
 },[update])
 const notes=useNotes(body,a.notes,part,value=>update({notes:value}))
 const submit=useCallback(async(reason:Attempt['submittedBy']='user')=>{
  if(ending.current)return
  ending.current=true;wait(true)
  try{
   const closed=finish(latest.current,paper,reason)
   const next=await commitSection(closed,following(closed,paper))
   latest.current=closed
   currentSession(next?.id??'')
   if(next){go({page:'exam',id:next.id});return}
   if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{})
   go({page:'result',id:closed.id})
  }catch(e){ending.current=false;wait(false);notify('提交未完成，已保留答题数据。'+errorText(e))}
 },[go,paper,notify])
 const exit=useCallback(async()=>{
  if(ending.current)return
  if(expired(latest.current)){void submit('timeout');return}
  update({paused:true});await flush()
  currentSession('')
  if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{})
  go({page:'home'})
 },[go,submit,update])
 const locate=useCallback((id:string)=>{
  if(!right.current||a.subject==='W')return
  const node=body.current?.querySelector<HTMLElement>('[data-q="'+CSS.escape(id)+'"]')
  if(!node)return
  const panel=node.closest<HTMLElement>('.scroll-pane')??right.current
  if(panel===left.current){
   const bank=right.current.querySelector('.kind-headings')
   if(bank)right.current.scrollTop+=bank.getBoundingClientRect().top-right.current.getBoundingClientRect().top-16
  }
  const group=node.closest('.question-group')
  const firstInGroup=group?.querySelector('[data-q]')===node
  const target=firstInGroup&&group&&node.getBoundingClientRect().top-group.getBoundingClientRect().top<panel.clientHeight-100?group:node.closest('.radio-question')??node
  const top=target.getBoundingClientRect().top-panel.getBoundingClientRect().top
  const stacked=group?.querySelector<HTMLElement>('.matching-layout:not(.alongside-passage)>.option-bank')
  const offset=stacked&&getComputedStyle(stacked).gridRowStart==='1'?stacked.offsetHeight+12:0
  panel.scrollTo({top:Math.max(0,panel.scrollTop+top-16-offset),behavior:'instant'})
  if(node.matches('input,select,button'))node.focus({preventScroll:true})
  const table=node.closest('.table-scroll')
  if(table&&table.scrollWidth>table.clientWidth)node.scrollIntoView({block:'nearest',inline:'nearest'})
 },[a.subject])
 const jump=useCallback((id:string,byAudio=false)=>{
  if(!latest.current.ids.includes(id))return
  const was=qPart(latest.current.active)
  pop('');notes.clear()
  if(qPart(id)!==was&&practiceAudio&&!byAudio)window.dispatchEvent(new CustomEvent('trainer:audio-part',{detail:qPart(id)}))
  if(was===qPart(id)){focus(id);requestAnimationFrame(()=>locate(id))}
  else{pending.current=id;focus(id)}
 },[focus,practiceAudio,locate,notes.clear])
 const flag=useCallback((id:string)=>{
  const x=latest.current.flags
  update({flags:x.includes(id)?x.filter(i=>i!==id):[...x,id]})
 },[update])
 const toggleFull=()=>{
  if(document.fullscreenElement)document.exitFullscreen().catch(()=>notify('Unable to exit full screen'))
  else if(root.current?.requestFullscreen)root.current.requestFullscreen().catch(()=>notify('Full screen is unavailable in this browser'))
  else notify('Full screen is unavailable in this browser')
  pop('')
 }
 const keep=useRef({jump,screen,notes,flag,submit,part})
 keep.current={jump,screen,notes,flag,submit,part}
 useLayoutEffect(()=>{
  const identifier=part+':'
  const firstLoad=!lastPart.current
  lastPart.current=part
  if(left.current)left.current.scrollTop=scroll.current[identifier+'left']||0
  if(right.current)right.current.scrollTop=scroll.current[identifier+'right']||0
  const id=pending.current;pending.current=''
  if(id&&id!==ids[0])requestAnimationFrame(()=>locate(id))
  else if(firstLoad&&!w&&scroll.current[identifier+'right']===undefined&&a.active!==a.ids[0])requestAnimationFrame(()=>locate(a.active))
 },[part])
 useEffect(()=>{
  const seen=new Set<number>()
  let timer=0,saveAt=Date.now()
  const check=()=>{
   const value=latest.current
   if(ending.current)return
   if(expired(value)){void keep.current.submit('timeout');return}
   if(Date.now()-saveAt>15000){update({});saveAt=Date.now()}
   const left=remaining(value)
   if(value.deadline&&left>0){
    for(const n of [1,5,10])if(left<=n*60000&&!seen.has(n)&&value.deadline-value.started>n*60000){
     seen.add(n);if(left>n*60000-7000){warn(n+' minute'+(n>1?'s':'')+' remaining');clearTimeout(timer);timer=window.setTimeout(()=>warn(''),4000)}break
    }
   }
  }
  check()
  const interval=setInterval(check,350)
  const onHide=()=>{if(!ending.current)update({paused:true})}
  const visibility=()=>{if(document.hidden)onHide();else{update({paused:false});check()}}
  const before=(e:BeforeUnloadEvent)=>{if(!ending.current&&latest.current.started&&!latest.current.finished){update({});e.preventDefault();e.returnValue=true}}
  const press=(e:KeyboardEvent)=>{
   const {screen,notes,jump,flag}=keep.current
   const active=latest.current.active
   if(document.querySelector('dialog[open],.audio-gate'))return
   if(e.key==='Escape'){
    if(screen)pop('')
    else if(notes.drawer)notes.toggle(false)
    return
   }
   if(e.altKey&&!screen){
    if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();jump(a.ids[a.ids.indexOf(active)+(e.key==='ArrowRight'?1:-1)])}
    if(e.key.toLowerCase()==='f'){e.preventDefault();flag(active)}
    if(e.key.toLowerCase()==='n'){e.preventDefault();notes.toggle(!notes.drawer)}
   }
  }
  const goTo=(e:Event)=>keep.current.jump((e as CustomEvent<string>).detail)
  const requestExit=()=>pop('exit'),fs=()=>full(!!document.fullscreenElement)
  const fit=()=>{
   const vp=window.visualViewport
   if(vp&&root.current&&vp.scale===1){
    root.current.style.setProperty('--viewport',vp.height+'px')
    resize(vp.height<450||vp.height<innerHeight-115)
   }
  }
  document.addEventListener('visibilitychange',visibility)
  document.addEventListener('fullscreenchange',fs)
  window.addEventListener('trainer:jump',goTo);window.addEventListener('trainer:exit',requestExit)
  window.addEventListener('pagehide',onHide);window.addEventListener('beforeunload',before);window.addEventListener('keydown',press)
  window.visualViewport?.addEventListener('resize',fit);fit()
  return ()=>{
   clearInterval(interval);clearTimeout(timer)
   document.removeEventListener('visibilitychange',visibility);document.removeEventListener('fullscreenchange',fs)
   window.removeEventListener('trainer:jump',goTo);window.removeEventListener('trainer:exit',requestExit)
   window.removeEventListener('pagehide',onHide);window.removeEventListener('beforeunload',before);window.removeEventListener('keydown',press)
   window.visualViewport?.removeEventListener('resize',fit)
  }
 },[a.id,update])
 useEffect(()=>{
  let lock:WakeLockSentinel|undefined,done=false
  async function request(){
   if(!prefs.wake||document.hidden||!navigator.wakeLock)return
   try{lock=await navigator.wakeLock.request('screen');if(done)await lock.release()}catch{/* battery or device policy */}
  }
  void request();document.addEventListener('visibilitychange',request)
  return ()=>{done=true;document.removeEventListener('visibilitychange',request);void lock?.release()}
 },[prefs.wake])
 const changeSplit=(value:number,commit:boolean)=>{
  const n=clamp(value,25,75)
  body.current?.style.setProperty('--ratio',n+'%')
  if(commit)update({split:n})
 }
 const split=(e:PointerEvent<HTMLDivElement>,commit=false)=>{
  if(!dragging.current||!body.current)return
  const v=body.current.getBoundingClientRect()
  const portrait=getComputedStyle(body.current).flexDirection==='column'
  changeSplit(portrait?(e.clientY-v.top)/v.height*100:(e.clientX-v.left)/v.width*100,commit)
 }
 const showOptions=['options','contrast','text'].includes(screen)
 const isReview=screen==='review'
 const guide=w?'You should spend about '+(part===1?20:40)+' minutes on this task. Write at least '+(part===1?150:250)+' words.':
  (l?a.silent?'Read the questions':'Listen':'Read the text')+' and answer '+(first===last?'question '+first:'questions '+first+'–'+last)+'.'
 return <div ref={root} lang="en" className={'exam theme-'+prefs.contrast+' subject-'+a.subject+(short?' compact':'')+(notes.drawer?' has-notes':'')} style={{'--reading-size':prefs.size+'px'} as CSSProperties}>
  <div className="exam-core">
   <Top a={a} blocked={gated||showOptions} playing={playing} pop={pop} flag={()=>flag(a.active)} notes={notes.drawer} toggleNotes={()=>notes.toggle(!notes.drawer)}/>
   {warning&&<div role="status" className="time-warning">{warning}</div>}
   {a.audio&&<Player attempt={a} playingChange={showPlayback} gatedChange={restrict} tracks={tracks} paper={paper} update={update} jumpPart={n=>{const target=a.ids.find(id=>qPart(id)===n);if(target&&qPart(latest.current.active)!==n)jump(target,true)}} finish={()=>void submit('audio')}/>}
   <div className="exam-work" hidden={isReview} inert={gated||showOptions}>
    {!l&&<div className="part-guide"><h2>Part {part}</h2><p>{guide}</p></div>}
    <NotesContext.Provider value={notes.ctx}>
    <div className={'exam-split'+(l?' listening':'')} ref={body} style={{'--ratio':a.split+'%'} as CSSProperties}>
     {!l&&<>
      <section ref={left} aria-label={w?'Task prompt':'Reading passage'} onScroll={e=>{scroll.current[part+':left']=e.currentTarget.scrollTop}} className={'paper-text scroll-pane'+(w?' task-prompt':'')+(headings?' heading-passage':'')}>
       {section&&<>{headings&&<div className="heading-help" data-heading-help/>}<h2><Line tag={'p'+part+'-title'} text={section.title}/></h2>
       <Blocks blocks={section.passage??[]} prefix={'p'+part} passage headings={headings}/></>}
       {task&&<Blocks blocks={task.prompt} prefix={task.id}/>}
      </section>
      <div role="separator" aria-label="Resize panels" aria-orientation="vertical" aria-valuenow={Math.round(a.split)} tabIndex={0} className="divider"
       onDoubleClick={()=>changeSplit(50,true)}
       onPointerDown={e=>{dragging.current=true;e.currentTarget.setPointerCapture(e.pointerId)}}
       onPointerMove={e=>split(e)} onPointerUp={e=>{split(e,true);dragging.current=false}}
       onPointerCancel={()=>{dragging.current=false;changeSplit(latest.current.split,false)}}
       onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();changeSplit(a.split+(e.key==='ArrowLeft'?-3:3),true)}}}>
       <span><Icon name="split" size={18} weight={2.7}/></span>
      </div>
     </>}
     <main ref={right} aria-label={w?'Writing editor':'Exam questions'} className="question-pane scroll-pane" onScroll={e=>{scroll.current[part+':right']=e.currentTarget.scrollTop}}>
      {l&&<div className="part-guide"><h2>Part {part}</h2><p>{guide}</p></div>}
      {section&&<Questions part={section} attempt={a} focus={focus} answer={answer}/>}
      {task&&<Writer key={task.id} id={task.id} n={part} value={a.answers[task.id]??''} change={v=>answer(task.id,{[task.id]:v})}/>}
     </main>
    </div>
    </NotesContext.Provider>
   </div>
   {isReview&&<ReviewPage a={a} pop={pop} jump={jump}/>}
   <Navigation a={a} blocked={gated||showOptions} paper={paper} flag={flag} jump={jump} pop={pop} review={isReview}/>
  </div>
  {notes.panel(item=>{
   const target=a.ids.find(id=>qPart(id)===item.part)
   if(target)jump(target)
   if(innerWidth<900)notes.toggle(false)
   requestAnimationFrame(()=>body.current?.querySelector('[data-set="'+CSS.escape(item.set)+'"]')?.scrollIntoView({block:'center',inline:'nearest'}))
  })}
  {notes.popup}
  {showOptions&&<Options screen={screen} pop={pop} fullscreen={fullscreen} changeFullscreen={toggleFull}/>}
  <Confirm a={a} screen={screen} pop={pop} submit={()=>void submit()} exit={()=>void exit()} clear={()=>{answer(a.active,{[a.active]:''});pop('')}}/>
  {busy&&<div className="exam-busy" role="status">Saving your answers…</div>}
 </div>
}
