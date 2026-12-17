import {useEffect,useRef,useState} from 'react'
import type {Paper} from '../bank'
import type {Attempt,Contrast} from '../core/types'
import {sections} from '../core/types'
import {clock,isAssigned,qNum,qPart,answeredCount,distinct,parts,isMulti} from '../core/util'
import {studyTime} from '../core/scoring'
import {remaining} from '../core/session'
import {Brand,Icon,type Glyph} from '../ui/Icon'
import {Modal,Tool,useApp} from '../ui/common'
import {Volume} from './Audio'

export type Popup='options'|'contrast'|'text'|'review'|'submit'|'exit'|'messages'|'keys'|'clear'|''
export type Pop=(value:Popup)=>void
function Timer({attempt:a}:{attempt:Attempt}){
 const [now,time]=useState(Date.now),[detailed,show]=useState(true)
 useEffect(()=>{const t=setInterval(()=>time(Date.now()),500);return ()=>clearInterval(t)},[])
 const left=remaining(a,Math.max(now,a.audio?.ended??0))
 const review=!!a.audio?.ended&&(a.mode==='mock'||a.mode==='probe')
 if(!Number.isFinite(left))return <span className="timer elapsed">{clock(studyTime(a,now))}</span>
 return <button aria-label="Time remaining" title="Time remaining" className={'timer'+(left<=60000||!review&&left<=300000?' low':'')}
  onClick={()=>show(!detailed)}>{review&&<span>Check your answers · </span>}{detailed||left<60000?clock(left):Math.ceil(left/60000)+' minutes left'}</button>
}
export function Top({a,pop,toggleNotes,notes,flag,playing,blocked}:{a:Attempt;playing:boolean;blocked:boolean;pop:Pop;toggleNotes:()=>void;notes:boolean;flag:()=>void}){
 const {prefs}=useApp()
 return <header className="exam-header" inert={blocked}>
  <Brand exam/>
  <div className="identity"><strong>{prefs.name||'Test taker ID'}</strong>
   <div>{a.audio?<><Icon name="sound" size={13}/>{a.narrated?'Synthetic narration':a.audio.ended?'Check your answers':playing?'Audio is Playing':a.audio.begun?'Audio paused':'Listening'}</>:a.silent?'Text-only practice':sections[a.subject]}</div>
  </div>
  <Timer attempt={a}/>
  <div className="exam-tools">{a.audio&&<Volume/>}
   <Tool icon="flag" label={a.flags.includes(a.active)?'Unflag question':'Flag for review'} aria-pressed={a.flags.includes(a.active)} onClick={flag}/>
   <span className="connection" title="Saved locally" aria-label="Saved locally"><Icon name="wifi" size={27} weight={3.1}/></span>
   <Tool icon="bell" label="Messages" size={25} weight={1.5} onClick={()=>pop('messages')}/>
   <Tool icon="menu" label="Options" size={25} weight={3.1} onClick={()=>pop('options')}/>
   <Tool icon="notes" label={notes?'Hide notes':'Show notes'} size={23} weight={1.75} onClick={toggleNotes}/>
  </div>
 </header>
}
export function Navigation({a,jump,flag,pop,review=false,paper,blocked}:{a:Attempt;paper:Paper;blocked:boolean;jump:(id:string)=>void;flag:(id:string)=>void;pop:Pop;review?:boolean}){
 const part=qPart(a.active),groups=distinct(a.ids.map(qPart)),list=useRef<HTMLDivElement>(null)
 const clusters=a.subject==='W'?a.ids.map(id=>[id]):parts(paper,a.subject).flatMap(s=>s.groups.flatMap(g=>{
  const selected=g.questions.filter(q=>a.ids.includes(q.id)).map(q=>q.id)
  return isMulti(g)?(selected.length?[selected]:[]):selected.map(id=>[id])
 }))
 const idx=clusters.findIndex(set=>set.includes(a.active))
 useEffect(()=>{
  const el=list.current?.querySelector<HTMLElement>('[aria-current="true"]')
  if(el&&list.current&&list.current.scrollWidth>list.current.clientWidth)el.scrollIntoView({block:'nearest',inline:'nearest'})
 },[a.active])
 return <footer className="exam-footer" inert={blocked}>
  <nav className="arrows" aria-label="Previous / next question">
   <Tool label="Previous" icon="left" size={29} weight={4.5} disabled={idx===0&&!review} onClick={()=>jump(review?a.active:clusters[idx-1][0])}/>
   <Tool label="Next" icon="right" size={29} weight={4.5} disabled={review} onClick={()=>clusters[idx+1]?jump(clusters[idx+1][0]):pop('review')}/>
  </nav>
  <nav className="numbers" aria-label="Questions" ref={list}>
   {groups.map(n=>{
    const ids=a.ids.filter(id=>qPart(id)===n),current=n===part&&!review
    const count=ids.filter(id=>isAssigned(a,id)).length
    return <div key={n} className={'nav-part'+(current?' active':'')+(a.subject==='W'?' writing-part':'')}>
     <button className={'part-tab'+(count===ids.length?' complete':'')} aria-current={current&&a.subject==='W'?'true':undefined} aria-label={'Part '+n+'. '+count+' of '+ids.length+' attempted'} onClick={()=>jump(ids[0])}>
      <span>Part {n}</span>{!current&&<span>{count} of {ids.length}</span>}{!current&&ids.some(id=>a.flags.includes(id))&&<Icon fill name="flag" size={12}/>}
     </button>
     {current&&a.subject!=='W'&&<div className="qnums">{clusters.filter(set=>qPart(set[0])===n).map(set=>{
      const id=set[0],label=set.map(qNum).join('–'),flagged=set.some(id=>a.flags.includes(id))
      const filled=set.filter(id=>isAssigned(a,id)).length,status=filled===set.length?'answered':filled?'partial':''
      return <button type="button" key={id}
       aria-label={'Question '+label+(status==='answered'?' Answered':status?' Partly answered':' Not attempted')+(flagged?' Flagged':'')}
       aria-current={set.includes(a.active)?'true':undefined} className={status+(flagged?' flagged':'')}
       onContextMenu={e=>{e.preventDefault();flag(set.find(id=>a.flags.includes(id))??id)}} onClick={()=>jump(id)}>
       <span>{label}</span>{flagged&&<i/>}
      </button>
     })}</div>}
    </div>
   })}
  </nav>
  <Tool className={'review-check'+(review?' dark':'')} icon="check" size={22} label="Review your answers" weight={4.5} onClick={()=>pop(review?'submit':'review')}/>
 </footer>
}
export function ReviewPage({a,pop,jump}:{a:Attempt;pop:Pop;jump:(id:string)=>void}){
 return <main className="review-page">
  <section><div><span>Check your answers before submitting.</span><button className="black" onClick={()=>pop('submit')}><Icon name="send" size={16}/> Next</button></div></section>
  <article><h2>Review your answers</h2><p>{answeredCount(a)} of {a.ids.length} attempted · {a.flags.length} flagged for review</p>
  {distinct(a.ids.map(qPart)).map(n=><div key={n}><h3>Part {n}</h3><div className="review-grid">
    {a.ids.filter(id=>qPart(id)===n).map(id=><button key={id} onClick={()=>jump(id)} className={isAssigned(a,id)?'done':''}>
     {a.subject==='W'?'Task ':''}{qNum(id)}{a.flags.includes(id)&&<Icon name="flag" size={13} fill/>}</button>)}
   </div></div>)}
   <div className="answer-legend"><span>Answered</span><span>Not attempted</span><span><Icon name="flag" size={14} fill/> Flagged</span></div>
  </article>
 </main>
}
export function Options({screen,pop,fullscreen,changeFullscreen}:{screen:Popup;pop:Pop;fullscreen:boolean;changeFullscreen:()=>void}){
 const {prefs,settings}=useApp()
 const row=(icon:Glyph,text:string,action:()=>void,selected?:boolean,red=false)=><button key={text} className={red?'red':''} onClick={action} aria-pressed={selected}>
  <Icon name={icon} size={22}/><span>{text}</span>{selected!==false&&<Icon name={selected?'check':'next'} size={20} weight={3.4}/>}
 </button>
 const colours:[Contrast,string][]=[['light','Black on white'],['dark','White on black'],['yellow','Yellow on black'],['paper','Black on cream']]
 const sizes:[number,string][]=[[16,'Regular'],[18,'Large'],[20,'Extra large']]
 return <div className="options-screen" role="dialog" aria-modal="true" aria-label="Test options">
  <header>{screen!=='options'&&<button className="back" onClick={()=>pop('options')}><Icon name="prev"/> Options</button>}
   <h1>{screen==='contrast'?'Contrast':screen==='text'?'Text size':'Options'}</h1>
   <Tool icon="cross" size={22} weight={4} label="Close options" onClick={()=>pop('')}/></header>
   <div className="options-body">
   {screen==='options'?<>
    {row('send','Go to submission page',()=>pop('review'),undefined,true)}
    <div>{row('contract','Contrast',()=>pop('contrast'))}{row('zoom','Text size',()=>pop('text'))}</div>
    <div>{row(fullscreen?'shrink':'full',fullscreen?'Exit full screen':'Full screen',changeFullscreen)}
      {row('keyboard','Keyboard shortcuts',()=>pop('keys'))}
      {row('trash','Clear current answer',()=>pop('clear'))}
      {row('exit','Save and exit',()=>pop('exit'))}</div>
   </>:screen==='contrast'?<div>{colours.map(([value,name])=>row('contract',name,()=>settings({contrast:value}),prefs.contrast===value))}</div>:
   <div>{sizes.map(([value,name])=>row('zoom',name,()=>settings({size:value}),prefs.size===value))}</div>}
   </div>
 </div>
}
export function Confirm({a,screen,pop,submit,exit,clear}:{a:Attempt;screen:Popup;pop:Pop;submit:()=>void;exit:()=>void;clear:()=>void}){
 const back=()=>pop('')
 const pending=a.ids.length-answeredCount(a)
 if(screen==='messages')return <Modal title="Messages" close={back} english actions={<button className="black" onClick={back}>Close</button>}>
  <p>{sections[a.subject]} · {a.paperTitle}</p>
  <p>{a.deadline?'Time remaining: '+clock(remaining(a)):'This practice is untimed.'}</p>
  <p>Your changes are saved on this device.</p></Modal>
 if(screen==='keys')return <Modal title="Keyboard shortcuts" close={back} english actions={<button className="black" onClick={()=>pop('options')}>Back</button>}>
  <dl><dt>Alt + ← / →</dt><dd>Previous / next question</dd><dt>Alt + F</dt><dd>Flag the current question for review</dd><dt>Alt + N</dt><dd>Show / hide notes</dd><dt>Tab / Shift + Tab</dt><dd>Move between controls</dd><dt>Enter</dt><dd>Next answer field</dd><dt>Esc</dt><dd>Close an open menu</dd></dl></Modal>
 if(screen!=='submit'&&screen!=='exit'&&screen!=='clear')return null
 const stop=screen==='exit',del=screen==='clear'
 return <Modal title={stop?'Save and exit?':del?'Clear this answer?':'Submit your answers?'} english close={back} actions={<>
  <button onClick={back}>{del?'Cancel':'Return to test'}</button>
  <button className="black" onClick={stop?exit:del?clear:submit}>{stop?'Save and exit':del?'Clear answer':'Submit'}</button></>}>
  {stop?<p>Your work will be saved on this device.{a.deadline?' The timer will continue to run after you leave.':''}</p>:del?<p>The answer to {a.subject==='W'?'Task':'question'} {qNum(a.active)} will be removed.</p>:<>
   {a.mode!=='dictation'&&<p>{pending===0?'All questions have been attempted.':pending+' of '+a.ids.length+' not attempted.'} {a.flags.length>0&&a.flags.length+' flagged for review.'}</p>}
   <p>You cannot change your answers once you submit.{a.full&&a.subject!=='W'?' The next section will start immediately.':''}</p>
  </>}
 </Modal>
}
