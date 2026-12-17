import {useEffect,useState} from 'react'
import {useLiveQuery} from 'dexie-react-hooks'
import {useStudy,Btn,Title,Modal,Loading,Empty,Progress} from '../ui/common'
import {Icon} from '../ui/Icon'
import {dateKey,clock,fullDate,errorText,saveFile,uid} from '../core/util'
import {db} from '../core/db'
import {Mic} from './Mic'
import {method,methods,talkEvidence,soundEvidence} from './agenda'
import {DailyGate,ready,useJournal,flushMini} from './journal'
import {makeTalk,speechAspects,talkPosition,talkTime,talkSequence} from './talking'
import {protectedPapers} from './sprint'
import type {Talk} from './types'
import sets from './speaking.json'
export function Speaking(){
 const info=useStudy()
 const {route,go,talks,notify,library}=info
 const t=talks.find(t=>t.id===route.id)
 const [gate,show]=useState(false),[busy,lock]=useState(false)
 const paper=useLiveQuery(()=>route.paperId?db.papers.get(route.paperId):undefined,[route.paperId])
 if(t)return t.finished?<TalkReview key={t.id} t={t}/>:<SpeakNow key={t.id} initial={t}/>
 if(route.id)return <Empty icon="mic" title="正在查找本机口语记录"><Btn onClick={()=>go({page:'training'})}>返回专项</Btn></Empty>
 if(route.paperId&&!paper&&library.some(c=>c.id===route.paperId))return <Loading/>
 const part=([1,2,3].includes(route.part??0)?route.part:0) as Talk['part']
 const name=part?'口语 Part '+part:'口语全程模拟'
 const seen=paper?.speaking&&talks.some(t=>t.paperId===paper.id&&(!t.part||!part||part===t.part))
 const usePaper=paper?.speaking&&(!seen||!route.planDate)
 const own=sets.sets.find(s=>!talks.some(t=>t.topicId===s.id))??sets.sets[talks.length%sets.sets.length]
 const chosen=usePaper?paper!.speaking!:undefined
 const source=chosen?paper!.id+' · PDF '+chosen.page:'独立原创 · '+own.id
 const isKnown=chosen?seen:talks.some(t=>t.topicId===own.id&&(!t.part||!part||part===t.part))
 async function enter(){
  if(ready(info).required(route)){show(true);return}
  if(busy)return
  lock(true)
  try{
   const set=chosen?{first:chosen.first,prompt:chosen.prompt,cues:chosen.cues,last:chosen.last}:{first:own.part1,prompt:own.part2.prompt,cues:[...own.part2.clues,own.part2.explain],wrap:own.part2.wrap,last:own.part3}
   const t=makeTalk(set,part,Math.max(1,sets.sets.indexOf(own)+1),source+' · '+(part?'Part '+part:'三部分'),chosen?paper!.id:undefined,route.planDate)
   t.topicId=chosen?.id??own.id;t.exposed=!!isKnown
   await db.talks.add(t)
   go({page:'speaking',id:t.id})
  }catch(e){notify(errorText(e));lock(false)}
 }
 return <><Title subtitle={source} actions={<Btn icon="left" onClick={()=>go({page:'training'})}>返回专项</Btn>}>{name}</Title>
  <div className="two-col">
   <section className="panel stack"><h2>逐题开口，结束后只改一点</h2>
   <p>题目逐道显示。按“下一问”切换，阶段到时会自动推进。计时从开始作答算起，离开页面继续走时。可不录音，直接用自己的声音回答。</p>
   <p className="hint">口语真考由考官主持。此处采用计时自练，问题和追问固定，不会自动听懂你的回答或给出分数。{chosen?'教材提供口语示例题，卡片后另加一道原创简短追问。':''}</p>
   <p className="notice">录音需手动开启，仅保存在本机。结束后选择想修正的一个问题，用同一段内容再说一次。</p>
   {isKnown&&<p className="hint">此前已练过这组题，本次记为复练。</p>}
   {seen&&!chosen&&<p className="hint">教材口语已接触过，已切换到原创备用题。</p>}
   {chosen&&!route.planDate&&protectedPapers.includes(paper!.id)&&<p className="notice">本套口语预留给每周测评。如现在使用，周测优先换题。</p>}
   <Btn styleType="primary" icon="mic" disabled={busy} onClick={enter}>开始口语计时</Btn></section>
   <section className="panel"><h2>本轮时限</h2><dl className="facts">{talkSequence({part}).map(t=><div key={t.label}><dt>{t.label}</dt><dd>{clock(t.seconds*1000)}</dd></div>)}</dl></section>
  </div>
  {gate&&<DailyGate next={route} close={()=>{show(false);go({page:'training'})}}/>}
 </>
}
function SpeakNow({initial}:{initial:Talk}){
 const {view:t,patch,ref}=useJournal(initial)
 const [now,tick]=useState(Date.now),[confirm,ask]=useState(false)
 const [recording,status]=useState(false)
 const elapsed=talkTime(t,now),stage=talkPosition(t,elapsed)
 const over=stage.end||!!t.ended
 const current=t.phase===stage.index?Math.min(t.question??0,stage.items.length-1):0
 const isCue=stage.n===2&&stage.label!=='Part 2 · Follow-up'
 useEffect(()=>{
  const timer=setInterval(()=>tick(Date.now()),300)
  return ()=>clearInterval(timer)
 },[])
 useEffect(()=>{
  if(stage.end&&!ref.current.ended)patch({ended:t.started+stage.duration*1000,seconds:stage.duration})
  else if(!over&&(stage.index!==t.phase||stage.n===3&&!t.followShown))patch({phase:stage.index,question:0,...(stage.n===3?{followShown:true}:{})})
 },[stage.index,stage.end])
 const {go}=useStudy()
 async function finish(){
  const time=Date.now()
  patch({finished:time,updated:time,seconds:Math.round(talkTime(ref.current,time)/1000)})
  await flushMini()
  go({page:'speaking',id:t.id})
 }
 const first=stage.items[current]
 return <><Title subtitle={t.topic} actions={<Btn icon="exit" onClick={()=>go({page:'training'})}>离开 · 继续计时</Btn>}>{over?'记录本次表现':'口语计时'}</Title>
  <div className="two-col">
   <section className="panel stack speak-stage">
    {over?<><h2>{stage.end?'本轮时间到':'本轮已结束'} · {clock(elapsed)}</h2>
      <label className="switch"><input type="checkbox" checked={t.rehearsed} onChange={e=>patch({rehearsed:e.target.checked})}/>我已实际开口作答</label>
      {t.followShown&&<label className="switch"><input type="checkbox" checked={!!t.followConfirmed} onChange={e=>patch({followConfirmed:e.target.checked})}/>我已独立作答 Part 3 追问</label>}
      <label className="field-label">首答原话 · 评追问时记下 Part 3 的一句解释<textarea rows={3} value={t.answerNote??''} onChange={e=>patch({answerNote:e.target.value})} placeholder="摘录实际说过的一句话，可另附录音时间。"/></label>
      <p className="hint">未开口也可保存记录，四科测评会保留待完成状态。时长不用于评分。</p>
      <Btn styleType="primary" icon="right" onClick={finish} disabled={recording}>保存并复盘</Btn></>:
     <><div className="panel-top"><h2>{stage.label}</h2><strong className="speech-clock">{clock(stage.remaining*1000)}</strong></div>
      <Progress value={stage.seconds-stage.remaining} max={stage.seconds}/>
      <p>{stage.guide}</p>
      <div className="speaking-card" lang="en"><h3>{first}</h3>
       {isCue&&<><p>You should say:</p><ul>{t.set?.cues.map(c=><li key={c}>{c}</li>)}</ul></>}
      </div>
      {!isCue&&stage.items.length>1&&<div className="actions"><Btn disabled={current===0} onClick={()=>patch({question:current-1})}>上一问</Btn>
       <span>{current+1} / {stage.items.length}</span><Btn icon="next" styleType="primary" disabled={current===stage.items.length-1} onClick={()=>patch({question:current+1})}>下一问</Btn></div>}
      {isCue&&<label className="field-label">关键词便签<textarea rows={3} value={t.notes} onChange={e=>patch({notes:e.target.value})} lang="en" spellCheck={false}/></label>}
      <Btn onClick={()=>ask(true)}>提前结束</Btn></>}
   </section>
   <aside className="panel stack">
    <Mic id={t.id} label="首轮录音" readonly={over} running={status}/>
    <div><h3>全程进度 · {clock(elapsed)} / {clock(stage.duration*1000)}</h3><dl className="facts">{talkSequence(t).map((p,i)=><div key={p.label}><dt>{i===stage.index&&!over?'▶ ':''}{p.label}</dt><dd>{clock(p.seconds*1000)}</dd></div>)}</dl></div>
   </aside>
  </div>
  {confirm&&<Modal title="提前结束本轮口语" close={()=>ask(false)} actions={<><Btn onClick={()=>ask(false)}>继续回答</Btn><Btn styleType="primary" onClick={()=>{patch({ended:Date.now(),seconds:Math.round(elapsed/1000)});ask(false)}}>结束并记录</Btn></>}><p>将停止计时和录音，并保留本轮便签。</p></Modal>}
 </>
}
function TalkReview({t}:{t:Talk}){
 const {go,notify}=useStudy()
 const [draft,set]=useState(t),[saved,show]=useState(false)
 const edit=(change:Partial<Talk>)=>{set(s=>({...s,...change}));show(false)}
 const focus=method(draft.goal||'S-flow')
 async function save(){
  try{
   await db.talks.update(t.id,{ratings:draft.ratings,feedback:draft.feedback,goal:draft.goal,met:draft.met,firstHeard:draft.firstHeard,listenerFeedback:draft.listenerFeedback,answerNote:draft.answerNote,reviewed:Date.now(),updated:Date.now(),revision:t.revision+1})
   show(true)
  }catch(e){notify(errorText(e))}
 }
 return <><Title subtitle={t.topic+' · '+fullDate(t.finished)+' · 实际计时 '+clock(t.seconds*1000)+(t.rehearsed?'':' · 未确认开口')} actions={<><Btn icon="home" onClick={()=>go({page:'home'})}>继续今日安排</Btn><Btn onClick={()=>go({page:'speaking',part:t.part,paperId:t.paperId})}>再练一次</Btn></>}>口语复盘</Title>
  <div className="two-col">
   <section className="panel stack"><h2>回听首答，定位一个问题</h2>
    <Mic readonly id={t.id} label="首轮录音" onHear={draft.firstHeard?undefined:()=>edit({firstHeard:true})}/>
    <details><summary>本轮题目和准备便签</summary><div className="speaking-card" lang="en">
     {t.part<=1&&t.set?.first.map(q=><p key={q}>{q}</p>)}
     {(!t.part||t.part===2)&&<><h3>{t.set?.prompt}</h3><ul>{t.set?.cues.map(c=><li key={c}>{c}</li>)}</ul></>}
     {(!t.part||t.part===3)&&t.set?.last.map(q=><p key={q}>{q}</p>)}
     {t.notes&&<p>{t.notes}</p>}</div></details>
    <label className="field-label">首答原话 · 英文短句（至少三个词）<textarea rows={3} value={draft.answerNote??''} onChange={e=>edit({answerNote:e.target.value})}/></label>
    <label className="field-label">下一轮只改一件事<select value={draft.goal??''} onChange={e=>edit({goal:e.target.value,met:undefined})}><option value="">选一个方向</option>{methods.filter(a=>a.skill==='S'&&(!t.part||a.tag.includes('S'+t.part))&&(a.id!=='S-extend'||t.part===3||t.followShown&&t.followConfirmed)).map(a=><option key={a.id} value={a.id}>{a.label}</option>)}</select></label>
    {draft.goal&&<div className="teach-tip"><strong>{focus.lead}</strong><p>{focus.evidence}</p></div>}
    {!t.part&&!(t.followShown&&t.followConfirmed)&&<p className="hint">未确认独立回答 Part 3，本次不能验证抽象追问。</p>}
    {draft.goal==='S-extend'&&<p className="hint">请在首答原话中记录你回答的追问及本人的解释。</p>}
    {draft.goal==='S-sound'&&<label className="field-label">录下他人对首答发音的具体反馈（已回听可略过）<textarea rows={2} value={draft.listenerFeedback??''} onChange={e=>edit({listenerFeedback:e.target.value})}/></label>}
    <Mic id={t.id+'-again'} label="不限时重说 · 第二次录音"/>
    <label className="field-label">第二次是怎么改的<textarea rows={3} value={draft.feedback} onChange={e=>edit({feedback:e.target.value})} placeholder="写出改过的短句，或记下录音中的时间位置。"/></label>
    {draft.goal&&<div className="mini-options"><button aria-pressed={draft.met===true} onClick={()=>edit({met:true})}>首答已有证据</button><button aria-pressed={draft.met===false} onClick={()=>edit({met:false})}>新题还要练</button></div>}
    {draft.met!==undefined&&<p className="hint">{!draft.rehearsed?'未确认开口，保留反思，待新题验证。':draft.exposed?'已见题卡，仅作复练。':draft.goal==='S-sound'&&!soundEvidence(draft)?'待证。请回听首轮录音或记录他人对发音的反馈。':!talkEvidence(draft)?'待证。请补记首答英文原话，第二次的说法另存。':'已留首答依据，下一训练日按新话题核对。'}</p>}
    <div className="actions"><Btn icon="save" styleType="primary" onClick={save}>保存口语反思</Btn>{saved&&<span className="success">已保存</span>}</div>
   </section>
   <section className="panel stack"><h2>四项自评</h2><p className="hint">按首轮表现选择。下列观察点供自己回听时参考，应用不推断口语分数。</p>
    {speechAspects.map(([label,guide,goal],i)=><div key={label} className="talk-rating"><h3>{label}</h3><p>{guide}</p><select aria-label={label} value={draft.ratings[i]} onChange={e=>edit({ratings:draft.ratings.map((v,j)=>j===i?e.target.value:v),...(e.target.value==='待改进'&&!draft.goal?{goal,met:false}:{})})}><option value="">未自评</option><option>待改进</option><option>偶尔做到</option><option>能稳定做到</option></select></div>)}
    <Btn icon="save" onClick={save}>保存四项自评</Btn>{saved&&<span className="success">已保存</span>}
   </section>
  </div>
 </>
}
