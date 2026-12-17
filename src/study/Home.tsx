import {SprintPanel} from '../daily/MonthView'
import {studyStreak,freshMock} from '../daily/sprint'
import {miniTime} from '../daily/core'
import {dateKey} from '../core/util'
import {useEffect,useState} from 'react'
import {type Attempt,type DailyPlan,defaultPlan,goalNames,modes,subjects,type Route} from '../core/types'
import {answeredCount,clock,duration,effective,pct,shortDate,distinct,qPart} from '../core/util'
import {activity,completion,currentBand,planPercent,measurableMarks,inputPractice} from '../core/stats'
import {estimate,scoreSummary,studyTime,validNarratedMark} from '../core/scoring'
import {remaining} from '../core/session'
import {Icon,type Glyph} from '../ui/Icon'
import {Btn,Empty,Modal,Progress,Title,useStudy} from '../ui/common'
import type {Subject} from '../bank'

export const subjectIcon:Record<Subject,Glyph>={L:'headset',R:'read',W:'pen'}
const planIcons:Record<keyof DailyPlan,Glyph>={listening:'headset',reading:'read',task1:'pen',task2:'pen',review:'bookmark',dictation:'sound'}
export const planKeys=Object.keys(goalNames) as (keyof DailyPlan)[]
export const planUnit=(key:keyof DailyPlan)=>key==='review'||key==='dictation'?'分钟':key.startsWith('task')?'篇':'套'
export const bookLabel=(id:string)=>id==='ORIG'?'原创模拟':/^C\d+$/.test(id)?'剑桥雅思 '+id.slice(1):id
export function PlanEditor({close}:{close:()=>void}){
 const {prefs,settings}=useStudy()
 const [draft,set]=useState({...prefs.plan})
 return <Modal title="编辑每日计划" close={close} actions={<><Btn styleType="quiet" onClick={()=>set(defaultPlan)}>恢复默认</Btn><Btn onClick={close}>取消</Btn><Btn styleType="primary" onClick={()=>{settings({plan:draft});close()}}>保存计划</Btn></>}>
  <p>设置每天的训练量。目标为 0 的项目将从计划中隐藏。</p>
  <div className="goal-rows">{planKeys.map(k=><label key={k}>{goalNames[k]}<input aria-label={goalNames[k]} type="number" min={0} value={draft[k]} onChange={e=>set({...draft,[k]:Math.min(1440,Math.max(0,Math.round(Number(e.target.value)||0)))})}/><span>{planUnit(k)}</span></label>)}</div>
 </Modal>
}
export function RecentRow({a}:{a:Attempt}){
 const {go,records}=useStudy()
 const summary=scoreSummary(a.narrated?a.marks.filter(validNarratedMark):a.marks),band=freshMock(a,records)?estimate(a.subject,a.marks):null
 return <button className="record-row" onClick={()=>go({page:a.finished?'result':'exam',id:a.id})}>
  <span className={'skill-ico '+a.subject}><Icon name={subjectIcon[a.subject]} size={20}/></span>
  <span className="record-name"><b>{a.paperTitle}</b><small>{subjects[a.subject]} · {a.narrated?'合成朗读 · '+modes[a.mode]:a.silent?'无音频自习':a.full?'三科连考':modes[a.mode]} · {shortDate(a.finished||a.started)}</small></span>
  {a.finished?<><span className="record-time">{duration(studyTime(a))}</span><span className="record-score">{a.subject==='W'?Object.values(a.wordCounts??{}).reduce((s,n)=>s+n,0)+' 词':a.mode==='dictation'?Object.keys(a.dictation).length+' 条听写':summary.correct+' / '+summary.count}{band&&<small>参考 {band}</small>}</span></>:
  <span className="record-score">继续练习<small>已答 {answeredCount(a)} / {a.ids.length}</small></span>}<Icon name="next" size={17}/>
 </button>
}
export function Home(){
 const {history,active,prefs,library,go,reviews,media,pwa,days,talks}=useStudy()
 const [editing,edit]=useState(false),[now,time]=useState(Date.now)
 useEffect(()=>{const t=setInterval(()=>time(Date.now()),active.length?1000:30000);return ()=>clearInterval(t)},[active.length])
 const [chosen,setChosen]=useState(prefs.preferred||'C20-T1')
 const selected=library.find(p=>p.id===chosen)??library.find(p=>p.id==='C20-T1')??library[0]
 const personal=library.filter(p=>p.source==='cambridge')
 const orig=library.find(p=>p.source==='original')
 const complete=(id:string)=>{
  const recorded=media.filter(m=>m.paperId===id&&m.verified)
  return recorded.some(t=>t.part===0)||recorded.length===4
 }
 const audio=selected&&complete(selected.id)?selected.id:library.find(p=>complete(p.id))?.id??selected?.id
 const today=activity([...history,...active],now),recent=active[0],done=completion(history,now),progress=planPercent(done,prefs.plan)
 const due=reviews.filter(r=>!r.mastered&&r.next<=now).length
 const plan=planKeys.filter(k=>prefs.plan[k])
 const date=new Date(now)
 const launch=(config:Partial<Route>={})=>selected?go({page:'setup',id:selected.id,subject:'R',mode:'mock',...config}):go({page:'library'})
 function startGoal(k:keyof DailyPlan){
  if(k==='review'){go({page:'review'});return}
  if(k==='dictation'&&media.some(m=>m.narrated&&m.paperId===selected?.id)){launch({subject:'L',mode:'dictation',narrated:true});return}
  if(k==='listening'||k==='dictation'){launch({id:audio,subject:'L',mode:k==='dictation'?'dictation':'mock'});return}
  if(k==='reading'){launch();return}
  launch({subject:'W',part:k==='task1'?1:2,mode:'practice'})
 }
 const learnMinutes=Math.floor((today.time+miniTime([...days,...talks],now))/60000)
 const mini=days.filter(d=>d.finished&&dateKey(d.finished)===dateKey(now)).flatMap(d=>Object.values(d.marks))
 const practice=scoreSummary(history.filter(a=>dateKey(a.finished)===dateKey(now)&&inputPractice(a)).flatMap(measurableMarks))
 const results=[{name:'今日学习',v:learnMinutes,unit:'分钟',ico:'clock'},{name:'听读练习题量',v:practice.count+mini.length,unit:'题',ico:'check'},{name:'听读练习正确率',v:pct(practice.correct+mini.filter(Boolean).length,practice.count+mini.length),unit:'',ico:'target'},{name:'连续学习',v:studyStreak([...history,...active],days,talks,prefs,now),unit:'天',ico:'calendar'}] as const
 return <>
  <Title actions={<div className="date-text"><Icon name="calendar" size={17}/>{date.getFullYear()} 年 {date.getMonth()+1} 月 {date.getDate()} 日　{date.toLocaleDateString('zh-CN',{weekday:'long'})}</div>}>今日训练</Title>
  <SprintPanel now={now}/>
  <div className="kpi-row">{results.map(r=><div key={r.name}><div><Icon name={r.ico} size={16}/>{r.name}</div>
    <strong>{r.v}</strong> {r.unit&&<small>{r.unit}</small>}</div>)}</div>
  <p className="hint" style={{marginBottom:16}}>听读含已完成微练习与试卷作答。合成朗读、无音频自习和错题复练请在学习统计中分开查看。</p>
  <div className="home-cols">
   <div className="stack">
    {recent&&<section className="panel resume">
     <div><span className="eyebrow">继续上次练习</span><h2>{recent.paperTitle} · {subjects[recent.subject]}</h2><p>{modes[recent.mode]}　已答 {answeredCount(recent)} / {recent.ids.length}{recent.deadline?'　剩余 '+clock(remaining(recent,now)):''}</p></div>
     <Btn icon="play" styleType="primary" onClick={()=>go({page:'exam',id:recent.id})}>继续训练</Btn></section>}
    <section className="panel plan">
     <div className="panel-top"><h2>自定加练目标</h2><button className="link" onClick={()=>edit(true)}><Icon name="settings" size={16}/>调整计划</button></div>
     <p className="hint">可选加练，独立统计。当天以冲刺安排为准。</p>
     <div className="plan-complete"><Progress value={progress} max={100}/><b>{progress}%</b></div>
     {plan.length?plan.map(k=>{
      const target=prefs.plan[k],value=done[k],checked=value>=target
      const type=k==='reading'?'R':k==='listening'||k==='dictation'?'L':k==='review'?'M':'W'
      return <button className={'goal'+(checked?' achieved':'')} key={k} onClick={()=>startGoal(k)}>
       <span className={'skill-ico '+type}><Icon name={checked?'check':planIcons[k]} size={19}/></span>
       <span>{goalNames[k]}</span><span className="goal-value">{value} <i>/</i> {target} {planUnit(k)}</span><Icon name="next" size={16}/></button>
     }):<Empty title="还没有训练目标"><Btn onClick={()=>edit(true)}>添加每日目标</Btn></Empty>}
    </section>
   </div>
   <div className="stack">
    <section className="panel quick">
     <div className="panel-top"><h2>快速开始</h2><button className="link" onClick={()=>go({page:'library'})}>全部题库 <Icon name="next" size={15}/></button></div>
     {selected?<>
      <select aria-label="快速开始试卷" value={selected.id} onChange={e=>setChosen(e.target.value)}>
       {library.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}
      </select>
      <div className="quick-buttons">{(['R','L','W'] as Subject[]).map(s=><Btn key={s} icon={subjectIcon[s]} onClick={()=>launch({subject:s})}>{subjects[s]}</Btn>)}</div>
      <Btn className="block" styleType="primary" icon="play" onClick={()=>launch({full:true,subject:'L',id:audio??selected.id})}>{audio&&audio!==selected.id?'三科连考 · '+(audio==='ORIG-T1'?'原创卷':audio):'开始三科连考'}</Btn>
      {!complete(selected.id)&&<p className="hint">本卷待导入听力录音，可直接练习阅读和写作。</p>}
      {selected.source==='original'&&<p className="hint">独立原创练习，使用本地合成录音。</p>}
     </>:<Btn icon="upload" onClick={()=>go({page:'library'})}>导入试卷</Btn>}
    </section>
    <section className="panel levels">
     <div className="panel-top"><h2>最近水平</h2><button className="link" onClick={()=>go({page:'statistics'})}>学习统计 <Icon name="next" size={15}/></button></div>
     <div className="level-row">{(['R','L'] as Subject[]).map(s=><div key={s}><small>{subjects[s]}参考分</small><strong>{currentBand(history,s)??'—'}</strong></div>)}
     <button onClick={()=>go({page:'review'})}><small>到期错题</small><strong>{due}</strong></button></div>
     <p className="hint">仅计首次接触的剑桥 40 题限时模拟。原文合成朗读单列。</p>
    </section>
   </div>
  </div>
  <section className="panel recents">
   <div className="panel-top"><h2>最近完成</h2><button className="link" onClick={()=>go({page:'history'})}>全部记录 <Icon name="next" size={15}/></button></div>
   {history.length?history.slice(0,4).map(a=><RecentRow key={a.id} a={a}/>):<p className="empty-line">暂无记录。完成第一次训练后，成绩和答题详情会保存在这里。</p>}
  </section>
  {editing&&<PlanEditor close={()=>edit(false)}/>}
 </>
}
