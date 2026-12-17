import {useMemo,useState} from 'react'
import {Btn,Empty,Progress,Tabs,Title,useStudy} from '../ui/common'
import {evidenceSummary,type StatsSpan} from '../core/stats'
import {groupScores} from '../core/scoring'
import {kinds,subjects} from '../core/types'
import {dateKey,distinct,duration,pct,shortDate} from '../core/util'
import {method,skillTitle} from '../daily/agenda'
import {steps} from '../daily/types'
import {bookLabel} from './Home'
type Series={label:string;color:string;values:(number|null)[]}
function Trend({x,series,max,unit='%',bars=false}:{x:string[];series:Series[];max:number;unit?:string;bars?:boolean}){
 const [hover,show]=useState(-1)
 const w=700,h=180,base=144,top=10,left=56,pw=w-left-14
 const X=(i:number)=>left+pw*(i+.5)/x.length
 const Y=(v:number)=>base-(base-top)*v/max
 const at=hover>=0&&hover<x.length?hover:x.length-1
 const digits=max===9?1:0
 return <div className="trend">
  <div>{series.map(s=><span key={s.label}><i style={{background:s.color}}/>{s.label}</span>)}</div>
  <svg role="img" aria-label={series.map(s=>s.label).join('、')} viewBox={'0 0 '+w+' '+h} onPointerMove={e=>{
    const rect=e.currentTarget.getBoundingClientRect();show(Math.max(0,Math.min(x.length-1,Math.floor(((e.clientX-rect.x)*w/rect.width-left)/pw*x.length))))
   }} onPointerLeave={()=>show(-1)}>
   {[0,.25,.5,.75,1].map(f=><g key={f}><text x={left-9} y={Y(max*f)+4} textAnchor="end">{+(max*f).toFixed(digits)}{unit}</text><line x1={left} x2={w-6} y1={Y(max*f)} y2={Y(max*f)} stroke="#e4e9f1"/></g>)}
   {series.map(s=>{
    const points=s.values.flatMap((v,i)=>v===null?[]:[{i,v}])
    return <g key={s.label} fill={s.color}>
     {bars?points.map(p=><rect key={p.i} x={X(p.i)-Math.min(18,pw/x.length*.35)} y={Y(p.v)} height={base-Y(p.v)} width={Math.min(36,pw/x.length*.7)} rx={2}/>):
     <><polyline fill="none" stroke={s.color} strokeWidth={2.2} points={points.map(p=>X(p.i)+','+Y(p.v)).join(' ')}/>{points.map(p=><circle key={p.i} cx={X(p.i)} cy={Y(p.v)} r={x.length<35?3.5:2}/>)}</>}
    </g>
   })}
   {x.map((label,i)=>i%Math.max(1,Math.ceil(x.length/7))===0?<text key={i} x={X(i)} y={h-12} textAnchor="middle">{label}</text>:null)}
   {hover>=0&&<line x1={X(at)} x2={X(at)} y1="8" y2={base} stroke="#657994" strokeDasharray="4 3"/>}
  </svg>
  <p>{x[at]}　{series.map(s=>s.label+' '+(s.values[at]===null?'—':s.values[at]+unit)).join('　')}</p>
 </div>
}
type Summary=ReturnType<typeof evidenceSummary>
const fraction=(v:{correct:number;count:number})=>v.count?v.correct+' / '+v.count:'—'
function InputSummary({s,data,target}:{s:'L'|'R';data:Summary['L'];target:string}){
 const last=data.tests.at(-1),first=data.tests[0]
 const previous=data.tests.at(-2)
 return <section className="panel">
  <h2>{skillTitle[s]} · 目标 {target}</h2>
  {last?<><p>最近未见整卷　<strong>{last.raw}/40</strong>　参考 {last.band} · {dateKey(last.when)}</p>
    <p className="hint">{previous?'期内首次 '+first.raw+'/40，前次 '+previous.raw+'/40。':'只有一套可比样本，再完成一套未见卷后比较。'}</p></>:
    <p>{s==='L'?'配套录音整卷待测':'未见阅读整卷待测'}</p>}
  <dl className="facts">
   <div><dt>微练习首答</dt><dd>{fraction(data.mini)}</dd></div>
   <div><dt>盲改成功</dt><dd>{fraction(data.blind)}</dd></div>
   <div><dt>隔日原题答对</dt><dd>{fraction(data.retained)}</dd></div>
   <div><dt>同目标新题答对</dt><dd>{fraction(data.transfer)}</dd></div>
  </dl>
  {data.mismatch>0&&<p className="hint">原题答对后仍有 {data.mismatch} 道新题失分。请先核对两题的证据差异。</p>}
  {data.pending>0&&<p className="hint">{data.pending} 次原题已答对，尚缺同目标新题验证。</p>}
  <details><summary>查看试卷来源与换题记录</summary>
   <dl className="facts">
    <div><dt>试卷首次接触</dt><dd>{fraction(data.unseen)}</dd></div>
    <div><dt>已接触的试卷练习</dt><dd>{fraction(data.repeat)}</dd></div>
    <div><dt>{s==='L'?'教材配套录音':'教材阅读'}</dt><dd>{fraction(data.textbook)}</dd></div>
    <div><dt>原创卷</dt><dd>{fraction(data.original)}</dd></div>
    {s==='L'&&<>
     <div><dt>合成朗读</dt><dd>{fraction(data.narrated)}</dd></div>
     <div><dt>其中独立首听测量</dt><dd>{fraction(data.probe)}</dd></div>
     <div><dt>无音频自习</dt><dd>{fraction(data.silent)}</dd></div>
    </>}
    <div><dt>错题复练</dt><dd>{fraction(data.review)}</dd></div>
   </dl>
   <p className="hint">前两行按接触情况分组，其余按来源分组，不能累加。各项显示答对数 / 有效题数。已完成 {data.drills} 次同题型换题专项，专项不计作微课同目标验证。{data.unavailable>0&&'已排除 '+data.unavailable+' 个文字稿缺失的朗读得分点。'}</p>
   {data.breakdown.map((r,i)=><p key={i} className="hint">{shortDate(r.tested!)} · {method(r.goal).label} · U{r.next!.unit}-{s}{r.next!.index+1} · 原题{r.ok?'对':'错'}，换题{r.transferOK?'对':'错'}</p>)}
  </details>
 </section>
}
function OutputSummary({s,data,target}:{s:'W'|'S';data:Summary['W'];target:string}){
 const last=data.latest
 return <section className="panel">
  <h2>{skillTitle[s]} · 目标 {target}</h2>
  {!last?<p>待留首答依据。{s==='W'?'摘录首稿中的原句。':'实际开口后记下自己的原话。'}</p>:<>
   <p>{data.samples.length} 条首答依据　·　{data.transfer.count?'跨日换题自评做到 '+fraction(data.transfer):'待跨日换题'}</p>
   <p className="hint">{dateKey(last.at)} · {method(last.goal).label} · {last.met?'首答做到':'仍需练习'}</p>
   <blockquote style={{overflowWrap:'anywhere'}}>{last.hint}</blockquote>
   <p className="hint">{last.met?method(last.goal).transfer:method(last.goal).lead}</p>
   {data.samples.length>1&&<details><summary>查阅其他首答</summary>
    {data.samples.slice(0,-1).reverse().map(r=><p className="hint" key={r.key} style={{overflowWrap:'anywhere'}}>{dateKey(r.at)} · {r.source==='daily'?'微练习':'试卷训练'} · {method(r.goal).label} · {r.met?'做到':'仍需练习'}　{r.hint}</p>)}
   </details>}
  </>}
  <p className="hint">同目标的首日作基线，此后每天最多计一次不同题目的首答。自评不折算分数。</p>
 </section>
}
export function Statistics(){
 const info=useStudy()
 const {history,active,library,reviews,go,prefs,talks,days,reflections}=info
 const [span,range]=useState<StatsSpan>('sprint')
 const stats=useMemo(()=>evidenceSummary(info,span),[history,active,days,talks,reflections,prefs,span])
 const {series,marks,time,perItem,count,correct,list}=stats
 const dates=series.map(x=>x.date.slice(5).replace('-','/'))
 const target=(prefs.target??7).toFixed(1)
 const byKind=groupScores(marks,m=>(m.id.includes('-L-')?'听 · ':'读 · ')+kinds[m.kind]).sort((a,b)=>a.accuracy-b.accuracy||b.count-a.count)
 const mock=(['R','L'] as const).flatMap(s=>stats[s].tests.map(b=>({...b,s}))).sort((a,b)=>a.when-b.when)
 const palette={R:'#2155af',L:'#078579'}
 const complete=distinct(list.filter(a=>a.full&&a.subject==='W'&&a.series).map(a=>a.series))
 const real=library.filter(p=>p.source==='cambridge')
 const used=real.filter(p=>list.some(a=>a.paperId===p.id)||stats.speech.some(t=>t.paperId===p.id))
 const activeInRange=active.filter(a=>stats.inside(a.started))
 const recentReviews=reviews.filter(r=>stats.inside(r.latest))
 const mastered=recentReviews.filter(r=>r.mastered).length
 const comparable=byKind.filter(r=>r.count>=5)
 const chartMax=Math.max(4,Math.ceil(Math.max(0,...series.map(d=>d.time/60000))/4)*4)
 const [selectedDay,pick]=useState('')
 return <>
  <Title actions={<Tabs<StatsSpan> label="统计周期" items={[['sprint','本轮 31 天'],['7','7 天'],['30','30 天'],['90','90 天'],['0','全部']]} selected={span} change={d=>{range(d);pick('')}}/>} subtitle={series[0].date+' 至 '+series.at(-1)!.date+' · 总分与四科目标 '+target+'，未作答前保留待测。'}>学习统计</Title>
  <div className="kpi-row">{[['四科训练时长',Math.floor(time/60000),'分钟'],['听读练习正确率',pct(correct,count),''],['试卷平均每题',perItem??'—',perItem===null?'':'秒'],['听读练习答对 / 总数',correct+' / '+count,'']].map(([label,v,u])=><div key={label}><div>{label}</div><strong>{v}</strong> <small>{u}</small></div>)}</div>
  <p className="hint" style={{marginBottom:16}}>时长按本地日期记录。听读练习含已完成微练习首答及试卷作答。合成朗读、无音频自习和错题复练单列。参考分只取首次接触的剑桥 40 题限时模拟。</p>
  <div className="stats-grid">
   {(['L','R'] as const).map(s=><InputSummary key={s} s={s} data={stats[s]} target={target}/>)}
   {(['W','S'] as const).map(s=><OutputSummary key={s} s={s} data={stats[s]} target={target}/>)}
   {stats.archive.length>0&&<section className="panel" style={{gridColumn:'1 / -1'}}>
    <h2>四科复盘记录</h2>
    {stats.archive.map(([date,r])=><details key={date}><summary>{date} · 查看四科笔记</summary>
     <dl className="facts">{steps.map(s=><div key={s}><dt>{skillTitle[s]}</dt><dd style={{overflowWrap:'anywhere',whiteSpace:'pre-line',textAlign:'left'}}>{r.notes[s]}</dd></div>)}</dl>
    </details>)}
   </section>}
   <section className="panel"><h2>每日训练时长</h2>{time>0?<Trend x={dates} max={chartMax} series={[{label:'时长',color:'#3768b8',values:series.map(d=>Math.round(d.time/600)/100)}]} unit="分" bars/>:<Empty icon="chart" title="所选期间暂无训练时长"/>}</section>
   <section className="panel"><h2>正确率趋势</h2>{count>0?<Trend x={dates} max={100} series={(['R','L'] as const).map(s=>({label:subjects[s],color:palette[s],values:series.map(d=>d[s].count?Math.round(d[s].accuracy*100):null)}))}/>:<Empty icon="target" title="暂无阅读或听力成绩"/>}</section>
   <section className="panel"><h2>参考分变化</h2>
   {mock.length?<><Trend x={mock.map(t=>dateKey(t.when).slice(5))} series={(['R','L'] as const).map(s=>({label:subjects[s],color:palette[s],values:mock.map(t=>t.s===s&&Number.isFinite(+t.band)?+t.band:null)}))} max={9} unit=""/>
    <p className="hint">低于公开对照表下界的成绩仅显示原始分。图中各点按交卷先后排列。</p></>:<Empty icon="chart" title="完成一套未见教材整卷模拟后显示"/>}</section>
   <section className="panel stats-types"><h2>题型表现</h2>
    {byKind.length?<><p className="hint">{comparable.length?'至少练过 5 题的题型中正确率最低　'+kindsForLowest(comparable):'各题型样本不足 5 题，暂不排序判断弱项。'}</p>{byKind.map(r=><div key={r.name} className="bar-row"><span>{r.name}</span><Progress value={r.correct} max={r.count}/><b>{r.correct}/{r.count}</b><small>{r.count>=5?pct(r.correct,r.count):'样本少'}</small></div>)}</>:<Empty title="还没有题型数据"/>}
   </section>
   <section className="panel calendar-panel"><h2>学习日历</h2>
    <div className="calendar-grid">{series.map(d=><button key={d.date} aria-label={d.date+' '+duration(d.time)} title={d.date+' · '+duration(d.time)} data-level={!d.time?0:d.time<900000?1:d.time<1800000?2:d.time<3600000?3:4} onClick={()=>pick(d.date+' · '+duration(d.time)+' · '+d.count+' 题')}>{d.date.slice(8)}</button>)}</div>
    <p className="hint">{selectedDay||'颜色越深，训练越久。点击日期查看当天用时。'}</p>
   </section>
   <section className="panel"><h2>所选期间进度</h2>
    <dl className="facts">
     <div><dt>三科连考</dt><dd>{complete.length} 套完成</dd></div>
     <div><dt>已交卷 / 新开未交</dt><dd>{list.length} / {activeInRange.length} 次</dd></div>
     <div><dt>已完成四练 / 口语专项与测评</dt><dd>{stats.lessons.length} / {stats.speech.length} 次</dd></div>
     <div><dt>真题已练</dt><dd>{used.length} / {real.length} 套</dd></div>
     {distinct(real.map(p=>p.book)).map(b=><div key={b}><dt>{bookLabel(b)}</dt><dd>{used.filter(p=>p.book===b).length} / {real.filter(p=>p.book===b).length} 套</dd></div>)}
     <div><dt>近期更新错题中已掌握</dt><dd>{mastered} / {recentReviews.length} 题</dd></div>
    </dl><Btn icon="history" onClick={()=>go({page:'history'})}>查看训练记录</Btn>
   </section>
  </div>
 </>
}
function kindsForLowest(rows:ReturnType<typeof groupScores>){return rows.filter(r=>r.accuracy===rows[0].accuracy).map(r=>r.name).join('、')}
