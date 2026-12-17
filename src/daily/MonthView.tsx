import {useEffect,useState} from 'react'
import {Btn,Empty,Modal,Progress,Tabs,Title,useStudy,type StudyContext} from '../ui/common'
import {Icon,type Glyph} from '../ui/Icon'
import {db} from '../core/db'
import type {Route} from '../core/types'
import {dateKey,dayStart,distinct,effective,errorText,pad,qPart,pct} from '../core/util'
import {scoreSummary} from '../core/scoring'
import {kinds} from '../core/types'
import {month,localStart,distribution,actionProgress,protectedPapers,isCheckpoint,assessmentItems,type Assignment,type DayPlan} from './sprint'
import {steps,skillLabels,type Budget,type Skill} from './types'
import {method,progressChecks,skillTitle,methods} from './agenda'
import {beginDay,ready,DailyGate} from './journal'
import {dayStatus} from './core'
import type {Kind} from '../bank'
export const symbols:Record<Skill,Glyph>={L:'headset',R:'read',W:'pen',S:'mic'}
export function PlanSettings(){
 const {prefs,settings}=useStudy()
 const start=prefs.sprintStart??'2026-12-18'
 return <section className="panel settings-form sprint-settings"><h2>一个月冲刺</h2>
  <div className="form-grid">
   <label>第一天<input type="date" min="2020-01-01" max="2099-12-01" value={start} onChange={e=>{if(e.target.value&&e.target.validity.valid)settings({sprintStart:e.target.value})}}/></label>
   <label>总分与四科目标<select value={prefs.target??7} onChange={e=>settings({target:+e.target.value})}>{Array.from({length:11},(_,i)=><option key={i} value={4+i*.5}>{(4+i*.5).toFixed(1)}</option>)}</select></label>
  </div>
  <label>每天四练建议时长<select value={prefs.dailyMinutes??75} onChange={e=>settings({dailyMinutes:+e.target.value as Budget})}>{[30,45,60,75,90].map(t=><option key={t} value={t}>{t} 分钟{t<60?' · 精简':t===75?' · 默认':''}</option>)}</select></label>
  <label className="switch"><input type="checkbox" checked={prefs.dailyFirst!==false} onChange={e=>settings({dailyFirst:e.target.checked})}/>专项前先完成每日四练</label>
  <p className="hint">每七天休息一天，测评日用四科测评替代四练。更改起点会移动日历，保留已经产生的记录。总分与各科按相同目标展示。</p>
 </section>
}
export function MonthCalendar({now=Date.now()}:{now?:number}){
 const {records,days,prefs,talks,library,media}=useStudy()
 const {entries,entry,summary}=month(prefs,now)
 const done=new Set(days.filter(d=>d.finished).map(d=>dateKey(d.finished)))
 const logged=new Set([...records,...talks].map(a=>dateKey(a.finished||a.started)).concat(days.map(d=>dateKey(d.updated))))
 const marked=entries.map(d=>{
  const checkpoint=isCheckpoint(d)
  const actual=checkpoint?assessmentItems(d,library,records,media,talks):[]
  const complete=done.has(d.date)||actual.length===4&&actual.every(a=>a.done)
  return {...d,checkpoint,complete}
 })
 return <div className="month-chart">
  <div className="month-caption"><strong>{entries[0].date.slice(5).replace('-','/')} — {entries.at(-1)!.date.slice(5).replace('-','/')}</strong><span>已完成 {marked.filter(d=>d.complete&&d.type!=='rest').length} / 27 天四科</span></div>
  <div className="month-grid" aria-label="冲刺日历">
   {Array.from({length:7},(_,i)=><span key={i} className="weekday">{'日一二三四五六'[new Date(localStart(entries[i].date)).getDay()]}</span>)}
   {marked.map(d=><span key={d.date} title={d.date+' · '+d.title} aria-label={d.date+' '+d.title+(d.complete?' 已完成':'')} aria-current={d.date===entry?.date?'date':undefined} className={['date-day',d.checkpoint?'test-day':'',d.type==='rest'?'rest':'',d.complete?'passed':logged.has(d.date)?'some':'',d.date===entry?.date?'current':''].join(' ')}>
    {d.type==='rest'?'休':d.date.slice(8)==='01'?(Number(d.date.slice(5,7))+'月'):Number(d.date.slice(8))}
    {d.complete&&<Icon name="check" size={11}/>}
   </span>)}
  </div>
  <div className="month-legend"><span>测评</span><span>有练习</span><span>四科完成</span><span>{summary.slice(5)} 总结</span></div>
 </div>
}
function PlanDetail({close}:{close:()=>void}){
 const info=useStudy()
 const {entries,from,summary}=month(info.prefs)
 return <Modal title="本月怎么练" wide close={close} actions={<Btn onClick={close}>返回今天</Btn>}>
  <p>从 {dateKey(from)} 起，每七天休息一天，{summary} 汇总。五次四科测评负责定位问题。其他训练日用短练、改错和新题验证。下一次用时随失分和自评调整。</p>
  <p className="hint">日历只展示主题和预计总时长，包含复盘。听力的实际时长取决于录音。精简版可在设置切换。休息不产生补课欠账。</p>
  <div className="plan-list">{entries.map(d=><div key={d.day} className={d.type==='rest'?'break':''}><b>{d.date.slice(5)}</b><span>{d.title}</span><small>{d.type==='rest'?'休息':d.minutes+(d.coreMin>=60?(info.prefs.dailyMinutes??75)-60:0)+' 分'}</small><p>{d.exit}</p></div>)}</div>
 </Modal>
}
function routeFor(info:StudyContext,entry:DayPlan,a:Assignment):{route:Route;done:boolean;label:string}{
 const {library,records,history,media,talks,reflections}=info
 const basics=actionProgress(entry,a,history,talks)
 const label=a.label,defaultRoute:Route={page:'training'}
 if(a.mode==='repair'){
  const last=month(info.prefs).entries.slice(0,entry.day-1).findLast(isCheckpoint)
  const exam=last&&assessmentItems(last,library,records,media,talks).find(t=>t.skill===a.skill)
  const tried=exam?.done?exam.route.id:undefined
  const talk=a.skill==='S'?talks.find(t=>t.id===tried):undefined
  const test=history.find(t=>t.id===tried)
  const done=!!(talk?.reviewed&&dateKey(talk.reviewed)===entry.date||test&&(
   test.subject==='W'?Object.values(test.self).some(r=>r.revised&&r.changed&&dateKey(r.changed)===entry.date):
   !test.marks.some(m=>!effective(m))||reflections.some(r=>r.attemptId===test.id&&r.cause&&r.action&&dateKey(r.updated)===entry.date)||
   info.days.some(d=>d.recalls?.some(r=>r.attempt===test.id&&r.at&&dateKey(r.at)===entry.date))))
  return {route:tried?exam!.route:{page:'history'},done,label:tried?label+' · '+exam!.paper:label+' · 查看已有记录'}
 }
 if(a.skill==='X'){
  const focus=a.mode==='transfer'
  return {label,done:focus&&info.days.some(d=>d.finished&&dateKey(d.finished)===entry.date&&d.recalls?.some(r=>r.transferOK!==undefined)),route:focus?{page:'training',target:'transfer'}:{page:'statistics'}}
 }
 if(a.skill==='S'){
  const prev=talks.find(t=>t.part===a.part&&dateKey(t.started)===entry.date)
  return {label,done:basics,route:prev?{page:'speaking',id:prev.id}:{page:'speaking',part:a.part??0,planDate:entry.date}}
 }
 if(!a.paper||!library.some(p=>p.id===a.paper))return {label:label+' · 需题库',route:{page:'library'},done:false}
 const prev=records.find(r=>r.subject===a.skill&&r.paperId===a.paper&&dateKey(r.started)===entry.date&&(!a.part||r.ids.some(id=>qPart(id)===a.part))&&(!r.finished||basics))
 const narrated=a.skill==='L'&&!media.some(t=>t.paperId===a.paper&&t.verified&&(!t.part||t.part===a.part))&&media.some(t=>t.paperId===a.paper&&t.narrated&&t.part===a.part)
 const probe=narrated&&entry.day<=3
 const route:Route=prev?{page:prev.finished?'result':'exam',id:prev.id}:{page:'setup',id:a.paper,subject:a.skill as 'L'|'W'|'R',part:a.part??0,mode:probe?'probe':'practice',narrated:narrated||undefined,planDate:entry.date}
 return {label:label+(probe?' · 合成首听':''),done:basics,route}
}
function DayTasks({entry}:{entry:DayPlan}){
 const info=useStudy()
 const {go}=info
 const {assessment}=ready(info)
 const tasks=entry.actions.map(a=>{
  const check=assessment.find(t=>t.skill===a.skill)
  const action=check?{route:check.route,label:a.label,done:check.done}:routeFor(info,entry,a)
  return {...action,a,check}
 })
 return <section className="panel day-tasks"><div className="panel-top"><h2>{entry.title}</h2><small>{entry.date}</small></div>
  {tasks.map(({a,route,label,done,check},i)=><div className="task-link" key={i}>
    <span className={'skill-ico '+a.skill}><Icon name={done?'check':symbols[a.skill as Skill]??'target'} size={18}/></span>
    <div><h3>{label}　<small>{a.minutes} 分钟</small></h3><p>{a.goal}</p>
    {check&&<small>{check.paper} · {check.spoken?'原稿合成，成绩单列':check.fallback?'原创合成，练流程与节奏':check.skill==='S'?'自行作答与回听':'按正式时限'}</small>}</div>
    <Btn onClick={()=>{if(route.target==='transfer')document.getElementById('transfer')?.scrollIntoView();else go(route)}}>{done?'回看':check?.partial?'继续':'进入'}</Btn>
  </div>)}
  <p className="hint">{entry.exit}</p>
 </section>
}
export function SprintPanel({now}:{now:number}){
 const info=useStudy()
 const {prefs,go,library,cards,days}=info
 const {plan,assessment,status,passed}=ready(info,now)
 const [more,set]=useState(false)
 const {entry,early,finished,rest}=plan
 const target=(prefs.target??7).toFixed(1)
 const d=status.done??status.open
 const budget=d?.budget??(entry?.type==='taper'&&prefs.dailyMinutes===75?45:prefs.dailyMinutes??75)
 const {focus}=distribution(info,budget,now)
 const next=assessment.find(t=>!t.done)
 const before=early||rest||finished
 const done=!!status.done||passed
 const minutes=entry?entry.minutes+(!plan.assessment&&!rest?budget-entry.coreMin:0):budget
 const due=cards.filter(c=>c.next<=now).length
 const planTitle=early?'开练前准备':finished?'本轮冲刺总结':rest?'今天休息':entry?.title??'今日四练'
 return <section className="panel sprint">
  <div className="today-core">
   <div className="eyebrow"><span>{early?'START　'+plan.entries[0].date:finished?'SUMMARY':'DAY '+pad(plan.number)+' / 31'}</span><i/>目标总分 {target}　听读写说各 {target}</div>
   <h2>{planTitle}{entry&&!rest&&<small>约 {minutes} 分钟 · 含复盘</small>}</h2>
   <p>{early?'先导入个人题库和录音，检查离线状态。明天再开首测卷，保留真实起点。':finished?'比较不同日期的首答、换题和写说修改记录。没有新证据的科目继续标为待测。':rest?'今天不推新任务。到期复习顺延，明天仍按原上限安排。':plan.assessment?entry?.carry:focus?'今天多留时间给'+skillTitle[focus.skill]+'。'+focus.why.slice(0,2).join('，')+'。':entry?.carry}</p>
   {!library.some(p=>p.source==='cambridge')&&!rest&&<p className="notice">当前仅有本机可用材料。先导入个人题库，保留教材首测机会。<button className="link" onClick={()=>go({page:'library'})}>导入题库</button></p>}
   {assessment.length>0?<div className="today-steps tests">{assessment.map(t=><button key={t.skill} className={t.done?'done':''} onClick={()=>go(t.route)}><b><Icon name={t.done?'check':symbols[t.skill]} size={16}/> {skillTitle[t.skill]} · {t.action.minutes}′</b><span>{t.partial?'进行中':t.done?'已交 · 回看':t.aborted?'样本不足 · 再练':t.spoken?'原文合成单遍':t.fallback?'原创合成首测':t.paper==='ORIG-T1'?'原创练习':t.paper}</span></button>)}</div>
    :!before&&<div className="today-steps">{steps.map(s=><div key={s} className={d?.complete.includes(s)?'done':''}><b><Icon name={d?.complete.includes(s)?'check':symbols[s]} size={16}/> {skillTitle[s]}</b><span>{(d?.allocation??distribution(info,budget,now).minutes)[s]} 分钟</span></div>)}</div>}
   {rest&&<div className="off-day"><Icon name="calendar"/>下一次 · {plan.entries[plan.number]?.title}　{plan.entries[plan.number]?.date}</div>}
   {assessment.some(t=>t.aborted)&&<p className="hint">过早结束的记录保存在历史里。未形成完整样本，今天也可改做原创四练。<button className="link" onClick={()=>go({page:'materials'})}>看口语记录</button></p>}
   <div className="actions">
    {early?<Btn styleType="primary" icon="shield" onClick={()=>go({page:'settings'})}>检查离线准备</Btn>
    :finished?<Btn styleType="primary" icon="chart" onClick={()=>go({page:'statistics'})}>查看总结</Btn>
    :rest?<Btn onClick={()=>go({page:'materials'})}>自选回顾</Btn>
    :next&&!done?<Btn styleType="primary" icon="play" onClick={()=>go(next.route)}>{next.partial?'继续':'开始'}{skillTitle[next.skill]}{entry?.day===1?'首测':'复测'}</Btn>
    :done?<Btn icon="right" styleType="primary" onClick={()=>go({page:'training'})}>{plan.assessment?'逐科复盘':'进入今日专项'}</Btn>
    :<Btn styleType="primary" icon="play" onClick={()=>void beginDay(info)}>{d?'继续今日四练':'开始今日四练'} · {budget} 分钟</Btn>}
    {(!entry||plan.assessment||done)&&!rest&&<Btn onClick={()=>void beginDay(info)}>{status.done?'回看今日四练':status.open?'继续今日四练':'原创四练'}</Btn>}
    {!done&&!rest&&<Btn onClick={()=>go({page:'training'})}>今日安排</Btn>}
    {!!due&&<button className="link" onClick={()=>go({page:'materials'})}>到期素材 {due}</button>}
   </div>
  </div>
  <aside><div className="month-title"><h3>冲刺日历</h3><button className="link" onClick={()=>set(true)}>查看安排 <Icon name="next" size={14}/></button></div><MonthCalendar now={now}/></aside>
  {more&&<PlanDetail close={()=>set(false)}/>}
 </section>
}
type Target={paper:string;subject:'L'|'R';part:number;kind:Kind;count:number;competency:string;source:string;weight:number;ids:string[]}
function FreshExercise(){
 const info=useStudy()
 const {records,library,history,media,go,days,reflections}=info
 const [targets,set]=useState<Target[]>(),[msg,message]=useState('')
 useEffect(()=>{
  let live=true
  void (async()=>{
   const due=info.reviews.filter(r=>!r.mastered)
   const priority=new Map<string,number>(),seen=new Set(records.flatMap(a=>a.ids))
   for(const review of due){
    const key=review.attempt.subject+review.mark.kind
    priority.set(key,(priority.get(key)??0)+(review.next<=Date.now()?3:1)+(review.incorrect>1?2:0)+(reflections.find(r=>r.attemptId===review.attempt.id&&r.questionId===review.id)?.blindOK===false?2:0))
   }
   for(const day of days.slice(0,7)){
    for(const r of day.recalls??[])if(r.transferOK===false||!r.next||!r.ok){
     const key=r.skill+({gap:'note',match:r.skill==='R'?'information':'matching'} as Record<string,string>)[r.kind]
     const index=key.endsWith('undefined')?r.skill+r.kind:key
     priority.set(index,(priority.get(index)??0)+6)
    }
   }
   const rows:Target[]=[]
   for(const c of library.filter(c=>!protectedPapers.includes(c.id)&&c.source!=='original')){
    const p=await db.papers.get(c.id)
    if(!live||!p)continue
    for(const subject of ['R','L'] as const)for(const part of (subject==='L'?p.listening:p.reading)){
     const section=part.groups.flatMap(g=>g.questions.map(q=>q.id))
     if(section.some(id=>seen.has(id)))continue
     const audio=media.filter(m=>m.paperId===p.id&&(m.part===part.n||!m.part&&m.breaks.length===3))
     if(subject==='L'&&!audio.length)continue
     for(const kind of distinct(part.groups.map(g=>g.kind))){
      const ids=part.groups.filter(g=>g.kind===kind).flatMap(g=>g.questions.map(q=>q.id))
      const weight=priority.get(subject+kind)??0
      const hits=due.filter(t=>t.mark.kind===kind&&t.attempt.subject===subject)
      const count=hits.length
      if(weight)rows.push({paper:p.id,subject,kind,part:part.n,ids,count:ids.length,weight,source:subject==='L'?(audio.some(a=>!a.narrated)?'本地录音':'合成朗读'):'新文章',competency:count?'同题型 '+count+' 道未掌握':'近期换题需要验证'})
     }
    }
   }
   if(live)set(rows.sort((a,b)=>b.weight-a.weight||a.count-b.count))
  })().catch(e=>{if(live)message(errorText(e))})
  return ()=>{live=false}
 },[records,days,library,media,reflections])
 const checks=progressChecks(days)
 const top=targets?.filter((t,i,rows)=>rows.findIndex(r=>r.kind===t.kind&&r.subject===t.subject)===i).slice(0,2)
 const completed=history.filter(a=>a.transfer&&a.marks.length>0)
 return <section className="panel" id="transfer"><div className="panel-top"><h2>换一道新题验证</h2><Icon name="target" size={20}/></div>
  <p className="hint">四练已复查 {checks.rows.length} 道旧题，做过 {checks.trials.length} 次换题。其中 {checks.correct.length} 次两题都对，{checks.misses.length} 次只改对原题。</p>
  {msg&&<p className="alert">{msg}</p>}
  {top?.length?top.map(t=><div key={t.ids[0]} className="task-link"><div>
   <h3>{skillTitle[t.subject]} · {kinds[t.kind]}</h3><p>{t.competency}。{t.paper} · Part {t.part} · {t.count} 题 · {t.source}</p></div>
   <Btn onClick={()=>go({page:'setup',id:t.paper,subject:t.subject,mode:'practice',part:t.part,kind:t.kind,target:'transfer'})}>去验证</Btn></div>):<p className="hint">{targets?'暂未找到可用的未见同型题。保留周测卷，先做当日原创练习。':'正在核对新题…'}</p>}
  {!!completed.length&&<p className="hint">最近的专项换题　{completed[0].paperId}　{scoreSummary(completed[0].marks).correct} / {completed[0].marks.length}。首答与旧题复做分别保留。</p>}
 </section>
}
export function Training(){
 const info=useStudy()
 const {route,library,media,prefs,go,talks}=info
 const {plan,status,passed}=ready(info)
 const {entry}=plan
 const [paper,choose]=useState(library.find(t=>t.id===route.paperId)?.id??library.find(t=>!protectedPapers.includes(t.id)&&t.source==='cambridge')?.id??library[0]?.id)
 const [part,portion]=useState(2)
 const [gate,show]=useState<Route>()
 const {focus}=distribution(info,status.open?.budget??prefs.dailyMinutes??75)
 const speech=talks.filter(t=>!t.finished)
 const launch=(r:Route)=>{if(ready(info).required(r))show(r);else go(r)}
 useEffect(()=>{if(route.target==='transfer')document.getElementById('transfer')?.scrollIntoView()},[])
 return <>
  <Title subtitle="每天练过四科，再按需要练整篇、单段或单一题型。计时模考可从题库直接进入。" actions={<Btn icon="books" onClick={()=>go({page:'library'})}>全真模考与题库</Btn>}>专项训练</Title>
  <div className="two-col">
   <div className="stack">
    <section className="panel choose-topic"><div className="panel-top"><h2>选择专项</h2>{library.length>0&&<select aria-label="专项试卷" value={paper} onChange={e=>choose(e.target.value)}>{library.map(p=><option key={p.id} value={p.id}>{p.title}{protectedPapers.includes(p.id)?' · 测评预留':''}</option>)}</select>}</div>
     <div className="study-choice">{steps.map(s=><div key={s}><h3><Icon name={symbols[s]} size={18}/>{skillTitle[s]}</h3>
      <p>{{L:'分段练习、回放、听写和逐句核对',R:'按文章、题型或题量训练定位与推断',W:'图表与议论文，首稿保留并逐段改写',S:'逐题作答，本机录音、回听与复述'}[s]}</p>
      {s==='S'?<div className="actions"><select aria-label="口语部分" value={part} onChange={e=>portion(+e.target.value)}>{[0,1,2,3].map(n=><option key={n} value={n}>{n?'Part '+n:'全程模拟'}</option>)}</select>
       <Btn onClick={()=>launch({page:'speaking',part,paperId:paper})}>开始口语</Btn>
       <button className="link" onClick={()=>launch({page:'speaking',part})}>换原创题</button></div>:
       <div className="actions"><Btn disabled={!paper} onClick={()=>go({page:'setup',id:paper,subject:s,mode:'practice'})}>{skillTitle[s]}专项</Btn>
       {s==='L'?<><Btn disabled={!paper} onClick={()=>go({page:'setup',id:paper,subject:'L',mode:'dictation'})}>精听听写</Btn>
        {media.some(t=>t.paperId===paper&&t.narrated)&&<button className="link" onClick={()=>go({page:'setup',id:paper,subject:'L',mode:'probe'})}>合成首听</button>}</>:<Btn disabled={!paper} onClick={()=>go({page:'setup',id:paper,subject:s,mode:'intensive'})}>高压训练</Btn>}</div>}
     </div>)}</div>
     {!paper&&<Btn onClick={()=>go({page:'library'})}>先导入试卷</Btn>}
     {speech.map(t=><button key={t.id} className="record-row" onClick={()=>go({page:'speaking',id:t.id})}><Icon name="mic"/>继续口语 · {t.topic}<Icon name="next"/></button>)}
    </section>
    {entry&&!plan.rest&&<DayTasks entry={entry}/>}
   </div>
   <div className="stack">
    <section className="panel sprint-aside"><div className="panel-top"><h2>{plan.rest?'休息日':passed||status.done?'四科已完成':'今日四练'}</h2><Icon name="calendar"/></div>
     <p>{entry?.carry??'保留一份独立作答，再和范例比较。'}</p>
     {focus&&<p>本轮优先练{skillTitle[focus.skill]}，依据是{focus.why.join('，')}。</p>}
     {plan.assessment&&!passed&&<Btn styleType="primary" icon="left" onClick={()=>go({page:'home'})}>回到四科测评</Btn>}
     <Btn icon="right" onClick={()=>void beginDay(info)}>{status.done?'回看今日四练':status.open?'继续今日四练':'开始今日四练'}</Btn>
    </section>
    <FreshExercise/>
    {talks.some(t=>t.finished)&&<section className="panel"><h2>口语记录</h2>{talks.filter(t=>t.finished).slice(0,5).map(t=><button key={t.id} className="record-row" onClick={()=>go({page:'speaking',id:t.id})}><Icon name="mic" size={16}/>{dateKey(t.finished)} · {t.topic}<Icon name="next"/></button>)}</section>}
   </div>
  </div>
  {gate&&<DailyGate next={gate} close={()=>show(undefined)}/>}
 </>
}
