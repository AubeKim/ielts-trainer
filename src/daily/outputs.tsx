import {useEffect,useRef,useState} from 'react'
import {useStudy,Btn,Empty,Tabs,Title,Modal} from '../ui/common'
import {Icon} from '../ui/Icon'
import {db} from '../core/db'
import {clock,dateKey,dayStart,errorText,fullDate,shortDate,uid,saveFile} from '../core/util'
import {wordCount,norm} from '../core/scoring'
import {method,methods,writingChart,dailyEvidence,soundEvidence} from './agenda'
import {reviewCard} from './core'
import type {Card,DayLog,DailyUnit,Expression,Carry} from './types'
import {Mic} from './Mic'
import type {Patch} from './journal'
export function ExpressionRows({unit,s}:{unit:DailyUnit;s:'W'|'S'}){
 const {cards,notify}=useStudy()
 const examples=s==='W'?[...unit.output.words,unit.output.frame]:[unit.output.speak.phrase]
 async function collect(e:Expression,index:number){
  const at=Date.now()
  try{
   const card:Card={...e,id:'EX-'+unit.n+'-'+s+'-'+index,added:at,next:dayStart(at,1),level:0,own:'',updated:at,unit:unit.n,topic:unit.topic}
   await db.cards.add(card)
   notify('已收进素材本，明天先试着自己用一次。')
  }catch(e){notify(errorText(e))}
 }
 return <div className="expression-list">{examples.map((e,i)=>{
  const present=cards.some(c=>c.id==='EX-'+unit.n+'-'+s+'-'+i)
  return <div key={e.phrase}><div><strong lang="en">{e.phrase}</strong><p>{e.meaning}</p><p lang="en">{e.example}</p></div><Btn icon={present?'check':'plus'} disabled={present} onClick={()=>void collect(e,i)}>{present?'已收藏':'收进素材本'}</Btn></div>
 })}</div>
}
function Target({v,s,patch,grading=false,chart=false}:{v:DayLog;s:'W'|'S';patch:Patch<DayLog>;grading?:boolean;chart?:boolean}){
 const row=v.targets?.[s]??{goal:s==='S'?'S-flow':chart?'W-overview':'W-support',passed:0,failures:0,from:0}
 const goal=method(row.goal)
 const locked=s==='W'?v.firstWriting!==undefined:v.firstSpeaking!==undefined
 function change(p:Partial<Carry>){
  patch(t=>{
   if(p.goal&&(s==='W'?t.firstWriting!==undefined:t.firstSpeaking!==undefined))return {}
   return {targets:{...t.targets,[s]:p.goal?{goal:p.goal,from:0,passed:0,failures:0}:{...(t.targets?.[s]??row),...p}}}
  })
 }
 return <div className="carry-target">
  {!grading?<><div className="panel-top"><h3>{row.from?'上次带来的问题':'这次只练一点'}</h3>
   <select aria-label="本轮改进目标" disabled={locked} value={row.goal} onChange={e=>change({goal:e.target.value})}>{methods.filter(a=>a.skill===s&&(s==='S'||a.tag.includes(chart?'W1':'W2'))).map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></div>
   {row.from>0&&<p className="hint">{dateKey(row.from)} · 最近独立完成 {Math.min(2,row.passed)} / 2 次{row.hint?'　'+row.hint:''}</p>}
   {row.from>0?<><p>{row.failures>=2?goal.afterTwoMisses:goal.lead}</p><p className="hint">{goal.transfer}</p></>:<p>{goal.transfer}</p>}</>:
   <><h3>回看刚才的首答 · {goal.label}</h3>
    <p>{goal.evidence}</p>
    <div className="mini-options"><button aria-pressed={row.met===true} onClick={()=>change({met:true})}>首答做到了</button><button aria-pressed={row.met===false} onClick={()=>change({met:false})}>仍需换题练</button></div>
    <label className="field-label">{row.met?s==='W'?'摘录首稿连续三个英文词以上，说明如何做到':'根据首答说明哪句话能证明这一点':'写下下次具体要改的地方'}<textarea rows={2} aria-label="自评依据" value={row.example??''} onChange={e=>change({example:e.target.value})} placeholder={s==='W'?'写下首稿原句，或记下最需要补足的细节。':'写一句原话、重听的时间位置或一个改法。'}/></label>
    {row.goal==='S-sound'&&<label className="field-label">别人对首答发音的具体反馈（已回听可略过）<textarea rows={2} value={row.listenerFeedback??''} onChange={e=>change({listenerFeedback:e.target.value})}/></label>}
    {row.met!==undefined&&!dailyEvidence(s,v)&&<p className="hint">待证。{s==='W'?'请在依据中保留首稿的原句或具体问题。':row.goal==='S-sound'&&!soundEvidence(row)?'请先回听首答，或记录听者反馈。':'需要首答英文原话和自评依据。'}可继续练习，缺少证据时不计为独立通过。</p>}
   </>}
 </div>
}
type Props={view:DayLog;unit:DailyUnit;patch:Patch<DayLog>;advance:()=>void}
export function DailyWriting({view:v,patch,advance,unit}:Props){
 const o=unit.output,marked=v.firstWriting!==undefined
 const target=v.targets?.W
 const min=v.budget===30?6:v.budget===45?10:15
 const adjust=v.rewrite??''
 const count=wordCount(v.writing),valid=wordCount(adjust)>=Math.min(10,min)&&norm(adjust)!==norm(v.writing)&&norm(adjust)!==norm(o.model)
 const ready=valid&&target?.met!==undefined
 return <div className="mini-grid outputs">
  <section className="panel stack">
   <div className="eyebrow">WRITING　·　{unit.en}</div><h2>用一小段回答问题</h2>
   <div className="speaking-card" lang="en">{o.task}</div>
   <p>{o.focus}</p>
   <Target v={v} s="W" patch={patch} chart={writingChart(o.focus)}/>
   {marked&&<><h3>示例片段</h3><blockquote className="example" lang="en">{o.model}</blockquote><p>{o.reason}</p><ExpressionRows unit={unit} s="W"/></>}
  </section>
  <section className="panel stack">
   <div className="panel-top"><h2>我的首稿</h2><small>{count} words</small></div>
   {marked?<div className="example mine" lang="en">{v.firstWriting}</div>:<>
    <textarea rows={10} value={v.writing} aria-label="微写作首稿" lang="en" autoComplete="off" autoCorrect="off" spellCheck={false} onChange={e=>patch({writing:e.target.value})} placeholder="Write one short paragraph in English."/>
    <p className="hint">建议写 {v.budget<60?'20–40':'45–80'} 词，最少 {min} 词。先交自己的段落，再对照表达和示例。</p>
    <Btn icon="right" styleType="primary" disabled={count<min} onClick={()=>{patch({firstWriting:v.writing,firstWrittenAt:Date.now()});window.scrollTo(0,0)}}>锁定首稿，看示例</Btn></>}
   {marked&&<>
    <label className="field-label">改写一句，保留自己的内容<textarea rows={4} aria-label="微写作修改" lang="en" value={adjust} onChange={e=>patch({rewrite:e.target.value})} placeholder="Rewrite one sentence in your own words."/></label>
    {!valid&&<p className="hint">至少写 {Math.min(10,min)} 词，试着改变一个具体细节，避免整段照搬。</p>}
    <Target v={v} s="W" patch={patch} chart={writingChart(o.focus)} grading/>
    <Btn icon="right" styleType="primary" disabled={!ready} onClick={advance}>继续口语</Btn>
    {!ready&&<small>完成改写并选择首答自评。依据暂缺时会保留为待证。</small>}
   </>}
  </section>
 </div>
}
function VoiceTimer({seconds=90,finish}:{seconds?:number;finish:(time:number)=>void}){
 const [start,begin]=useState(0),[now,tick]=useState(Date.now)
 const cb=useRef(finish);cb.current=finish
 useEffect(()=>{
  if(!start)return
  const t=setInterval(()=>{
   const time=Date.now();tick(time)
   if(time-start>=seconds*1000){begin(0);cb.current(seconds)}
  },200)
  return ()=>clearInterval(t)
 },[start])
 return <div className="actions"><strong className="speech-clock">{clock(start?start+seconds*1000-now:seconds*1000)}</strong>
  <Btn icon={start?'stop':'play'} onClick={()=>{const time=Date.now();if(start){begin(0);cb.current(Math.round((time-start)/1000))}else{tick(time);begin(time)}}}>{start?'结束计时':'只计时，不录音'}</Btn></div>
}
export function DailySpeaking({view:v,patch,advance,unit}:Props){
 const s=unit.output.speak,locked=v.firstSpeaking!==undefined
 // An older saved lesson can already have shown its example. Never count that
 // follow-up as an independent Part 3 answer.
 const marked=v.firstFollow!==undefined||(locked&&!v.firstSpokenAt)
 const follow=locked&&!marked
 const [recording,status]=useState(false)
 const target=v.targets?.S
 const ready=target?.met!==undefined&&v.checked.includes('spoken')&&!!v.intention.trim()&&!recording
 function saveTime(seconds:number){
  if(seconds>0)patch(d=>({spokenSeconds:(d.spokenSeconds??0)+seconds,speechRounds:(d.speechRounds??0)+1}))
 }
 const hear=target?.goal==='S-sound'&&!target.firstHeard?()=>patch(d=>({targets:{...d.targets,S:{...target,...d.targets?.S,firstHeard:true}}})):undefined
 const clipId=marked?v.id+'-again':follow?v.id+'-follow':v.id
 return <div className="mini-grid outputs">
  <section className="panel stack">
   <div className="eyebrow">SPEAKING　·　{unit.en}</div>
   <h2>先说出来，再补一个细节</h2>
   <div lang="en" className="speaking-card"><p>{s.warmup}</p><h3>{s.prompt}</h3><ul>{s.clues.map(c=><li key={c}>{c}</li>)}</ul></div>
   <Target v={v} s="S" patch={patch}/>
   {locked&&<><h3>换一个角度 · 独立追问</h3><div className="speaking-card" lang="en">{s.follow}</div></>}
   {marked&&<>
    <h3>一个说法 · 示例片段</h3>
    <blockquote lang="en" className="example">{s.model}</blockquote>
    <p className="hint">示例只演示一种展开方法。要说满一至两分钟，补上你自己的过程与感受。</p>
    <ExpressionRows unit={unit} s="S"/>
   </>}
  </section>
  <section className="panel stack">
   <h2>{marked?'换个说法，再答追问':follow?'先回答追问，再看示例':'先给自己 30 秒想三个词'}</h2>
   {locked?<><p>刚才的关键词　{v.firstSpeaking||'未记便签'}</p><p>题卡首答　{v.firstOralQuote||'未留原话'}</p><Mic id={v.id} readonly onHear={hear} label="回听首答"/></>:
    <label className="field-label">便签 · 不需要写完整答案<textarea aria-label="口语关键词" rows={3} value={v.speaking} onChange={e=>patch({speaking:e.target.value})} placeholder="a place · a change · one detail"/></label>}
   {marked&&<><p>追问首答　{v.firstFollow||'未留原话'}</p><Mic id={v.id+'-follow'} readonly label="回听追问"/></>}
   <VoiceTimer key={clipId} seconds={locked?60:v.budget>=75?120:90} finish={saveTime}/>
   <Mic key={'capture-'+clipId} id={clipId} finish={saveTime} running={status} label={marked?'第二次录音':follow?'追问录音':'首答录音'} max={300}/>
   {!locked?<><label className="field-label">记下题卡首答的一句英文原话，供自评核对<input aria-label="题卡首答原话" lang="en" value={v.firstOralQuote??''} onChange={e=>patch({firstOralQuote:e.target.value})} placeholder="至少三个词。没记下可留空，暂不计通过。"/></label>
    <label className="switch"><input type="checkbox" checked={v.rehearsed} onChange={e=>patch({rehearsed:e.target.checked})}/>我已实际开口回答题卡</label>
    <Btn styleType="primary" disabled={!v.rehearsed||recording} onClick={()=>{patch({firstSpeaking:v.speaking,firstSpokenAt:Date.now()});window.scrollTo(0,0)}}>锁定首答，进入追问</Btn></>:follow?<><p>先说出判断，再给理由、例外或限制。示例会在锁定后显示。</p>
    <label className="field-label">追问首答原话<textarea aria-label="追问首答原话" lang="en" rows={3} value={v.followQuote??''} onChange={e=>patch({followQuote:e.target.value})} placeholder="摘录自己实际说过的一句解释，未记录时追问待证。"/></label>
    <label className="switch"><input type="checkbox" checked={!!v.followConfirmed} onChange={e=>patch({followConfirmed:e.target.checked})}/>我已独立作答追问</label>
    <Btn styleType="primary" disabled={!v.followConfirmed||recording} onClick={()=>{patch({firstFollow:v.followQuote??'',firstFollowAt:Date.now()});window.scrollTo(0,0)}}>锁定追问，看示例</Btn></>:
    <>
     <p>不抢速度。重说最卡的一句，再用一个理由回答追问。</p>
     <label className="switch"><input type="checkbox" checked={v.checked.includes('spoken')} onChange={e=>patch({checked:e.target.checked?['spoken']:[]})}/>我已重新表达并回答了追问</label>
     <Target v={v} s="S" patch={patch} grading/>
     <label className="field-label">给下一次练习留一句提醒<input aria-label="明日提醒" value={v.intention} onChange={e=>patch({intention:e.target.value})} placeholder="例如先讲变化前后，再说我的感受。"/></label>
     <Btn icon="check" styleType="primary" disabled={!ready} onClick={advance}>{v.listeningDeferred?'返回待补听力':'完成今日四练'}</Btn>
     {!ready&&<small>确认重说、首答自评并留下提醒。</small>}
    </>}
  </section>
 </div>
}
export function CardStudy({card,next}:{card:Card;next:()=>void}){
 const [own,edit]=useState(''),[seen,show]=useState(false)
 const {notify}=useStudy()
 async function save(ok:boolean){
  try{await db.cards.put(reviewCard({...card,own:own.trim()||card.own},ok));next()}catch(e){notify(errorText(e))}
 }
 return <section className="panel stack recall-card">
  <div className="eyebrow">{card.topic}　·　已通过 {card.level} 轮</div>
  <h2>{card.meaning}</h2>
  {!seen?<><p>先凭记忆用英文写一个与自己有关的例句。</p>
   <textarea rows={3} aria-label="素材回忆例句" value={own} onChange={e=>edit(e.target.value)} placeholder="Use the expression in a new sentence." lang="en"/>
   <div className="actions"><Btn styleType="primary" disabled={!own.trim()} onClick={()=>show(true)}>对照表达</Btn><Btn onClick={()=>show(true)}>没想起来</Btn></div></>:
   <><h3 lang="en">{card.phrase}</h3><blockquote className="example" lang="en">{card.example}</blockquote>
    {own&&<p lang="en">{own}</p>}{card.own&&<p>上次的例句　{card.own}</p>}
    <div className="actions"><Btn onClick={()=>save(false)}>10 分钟后再练</Btn><Btn disabled={!own.trim()} styleType="primary" onClick={()=>save(true)}>我能独立使用</Btn></div></>}
 </section>
}
