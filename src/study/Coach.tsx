import {useEffect,useRef,useState} from 'react'
import {useLiveQuery} from 'dexie-react-hooks'
import type {Cue,Lesson,Paper} from '../bank'
import type {Attempt,Mark} from '../core/types'
import {kinds} from '../core/types'
import {Btn,Modal,Tabs,useStudy} from '../ui/common'
import {Icon} from '../ui/Icon'
import {Blocks} from '../exam/Blocks'
import {db} from '../core/db'
import {audioClock,blocksText,control,effective,errorText,radioOptions,pct,distinct} from '../core/util'
import {approaches,blindSummary,causes,evidenceText,inference,isBlindCorrect,lessonFor,needReason,questionFor,reflectionId,type Cause,type Reflection} from '../core/coaching'
import {timeline} from '../core/media'
import {skillTitle} from '../daily/agenda'
type Pair={a:Attempt;m:Mark;paper:Paper}
export function lineFor(cues:Cue[],quote:string){
 const key=evidenceText(quote)
 if(!key)return -1
 const index=cues.findIndex(c=>evidenceText(c.text).includes(key))
 if(index>=0)return index
 return cues.findIndex((c,i)=>[1,2,3,4].some(n=>{
  const lines=cues.slice(i,i+n)
  return evidenceText(lines.map(v=>v.text).join(' ')).includes(key)&&!evidenceText(lines.slice(1).map(v=>v.text).join(' ')).includes(key)
 }))
}
export function ExcerptAudio({a,m,paper,guide,blind=false}:{a:Attempt;m:Mark;paper:Paper;guide?:Lesson;blind?:boolean}){
 const {media,prefs,notify}=useStudy()
 const local=media.filter(t=>t.paperId===a.paperId)
 const native=timeline(local,[m.id])
 const preferNarration=a.narrated||native.missing
 const supplemental=timeline(local,[m.id],false,true)
 const useNarration=preferNarration&&!supplemental.missing
 const part=paper.listening.find(p=>p.n===m.part)
 const segment=(useNarration?supplemental:native).segments[0]
 const row=local.find(t=>t.id===segment?.id)??local.find(t=>!t.part&&!t.narrated)
 const track=useLiveQuery(async()=>row?db.tracks.get(row.id):undefined,[row?.id])
 const el=useRef<HTMLAudioElement>(null),stop=useRef(Infinity)
 const cues=useNarration?row?.cues:paper.source==='original'?part?.cues:undefined
 const i=cues&&guide?lineFor(cues,guide.quote):-1
 const anchor=i>=0&&cues?cues[i]:undefined
 const [rate,speed]=useState(1)
 useEffect(()=>{
  if(!track||!el.current)return
  const p=el.current,url=URL.createObjectURL(track.blob)
  p.src=url;p.volume=prefs.volume;p.currentTime=segment?.begin??track.start
  return ()=>{p.pause();p.removeAttribute('src');p.load();URL.revokeObjectURL(url)}
 },[track?.id,m.id])
 async function play(){
  const p=el.current
  if(!p||!track)return
  if(!p.paused)p.pause()
  p.playbackRate=rate
  p.currentTime=anchor?Math.max(0,cues![Math.max(0,i-1)].start-.1):segment?.begin??track.start
  stop.current=anchor?cues![Math.min(cues!.length-1,i+2)].end+.1:(segment?.end??track.end)
  try{await p.play()}catch(e){notify(errorText(e))}
 }
 if(!row)return <p className="hint">未找到这道题的录音。可恢复题库和录音后再听，或先跳过声辨训练。</p>
 return <div className="evidence-audio">
  <small>{useNarration?'教材原文合成朗读':row.synthetic?'原创合成录音':'本地导入录音'} · {anchor?'已定位到相邻语句 '+audioClock(anchor.start):segment?'可从该部分重听':'需手动定位'}{blind?' · 暂不显示文字稿':''}</small>
  <div className="actions"><Btn icon="headset" disabled={!track} onClick={play}>{anchor?'重听关键片段':'从头重听'}</Btn>
   <select aria-label="回放速度" value={rate} onChange={e=>{speed(+e.target.value);if(el.current)el.current.playbackRate=+e.target.value}}>{[.65,.8,1,1.15,1.3].map(n=><option key={n} value={n}>{n}×</option>)}</select>
   <audio controls ref={el} aria-label="证据录音" onTimeUpdate={e=>{const p=e.currentTarget;if(!p.paused&&p.currentTime>=stop.current){p.pause();stop.current=Infinity}}}/>
  </div>
 </div>
}
export function BlindQuestion({a,m,paper,value,change}:{a:Attempt;m:Mark;paper:Paper;value:string;change:(v:string)=>void}){
 const {g,q,part}=questionFor(paper,a.subject,m.id)
 const guide=lessonFor(paper,m,a.subject)
 if(!g||!q||!part)return <p className="notice">请先恢复这道题的试卷。</p>
 const options=q.options??g.options??(control(g)==='radio'?radioOptions(g.kind):[])
 const kept=m.group?a.marks.filter(t=>t.id!==m.id&&t.group===m.group&&effective(t)).map(t=>t.answer):[]
 return <div className="blind-question">
  <p className="hint">{a.paperId} · Part {m.part} · Q{m.n}　{kinds[m.kind]}</p>
  {a.subject==='R'&&<details className="blind-passage"><summary>展开原文　{part.title}</summary><div className="passage-read" lang="en"><Blocks blocks={part.passage??[]} prefix={'recall-'+part.n} passage/></div></details>}
  {a.subject==='L'&&<ExcerptAudio a={a} m={m} paper={paper} guide={guide} blind/>}
  <div lang="en" className="blind-stimulus">
   <p>{g.instructions}</p>
   {g.blocks?.length?<details open={g.blocks.some(b=>typeof b!=='string'&&b.type==='image')||!q.prompt}><summary>Question context</summary>
     <Blocks blocks={g.blocks} prefix={'context-'+m.id} field={n=><strong className={n===m.n?'active-blank':''}>{n} _____</strong>}/>
    </details>:null}
   <h3>{m.prompt}</h3>
  </div>
  {m.group&&<p className="hint">双选题按得分点复查。{kept.length?'已得分的选择 '+kept.join('、')+' 保留，请补另一项。':'这次只选其中一个正确选项。'}</p>}
  {options.length?<div className="mini-options" lang="en">{options.map(o=><button key={o.key} disabled={kept.includes(o.key)} aria-pressed={value===o.key} onClick={()=>change(o.key)}><b>{o.key}</b>{o.text!==o.key&&<span>{o.text}</span>}</button>)}</div>:
   <input aria-label="独立再答" lang="en" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} value={value} onChange={e=>change(e.target.value)} placeholder="Your answer"/>}
 </div>
}
export function Evidence({a,m,paper}:Pair){
 const guide=lessonFor(paper,m,a.subject)
 const {part}=questionFor(paper,a.subject,m.id)
 const expected=m.expected.join(m.group?' + ':' / ')
 const blocks=part?.passage??[]
 const para=(v:string)=>blocks.findIndex(b=>evidenceText(blocksText([b])).includes(evidenceText(v)))
 const quote=(v:string)=>{
  const i=a.subject==='R'?para(v):-1
  const b=i>=0?blocksText([blocks[i]]):''
  const pos=b.indexOf(v)
  return <div className="quote-proof">{i>=0&&<small>正文第 {blocks.slice(0,i+1).filter(t=>typeof t==='string'||t.type==='text').length} 段 {b.match(/^([A-Z])\s/)?.[1]??''}</small>}
   <blockquote lang="en">{v}</blockquote>
   {b&&b!==v&&<details><summary>看前后文</summary><p lang="en">{pos<0?b:<>{b.slice(0,pos)}<mark>{v}</mark>{b.slice(pos+v.length)}</>}</p></details>}
  </div>
 }
 return <div className="evidence">
  <div className="compare"><div><small>首答</small><b>{m.answer||'未答'}</b></div><div><small>参考答案{m.group?' · 同组不分顺序':''}</small><b>{expected}</b></div></div>
  {a.source==='cambridge'&&<p className="hint">教材 PDF 第 {m.page} 页 · 答案第 {m.keyPage} 页</p>}
  {guide?.missing&&<p className="notice">此处原稿存在缺口，答案按教材答案页保留。合成朗读无法补出缺失部分。</p>}
  {a.subject==='L'&&<ExcerptAudio a={a} m={m} paper={paper} guide={guide}/>}
  {guide?<><h3>证据与推理 · {approaches[guide.skill][0]}</h3>
    {guide.quote&&quote(guide.quote)}{guide.second&&quote(guide.second)}
    <p>{guide.reason}</p><p><strong>容易误判的地方　</strong>{guide.trap}</p>
   </>:<p className="hint">本题暂未附逐题解析。请回看原文和题干限制，写下一条支持答案的证据。</p>}
 </div>
}
export function Coach({a,paper,m,close,next}:{a:Attempt;paper:Paper;m:Mark;close:()=>void;next?:(m:Mark)=>void}){
 const {reflections,notify}=useStudy()
 const key=reflectionId(a.id,m.id),old=reflections.find(t=>t.id===key)
 const init=old??{id:key,attemptId:a.id,questionId:m.id,updated:Date.now()}
 const [r,set]=useState<Reflection>(init),[blind,answer]=useState(''),[busy,wait]=useState(false),[saving,status]=useState('')
 const guide=lessonFor(paper,m,a.subject)
 const {evidence,cause}=inference(a,m,guide)
 const action=guide?approaches[guide.skill][1]:'圈出题干要求，并为每个答案标一条独立证据。'
 const suggested=(c?:Cause)=>{
  const tips:Partial<Record<Cause,string>>={blank:'先留标记继续前进，最后三分钟按题号查漏。',care:'填完一组后只检查题号、单位和所选字母。',form:'先预测词性，最后检查拼写、单复数、数字和允许词数。',sound:'先不看稿重听两遍，写出没听清的最短词组，再与原文比较。',lost:'用专名或数字定位，再核对主语和动作。',word:'写一组题干与证据里的同义表达，换文再认一次。',scope:'分别核对时间、人群、程度和比较对象。',trap:'列出初始提议与最终选择，标出转折或否定。',logic:m.kind==='tfng'||m.kind==='ynng'?approaches.absence[1]:approaches.logic[1]}
  return c&&tips[c]||action
 }
 const dirty=useRef(r);dirty.current=r
 async function save(p:Partial<Reflection>,notice=false){
  const value={...dirty.current,...p,updated:Date.now()}
  dirty.current=value;set(value);status('正在保存…')
  try{await db.reflections.put(value);if(dirty.current===value)status('已保存到本机');if(notice)notify('反思已保存，次日安排会参考你确认的错因。');return true}
  catch(e){status(errorText(e));return false}
 }
 async function reveal(withAnswer:boolean){
  if(busy)return
  wait(true)
  await save({seen:Date.now(),...(withAnswer?{blind,blindOK:isBlindCorrect(paper,a,m,blind)}:{})})
  wait(false)
 }
 const unresolved=needReason(a,reflections).filter(t=>t.id!==m.id)
 const nextMark=unresolved.find(t=>t.n>m.n)??unresolved[0]
 return <Modal title={'第 '+m.n+' 题 · '+(r.seen?'核对与反思':'先独立再答')} wide close={close} actions={r.seen?<><span className="hint" role="status">{saving}</span>
  <Btn onClick={close}>关闭</Btn>
  <Btn styleType="primary" icon="check" disabled={!r.cause||!r.action?.trim()} onClick={async()=>{if(await save({},true)){if(next&&nextMark)next(nextMark);else close()}}}>{next&&nextMark?'保存并看下一题':'保存反思'}</Btn></>:
   <><Btn onClick={()=>void reveal(false)} disabled={busy}>直接看解析</Btn><Btn styleType="primary" onClick={()=>void reveal(true)} disabled={busy||!blind.trim()}>提交盲改</Btn></>}>
  {!r.seen?<><p>先不看参考答案，重新寻找依据。首答与考试成绩保持不变。</p><BlindQuestion a={a} m={m} paper={paper} value={blind} change={answer}/></>:
   <div className="coach-body">
    <h3 lang="en">{m.prompt}</h3>
    {r.blind!==undefined?<p className={r.blindOK?'success':'incorrect'}>盲改　{r.blind}　{r.blindOK?'这次答对了，隔日换题确认。':'仍需修正，下一次优先复查。'}</p>:<p className="hint">未做盲改，已查看解析。</p>}
    <Evidence a={a} paper={paper} m={m}/>
    <div className="reflect">
     <h3>我当时怎么想的</h3>
     {evidence.map(t=><p key={t}>{t}</p>)}
     <p className="hint">{cause?'根据作答和题型，建议先排查「'+causes[cause]+'」。请按真实情况选择。':'由你确认最需要改变的一点。'}</p>
     <div className="mini-options small">{(Object.keys(causes) as Cause[]).filter(k=>k!=='sound'||a.subject==='L').map(c=><button key={c} aria-pressed={r.cause===c} onClick={()=>void save({cause:c,action:suggested(c)})}>{causes[c]}</button>)}</div>
     <label>上次误判的依据<textarea value={r.thought??''} onChange={e=>void save({thought:e.target.value})} placeholder="例如把计划中的日期当成了最终决定。"/></label>
     <label>下一题我要这样做<textarea value={r.action??''} onChange={e=>void save({action:e.target.value})} placeholder={suggested(cause)}/></label>
    </div>
   </div>}
 </Modal>
}
export function CoachOverview({a,open}:{a:Attempt;open:(m:Mark)=>void}){
 const {reflections,history,go}=useStudy()
 const summary=blindSummary(a,reflections)
 const wrong=needReason(a,reflections)
 const previous=history.filter(t=>t.subject===a.subject&&t.finished<a.finished)
 const ordered=wrong.map(m=>({m,count:previous.filter(t=>t.marks.some(q=>!effective(q)&&q.kind===m.kind)).length,flag:a.flags.includes(m.id)})).sort((a,b)=>b.count-a.count||Number(b.flag)-Number(a.flag)||a.m.n-b.m.n)
 const focus=ordered[0]?.m??a.marks.find(m=>a.flags.includes(m.id))??a.marks.toSorted((x,y)=>(a.times[y.id]??0)-(a.times[x.id]??0))[0]
 if(!focus)return null
 const repeats=ordered[0]?.count??0
 const current=a.marks.filter(m=>m.kind===focus.kind)
 const n=current.filter(m=>!effective(m)).length
 const tips=summary.wrong?'先修正一题，再把一个动作带进明天。':'没有失分。抽查一道标记题或停留最久的题，排除猜对的情况。'
 return <section className="panel coach-summary"><div className="panel-top"><h2>复盘 · {skillTitle[a.subject]}</h2><span className="hint">已确认错因 {summary.reasoned} / {summary.wrong}</span></div>
  <div className="coach-grid"><div><h3>{wrong.length?'优先检查':'抽查'} Q{focus.n} · {kinds[focus.kind]}</h3>
   <p>{n?'本次同型 '+current.length+' 题，失分 '+n+' 题。':''}{repeats?'此前有 '+repeats+' 次练习也在这类题失分。':''}{tips}</p></div>
   <div><h3>盲改 {summary.done} 题 · 自行纠正 {summary.self} 题</h3><p>仍错 {summary.uncorrected} 题。{summary.done?'隔天独立再做后继续验证。':'可先回到材料重新作答，之后再看证据和易错点。'}</p></div>
  </div><div className="actions"><Btn styleType="primary" icon="target" onClick={()=>open(focus)}>{wrong.length?'开始逐题复盘':'查看重点题'}</Btn>
   <Btn onClick={()=>go({page:'training',target:'transfer'})}>换新题验证</Btn></div>
 </section>
}
