import {useEffect,useRef,useState,type RefObject} from 'react'
import {useLiveQuery} from 'dexie-react-hooks'
import type {DailyUnit,DayLog,InputSkill,Recall,TaskItem} from './types'
import {deferListening,markMini,planItems,itemKey} from './core'
import {useStudy,Btn,Empty,Loading,Progress} from '../ui/common'
import {db} from '../core/db'
import {Icon} from '../ui/Icon'
import {audioClock,dateKey,errorText,radioOptions,total} from '../core/util'
import {blindReady,isBlindCorrect} from '../core/coaching'
import {BlindQuestion,Evidence} from '../study/Coach'
import {blindResult,method,material,unitItem,skillTitle} from './agenda'
import {dailySrc,type Patch} from './journal'
export function MiniAnswer({item,value,change,index}:{item:TaskItem;value:string;change:(v:string)=>void;index:string}){
 const options=item.options??(item.kind==='tfng'||item.kind==='ynng'?radioOptions(item.kind):[])
 return <div className="mini-question" lang="en" data-item={index}>
  <h3><span>{index}</span>{item.prompt}</h3>
  {item.kind==='gap'?<div className="mini-gap">
   <input aria-label={index+' Answer'} autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} value={value} onChange={e=>change(e.target.value)}/>
   <small>{item.limit===1?'ONE WORD':'NO MORE THAN '+item.limit+' WORDS'}{item.allowNumber?' AND/OR A NUMBER':''}</small>
  </div>:<div className={'mini-options '+(options.some(o=>o.text!==o.key)?'vertical':'')}>{options.map(o=><button key={o.key} aria-pressed={value===o.key} onClick={()=>change(o.key)}><b>{o.key}</b>{o.text!==o.key&&<span>{o.text}</span>}</button>)}</div>}
 </div>
}
type AudioLink=RefObject<HTMLAudioElement|null>
function seek(ref:AudioLink,start:number,end?:number){
 const el=ref.current
 if(!el)return
 el.currentTime=start
 el.ontimeupdate=()=>{if(end!==undefined&&el.currentTime>=end){el.pause();el.ontimeupdate=null}}
 void el.play().catch(()=>{})
}
function LessonMaterial({unit,s,player,view,patch,explain,proof,onFail,onHeard}:{onFail?:(v:boolean)=>void;onHeard?:()=>void;unit:DailyUnit;s:InputSkill;player:AudioLink;view?:DayLog;patch?:Patch<DayLog>;explain?:boolean;proof?:number}){
 const display=material(unit,s)
 const {prefs,go}=useStudy()
 const [speed,rate]=useState(1),[error,fail]=useState(false),[active,line]=useState(-1)
 const last=useRef(0),start=useRef(view?.heardMS??0)
 const listen=unit.listening
 const level=useRef(view?.heard??false)
 const full=s==='L'&&view&&patch
 function log(forced=false){
  const el=player.current
  if(!el||el.muted||el.volume===0)return
  const p=el.played
  let seconds=0
  for(let i=0;i<p.length;i++)seconds+=Math.abs(p.end(i)-p.start(i))
  if(seconds>=1)onHeard?.()
  if(!full)return
  const time=Date.now(),ms=Math.min(listen.duration*1000,start.current+seconds*1000)
  const heard=level.current||ms>=Math.min(60,listen.duration*.7)*1000
  if(heard)level.current=true
  if(forced||time-last.current>3000){
   patch({listenAt:el.ended?0:el.currentTime,heardMS:ms,heard})
   last.current=time
  }
 }
 return <div className="daily-source">
  <small>{display.format} · {s==='L'?'原创合成录音':'原创短文'}</small>
  <h2 lang="en">{display.title}</h2><p className="hint" lang="en">{display.intro}</p>
  {s==='R'?<div className="mini-article" lang="en">{unit.reading.paragraphs.map((t,i)=><p key={i} id={'paragraph-'+i} className={proof===i?'focus-para':''}><b>{String.fromCharCode(i+65)}</b>{t}</p>)}</div>:
   <><audio ref={player} src={dailySrc(unit.n)} controls preload="metadata" aria-label="每日练习音频" onLoadedMetadata={e=>{
    const el=e.currentTarget;el.volume=prefs.volume;el.playbackRate=speed
    if(view?.listenAt&&view.listenAt<listen.duration-.4)el.currentTime=view.listenAt
   }} onTimeUpdate={e=>{const time=e.currentTarget.currentTime;if(explain)line(listen.segments.findIndex(c=>c.start<=time&&c.end>time));if(!e.currentTarget.paused)log()}} onPause={()=>log(true)} onEnded={()=>log(true)} onError={()=>{fail(true);onFail?.(true)}}/>
    {error&&<div role="alert" className="alert">
     <p>第 {unit.n} 单元音频无法播放。重新连接安装地址后可检查离线缓存，草稿会保留。</p>
     <div className="actions">
      <Btn onClick={()=>{fail(false);onFail?.(false);start.current=view?.heardMS??0;player.current?.load()}}>重试播放</Btn>
      <Btn onClick={()=>go({page:'settings'})}>检查离线缓存</Btn>
      {full&&!view.listeningDeferred&&<Btn onClick={()=>patch(deferListening)}>听力待补，先练读写说</Btn>}
     </div>
    </div>}
    <div className="actions"><Btn icon="undo" onClick={()=>seek(player,Math.max(0,(player.current?.currentTime??0)-5))}>回退 5 秒</Btn>
     <select aria-label="每日听力语速" value={speed} onChange={e=>{rate(+e.target.value);if(player.current)player.current.playbackRate=+e.target.value}}>{[.75,.9,1,1.1,1.25].map(n=><option key={n} value={n}>{n}×</option>)}</select></div>
    {!explain&&<p className="hint">{!view?'请开启音量播放录音，至少听 1 秒才能锁定。':!view.heard?'请开启音量，建议原速听一遍，至少播放 '+Math.ceil(Math.min(60,listen.duration*.7))+' 秒再提交。':'先找出决定答案的那句话。提交后可逐句重放。'}</p>}
    {explain&&<div className="mini-script" lang="en">{listen.segments.map((c,i)=><button key={i} className={i===active?'on':proof===i?'focus-para':''} onClick={()=>seek(player,c.start,c.end)}>
     <small>{audioClock(c.start)}</small><span>{c.text}</span></button>)}</div>}
   </>}
 </div>
}
export function ExplainMini({unit,s,index,response,second,skipped,player,locate}:{skipped?:boolean;unit:DailyUnit;s:InputSkill;index:number;response:string;second?:string;player:AudioLink;locate?:(i:number)=>void}){
 const item=material(unit,s).items[index],correct=markMini(item,response)
 const proof=s==='L'?unit.listening.segments[item.proof]:undefined
 const option=item.options?.find(t=>item.answers.includes(t.key))
 return <article className={'explain-mini '+(correct?'right':'missed')}>
  <h3>{s}{index+1} · {correct?'首答正确':'首答失分'}{skipped&&' · 已跳过盲改'}{second!==undefined&&' · '+(markMini(item,second)?'盲改成功':'盲改仍错')}</h3>
  <p lang="en">{item.prompt}</p>
  <p>首答　{response||'未答'}{second!==undefined&&'　盲改　'+(second||'未答')}</p>
  <p>参考　<strong>{item.answers.join(' / ')}</strong> {option?.text}</p>
  {proof?<><button className="link" onClick={()=>seek(player,unit.listening.segments[Math.max(0,item.proof-2)].start,unit.listening.segments[Math.min(unit.listening.segments.length-1,item.proof+1)].end)}><Icon name="play" size={14}/>重听证据 · {audioClock(proof.start)}</button><blockquote lang="en">{proof.text}</blockquote></>:
   <button className="link" onClick={()=>{locate?.(item.proof);document.getElementById('paragraph-'+item.proof)?.scrollIntoView({block:'center'})}}>定位到段落 {String.fromCharCode(item.proof+65)} <Icon name="target" size={15}/></button>}
  <p>{item.why}</p>
 </article>
}
export function recallPending(t:Recall){return !t.skip&&(t.ok===undefined||t.next&&!t.next.linked&&t.transferOK===undefined)}
export function RecallExercise({view:v,patch,units,r}:{view:DayLog;patch:Patch<DayLog>;units:DailyUnit[];r:Recall}){
 const {history,library,media}=useStudy()
 const [failure,failed]=useState(false),[played,heard]=useState(false),[attempt,retry]=useState(0)
 const reveal=r.ok===undefined?r.revealed:r.testedReveal
 const player=useRef<HTMLAudioElement>(null)
 const [proof,locate]=useState<number>()
 const a=history.find(t=>t.id===r.attempt),m=a?.marks.find(t=>t.id===r.id)
 const p=useLiveQuery(()=>a?db.papers.get(a.paperId):undefined,[a?.paperId])
 const s=r.skill,through=!!(r.ok!==undefined&&r.next&&!r.next.linked)
 const index=through?r.next!.index:r.index
 const unit=units.find(t=>t.n===(through?r.next!.unit:r.unit))
 const item=unitItem(units,s,unit?.n,index)
 const value=(through?r.transfer:r.response)??''
 const label=method(r.goal)
 const available=unit&&item||!through&&a&&m&&p
 const unavailable=!available&&(through||!a||!m||!library.some(t=>t.id===a.paperId))
 const absent=s==='L'&&a&&!through&&!media.some(t=>t.paperId===a.paperId&&(!t.part||t.part===m?.part))
 const pending=(v.recalls??[]).filter(t=>t.skill===s&&recallPending(t))
 function update(change:Partial<Recall>){patch(d=>({recalls:d.recalls?.map(t=>t.id===r.id?{...t,...change}:t)}))}
 const ok=through?r.transferOK:r.ok
 const grade=()=>item?markMini(item,value):!!(p&&a&&m&&isBlindCorrect(p,a,m,value))
 const reason=through?'先不看提示，换一个话题独立作答。':r.reason+' · 来自 '+dateKey(r.from)
 return <section className="panel recall-lab">
  <div className="panel-top"><h2>{through?'换题验证':'隔日再答'} · {skillTitle[s]}</h2><span className="hint">{reason}</span></div>
  {unavailable?<p>本机缺少对应题库或历史记录。恢复备份后可继续。</p>:!available?<Loading/>:
   <div className="recall-body">
    {unit&&item&&index!==undefined?<><LessonMaterial unit={unit} s={s} player={player} explain={reveal} proof={proof} onFail={failed} onHeard={()=>heard(true)}/>
      {!reveal?<MiniAnswer item={item} value={value} index={s+(index+1)} change={v=>update(through?{transfer:v}:{response:v})}/>:<ExplainMini unit={unit} s={s} index={index} response={value} player={player} locate={locate}/>}</>:
     p&&a&&m?(reveal?<Evidence a={a} m={m} paper={p}/>:<BlindQuestion a={a} m={m} paper={p} value={value} key={attempt} change={response=>update({response})} onHeard={()=>heard(true)} onFail={()=>failed(true)}/>):null}
    {r.failures>=2&&!reveal&&!through&&<p className="teach-tip">{label.afterTwoMisses}</p>}
   </div>}
  {reveal&&<div className="teach-tip"><strong>{grade()?'本次答对':'仍需修正'}　{label.label}</strong><p>{label.lead}</p><p>{label.evidence}</p></div>}
  <div className="actions">
   {!reveal&&available&&!failure&&!absent&&<Btn styleType="primary" icon="check" disabled={(s==='L'&&!played)||(item?!value.trim():!m||!blindReady(m,value))} onClick={()=>{player.current?.pause();update(through?{testedReveal:true}:{revealed:true})}}>锁定并核对</Btn>}
   {reveal&&<Btn styleType="primary" icon="right" onClick={()=>{
    const now=Date.now(),correct=grade()
    if(through)update({transferOK:correct,tested:now})
    else update({ok:correct,at:now})
    locate(undefined);window.scrollTo(0,0)
   }}>{!through&&r.next&&!r.next.linked?'换新题试一下':pending.length>1?'下一道旧题':'进入今日新题'}</Btn>}
   {!reveal&&failure&&!unit&&<Btn onClick={()=>{failed(false);heard(false);retry(attempt+1)}}>重试播放</Btn>}
   {!reveal&&s==='L'&&!played&&!item&&!absent&&!failure&&<small>先听至少 1 秒录音再锁定。</small>}
   {(!reveal&&(unavailable||absent||failure))&&<Btn onClick={()=>update({skip:absent||failure?'录音未安装':'资料待恢复'})}>缺少资料，顺延</Btn>}
   <span className="hint">{!r.next?'暂无同目标新题。按间隔复查原题，换题待验证。':!r.next.exact?'同题型练习，不能单独验证本次错因。':r.next.linked?'将在今日新题中独立验证。':'含一题未见材料。'}</span>
  </div>
 </section>
}
export function DailyInput({view:v,units,patch,advance}:{view:DayLog;units:DailyUnit[];patch:Patch<DayLog>;advance:()=>void}){
 const s=v.step as InputSkill,unit=units[v.unit-1]
 const player=useRef<HTMLAudioElement>(null),[proof,locate]=useState<number>()
 const due=v.recalls?.find(t=>t.skill===s&&recallPending(t))
 const indices=planItems(v),keys=indices.map(i=>itemKey(s,i))
 const items=material(unit,s).items,playing=s==='L'
 const missing=indices.filter(i=>!v.answers[itemKey(s,i)]?.trim())
 const checked=v.stage==='reveal',retry=v.stage==='retry'
 if(due)return <RecallExercise key={due.id+String(due.ok)} view={v} units={units} patch={patch} r={due}/>
 const missed=indices.filter(i=>v.marks[itemKey(s,i)]===false)
 const cue=items[missed[0]??indices.at(-1)!].proof
 const requireNote=v.budget>=60&&!(playing?v.dictation:v.evidence).trim()
 const corrections=missed.filter(i=>!v.secondTry?.[itemKey(s,i)]?.trim())
 function submit(){
  player.current?.pause()
  if(!retry){
   const marks={...v.marks}
   for(const i of indices)marks[itemKey(s,i)]=markMini(items[i],v.answers[itemKey(s,i)]??'')
   const failed=indices.some(i=>!marks[itemKey(s,i)])
   patch({marks,stage:failed?'retry':'reveal',recalls:v.recalls?.map(r=>r.skill===s&&!r.skip&&r.at&&r.next?.linked?{...r,transfer:v.answers[itemKey(s,r.next.index)],transferOK:marks[itemKey(s,r.next.index)],tested:Date.now()}:r)})
  }else{
   const revised={...v.revised}
   for(const i of missed)revised[itemKey(s,i)]=markMini(items[i],v.secondTry?.[itemKey(s,i)]??'')
   patch({revised,stage:'reveal'})
  }
  window.scrollTo(0,0)
 }
 const edit=(key:string,value:string)=>patch(t=>retry?{secondTry:{...t.secondTry,[key]:value}}:{answers:{...t.answers,[key]:value}})
 const count=indices.length-missed.length
 return <>
  <div className="mini-grid" key={s}>
   <section className="panel source-panel"><LessonMaterial unit={unit} s={s} player={player} view={v} patch={patch} explain={checked} proof={proof}/>
    {retry&&<p className="teach-tip">{playing?'再听一次，写下最终确认的内容。注意先说出的数字是否被改掉。':'回到原文，找出支持或反驳所必需的限定词。找不到反证时，分别检查两个方向。'}</p>}
   </section>
   <section className="panel mini-task"><div className="panel-top"><h2>{checked?'证据与复盘':retry?'第二次独立作答':'先独立作答'}</h2>
    <small>{checked||retry?'首答 '+count+' / '+indices.length:'已答 '+(indices.length-missing.length)+' / '+indices.length}</small></div>
    {retry&&<p className="hint">只重做失分题。完成后展示参考答案和证据，首答成绩保留。</p>}
    {!checked?(retry?missed:indices).map(i=>{
     const k=itemKey(s,i)
     return <MiniAnswer key={k} item={items[i]} index={k} value={(retry?v.secondTry?.[k]:v.answers[k])??''} change={value=>edit(k,value)}/>
    }):<>{[...missed,...indices.filter(i=>!missed.includes(i))].map(i=>{
      const k=itemKey(s,i)
      return <ExplainMini key={k} unit={unit} index={i} s={s} player={player} response={v.answers[k]} {...blindResult(v,k)} locate={locate}/>
     })}</>}
    {!checked&&<div className="stage-foot"><Btn styleType="primary" disabled={retry?corrections.length>0:!!missing.length||playing&&!v.heard} onClick={submit}>{retry?'提交盲改并核对':'提交首答'}</Btn>
     {!retry&&playing&&!v.heard&&<small>请先听录音。</small>}{retry&&<Btn onClick={()=>{patch({stage:'reveal'});window.scrollTo(0,0)}}>跳过盲改，查看证据</Btn>}</div>}
   </section>
  </div>
  {checked&&<section className="panel write-back"><h2>{playing?'精听一小句':'留下一个证据'}</h2>
    {playing?<><p>先不看原文，听写一个你容易漏掉的词组。可根据上方证据重新选句。</p>
      <Btn icon="play" onClick={()=>{const c=unit.listening.segments[cue];seek(player,c.start,c.end)}}>重听重点句 · {audioClock(unit.listening.segments[cue].start)}</Btn>
      <textarea lang="en" rows={2} placeholder="What did you hear?" aria-label="重点听写" spellCheck={false} value={v.dictation} onChange={e=>patch({dictation:e.target.value})}/>
      {v.dictation.trim()&&<details><summary>逐词对照</summary><p lang="en">{unit.listening.segments[cue].text}</p></details>}</>:
     <><p>写一组题干与原文的同义表达，或说清未提及的信息到底少了什么。</p>
      <textarea rows={2} aria-label="阅读证据" placeholder="题干用词 → 证据短语 → 我的判断" value={v.evidence} onChange={e=>patch({evidence:e.target.value})}/></>}
    <div className="actions"><Btn icon="right" styleType="primary" onClick={advance} disabled={requireNote}>{playing?v.listeningDeferred?'完成今日四练':'继续阅读':'继续微写作'}</Btn>{requireNote&&<small>完成上方一条记录后继续。</small>}</div>
  </section>}
 </>
}
