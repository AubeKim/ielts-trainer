import {useState} from 'react'
import {Btn,Empty,Progress,Tabs,Title,useStudy} from '../ui/common'
import {calendar,period,resolvedScores} from '../core/stats'
import {groupScores,studyTime,scoreSummary} from '../core/scoring'
import {kinds,subjects} from '../core/types'
import {dateKey,distinct,duration,pct,shortDate,total} from '../core/util'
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
export function Statistics(){
 const {history,active,library,reviews,go}=useStudy()
 const [days,range]=useState('30')
 const list=period(history,+days)
 const series=calendar(list,+days),dates=series.map(x=>x.date.slice(5).replace('-','/'))
 const marks=list.flatMap(a=>a.marks),summary=scoreSummary(marks)
 const time=total(series.map(d=>d.time)),perItem=total(list.filter(a=>a.marks.length).flatMap(a=>Object.values(a.times)))/Math.max(1,marks.length)
 const byKind=groupScores(marks,m=>kinds[m.kind]).sort((a,b)=>a.accuracy-b.accuracy||b.count-a.count)
 const mock=(['R','L'] as const).flatMap(s=>resolvedScores(list,s).map(b=>({...b,s}))).sort((a,b)=>a.when-b.when)
 const palette={R:'#2155af',L:'#078579'}
 const complete=distinct(history.filter(a=>a.full).map(a=>a.series))
 const real=library.filter(p=>p.source==='cambridge')
 const used=real.filter(p=>history.some(a=>a.paperId===p.id))
 const mastered=reviews.filter(r=>r.mastered).length
 const chartMax=Math.max(4,Math.ceil(Math.max(0,...series.map(d=>d.time/60000))/4)*4)
 const [selectedDay,pick]=useState('')
 return <>
  <Title actions={<Tabs label="统计周期" items={[['7','7 天'],['30','30 天'],['90','90 天'],['0','全部']]} selected={days} change={d=>{range(d);pick('')}}/>} subtitle="趋势按交卷日期汇总。参考分仅来自完整的 40 题作答。">学习统计</Title>
  <div className="kpi-row">{[['已交卷训练时长',Math.floor(time/60000),'分钟'],['正确率',pct(summary.correct,summary.count),''],['平均每题',marks.length?Math.round(perItem/1000):'—','秒'],['已答 / 总题数',summary.count-summary.blank+' / '+summary.count,'']].map(([label,v,u])=><div key={label}><div>{label}</div><strong>{v}</strong> <small>{u}</small></div>)}</div>
  <div className="stats-grid">
   <section className="panel"><h2>每日训练时长</h2>{list.length?<Trend x={dates} max={chartMax} series={[{label:'时长',color:'#3768b8',values:series.map(d=>Math.round(d.time/600)/100)}]} unit="分" bars/>:<Empty icon="chart" title="所选期间暂无已完成训练"/>}</section>
   <section className="panel"><h2>正确率趋势</h2>{marks.length?<Trend x={dates} max={100} series={(['R','L'] as const).map(s=>({label:subjects[s],color:palette[s],values:series.map(d=>d[s].count?Math.round(d[s].accuracy*100):null)}))}/>:<Empty icon="target" title="暂无阅读或听力成绩"/>}</section>
   <section className="panel"><h2>参考分变化</h2>
   {mock.length?<><Trend x={mock.map(t=>dateKey(t.when).slice(5))} series={(['R','L'] as const).map(s=>({label:subjects[s],color:palette[s],values:mock.map(t=>t.s===s&&Number.isFinite(+t.band)?+t.band:null)}))} max={9} unit=""/>
    <p className="hint">低于公开对照表下界的成绩仅显示原始分。图中各点按交卷先后排列。</p></>:<Empty icon="chart" title="完成一套 40 题训练后显示"/>}</section>
   <section className="panel stats-types"><h2>题型表现</h2>
    {byKind.length?<><p className="hint">当前正确率最低　{kindsForLowest(byKind)}</p>{byKind.map(r=><div key={r.name} className="bar-row"><span>{r.name}</span><Progress value={r.correct} max={r.count}/><b>{r.correct}/{r.count}</b><small>{pct(r.correct,r.count)}</small></div>)}</>:<Empty title="还没有题型数据"/>}
   </section>
   <section className="panel calendar-panel"><h2>学习日历</h2>
    <div className="calendar-grid">{series.map(d=><button key={d.date} aria-label={d.date+' '+duration(d.time)} title={d.date+' · '+duration(d.time)} data-level={!d.time?0:d.time<900000?1:d.time<1800000?2:d.time<3600000?3:4} onClick={()=>pick(d.date+' · '+duration(d.time)+' · '+d.count+' 题')}>{d.date.slice(8)}</button>)}</div>
    <p className="hint">{selectedDay||'颜色越深，训练越久。点击日期查看当天用时。'}</p>
   </section>
   <section className="panel"><h2>累计进度</h2>
    <dl className="facts">
     <div><dt>三科连考</dt><dd>{complete.length} 套完成</dd></div>
     <div><dt>已完成 / 未完成训练</dt><dd>{history.length} / {active.length} 次</dd></div>
     <div><dt>真题已练</dt><dd>{used.length} / {real.length} 套</dd></div>
     {distinct(real.map(p=>p.book)).map(b=><div key={b}><dt>{bookLabel(b)}</dt><dd>{used.filter(p=>p.book===b).length} / {real.filter(p=>p.book===b).length} 套</dd></div>)}
     <div><dt>已掌握错题</dt><dd>{mastered} / {reviews.length} 题</dd></div>
    </dl><Btn icon="history" onClick={()=>go({page:'history'})}>查看训练记录</Btn>
   </section>
  </div>
 </>
}
function kindsForLowest(rows:ReturnType<typeof groupScores>){return rows.filter(r=>r.accuracy===rows[0].accuracy).map(r=>r.name).join('、')}
