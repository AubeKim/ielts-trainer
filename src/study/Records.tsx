import {useEffect,useMemo,useRef,useState} from 'react'
import {useLiveQuery} from 'dexie-react-hooks'
import type {Paper,Part,Subject,Task} from '../bank'
import type {Appraisal,Attempt,Mark,ReviewItem,ReviewState,Rubrics,Track} from '../core/types'
import {kinds,modes,sections,subjects} from '../core/types'
import {db,updateResult} from '../core/db'
import {blocksText,dateKey,distinct,duration,effective,errorText,fullDate,parts,pct,qNum,qPart,saveFile,shortDate,total,allIds,answeredCount,audioClock} from '../core/util'
import {estimate,groupScores,reviewIds,validNarratedMark,scoreSummary,studyTime,wordCount} from '../core/scoring'
import {timeline,locate} from '../core/media'
import {Icon} from '../ui/Icon'
import {Btn,Empty,Loading,Modal,Progress,Tabs,Title,Tool,useStudy} from '../ui/common'
import {Line,NotePreview} from '../exam/Annotations'
import {Blocks} from '../exam/Blocks'
import {Questions} from '../exam/Questions'
import {groupMarks,reflectionFor,reflectionId,type Reflection} from '../core/coaching'
import {Coach,CoachOverview} from './Coach'
import {method,methods,firstExcerpt} from '../daily/agenda'
import {credibleAttempt,freshMock} from '../daily/sprint'
import {RecentRow,bookLabel} from './Home'

export function History(){
 const {history,active,go}=useStudy()
 const [subject,set]=useState('all'),[find,query]=useState('')
 const match=(a:Attempt)=>(subject==='all'||a.subject===subject)&&(a.paperTitle+' '+a.paperId+' '+modes[a.mode]).toLowerCase().includes(find.trim().toLowerCase())
 const recent=history.filter(match),pending=active.filter(match)
 return <>
  <Title subtitle={'完成 '+history.length+' 次训练，另有 '+active.length+' 次未完成。'} actions={<Btn icon="books" onClick={()=>go({page:'library'})}>新建训练</Btn>}>训练记录</Title>
  <div className="filters"><Tabs label="科目" selected={subject} change={set} items={[['all','全部'],['R','阅读'],['L','听力'],['W','写作']]}/><input aria-label="搜索记录" value={find} onChange={e=>query(e.target.value)} placeholder="搜索试卷或训练方式"/></div>
  <div className="stack">
   {pending.length>0&&<section className="panel"><div className="panel-top"><h2>继续训练</h2><span className="hint">计时练习在离开后仍然计时</span></div>{pending.map(a=><RecentRow key={a.id} a={a}/>)}</section>}
   <section className="panel rec-list"><h2>已完成</h2>{recent.length?recent.map(a=><RecentRow key={a.id} a={a}/>):<Empty icon="history" title={history.length?'没有符合条件的训练':'还没有完成的训练'}><Btn onClick={()=>go({page:'library'})}>前往题库</Btn></Empty>}</section>
  </div>
 </>
}
function ScoreTable({marks}:{marks:Mark[]}){
 const rows=groupScores(marks,m=>kinds[m.kind]),secs=groupScores(marks,m=>'Part '+m.part)
 return <div className="score-groups">{[['分部分表现',secs],['分题型表现',rows]].map(([label,list])=><div key={String(label)}>
  <h3>{String(label)}</h3>
  {(list as typeof rows).map(r=><div className="bar-row" key={r.name}><span>{r.name}</span><Progress value={r.correct} max={r.count}/><b>{r.correct} / {r.count}</b><small>{pct(r.correct,r.count)}</small></div>)}
 </div>)}</div>
}
// Persist intentional key exposure before showing it. Original answers and any
// earlier independent correction remain intact across refreshes and exports.
async function recordExposure(a:Attempt,marks:Mark[]){
 await db.transaction('rw',db.reflections,async()=>{
  const existing=await db.reflections.where('attemptId').equals(a.id).toArray()
  const at=Date.now(),rows=new Map<string,Reflection>()
  for(const m of marks){
   const old=reflectionFor(a,m,existing)
   if(old?.seen)continue
   const questionId=old?.questionId??groupMarks(a,m).find(t=>!effective(t))?.id??m.group??m.id
   const id=reflectionId(a.id,questionId)
   rows.set(id,{...old,id,questionId,attemptId:a.id,seen:at,updated:at})
  }
  if(rows.size)await db.reflections.bulkPut([...rows.values()])
 })
}
function AudioScript({a,paper}:{a:Attempt;paper:Paper}){
 const tracks=useLiveQuery(async()=>(await db.tracks.bulkGet(a.audio?.trackIds??[])).filter((t):t is Track=>!!t),[a.id],[])
 const nums=distinct(a.ids.map(qPart)),[n,set]=useState(nums[0])
 const part=paper.listening.find(s=>s.n===n)
 const el=useRef<HTMLAudioElement>(null)
 const [time,tick]=useState(0),[follow,scroll]=useState(false)
 const {segments}=timeline(tracks,a.ids,false,a.narrated)
 const seg=segments.find(s=>s.part===n)??segments.find(s=>!s.part)
 const audio=tracks.find(t=>t.id===seg?.id)
 const cues=a.narrated?audio?.cues:part?.cues
 const current=cues?.findIndex(c=>time>=c.start&&time<c.end)??-1
 const script=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  if(!audio||!el.current||!seg)return
  const p=el.current,url=URL.createObjectURL(audio.blob)
  p.src=url;p.currentTime=seg.begin;tick(seg.begin)
  return ()=>{p.pause();p.removeAttribute('src');p.load();URL.revokeObjectURL(url)}
 },[audio?.id,n])
 useEffect(()=>{
  if(follow&&current>=0){
   const box=script.current,node=box?.querySelector<HTMLElement>('[data-playing="true"]')
   if(box&&node)box.scrollTo({top:box.scrollTop+node.getBoundingClientRect().top-box.getBoundingClientRect().top-50})
  }
 },[current,follow])
 return <section className="panel transcript">
  <div className="panel-top"><h2>听力原文</h2><div className="seg">{nums.map(p=><button key={p} aria-pressed={p===n} onClick={()=>set(p)}>Part {p}</button>)}</div></div>
  {audio&&<div className="audio-info"><audio aria-label="重听录音" ref={el} controls onTimeUpdate={e=>{const el=e.currentTarget;tick(el.currentTime);if(seg&&el.currentTime>=seg.end&&!el.paused)el.pause()}}/>
   {!!cues?.length&&<label className="switch"><input type="checkbox" checked={follow} onChange={e=>scroll(e.target.checked)}/>跟随朗读</label>}</div>}
  {paper.source==='cambridge'&&<p className="hint">{a.narrated?'逐句时间对应合成朗读，仅供精听。':'根据教材文字稿整理，未与出版录音逐句对齐。'}原稿缺失内容不补写。</p>}
  <details className="transcript-disclosure"><summary>查看全部原文与听写记录</summary>
  <div className="transcript-body" ref={script}>
  {cues?.length?cues.map((c,i)=><div key={i} data-playing={current===i}>
   <button disabled={!audio} onClick={()=>{if(el.current){el.current.currentTime=c.start;void el.current.play()}}}><small>{audioClock(c.start)}</small><span>{c.text}</span></button>
   {a.dictation[n+'-'+i]&&<p>我的听写　{a.dictation[n+'-'+i]}</p>}
  </div>):<p>{part?.transcript||'本部分无原文。'}</p>}
  </div>
  </details>
  {!cues?.length&&Object.entries(a.dictation).filter(([k])=>k.startsWith(n+'-')).map(([k,t])=><p key={k}>我的听写　{t}</p>)}
 </section>
}
function Original({a,paper,part,close}:{a:Attempt;paper:Paper;part:number;close:()=>void}){
 const section=parts(paper,a.subject).find(s=>s.n===part)
 if(!section)return null
 return <Modal title={'原题与标注 · Part '+part} close={close} wide actions={<Btn onClick={close}>关闭</Btn>}>
  <div className="answer-preview" lang="en"><NotePreview part={part} marks={a.notes}>
   {a.subject==='R'&&<div className="paper-text"><h2><Line tag={'p'+part+'-title'} text={section.title}/></h2><Blocks blocks={section.passage??[]} prefix={'p'+part} passage/></div>}
   <Questions part={section} review attempt={a} focus={()=>{}} answer={()=>{}}/>
   {a.notes.filter(m=>m.part===part&&m.note).map(m=><div className="note-summary" key={m.id}><b>{m.text}</b><p>{m.note}</p></div>)}
  </NotePreview></div>
 </Modal>
}
function scoreExplanation(a:Attempt,records:Attempt[],band:string|null){
 if(band)return '本次为首见教材整卷模拟。参考分按 IDP 公布的平均换算表估算，不同试卷分界可能变化。'
 if(a.narrated)return '使用原文合成朗读，结果仅作题目核对，不计听力参考分及整套听力目标。'
 if(a.silent)return '无音频自习仅作题目核对，不计听力参考分及整套听力目标。'
 if(!a.marks.some(m=>m.answer.trim()))return '本次为空交，仅保留记录，不估分。'
 if(a.source==='original')return '原创模拟用于熟悉流程，不换算参考分。'
 if(a.mode==='review')return '错题重练不计参考分。'
 if(a.exposed||records.some(r=>r.paperId===a.paperId&&r.subject===a.subject&&r.started<a.started))return '同卷本科目已接触过，复练不计参考分。'
 if(a.marks.length===40&&a.mode==='mock'&&!credibleAttempt(a))return '有效作答不足，保留首答供复盘，不换算参考分。'
 return '仅首见教材的有效 40 题标准模拟显示参考分。'
}
export function Result(){
 const {route,records,history,active,paper,go,notify,reflections}=useStudy()
 const [coach,open]=useState<Mark>(),[keys,show]=useState<boolean>()
 const a=history.find(s=>s.id===route.id)
 const [filter,set]=useState('all'),[preview,peek]=useState(0),[adjust,change]=useState<Mark>()
 if(!a){
  const found=records.find(s=>s.id===route.id)
  const next=found?.full?active.find(s=>s.series===found.series):found
  return <section className="panel"><Empty title={next?'请先完成剩余考试再查看结果':'请从训练记录中打开成绩'}>
    <Btn onClick={()=>go(next?{page:'exam',id:next.id}:{page:'history'})}>{next?'继续考试':'训练记录'}</Btn></Empty></section>
 }
 const scored=a.narrated?a.marks.filter(validNarratedMark):a.marks
 const absent=a.narrated?a.marks.filter(m=>!validNarratedMark(m)):[]
 const summary=scoreSummary(scored),band=freshMock(a,records)?estimate(a.subject,a.marks):null
 const series=a.full?history.filter(x=>x.series===a.series).sort((a,b)=>a.started-b.started):[a]
 const mistakes=scored.filter(m=>!effective(m))
 const stopped=a.ids.length===40&&['mock','probe'].includes(a.mode)&&!credibleAttempt(a)
 const retry=mistakes.filter(m=>!stopped||!!m.answer.trim()||m.manual!==undefined)
 const display=a.marks.filter(m=>filter==='all'||filter==='flag'&&a.flags.includes(m.id)||!absent.includes(m)&&(filter==='wrong'&&!effective(m)||filter==='blank'&&!m.answer.trim()))
 async function reveal(m?:Mark){
  if(!a)return
  if(!m&&keys){show(false);return}
  try{
   await recordExposure(a,m?[m]:a.marks)
   if(m)change(m)
   else {set('all');show(true)}
  }catch(e){notify('无法保存查看状态，请重试。'+errorText(e))}
 }
 async function override(value?:boolean){
  if(!adjust||!a)return
  try{await updateResult(a.id,{marks:a.marks.map(m=>m.id===adjust.id?{...m,manual:value}:m)});notify('已重新计算本次成绩与错题记录。');change(undefined)}catch(e){notify(errorText(e))}
 }
 return <>
  <Title subtitle={a.paperTitle+' · '+(a.narrated?'合成朗读 · '+modes[a.mode]:a.silent?'无音频自习':modes[a.mode])+' · '+fullDate(a.finished)+(a.submittedBy==='timeout'?' · 到时自动交卷':'')}
   actions={<><Btn icon="history" onClick={()=>go({page:'history'})}>全部记录</Btn>{paper&&<Btn icon="refresh" onClick={()=>go({page:'setup',mode:a.mode,subject:a.subject,full:a.full,part:distinct(a.ids.map(qPart)).length===1?qPart(a.ids[0]):0,ids:a.mode==='review'?a.ids:undefined,id:a.paperId,silent:a.silent,narrated:a.narrated,repeatId:a.id})}>{a.subject==='W'?'重新写作':'再练一遍'}</Btn>}</>}>
   {a.full?'三科模拟成绩':subjects[a.subject]+(a.mode==='dictation'?'听写记录':'训练结果')}</Title>
  {a.full&&<div className="book-nav">{series.map(s=><button key={s.id} aria-pressed={s.id===a.id} onClick={()=>go({page:'result',id:s.id})}>{subjects[s.subject]} · {s.subject==='W'?total(Object.values(s.wordCounts??{}))+' 词':scoreSummary(s.marks).correct+' / '+s.marks.length}</button>)}</div>}
  {a.planDate&&<section className="panel result-next"><div><h3>已交卷 · {a.planDate.slice(5)} 冲刺安排</h3><p className="hint">保留首答。完成其他科目后再集中看解析。</p></div><Btn icon="right" onClick={()=>go({page:'home'})}>继续今日安排</Btn></section>}
  <div className="stack">
   {!paper&&<p className="notice">正在检查本地试卷。如已移除教材，重新导入后即可查看原题和题图。</p>}
   {a.subject==='W'?<EssayViewer a={a} paper={paper}/>:a.mode==='dictation'?<div className="panel"><h2>{Object.keys(a.dictation).length} 条听写 · {duration(studyTime(a))}</h2><p>可在原文下核对听写内容，听写不计入客观题正确率。</p></div>:<>
   <section className="panel score-head">
    <div className="raw-score"><div><small>正确题数</small><strong>{summary.correct} <i>/ {summary.count}</i></strong></div>
     <div><small>正确率</small><strong>{pct(summary.correct,summary.count)}</strong></div>
     <div><small>答错</small><strong>{summary.wrong}</strong></div><div><small>未答</small><strong>{summary.blank}</strong></div>
     <div><small>总耗时</small><strong className="smaller">{duration(studyTime(a))}</strong></div>
     {band&&<div><small>参考分 · Estimated</small><strong>{band}</strong></div>}
    </div>
    <p className="hint">{scoreExplanation(a,records,band)} 未作答计入总题数。{a.marks.some(m=>m.manual!==undefined)&&' 本次含手动调整。'}</p>
    {!!absent.length&&<p className="notice">第 {absent.map(m=>m.n).join('、')} 题缺少对应文字稿。保留作答供核对，合成朗读不计这些题的分数，也不加入错题复习。</p>}
    <ScoreTable marks={scored}/>
   </section>
   {paper&&<CoachOverview a={a} open={open}/>}
   <section className="panel answers-panel">
    <div className="panel-top"><h2>逐题核对</h2><div className="actions">
     <Btn onClick={()=>void reveal()}>{keys?'隐藏全部答案':'展开全部答案'}</Btn>
     {paper&&distinct(a.ids.map(qPart)).map(n=><Btn key={n} onClick={()=>peek(n)}>Part {n} 原题</Btn>)}
     {paper&&retry.length>0&&<Btn icon="refresh" styleType="primary" onClick={()=>go({page:'setup',mode:'review',id:a.paperId,subject:a.subject,ids:retry.map(m=>m.id),narrated:a.narrated||undefined})}>重练错题</Btn>}
    </div></div>
    <p className="hint">先盲改再看答案。展开全部答案或打开某题的判分窗口后，已查看的题目不再计为盲改。</p>
    {a.paperId==='C20-T2'&&a.subject==='R'&&a.marks.some(m=>m.n===3)&&<p className="notice">第 3 题原文和答案页的单复数有差异。本次按答案页评分，可手动调整。</p>}
    <div className="filters"><Tabs label="核对范围" items={[['all','全部 '+a.marks.length],['wrong','错题 '+mistakes.length],['blank','未答 '+summary.blank],['flag','已标记 '+a.flags.length]]} selected={filter} change={set}/></div>
    <div className="table-scroll"><table className="records-table"><thead><tr><th>题号</th><th>题型与原题</th><th>我的答案</th><th>参考答案</th><th>停留时间</th><th>判分</th></tr></thead>
     <tbody>{display.map(m=><tr key={m.id}>
      <th>{a.flags.includes(m.id)&&<Icon name="flag" fill size={12}/>} {m.n}</th>
      <td><small>{kinds[m.kind]} · Part {m.part}{a.source==='cambridge'?' · PDF '+m.page+' / 答案 '+m.keyPage:''}</small><div className="question-excerpt">{m.prompt}</div></td>
      <td className={'raw-answer '+(absent.includes(m)?'':effective(m)?'success':'incorrect')}>{m.answer||'未作答'}</td>
      <td>{(keys??!!reflectionFor(a,m,reflections)?.seen)&&<div>{m.expected.join(m.group?' + ':' / ')}{m.group&&<small>同组不分顺序</small>}</div>}
       {paper&&!absent.includes(m)&&<button className="link explain-key" aria-label={'第 '+m.n+' 题盲改与解析'} onClick={()=>open(m)}>{reflectionFor(a,m,reflections)?.cause?'已反思':reflectionFor(a,m,reflections)?.seen?'查看解析':'盲改与解析'}</button>}</td>
      <td>{Math.round((a.times[m.id]||0)/1000)} 秒</td>
      <td>{absent.includes(m)?<span>缺稿 · 不计分</span>:<button className={'mark-status '+(effective(m)?'success':'incorrect')} aria-label={'调整第 '+m.n+' 题判分'} onClick={()=>void reveal(m)}>{effective(m)?'正确':m.answer?'错误':'未答'}{m.manual!==undefined?' *':''} <Icon name="pen" size={13}/></button>}{!absent.includes(m)&&!effective(m)&&m.reason==='超出字数限制'&&<small>{m.reason}</small>}</td>
     </tr>)}</tbody></table></div>
    {!display.length&&<Empty icon="check" title="此分类没有题目"/>}
   </section></>}
   {a.subject==='L'&&paper&&<AudioScript a={a} paper={paper}/>}
  </div>
  {coach&&paper&&<Coach a={a} m={coach} key={coach.id} next={open} paper={paper} close={()=>open(undefined)}/>}
  {!!preview&&paper&&<Original a={a} paper={paper} part={preview} close={()=>peek(0)}/>}
  {adjust&&<Modal title={'调整第 '+adjust.n+' 题判分'} close={()=>change(undefined)} actions={<><Btn onClick={()=>override()}>恢复自动判分</Btn><Btn onClick={()=>override(false)}>判错</Btn><Btn styleType="primary" onClick={()=>override(true)}>判对</Btn></>}>
   <p>{adjust.prompt}</p><p>原始答案　{adjust.answer||'未作答'}</p><p>参考答案　{adjust.expected.join(adjust.group?' + ':' / ')}</p>
   <p className="hint">只调整本次得分和复习状态，原始输入与自动判分保留。</p>
  </Modal>}
 </>
}
const criteria=(n:number)=>[n===1?'Task Achievement':'Task Response','Coherence and Cohesion','Lexical Resource','Grammatical Range and Accuracy']
const criterionHints=(n:number)=>[n===1?'概括主要特征，选择准确数据进行比较。':'回应题目所有部分，明确立场，用论证与例证支持观点。','段落组织清楚，观点推进自然，衔接方式恰当。','用词准确，词汇范围与话题相称，留意拼写和搭配。','句型有变化，语法与标点准确，错误不妨碍理解。']
function WritingAssessment({a,id}:{a:Attempt;id:string}){
 const desc=useLiveQuery(async()=>(await db.meta.get('rubrics'))?.value as Rubrics|undefined,[])
 const init=a.self[id]??{scores:['','','',''],comment:''},[assessment,set]=useState<Appraisal>(init)
 const [band,choose]=useState('7'),[saved,say]=useState(false)
 const {notify,paper}=useStudy()
 const n=qNum(id)
 const guide=paper?.guides?.writing?.find(g=>g.id===id)
 const count=wordCount(a.answers[id]??'')
 const paras=(a.answers[id]??'').trim().split(/\n+/).filter(t=>t.trim()).length
 const limit=n===1?150:250
 function update(patch:Partial<Appraisal>){set({...assessment,...patch});say(false)}
 async function save(){
  try{await updateResult(a.id,{self:{...a.self,[id]:{...assessment,changed:Date.now()}}});say(true)}
  catch(e){notify(errorText(e))}
 }
 return <section className="panel assessment">
  <div className="panel-top"><h2>写作自评</h2>{desc&&<label>查阅评分描述 <select aria-label="查阅评分描述" value={band} onChange={e=>choose(e.target.value)}>{Array.from({length:10},(_,i)=><option value={9-i} key={i}>Band {9-i}</option>)}</select></label>}</div>
  <p>按四个维度记录自己的判断。{desc?'描述来自本机 IELTS Writing Band Descriptors（2023 年 5 月版）。':'下方为自查提示。'}不会生成自动写作分数。</p>
  <div className="lesson-plan">
   <h3>先检查任务完成度</h3>
   <p>{count} 词，{paras} 个非空文本段。{count<limit?'还差 '+(limit-count)+' 词。先补全题目要求，再展开具体信息。':'已到建议词数。继续检查是否每一段都在回应题目。'}</p>
   {guide&&<><h3>{guide.target}</h3>
    <ol>{guide.plan.map(t=><li key={t}>{t}</li>)}</ol>
    <details><summary>核对关键信息与示例片段</summary><ul>{guide.evidence.map(t=><li key={t}>{t}</li>)}</ul><blockquote lang="en">{guide.model}</blockquote><p className="hint">独立编写的局部示例，只展示一种写法。</p></details>
    <p><b>易偏题处　</b>{guide.trap}</p><p><b>二稿任务　</b>{guide.revise}</p></>}
   <label className="field-label">只改写最需要提高的一段<textarea rows={5} aria-label="写作二稿" lang="en" value={assessment.revised??''} onChange={e=>update({revised:e.target.value})} placeholder="Revise one paragraph. Your original stays unchanged."/></label>
   <label className="field-label">下次换题要复查的动作<select value={assessment.goal??''} onChange={e=>update({goal:e.target.value,met:undefined})}><option value="">选一个具体问题</option>{methods.filter(t=>t.skill==='W'&&t.tag.includes('W'+n)).map(t=><option key={t.id} value={t.id}>{t.criteria} · {t.label}</option>)}</select></label>
   {assessment.goal&&<><p>{method(assessment.goal).evidence}</p><label className="switch"><input type="checkbox" checked={assessment.met===true} onChange={e=>update({met:e.target.checked?true:undefined})}/>本次首稿中已经能找到以上证据</label>
    <label className="switch"><input type="checkbox" checked={assessment.met===false} onChange={e=>update({met:e.target.checked?false:undefined})}/>本次首稿还没做到</label></>}
  </div>
  {criteria(n).map((label,i)=><div className="criterion" key={i}>
    <div><h3>{label}</h3><p>{criterionHints(n)[i]}</p>
    {desc&&<details><summary>Band {band} 评分描述</summary><p lang="en">{desc[String(n)]?.[band]?.[i]}</p></details>}</div>
    <select aria-label={label} value={assessment.scores[i]} onChange={e=>{set({...assessment,scores:assessment.scores.map((s,j)=>j===i?e.target.value:s)});say(false)}}>
     <option value="">未自评</option>{Array.from({length:10},(_,j)=><option key={j} value={j}>{j} 分</option>)}
    </select>
   </div>)}
   <label className="field-label">自评笔记<textarea rows={4} aria-label="自评笔记" placeholder="引用至少三个连续的首稿英文词，并写出判断依据或下次动作。" value={assessment.comment} onChange={e=>{set({...assessment,comment:e.target.value});say(false)}}/></label>
   {assessment.met!==undefined&&<p className="hint">{a.exposed?'已见题目，仅作复练。':!count?'未作答，留待新的首稿验证。':!assessment.comment.trim()?'待证。请在自评笔记留下首稿依据或具体问题。':assessment.met&&!firstExcerpt(a.answers[id],assessment.comment)?'待证。请在笔记中摘录首稿连续三个英文词以上，二稿另存。':'已留首稿依据，下一训练日按新题核对。'}</p>}
   <div className="actions"><Btn icon="save" styleType="primary" onClick={save}>保存自评</Btn>{saved&&<span className="success">已保存</span>}</div>
 </section>
}
function EssayViewer({a,paper}:{a:Attempt;paper?:Paper}){
 const {history,go}=useStudy()
 const [id,select]=useState(a.ids[0]),[compare,pick]=useState('')
 const task=paper?.writing.find(t=>t.id===id),n=qNum(id)
 const others=history.filter(b=>b.subject==='W'&&b.id!==a.id&&b.ids.includes(id)),other=others.find(o=>o.id===compare)
 const prompts=a.prompts?.[id]??blocksText(task?.prompt)
 function download(markdown:boolean,withImage=false){
  const filename=a.paperId+'-Task'+n+'-'+dateKey(a.finished)
  const intro=markdown?'## ':'',head=markdown?'# ':''
  const text=[head+a.paperTitle+' · Task '+n,fullDate(a.finished)+' · '+wordCount(a.answers[id]||'')+' words · '+duration(a.times[id]||0),intro+'Task','You should spend about '+(n===1?20:40)+' minutes on this task. Write at least '+(n===1?150:250)+' words.',prompts,
  intro+'My response',a.answers[id]||'',...(a.self[id]?[intro+'Revision',a.self[id].revised||'',intro+'Self-review',a.self[id].comment||'',a.self[id].goal?method(a.self[id].goal!).label:'']:[])].join('\n\n')
  const images=task?.prompt.filter((b):b is Extract<Task['prompt'][number],{type:'image'}>=>typeof b!=='string'&&b.type==='image')??[]
  if(withImage){
   for(const [i,b] of images.entries())saveFile(filename+'-figure'+(i+1)+'.'+b.src.split(';')[0].split('/')[1],new Blob([Uint8Array.from(atob(b.src.split(',')[1]),s=>s.charCodeAt(0))],{type:b.src.split(';')[0].slice(5)}))
   return
  }
  const appendix=markdown&&images.length?'\n\n## Figures\n\n'+images.map(b=>'!['+b.alt+']('+b.src+')').join('\n\n'):''
  saveFile(filename+(markdown?'.md':'.txt'),'\uFEFF'+text+appendix,markdown?'text/markdown;charset=utf-8':'text/plain;charset=utf-8')
 }
 const essay=(item:Attempt)=><div className="essay-copy"><small>{fullDate(item.finished)}　·　{wordCount(item.answers[id]||'')} 词　·　{duration(item.times[id]??0)}</small><p lang="en">{item.answers[id]||'本题未作答'}</p></div>
 return <>
  <section className="panel essay-view">
   <div className="panel-top"><div className="seg">{a.ids.map(k=><button key={k} aria-pressed={id===k} onClick={()=>{select(k);pick('')}}>Task {qNum(k)}</button>)}</div>
    <div className="actions"><Btn icon="download" onClick={()=>download(false)}>TXT</Btn><Btn icon="download" onClick={()=>download(true)}>Markdown</Btn>{task?.prompt.some(b=>typeof b!=='string'&&b.type==='image')&&<Btn onClick={()=>download(false,true)}>题图</Btn>}</div>
   </div>
   <details className="essay-prompt"><summary>查看原题与图表</summary>
   {task?<div className="answer-preview"><NotePreview part={n} marks={a.notes}><div className="paper-text"><Blocks blocks={task.prompt} prefix={task.id}/></div></NotePreview></div>:<p>{prompts}</p>}
   </details>
   <div className="compare-bar"><h2>{other?'同题对照':'我的作文'}</h2><select aria-label="对比同题历史作文" value={compare} disabled={!others.length} onChange={e=>pick(e.target.value)}>
    <option value="">{others.length?'对比同题历史作文':'暂无其他版本'}</option>
    {others.map(b=><option key={b.id} value={b.id}>{fullDate(b.finished)} · {wordCount(b.answers[id]??'')} 词</option>)}
   </select>{paper&&<Btn icon="pen" onClick={()=>go({page:'setup',mode:'practice',subject:'W',part:n,id:paper.id})}>重写本题</Btn>}</div>
   <div className={'essay-columns'+(other?' compare':'')}>{essay(a)}{other&&essay(other)}</div>
   <p className="hint">文档含完整文字题目及作答。带图题的 Markdown 会内嵌原图，也可单独下载题图。</p>
   {a.notes.filter(m=>m.part===n&&m.note).map(m=><div className="note-summary" key={m.id}><b>{m.text}</b><p>{m.note}</p></div>)}
  </section>
  <WritingAssessment a={a} id={id} key={a.id+id}/>
 </>
}
export function Essays(){
 const {history,library,go}=useStudy()
 const [filter,set]=useState('all')
 const list=history.filter(a=>a.subject==='W'&&(filter==='all'||a.ids.some(id=>id.endsWith('TASK'+filter))))
 return <><Title subtitle="查看字数、用时和自评，打开作文可比较同一道题的多次作答。" actions={<Btn styleType="primary" icon="pen" onClick={()=>go({page:library.length?'setup':'library',id:library.find(p=>p.id==='C20-T1')?.id||library[0]?.id,subject:'W',mode:'practice'})}>开始写作</Btn>}>作文记录</Title>
  <div className="filters"><Tabs label="任务" selected={filter} change={set} items={[['all','全部'],['1','Task 1'],['2','Task 2']]}/></div>
  <section className="panel rec-list">{list.length?list.map(a=><div key={a.id}><RecentRow a={a}/><div className="essay-snippet">{a.ids.map(id=><p key={id}><b>Task {qNum(id)} · {a.wordCounts?.[id]||0} 词</b> {a.answers[id]||'未作答'}</p>)}</div></div>):<Empty icon="pen" title="还没有对应的作文"/>}</section>
 </>
}
function ReviewDetail({item,close}:{item:ReviewItem;close:()=>void}){
 const {go,library,notify,reflections}=useStudy()
 const a=item.attempt,m=item.mark
 const [revealed,reveal]=useState(false)
 const [note,set]=useState(item.state.note),[preview,peek]=useState(false),[coach,open]=useState(false)
 const paper=useLiveQuery(()=>db.papers.get(a.paperId),[a.paperId])
 async function apply(mastered?:boolean){
  try{
   const next={...item.state,note,updated:Date.now()}
   if(mastered!==undefined){next.mastered=mastered;next.changed=Date.now()}
   await db.reviews.put(next);notify('已保存复习记录。');close()
  }catch(e){notify(errorText(e))}
 }
 return <>
  <Modal title={a.paperTitle+' · '+subjects[a.subject]+' '+m.n} close={close} wide actions={<>
    <Btn onClick={()=>apply(!item.mastered)}>{item.mastered?'移回待复习':'标记已掌握'}</Btn><Btn icon="save" onClick={()=>apply()}>保存备注</Btn>
    <Btn styleType="primary" disabled={!paper} onClick={()=>go({page:'setup',subject:a.subject,mode:'review',id:a.paperId,ids:[m.id],narrated:a.narrated||undefined})}>重新练习</Btn></>}>
   <small>{kinds[m.kind]} · Part {m.part}　首次错误 {fullDate(item.first)}　累计 {item.incorrect} 次</small>
   <p className="review-question">{m.prompt}</p>
   <p>上次错误答案　<strong className="incorrect">{m.answer||'未作答'}</strong></p><button className="link" aria-expanded={revealed} onClick={async()=>{
    if(revealed){reveal(false);return}
    try{await recordExposure(a,[m]);reveal(true)}catch(e){notify(errorText(e))}
   }}>{revealed?'收起参考答案':'展开参考答案'}</button>
   {revealed&&<strong className="success">{m.expected.join(m.group?' + ':' / ')}</strong>}
   {paper&&<Btn icon="target" onClick={()=>open(true)}>{reflectionFor(a,m,reflections)?.seen?'查看逐题解析':'盲改与逐题解析'}</Btn>}
   {paper?<Btn styleType="quiet" icon="read" onClick={()=>peek(true)}>查看完整原题与标注</Btn>:<p>恢复这本教材后可查看完整原题。</p>}
   <div className="attempt-log">{item.history.map(h=><div key={h.attemptId}><span>{fullDate(h.at)}</span><b className={h.ok?'success':'incorrect'}>{h.ok?'正确':'错误'}</b><span>{h.answer||'未作答'}</span><small>{h.daily?h.transfer===undefined?'隔日再答':h.transfer?'换题正确':'换题仍错':duration(h.ms)}</small></div>)}</div>
   <label>个人备注<textarea aria-label="个人备注" value={note} rows={3} onChange={e=>set(e.target.value)}/></label>
  </Modal>
  {coach&&paper&&<Coach a={a} paper={paper} m={m} close={()=>open(false)}/>}
  {preview&&paper&&<Original a={a} paper={paper} part={m.part} close={()=>peek(false)}/>}
 </>
}
export function Review(){
 const {reviews,library,go}=useStudy()
 const [filter,set]=useState('open'),[s,subject]=useState('all'),[kind,type]=useState('all'),[book,choose]=useState('all'),[id,pick]=useState(''),[page,more]=useState(1)
 const now=Date.now(),due=reviews.filter(r=>!r.mastered&&r.next<=now),open=reviews.filter(r=>!r.mastered)
 const source=filter==='due'?due:filter==='open'?open:reviews.filter(r=>r.mastered)
 const list=source.filter(r=>(s==='all'||r.attempt.subject===s)&&(kind==='all'||r.mark.kind===kind)&&(book==='all'||r.attempt.book===book))
 const current=reviews.find(r=>r.id===id),first=list.find(r=>library.some(p=>p.id===r.attempt.paperId))
 const group=first?list.filter(r=>r.attempt.paperId===first.attempt.paperId&&r.attempt.subject===first.attempt.subject&&!!r.attempt.narrated===!!first.attempt.narrated):[]
 function train(){
  if(!first)return
  go({page:'setup',subject:first.attempt.subject,mode:'review',id:first.attempt.paperId,ids:group.map(r=>r.id),narrated:first.attempt.narrated||undefined})
 }
 return <>
  <Title subtitle={'按作答情况安排 1、3、7、14、30 天复习。答错回到第 1 天。'} actions={first&&<Btn icon="refresh" styleType="primary" onClick={train}>重练 {first.attempt.paperId} · {subjects[first.attempt.subject]} {group.length} 题</Btn>}>错题本</Title>
  <div className="filters">
   <Tabs label="复习状态" selected={filter} change={v=>{set(v);more(1)}} items={[['open','未掌握 '+open.length],['due','今日到期 '+due.length],['learned','已掌握 '+(reviews.length-open.length)]]}/>
   <select aria-label="错题科目" value={s} onChange={e=>subject(e.target.value)}><option value="all">全部科目</option><option value="L">听力</option><option value="R">阅读</option></select>
   <select aria-label="错题教材" value={book} onChange={e=>choose(e.target.value)}><option value="all">全部教材</option>{distinct(reviews.map(r=>r.attempt.book)).map(b=><option key={b} value={b}>{bookLabel(b)}</option>)}</select>
   <select aria-label="错题类型" value={kind} onChange={e=>type(e.target.value)}><option value="all">全部题型</option>{distinct(reviews.map(r=>r.mark.kind)).map(k=><option key={k} value={k}>{kinds[k]}</option>)}</select>
  </div>
  <section className="panel mistakes">
   {list.length?list.slice(0,page*40).map(r=><button key={r.id} onClick={()=>pick(r.id)}>
    <span className={'skill-ico '+r.attempt.subject}><Icon name={subjectIcon(r.attempt.subject)} size={19}/></span>
    <span className="mistake-text"><small>{r.attempt.paperId} · {subjects[r.attempt.subject]} Q{r.mark.n} · {kinds[r.mark.kind]}</small><b>{r.mark.prompt}</b>{r.state.note&&<small>备注　{r.state.note}</small>}</span>
    <span className="mistake-time"><b>{r.mastered?'已掌握':r.next<=now?'已到期':shortDate(r.next)+' 复习'}</b><small>错误 {r.incorrect} 次 · 共答 {r.history.length} 次</small></span><Icon name="next" size={16}/>
   </button>):<Empty icon="bookmark" title={reviews.length?'当前筛选下没有题目':'还没有错题'}><p>阅读、听力交卷后，答错和未作答的题目会自动加入。</p><Btn onClick={()=>go({page:'library'})}>前往题库</Btn></Empty>}
   {list.length>page*40&&<Btn onClick={()=>more(page+1)}>显示更多</Btn>}
  </section>
  {current&&<ReviewDetail key={current.id} item={current} close={()=>pick('')}/>}
 </>
}
function subjectIcon(s:Subject){return s==='R'?'read' as const:'headset' as const}
