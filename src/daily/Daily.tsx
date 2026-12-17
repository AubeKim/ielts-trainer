import {useEffect,useRef,useState} from 'react'
import {Btn,Empty,Modal,Title,Tabs,Progress,useStudy} from '../ui/common'
import {Icon} from '../ui/Icon'
import {db} from '../core/db'
import {clock,dateKey,dayStart,duration,errorText,pad,total,shortDate,fullDate,saveFile,dayStart as startOfDay} from '../core/util'
import {blindResult,recallSummary,recallLines,method,progressChecks,material,skillTitle,dailyEvidence} from './agenda'
import {lessonOrder,dayStatus,advanceDay,markMini,planItems,itemKey} from './core'
import {steps,skillLabels,schedule,type DayLog,type DailyUnit,type Skill,type Card} from './types'
import {beginDay,ready,useJournal,useUnits,flushMini} from './journal'
import {DailyInput,ExplainMini} from './inputs'
import {DailyWriting,DailySpeaking,ExpressionRows,CardStudy} from './outputs'
import {Mic} from './Mic'
import {symbols} from './MonthView'
export function Daily(){
 const info=useStudy()
 const {route,days,go}=info
 const {units,waiting}=useUnits()
 if(!units)return waiting
 const d=route.id?days.find(t=>t.id===route.id):dayStatus(days).latest
 if(!d)return <section className="panel"><Empty title="尚未开始新一轮练习" icon="target"><Btn onClick={()=>beginDay(info)}>开始今日四练</Btn></Empty></section>
 const unit=units.find(u=>u.n===d.unit)
 if(!unit)return <Empty title="本单元尚未安装"><Btn onClick={()=>go({page:'settings'})}>检查离线资源</Btn></Empty>
 return d.finished?<DayReport day={d} units={units} unit={unit}/>:<Practice key={d.id} initial={d} unit={unit} units={units}/>
}
function Practice({initial,unit,units}:{initial:DayLog;unit:DailyUnit;units:DailyUnit[]}){
 const info=useStudy()
 const {go,days}=info
 const {view:v,patch}=useJournal(initial)
 const next=lessonOrder(v)[v.complete.length+1]
 const previous=days.filter(d=>d.finished&&d.id!==v.id).sort((a,b)=>b.finished-a.finished)[0]
 function advance(){
  patch(d=>advanceDay(d))
  window.scrollTo(0,0)
 }
 if(v.finished)return <DayReport day={v} units={units} unit={unit}/>
 const allocation=v.allocation??schedule[v.budget]
 return <div className="practice-day">
  <Title subtitle={'原创四练 · '+unit.topic+'　建议 '+v.budget+' 分钟 · 已练 '+duration(total(Object.values(v.times)))} actions={<Btn icon="exit" onClick={()=>go({page:'home'})}>保存并返回</Btn>}>{skillLabels[v.step]}</Title>
  <div className="lesson-track">{steps.map((s,i)=><div key={s} className={v.complete.includes(s)?'passed':s===v.step?'current':''}>
   <Icon name={v.complete.includes(s)?'check':symbols[s]} size={18}/><b>{skillTitle[s]}</b>
   <span>{allocation[s]} 分</span>
   {s===v.step&&<Progress value={Math.floor((v.stepTime?.[s]??0)/60000)} max={allocation[s]}/>}
  </div>)}</div>
  {v.listeningDeferred&&<p className="hint">{v.step==='L'?'读写说已保存，补完听力后计入本次四练。':'听力待补，完成读写说后返回。'}</p>}
  {(previous?.intention||v.lessonDate!==dateKey())&&<p className="tip-strip">{v.lessonDate!==dateKey()?'继续上次未完的四练，完成后计入今天。　':''}{previous?.intention&&'上次留下的提醒　'+previous.intention}</p>}
  {v.step==='W'?<DailyWriting view={v} unit={unit} patch={patch} advance={advance}/>:
   v.step==='S'?<DailySpeaking view={v} unit={unit} patch={patch} advance={advance}/>:
   <DailyInput key={v.step} units={units} view={v} patch={patch} advance={advance}/>}
  <p className="hint daily-end">已自动保存到本机。{next?'下一项 · '+skillLabels[next]:'最后一项'}。建议时长到点后仍可继续作答。</p>
 </div>
}
function DayReport({day:d,unit,units}:{day:DayLog;unit:DailyUnit;units:DailyUnit[]}){
 const {go,library,cards,history}=useStudy()
 const [show,pick]=useState<Skill>('L'),player=useRef<HTMLAudioElement>(null)
 const scores=Object.values(d.marks),check=progressChecks([d])
 const handoff=d.next&&dateKey(d.finished)===dateKey()&&(!d.next.id||library.some(c=>c.id===d.next!.id))?d.next:undefined
 const to=handoff??{page:'training' as const}
 const missed=Object.entries(d.marks).filter(([k,v])=>!v)
 const w=d.targets?.W,s=d.targets?.S
 const active=show==='L'||show==='R'?show:undefined
 const output=unit.output
 const [review,change]=useState('')
 const due=cards.filter(c=>c.next<=Date.now())
 function download(){
  const text=[unit.topic,fullDate(d.finished),'首答 '+scores.filter(Boolean).length+'/'+scores.length,
   ...Object.entries(d.marks).map(([k,ok])=>{
    const {skipped,second,draft}=blindResult(d,k)
    return k+'　'+(d.answers[k]??'未答')+'　'+(ok?'✓':'×')+(skipped?'　盲改跳过'+(draft?' · 未交草稿 '+draft:''):second!==undefined?'　盲改 '+second+' '+(d.revised[k]?'✓':'×'):'')
   }),
   ...(d.recalls??[]).flatMap(r=>[recallSummary(r),...recallLines(r,units,history)]),
   '听写',d.dictation,'阅读证据',d.evidence,output.task,d.writing,'改写',d.rewrite,w?.example,output.speak.prompt,d.speaking,d.firstOralQuote,output.speak.follow,d.firstFollow,s?.example,'下次提醒',d.intention]
  saveFile('IELTS-'+dateKey(d.finished)+'-四练.txt','\uFEFF'+text.filter(Boolean).join('\n\n'))
 }
 return <><Title subtitle={fullDate(d.finished)+' · '+unit.topic+' · '+duration(total(Object.values(d.times)))} actions={<><Btn icon="download" onClick={download}>导出四练</Btn><Btn styleType="primary" icon="right" onClick={()=>go(to)}>{handoff?'继续已选专项':'进入专项训练'}</Btn></>}>四科练习已完成</Title>
  <div className="two-col">
   <div className="stack">
    <section className="panel stack">
     <h2>听读首答 {scores.filter(Boolean).length} / {scores.length}　盲改成功 {Object.values(d.revised).filter(Boolean).length} 题</h2>
     <p>隔日复查 {check.rows.length} 道，原题答对 {check.old.length} 道。相同目标换题 {check.trials.length} 次，两道都对 {check.correct.length} 次，原题对但换题仍错 {check.misses.length} 次。</p>
     {d.recalls?.map(r=><details key={r.id} className="recall-evidence">
      <summary>{recallSummary(r)}</summary>
      {recallLines(r,units,history).map((text,i)=><p key={i}>{text}</p>)}
      {r.attempt&&r.at&&<Btn onClick={()=>go({page:'result',id:r.attempt})}>回到原卷的证据与解析</Btn>}
      {!r.next&&<Btn onClick={()=>go({page:'training',target:'transfer'})}>查看未见专项</Btn>}
     </details>)}
     {missed.length>0&&<p className="hint">首答失分 {missed.map(t=>t[0]).join('、')}。进入后续复查，今天的纠正单独保留。</p>}
    </section>
    <section className="panel stack">
     <Tabs label="四练复盘" items={steps.map(k=>[k,skillTitle[k]])} selected={show} change={pick}/>
     {active?<><h2 lang="en">{material(unit,active).title}</h2>
      {active==='L'?<><audio ref={player} src={new URL('daily/'+pad(d.unit)+'.mp3',document.baseURI).href} controls/><p>听写　{d.dictation||'未记录'}</p><details><summary>听力文字稿</summary>{unit.listening.segments.map((c,i)=><p key={i} lang="en">{c.text}</p>)}</details></>:<><p>证据　{d.evidence||'未记录'}</p><details open><summary>回看文章</summary>{unit.reading.paragraphs.map((t,i)=><p id={'paragraph-'+i} key={i} lang="en"><b>{String.fromCharCode(i+65)}　</b>{t}</p>)}</details></>}
      {planItems(d).map(i=>{const k=itemKey(active,i);return !Object.hasOwn(d.marks,k)?<p key={k}>{k} · 缺少首答记录</p>:<ExplainMini key={k} unit={unit} s={active} index={i} response={d.answers[k]??''} {...blindResult(d,k)} player={player}/>})}
     </>:show==='W'?<><h3 lang="en">{output.task}</h3><div lang="en" className="example mine">{d.writing}</div><h3>修改</h3><p lang="en">{d.rewrite}</p><blockquote lang="en" className="example">{output.model}</blockquote><ExpressionRows unit={unit} s="W"/></>:
      <><h3 lang="en">{output.speak.prompt}</h3><p>{d.speaking}</p>
       <p>{d.firstOralQuote}</p><Mic id={d.id} label="首轮录音" readonly/><Mic id={d.id+'-again'} label="第二次录音" readonly/>
       <h3 lang="en">{output.speak.follow}</h3><p>{d.firstFollow}</p><Mic id={d.id+'-follow'} label="追问录音" readonly/><blockquote className="example" lang="en">{output.speak.model}</blockquote><ExpressionRows unit={unit} s="S"/></>}
    </section>
   </div>
   <aside className="stack"><section className="panel stack">
    <h2>带到下一次练习</h2>
    {[w,s].map((t,i)=>t&&<div key={i}><h3>{method(t.goal).label}</h3><p>{t.example}</p><p className="hint">{!dailyEvidence(i?'S':'W',d)?'本轮依据待补，换题时保留首答原话。':t.met?'本次首答自评做到，需在不同日期的新题中复核。':'下次先练　'+method(t.goal).lead}</p></div>)}
    <p>{d.intention}</p>
    <Btn icon="home" onClick={()=>go({page:'home'})}>返回首页</Btn>
   </section>
   {due.length>0&&<Btn onClick={()=>go({page:'materials'})}>复习到期表达 · {due.length}</Btn>}</aside>
  </div>
 </>
}
export function Materials(){
 const {days,talks,cards,go,notify}=useStudy()
 const [tab,set]=useState('cards'),[q,search]=useState(''),[now,tick]=useState(Date.now)
 const [studying,open]=useState(''),[removing,remove]=useState<Card>()
 useEffect(()=>{const timer=setInterval(()=>tick(Date.now()),30000);return ()=>clearInterval(timer)},[])
 const rows=cards.filter(c=>[c.phrase,c.meaning,c.example,c.topic,c.own].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
 const due=rows.filter(c=>c.next<=now)
 const current=cards.find(c=>c.id===studying)
 async function erase(c:Card){
  try{await db.cards.delete(c.id);remove(undefined)}catch(e){notify(errorText(e))}
 }
 return <>
  <Title subtitle="把表达用在自己的例句里。先试着回忆，再看示例。复习间隔为 1、3、7、14、30 天。" actions={<Btn icon="calendar" onClick={()=>go({page:'home'})}>回到今天</Btn>}>素材本</Title>
  <div className="filters"><Tabs label="积累与记录" selected={tab} change={set} items={[['cards','表达 '+cards.length],['days','四练记录 '+days.length],['talks','口语录音与记录 '+talks.length]]}/></div>
  {tab==='cards'?<div className="stack">
   <section className="panel"><div className="panel-top"><h2>今天到期 {due.length} 条</h2><div className="actions"><input type="search" aria-label="搜索素材" placeholder="查找主题或短语" value={q} onChange={e=>search(e.target.value)}/>
    <Btn disabled={!due.length} styleType="primary" onClick={()=>open(due[0].id)}>开始回忆</Btn></div></div>
    {!rows.length?<Empty icon="books" title={q?'没有符合条件的表达':'还没有收藏表达'}><p>完成当天的微写作或口语首答后，可以收藏示例中的词组和句型。</p></Empty>:
     <div className="expression-list">{rows.map(c=><div key={c.id}><div>
       <small>{c.topic} · 第 {c.level} 轮 · {c.next<=now?'已到期':shortDate(c.next)+' 复习'}</small>
       <h3>{c.meaning}</h3><details><summary>查看表达</summary><b lang="en">{c.phrase}</b><p lang="en">{c.example}</p>{c.own&&<p>我的例句　{c.own}</p>}</details>
      </div><div className="actions"><Btn onClick={()=>open(c.id)}>回忆</Btn><Btn styleType="quiet" icon="trash" aria-label={'移除 '+c.phrase} onClick={()=>remove(c)}/></div></div>)}</div>}
   </section></div>:
   tab==='days'?<section className="panel">{days.length?days.map(d=><button key={d.id} className="record-row" onClick={()=>go({page:'daily',id:d.id})}><Icon name="calendar"/><span className="record-name"><b>{fullDate(d.finished||d.started)} · Unit {pad(d.unit)}</b><small>{d.intention||skillLabels[d.step]}</small></span><b>{d.finished?'已完成':'继续 '+d.complete.length+' / 4'}</b><Icon name="next"/></button>):<Empty title="暂无四练记录"/>}</section>:
   <section className="panel">{talks.length?talks.map(t=><button key={t.id} className="record-row" onClick={()=>go({page:'speaking',id:t.id})}><Icon name="mic"/><span className="record-name"><b>{t.topic} · {fullDate(t.finished||t.started)}</b><small>{t.prompt}</small></span><b>{t.finished?'回看':'继续'}</b><Icon name="next"/></button>):<Empty title="暂无口语专项记录"><Btn onClick={()=>go({page:'training'})}>进入口语专项</Btn></Empty>}</section>}
  {current&&<Modal title="回忆一条表达" close={()=>open('')}><CardStudy key={current.id} card={current} next={()=>{tick(Date.now());open(due.find(t=>t.id!==current.id)?.id??'')}}/></Modal>}
  {removing&&<Modal title="从素材本移除" close={()=>remove(undefined)} actions={<><Btn onClick={()=>remove(undefined)}>取消</Btn><Btn styleType="danger" onClick={()=>void erase(removing)}>移除</Btn></>}><p>将删除 {removing.phrase} 的个人例句和复习进度。每日练习中的原始示例保留。</p></Modal>}
 </>
}
