import {useEffect,useMemo,useState} from 'react'
import {db,currentSession} from '../core/db'
import {audioClock,allIds,distinct,errorText,isMulti,parts,qPart,qs} from '../core/util'
import {createSession} from '../core/session'
import {reviewIds} from '../core/scoring'
import {timeline,playTest} from '../core/media'
import {recheck} from '../core/portable'
import type {Kind,Subject} from '../bank'
import {kinds,modes,sections,subjects,type Mode} from '../core/types'
import {Btn,Modal,Tabs,Title,useStudy} from '../ui/common'
import {Icon} from '../ui/Icon'
import {DailyGate,ready} from '../daily/journal'
import {protectedPapers} from '../daily/sprint'
import {Volume} from '../exam/Audio'

const routeModes:[Mode,string][]=[['mock','模拟考试'],['practice','专项练习'],['intensive','高压训练'],['dictation','精听听写']]
const toMinutes=(v:string)=>Math.max(0,Number(v)||0)
export function Setup(){
 const info=useStudy()
 const {route,paper:loaded,library,go,media,settings,prefs,notify,records}=info
 const [gate,showGate]=useState(false)
 const prev=records.find(r=>r.id===route.repeatId&&r.paperId===loaded?.id),scope=prev?.scope
 const p=loaded!,row=library.find(r=>r.id===p.id)!
 const [mode,setMode]=useState<Mode>(route.mode??'mock'),[subject,setSubject]=useState<Subject>(route.subject??'R')
 const [full,all]=useState(!!route.full),[part,partNo]=useState(scope?.part??route.part??0),[kind,type]=useState<Kind|''>(scope?.kind??route.kind??'')
 const [limit,cap]=useState(scope?.limit??route.limit??0),[ratio,percent]=useState(scope?.ratio??route.ratio??80),[minutes,mins]=useState(scope?.custom?String(prev?.minutes??''):String(route.minutes??'')),[modal,open]=useState(false)
 const [silent,studyText]=useState(!!route.silent)
 const [chooseNarration,narrate]=useState<boolean|undefined>(route.narrated)
 const [checking,verify]=useState(false),[tested,test]=useState(false),[confirm,confirmHearing]=useState(false),[error,fail]=useState(''),[busy,wait]=useState(false)
 const mock=mode==='mock',probe=mode==='probe',strict=mock||probe,focus=!mock&&mode!=='review',review=mode==='review',intensive=mode==='intensive',dict=mode==='dictation'
 const s=full||dict||probe?'L':subject
 const tracks=media.filter(t=>t.paperId===p.id)
 const allSections=parts(p,s)
 const list=s==='W'?p.writing:allSections
 const available=distinct(allSections.filter(t=>!part||t.n===part).flatMap(t=>t.groups.map(g=>g.kind)))
 const groups=allSections.filter(t=>!focus||!part||part===t.n).flatMap(t=>t.groups.filter(g=>!focus||!kind||kind===g.kind))
 const candidateIds=s==='W'?p.writing.filter(t=>!focus||!part||part===t.n).map(t=>t.id):groups.flatMap(g=>g.questions.map(q=>q.id))
 const ids=s==='W'?candidateIds:review?reviewIds(p,s,route.ids??[]):reviewIds(p,s,candidateIds.slice(0,focus&&limit?limit:undefined))
 const selectedParts=distinct(ids.map(qPart))
 const textOnly=silent&&s==='L'&&(mode==='practice'||review)
 const recorded=timeline(tracks,ids,mock)
 const spoken=timeline(tracks,ids,false,true)
 const canNarrate=s==='L'&&!textOnly&&(mode==='practice'||dict||review)&&!spoken.missing
 const narrated=probe||canNarrate&&(chooseNarration??recorded.missing)
 const audio=probe?{...spoken,review:ids.length===40?120:60}:narrated?spoken:recorded
 const needAudio=s==='L'&&!textOnly,missing=needAudio&&audio.missing
 const standard=s==='W'?selectedParts.length===1?(selectedParts[0]===1?20:40):60:s==='R'?(ids.length===40?60:part&&kind===''&&limit===0?20:Math.ceil(ids.length*1.5)):Math.ceil(audio.duration/60)
 const min=strict?s==='L'?0:60:minutes!==''?toMinutes(minutes):intensive?Math.max(1,Math.round(standard*ratio/100)):0
 const isComplete=strict&&!row.canMock
 const exposed=records.some(a=>a.paperId===p.id&&a.subject===s&&a.ids.some(id=>ids.includes(id)))
 const planned=route.planDate&&route.id===p.id&&route.subject===s&&mode===route.mode&&!full?route.planDate:undefined
 const pending={...route,mode,subject:s,part,full,kind:kind||undefined,limit,ratio,silent:textOnly,narrated,minutes:minutes!==''?Number(minutes):undefined,planDate:planned}
 const invalid=!ids.length||isComplete||missing||min>300||intensive&&min<1
 function switchMode(next:Mode){setMode(next);if(next!=='mock')all(false);if(next==='dictation'||next==='probe')setSubject('L');reset()}
 function reset(){studyText(false);narrate(undefined);partNo(0);type('');cap(0);mins('');fail('')}
 function swap(value:string){
  go({page:'setup',id:value,mode,subject:s,full,part:0})
 }
 async function prepare(){
  if(invalid)return
  if(ready(info).required(pending)){showGate(true);return}
  verify(true);fail('');test(false);confirmHearing(false)
  try{await recheck(p.id,needAudio?audio.segments.map(t=>t.id):[]);open(true)}
  catch(e){fail(errorText(e))}
  finally{verify(false)}
 }
 async function begin(){
  if(busy||invalid||needAudio&&!confirm&&strict)return
  wait(true)
  try{
   const a=createSession(p,{mode,transfer:route.target==='transfer'&&!exposed&&!!kind&&kind===route.kind&&part===route.part&&s===route.subject&&mode==='practice'&&!textOnly,planDate:planned,exposed,subject:s,minutes:min,ids,paperId:p.id,full,silent:textOnly,narrated,scope:focus?{part,kind:kind||undefined,ratio,limit,custom:minutes!==''}:undefined},audio.segments,audio.review)
   await db.attempts.add(a);currentSession(a.id)
   if(p.source==='cambridge')settings({preferred:p.id})
   go({page:'exam',id:a.id})
  }catch(e){notify(errorText(e));wait(false)}
 }
 const subitems:[string,string][]=[['R','学术阅读'],['L','听力'],['W','学术写作']]
 if(mock)subitems.push(['ALL','三科连考'])
 return <>
  <Title subtitle={review?'已按试卷与题组整理错题，双选题将保留完整题组。':'按考试节奏计时，或只练习指定部分。'} actions={<Btn icon="left" styleType="quiet" onClick={()=>go({page:review?'review':'library'})}>{review?'返回错题本':'返回题库'}</Btn>}>{review?'错题重练':'开始训练'}</Title>
  <div className="two-col setup-layout">
   <section className="panel settings-form">
   {!review&&<><h2>训练方式</h2><Tabs label="训练方式" items={probe||tracks.some(t=>t.narrated)?[...routeModes,['probe','合成首听']]:routeModes} selected={mode} change={switchMode}/></>}
   <div className="form-grid">
    <label>教材<select aria-label="教材" disabled={review} value={p.book} onChange={e=>swap(library.find(r=>r.book===e.target.value)!.id)}>{distinct(library.map(x=>x.book)).map(book=><option key={book} value={book}>{book==='ORIG'?'原创模拟':book.startsWith('C')?'Cambridge IELTS '+book.slice(1):book}</option>)}</select></label>
    <label>试卷<select aria-label="试卷" disabled={review} value={p.id} onChange={e=>swap(e.target.value)}>{library.filter(r=>r.book===p.book).map(r=><option key={r.id} value={r.id}>Test {r.test}</option>)}</select></label>
   </div>
   {!dict&&!review&&!probe&&<><h3>考试科目</h3><Tabs label="考试科目" items={subitems} selected={full?'ALL':s} change={value=>{all(value==='ALL');setSubject(value==='ALL'?'L':value as Subject);reset()}}/></>}
   {focus&&<div className="form-grid">
    <label>练习范围<select aria-label="练习范围" value={part} onChange={e=>{partNo(+e.target.value);type('');cap(0)}}>
     <option value="0">全部{subjects[s]}</option>
     {list.map(t=><option key={t.n} value={t.n}>{s==='W'?'Task':s==='R'?'Passage':'Part'} {t.n}{'title'in t?' · '+t.title:''}</option>)}
    </select></label>
    {s!=='W'&&!dict&&!probe&&<label>题型<select aria-label="题型" value={kind} onChange={e=>{type(e.target.value as Kind);cap(0)}}>
     <option value="">全部题型</option>{available.map(k=><option key={k} value={k}>{kinds[k]}</option>)}
    </select></label>}
    {s!=='W'&&!dict&&!probe&&<label>题量<select aria-label="题量" value={limit} onChange={e=>cap(+e.target.value)}><option value="0">全部 {candidateIds.length} 题</option>{candidateIds.map((_,i)=><option key={i} value={i+1}>{i+1} 题</option>)}</select></label>}
    {!intensive&&!probe&&<label>自定义倒计时（分钟）<input type="number" placeholder="不限时" value={minutes} min="0" max="300" step="1" onChange={e=>mins(e.target.value)}/></label>}
   </div>}
   {canNarrate&&<><h3>听力来源</h3><div className="seg">
    {!recorded.missing&&<button aria-pressed={!narrated} onClick={()=>narrate(false)}>本地录音</button>}
    <button aria-pressed={narrated} onClick={()=>narrate(true)}>原文合成朗读</button>
   </div></>}
   {limit>0&&ids.length!==limit&&<p className="hint">保留完整的多选题组，本次包含 {ids.length} 个得分点。</p>}
   {intensive&&<><h3>时限比例</h3><div className="seg">{[100,90,80,70].map(n=><button key={n} aria-pressed={ratio===n&&!minutes} onClick={()=>{percent(n);mins('')}}>{n}%</button>)}</div>
    <label>自定义时间（1–300 分钟）<input type="number" value={minutes} min="1" max="300" aria-label="自定义时间" onChange={e=>mins(e.target.value)} placeholder={String(min)}/></label>
    {s==='L'&&<p className="hint">压缩的是答题时间。请在训练播放器中根据需要调节语速。</p>}
   </>}
   {review&&<div className="row-note">{subjects[s]} · {ids.length} 个得分点 · 重练后按本次结果更新复习间隔</div>}
   {s==='R'&&!review&&<div className="paper-list">{allSections.filter(t=>selectedParts.includes(t.n)).map(t=><div key={t.n}><small>Passage {t.n}</small><span>{t.title}</span><small>{qs(t).filter(q=>ids.includes(q.id)).length} 题</small></div>)}</div>}
   {s==='W'&&<div className="paper-list">{p.writing.filter(t=>ids.includes(t.id)).map(t=><div key={t.n}><small>Task {t.n}</small><span>{t.n===1?'图表与信息描述':'议论文'}</span><small>{t.n===1?150:250} 词起</small></div>)}</div>}
   </section>
   <aside className="panel launch-card">
    <div className="eyebrow">{textOnly?'TEXT-ONLY PRACTICE':probe?'SINGLE-PASS PRACTICE':mock?'MOCK EXAM':intensive?'INTENSIVE TRAINING':dict?'DICTATION':review?'MISTAKE REVIEW':'FOCUSED PRACTICE'}</div>
    <h2>{textOnly?'听力题目自习':probe?'合成首听测量':full?'三科连续模拟':subjects[s]+(review?'重练':mock?'模拟考试':dict?'精听':'训练')}</h2><p>{p.title}</p>
    <dl className="facts">
     <div><dt>范围</dt><dd>{full?'听力 → 阅读 → 写作':s==='W'?ids.length+' 项任务':ids.length+' 题'}</dd></div>
     <div><dt>时限</dt><dd>{needAudio&&strict?(missing?'按录音时长':audioClock(Math.ceil(audio.duration+audio.review)))+(full?' + 120 分钟':''):min?min+' 分钟':'不限时'}</dd></div>
     {needAudio&&<div><dt>音频</dt><dd>{missing?'待导入或确认':narrated?'原文合成朗读':p.source==='original'?'原创合成录音':'本地录音'}</dd></div>}
     <div><dt>保存</dt><dd>自动保存在本机</dd></div>
    </dl>
    {planned&&<p className="hint">这次作答将记入 {planned.slice(5)} 的冲刺安排。</p>}
    {exposed&&strict&&<p className="notice">本机已有这部分的接触记录。复练仍保留成绩，单独统计。</p>}
    {!planned&&!exposed&&protectedPapers.includes(p.id)&&<p className="notice">这套卷已预留给每周测评。现在打开会消耗这部分的首答机会。</p>}
    {probe&&<p className="notice">本次单遍播放，不可暂停或回放。听完留 {audio.review} 秒检查。仅作为合成音源下的首答记录。</p>}
    {isComplete&&<p className="alert">当前题库未通过完整性检查，暂不能模拟。</p>}
    {narrated&&<p className="notice">依据教材文字稿合成，便于逐句听写。口音、停顿和语速与出版录音不同，原稿缺口保留。仅限练习，不计参考分和完整听力目标。</p>}
    {textOnly&&<div className="notice">不播放录音。提交后可看原文并核对题目，不计听力参考分和整套听力目标。<Btn onClick={()=>studyText(false)}>切换到有声训练</Btn></div>}
    {missing&&<div className="notice">这套试卷缺少对应录音，或尚未核对分段。阅读和写作可单独使用。<Btn icon="upload" onClick={()=>go({page:'audio',id:p.id})}>管理录音</Btn>
    {!spoken.missing&&!full&&!review&&!dict&&!probe&&<Btn icon="headset" onClick={()=>{switchMode('dictation');narrate(true)}}>用合成朗读精听</Btn>}
    {!dict&&!full&&<Btn onClick={()=>{if(!review)setMode('practice');studyText(true);mins('');fail('')}}>无音频自习</Btn>}
    {p.id!=='ORIG-T1'&&library.some(o=>o.id==='ORIG-T1')&&!review&&<Btn onClick={()=>swap('ORIG-T1')}>改用带录音的原创卷</Btn>}</div>}
    {!missing&&audio.manual&&needAudio&&<p className="notice">此整卷音频尚未设置分段时间。请根据录音提示手动切换 Part。</p>}
    {error&&<p className="alert">{error}</p>}
    <Btn className="block" styleType="primary" icon="play" disabled={invalid||checking} onClick={prepare}>{checking?'正在检查本地资源…':'进入考前说明'}</Btn>
    <p className="hint">{full?'三科自动衔接，写作结束后统一查看结果。':strict?'点击确认后开始计时。退出或刷新不会重置时间。':'进入练习后，可从菜单保存并退出。'}</p>
   </aside>
  </div>
  {gate&&<DailyGate next={pending} close={()=>showGate(false)}/>}
  {modal&&<Modal title={(full?'IELTS Academic':sections[s])+' · Instructions'} close={()=>open(false)} english wide actions={<><button onClick={()=>open(false)}>Cancel</button><button className="black" disabled={busy||needAudio&&strict&&!confirm} onClick={begin}>{busy?'Loading…':'Start test'}</button></>}>
   <p><strong>{p.title}</strong>{narrated?' · Synthetic reading of the transcript for practice only. This is not a publisher recording. No band estimate will be given.':p.source==='original'?' · Original practice material. The voices are synthesised.':''}</p>
   {full&&<p>Complete Listening, Reading and Writing in that order. The next section starts automatically. Results are available only after Writing.</p>}
   <ul className="rules">
    {textOnly&&<li>Text-only practice. There is no recording or band estimate. You can read the transcript after submission.</li>}
    {needAudio&&<li>{strict?'You will hear each recording once. There is no pause or rewind. '+(audio.review===120?'You will have two minutes at the end to check your answers.':audio.review===0?'The recording already includes the review period.':'The remaining review time is '+audio.review+' seconds.'):'You can change playback speed, repeat a passage or set a loop.'}</li>}
    {(s==='R'||full)&&<li>Read the passages and answer the questions. Observe the word limits shown in each group.</li>}
    {(s==='W'||full)&&<li>Write at least 150 words for Task 1 and 250 words for Task 2. Task 2 carries more weight.</li>}
    <li>{full?'Reading and Writing each last 60 minutes.':min?'You have '+min+' minutes. Your work is submitted automatically when time runs out.':needAudio&&strict?'Timing starts when you press Play.':'This is an untimed practice.'}</li>
    <li>Use the navigation bar to move between questions. Select text to highlight it or add a note. Your answers are saved on this device.</li>
   </ul>
   {needAudio&&<section className="sound-test"><div><strong>Headphone check</strong><Volume/></div>
    <Btn icon="headset" onClick={async()=>{try{await playTest(prefs.volume);test(true)}catch{notify('请检查播放权限和耳机连接')}}}>Play test sound</Btn>
    <label><input type="checkbox" checked={confirm} disabled={!tested} onChange={e=>confirmHearing(e.target.checked)}/> I can hear the sound clearly.</label>
   </section>}
  </Modal>}
 </>
}
