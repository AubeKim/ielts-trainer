import {PlanSettings} from '../daily/MonthView'
import {useEffect,useRef,useState} from 'react'
import {useLiveQuery} from 'dexie-react-hooks'
import {type Paper,type Subject} from '../bank'
import {cacheReady} from '../pwa'
import {credibleAttempt} from '../core/scoring'
import {db,putTracks,removeBook} from '../core/db'
import type {CatalogPaper,FullBank,Track,TrackInfo} from '../core/types'
import {subjects} from '../core/types'
import {audioClock,bytes,distinct,errorText,fullDate,saveFile,allIds,total} from '../core/util'
import {install,readPackage,loadPack,recheck,exportData} from '../core/portable'
import {checkTrack,guessTrack,makeTrack,parseSeconds,timeline,trackId,asInfo,inspectAudio} from '../core/media'
import {localCatalog,type LocalPack} from '../core/local'
import {Btn,Empty,Loading,Modal,Progress,Tabs,Title,Tool,useStudy} from '../ui/common'
import {Icon} from '../ui/Icon'
import {PlanEditor,bookLabel,subjectIcon} from './Home'

function Importer({restore=false}:{restore?:boolean}){
 const {notify,go,library}=useStudy()
 const input=useRef<HTMLInputElement>(null)
 const [status,progress]=useState('')
 const [busy,work]=useState(false),[parsed,read]=useState<Awaited<ReturnType<typeof readPackage>>>(),[error,fail]=useState('')
 async function select(file:File){
  work(true);fail('');progress('正在读取…')
  try{
   const pkg=await readPackage(file,progress)
   if(restore&&!pkg.history)throw Error('这是题库包，请在「题库训练」中导入')
   if(!restore&&pkg.history)throw Error('这是个人备份，请到「设置与备份」恢复')
   read(pkg)
  }catch(e){fail(errorText(e))}
  finally{work(false)}
 }
 async function apply(){
  if(!parsed)return
  work(true);fail('');progress('正在保存…')
  try{
   const r=await install(parsed,restore)
   notify(restore?'已合并 '+r.attempts+' 条训练记录，原有较新记录已保留。':'已导入 '+r.count+' 套试卷、'+r.tracks+' 段录音。')
   read(undefined)
   if(!restore)go({page:'library',book:parsed.bank?.papers[0]?.book})
  }catch(e){fail(errorText(e));read(undefined)}
  finally{work(false)}
 }
 const overlaps=parsed?.bank?.papers.filter(p=>library.some(r=>r.id===p.id)).length||0
 return <>
  <input hidden ref={input} type="file" aria-label={restore?'选择训练备份':'选择题库文件'} accept=".zip,.json,application/zip,application/json" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void select(f)}}/>
  <Btn icon="upload" disabled={busy} styleType={restore?'normal':'primary'} onClick={()=>input.current?.click()}>{busy?<span role="status">{status}</span>:restore?'恢复备份':'导入题库'}</Btn>
  {parsed&&<Modal title={restore?'恢复本地备份':'导入本地题库'} close={()=>{if(!busy)read(undefined)}} actions={<><Btn disabled={busy} onClick={()=>read(undefined)}>取消</Btn><Btn disabled={busy} styleType="primary" onClick={apply}>{busy?status:restore?'合并并恢复':'确认导入'}</Btn></>}>
   <p>{parsed.bank?.title||(parsed.history?'学习记录':'精听专用 · 根据教材文字稿合成朗读')} · {parsed.bank?.papers.length??0} 套试卷 · {parsed.tracks.length} 个音频文件</p>
   {parsed.tracks.some(t=>t.narrated)&&<p>合成朗读与配套原声分别保存。朗读可用于精听和专项练习，不计模拟考试分数，也不会替换你导入的配套原声。</p>}
   {parsed.history&&<p>备份日期为 {fullDate(parsed.history.created)}，含 {parsed.history.attempts.length} 次训练。按编号合并，已交卷和更新时间更晚的记录将保留。每日目标和界面设置将使用备份中的值。</p>}
   {overlaps>0&&<p>本机已有 {overlaps} 套同编号试卷，将替换为包内版本。历史答案及未包含在包内的音频不会删除。</p>}
  </Modal>}
  {error&&<Modal title="未导入文件" close={()=>fail('')} actions={<Btn onClick={()=>fail('')}>关闭</Btn>}><p role="alert">{error}</p></Modal>}
 </>
}
function Exporter({id,history=false,all=false}:{id?:string;history?:boolean;all?:boolean}){
 const {notify}=useStudy()
 const [busy,set]=useState(false)
 async function run(){
  try{set(true);await exportData(all?'all':history?'history':'bank',id?[id]:undefined);notify('已生成文件，请查看浏览器的下载列表。')}
  catch(e){notify(errorText(e))}finally{set(false)}
 }
 return <Btn icon="download" onClick={run} disabled={busy} styleType={all?'primary':id?'quiet':'normal'}>{busy?'正在打包…':all?'完整备份':history?'仅备份记录':id?'导出':'导出题库'}</Btn>
}
const allocation=(p:CatalogPaper,media:TrackInfo[])=>{
 const numbers=media.filter(m=>m.paperId===p.id)
 const used=numbers.filter(t=>t.verified&&!t.narrated)
 return {count:numbers.filter(t=>!t.narrated).length,narrations:numbers.filter(t=>t.narrated).length,full:used.some(t=>t.part===0)||used.filter(t=>t.part>0).length===4,bytes:p.bytes+total(numbers.map(n=>n.bytes))}
}
export function Library(){
 const {go,route,media,library,history,notify,pwa,active}=useStudy()
 const [remote,setRemote]=useState<LocalPack>(),[picked,choose]=useState(route.book||'C20'),[del,remove]=useState(''),[busy,wait]=useState('')
 const [status,progress]=useState('')
 useEffect(()=>{void localCatalog().then(setRemote)},[])
 const books=distinct([...library.map(p=>p.book),...remote?.papers.map(p=>p.book)??[],'ORIG']).sort()
 const book=books.includes(picked)?picked:books[0]
 const data=library.filter(r=>r.book===book)
 const additional=remote?.papers.filter(r=>r.book===book&&!library.some(p=>p.id===r.id))??[]
 async function download(id:string,ids:string[]){
  wait(id)
  try{
   const r=await loadPack(book==='ORIG'?'./original.zip':'./local-bank.zip',ids)
   notify('已下载并校验 '+r.count+' 套试卷。')
  }catch(e){notify(errorText(e))}finally{wait('')}
 }
 async function getNarration(){
  wait('narration');progress('正在下载朗读包…')
  try{
   const response=await fetch('./local-narration.zip',{cache:'no-store',credentials:'same-origin'})
   if(!response.ok)throw Error('请连接本机服务或直接导入精听朗读 ZIP。')
   const pkg=await readPackage(await response.blob(),progress)
   if(pkg.bank||pkg.history||!pkg.tracks.length||!pkg.tracks.every(t=>t.narrated))throw Error('精听包格式不符')
   progress('正在保存朗读包…')
   const r=await install(pkg)
   notify('已校验并保存 '+r.tracks+' 段合成朗读，可进入精听听写。')
  }catch(e){notify(errorText(e))}
  finally{wait('')}
 }
 async function drop(){
  try{await removeBook(del);notify('已移除教材缓存，历史成绩、作文和错题记录已保留。')}
  catch(e){notify(errorText(e))}finally{remove('')}
 }
 async function check(id:string){
  wait(id);try{const p=await recheck(id);notify(p.canMock?'本地试卷、图片及已导入录音均通过校验。':p.warnings.join(' '))}
  catch(e){notify(errorText(e))}finally{wait('')}
 }
 return <>
  <Title subtitle={'本机已保存 '+library.filter(p=>p.source==='cambridge').length+' 套真题和 '+library.filter(p=>p.source==='original').length+' 套原创模拟。'} actions={<><Exporter/><Importer/></>}>题库训练</Title>
  <div className="book-nav">
   {books.map(b=><button key={b} aria-pressed={b===book} onClick={()=>choose(b)}>{bookLabel(b)} <span>{library.filter(p=>p.book===b).length}</span></button>)}
  </div>
  {!pwa.cached&&<p className="notice section-space">{pwa.secure?'应用外壳尚未确认已缓存，暂时无法保证离线启动。':'当前为普通局域网体验，需保持 Mac 和网络连接。请用安装指南中的 localhost 地址正式安装。'}</p>}
  {book!=='ORIG'&&!!remote?.narrationBytes&&library.filter(r=>r.source==='cambridge').length===16&&media.filter(t=>t.narrated).length<64&&<div className="narration-intro">
   <div><b>可选精听包</b>　根据随书文字稿离线合成。配套原声另行导入，朗读仅用于精听和专项练习。</div>
   <Btn icon="download" disabled={!!busy} onClick={getNarration}>{busy==='narration'?<span role="status">{status}</span>:'下载 64 段朗读 · '+bytes(remote.narrationBytes)}</Btn>
  </div>}
  <div className="library-grid">
  {data.map(p=>{
   const info=allocation(p,media)
   const complete=distinct(history.filter(h=>h.paperId===p.id&&credibleAttempt(h)&&!h.narrated&&h.mode!=='review'&&(h.marks.length===40||h.subject==='W'&&h.ids.length===2)).map(h=>h.subject))
   const unfinished=active.find(h=>h.paperId===p.id)
   const offline=info.full&&pwa.cached&&p.canMock&&!p.resourceError
   return <article className="panel paper-card" key={p.id}>
    <div className="panel-top"><h2>{p.title}</h2><span className={'status '+(offline?'green':'')}>{offline?'可离线使用':p.resourceError?'需修复':!p.canMock?'待核验':pwa.cached?'读写已缓存':'题库已保存'}</span></div>
    <div className="paper-meta"><span>{p.counts[1]} 道阅读</span><span>{p.counts[0]} 道听力</span><span>{p.counts[2]} 道写作</span><span>{bytes(info.bytes)}</span></div>
    <p className={'audio-status'+(info.full?' ok':'')}><Icon name="headset" size={16}/>{info.full?p.source==='original'?'合成练习录音已就绪':'录音已核对':info.count?'部分录音缺失或待核对':'配套录音缺失'}<button className="link" onClick={()=>go({page:'audio',id:p.id})}>{info.count?'管理录音':'导入录音'}</button></p>
    {!!info.narrations&&<div className="narration-status"><span>合成朗读 · {info.narrations}/4 段</span><button className="link" onClick={()=>go({page:'setup',mode:'dictation',subject:'L',id:p.id,narrated:true})}>逐句精听</button></div>}
    <div className="paper-buttons">{(['R','L','W'] as Subject[]).map(s=><Btn icon={subjectIcon[s]} key={s} onClick={()=>go({page:'setup',id:p.id,subject:s,mode:'mock'})}>{subjects[s]} {complete.includes(s)&&<Icon name="check" size={14}/>}</Btn>)}</div>
    <div className="actions slim">
     {unfinished&&<Btn styleType="primary" onClick={()=>go({page:'exam',id:unfinished.id})}>继续</Btn>}
     <Btn styleType="quiet" onClick={()=>go({page:'setup',mode:'practice',id:p.id})}>专项练习</Btn>
     <Btn styleType="quiet" onClick={()=>go({page:'setup',mode:'intensive',id:p.id})}>高压训练</Btn>
     {info.full&&<Btn styleType="quiet" onClick={()=>go({page:'setup',mode:'mock',subject:'L',full:true,id:p.id})}>三科连考</Btn>}
     <Btn styleType="quiet" disabled={!!busy} onClick={()=>check(p.id)}>{busy===p.id?'校验中':'校验'}</Btn><Exporter id={p.id}/>
    </div>
    {p.resourceError&&<p className="alert">{p.resourceError}　补齐资源后请点「校验」。</p>}
    {p.warnings.length>0&&<p className="alert">{p.warnings.join(' ')}</p>}
   </article>
  })}
  {additional.map(p=><article key={p.id} className="panel paper-card"><h2>{p.title}</h2><p>尚未下载到本机</p><Btn icon="download" disabled={!!busy} onClick={()=>download(p.id,[p.id])}>下载整套资源</Btn></article>)}
  </div>
  {book==='ORIG'&&!data.length&&<section className="panel"><Empty icon="books" title="原创练习卷尚未添加到本机"><Btn disabled={!!busy} icon="download" onClick={()=>download('ORIG',['ORIG-T1'])}>下载整套资源</Btn></Empty></section>}
  <div className="actions collection-actions">
   {!!additional.length&&<Btn disabled={!!busy} icon="download" onClick={()=>download(book,additional.map(p=>p.id))}>下载本册全部试卷</Btn>}
   {!!data.length&&<Btn styleType="quiet" icon="trash" onClick={()=>remove(book)}>移除本册缓存</Btn>}
  </div>
  <p className="hint">题库包随卷包含图表和已取得的本地资源。私人题库可从本机导入，数据不会上传。{book==='ORIG'?'原创模拟及合成录音只用于练习。':'缺少正式音频时，请通过所购教材提供的资源入口获取，随后导入本机。'}</p>
  {del&&<Modal title={'移除 '+bookLabel(del)+' 的本地资源？'} close={()=>remove('')} actions={<><Btn onClick={()=>remove('')}>取消</Btn><Btn styleType="danger" onClick={drop}>确认移除</Btn></>}>
    <p>将移除本册题目、题图和本地录音。成绩、原始作答、作文和复习进度都会保留。再次打开原题前需重新导入，建议先做完整备份。</p>
  </Modal>}
 </>
}
export function Settings(){
 const {settings,prefs,pwa,notify,library,media,go,active}=useStudy()
 const [storage,save]=useState<StorageEstimate>(),[durable,dur]=useState(false),[editing,edit]=useState(false),[checking,set]=useState(false)
 const [summary,report]=useState('')
 useEffect(()=>{void navigator.storage?.estimate?.().then(save);void navigator.storage?.persisted?.().then(dur)},[library.length,media.length])
 async function verify(){
  set(true)
  try{
   for(const p of library){report('正在检查 '+p.title);await recheck(p.id)}
   report('正在核验离线启动文件…')
   const ready=await cacheReady(true)
   window.dispatchEvent(new Event('trainer:pwa'))
   const available=library.filter(p=>allocation(p,media).full&&p.canMock).length
   report(library.length+' 套题库校验完成，'+available+' 套录音齐全。'+(ready?'应用外壳已缓存并通过逐文件校验。':'离线启动文件尚未齐全。请通过原安装地址重新连接服务器再检查。'))
  }catch(e){report(errorText(e))}
  finally{set(false)}
 }
 async function installApp(){
  if(!pwa.install){notify('在 Android Chrome 菜单中选择「添加到主屏幕」或「安装应用」。');return}
  await pwa.install()
 }
 const quota=storage?.quota??0,usage=storage?.usage??0
 return <>
  <Title subtitle="学习数据保存在当前浏览器和当前地址下。切换设备或清理浏览器前请先备份。">设置与备份</Title>
  <div className="two-col">
   <div className="stack">
    <section className="panel settings-form"><h2>安装与离线状态</h2>
     <div className="checks">{[
      ['安全上下文',pwa.secure?'已启用':'普通 HTTP 体验',pwa.secure],
      ['安装状态',pwa.standalone?'已安装 / 独立窗口':pwa.install?'可安装':'浏览器窗口 · 安装状态未知',pwa.standalone],
      ['应用外壳',pwa.cached?'已缓存并校验':'尚未确认已缓存',pwa.cached],
      ['试卷资源',library.length+' 套已保存，'+library.filter(r=>allocation(r,media).full&&r.canMock&&!r.resourceError).length+' 套含完整录音',library.length>0&&!library.some(p=>p.resourceError)],
      ...(media.some(t=>t.narrated)?[['合成朗读',media.filter(t=>t.narrated).length+' 段 · 仅供精听与专项',true]]:[]),
      ...(library.some(p=>p.resourceError)?[['待修复',library.filter(p=>p.resourceError).map(p=>p.id).join('、'),false]]:[]),
      ['持久存储',durable?'已获授权':'浏览器自动管理',durable]
     ].map(([label,value,ok])=><div key={String(label)}><span>{label}</span><b className={ok?'success':''}>{value}</b></div>)}</div>
     {pwa.progress!==undefined&&<div role="status">{pwa.cached?'正在下载更新':'正在准备离线资源'} · 已核验 {pwa.progress}% 的文件<Progress value={pwa.progress} max={100}/></div>}
     {pwa.error&&<p className="alert">{pwa.error}</p>}
     {!pwa.secure?<p className="notice">请通过 USB 将平板连接到 Mac，完成端口转发后，在平板 Chrome 打开 http://localhost:4173/ 安装。先备份本地址的学习记录。</p>:
     <div className="actions">
      {!pwa.standalone&&<Btn styleType="primary" icon="download" onClick={installApp}>安装应用</Btn>}
      {!durable&&<Btn icon="shield" onClick={async()=>{const result=await navigator.storage?.persist?.().catch(()=>false);dur(!!result);notify(result?'已获持久化存储授权。':'浏览器暂未批准，请定期导出备份。')}}>申请持久存储</Btn>}
      {pwa.waiting?<Btn disabled={!!active.length} onClick={pwa.activate}>应用新版本</Btn>:<Btn icon="refresh" onClick={async()=>{try{await pwa.update();notify('检查完成。若有更新，将在下载完成后提示。')}catch(e){notify(errorText(e))}}}>检查更新</Btn>}
     </div>}
     {pwa.waiting&&!!active.length&&<p className="hint">有新版本。完成当前练习后再切换版本。</p>}
     <div className="storage"><h3>本地空间</h3><span>{quota?bytes(usage)+' / '+bytes(quota):'浏览器未提供估算'}</span><Progress value={usage} max={quota}/></div>
     <div className="actions"><Btn disabled={checking||!library.length} icon="check" onClick={verify}>检查全部资源</Btn><Btn onClick={()=>go({page:'library'})}>管理题库和录音</Btn></div>
     {summary&&<p className="notice">{summary}</p>}
    </section>
    <PlanSettings/>
    <section className="panel settings-form"><h2>备份与恢复</h2>
     <p>完整备份含本机题库、图片、音频、考试记录、作文、高亮、笔记、错题进度、四练、素材、口语录音和设置。仅备份记录可生成更小的文件。备份未加密，请妥善保管。</p>
     <div className="actions"><Exporter all/><Exporter history/><Importer restore/></div>
     <p className="hint">{prefs.lastBackup?'上次生成备份 · '+fullDate(prefs.lastBackup):'尚未在此设备生成备份。'} 恢复会合并记录，不会清空原有学习历史。</p>
    </section>
   </div>
   <div className="stack">
    <section className="panel settings-form"><h2>考试偏好</h2>
     <label>考生标识（可选）<input maxLength={26} placeholder="Test taker ID" defaultValue={prefs.name??''} onBlur={e=>settings({name:e.target.value.trim()})}/></label>
     <label>正文字号<select value={prefs.size} onChange={e=>settings({size:+e.target.value})}><option value="16">标准 · 16</option><option value="18">大 · 18</option><option value="20">特大 · 20</option></select></label>
     <label>考试配色<select value={prefs.contrast} onChange={e=>settings({contrast:e.target.value as typeof prefs.contrast})}><option value="light">白底黑字</option><option value="dark">黑底白字</option><option value="yellow">黑底黄字</option><option value="paper">米色背景</option></select></label>
     <label className="switch"><input type="checkbox" checked={prefs.wake} onChange={e=>settings({wake:e.target.checked})}/>考试时申请保持屏幕常亮</label>
     <Btn icon="calendar" onClick={()=>edit(true)}>编辑每日计划</Btn>
    </section>
    <section className="panel settings-form"><h2>关于本机训练</h2>
     <p>IELTS TRAINER 1.0 · 个人练习版</p><p>无需账号。应用不会上传你的教材、录音、作文或备份。本机答题记录可随时导出。</p>
     <p>本地备考参考分可能与实际分数不同，写作只提供自评。正式考试规则以你的考点通知为准。</p>
    </section>
   </div>
  </div>
  {editing&&<PlanEditor close={()=>edit(false)}/>}
 </>
}
function AudioPreview({blob}:{blob:Blob}){
 const ref=useRef<HTMLAudioElement>(null)
 useEffect(()=>{
  const el=ref.current!,url=URL.createObjectURL(blob)
  el.src=url
  return ()=>{el.pause();el.removeAttribute('src');el.load();URL.revokeObjectURL(url)}
 },[blob])
 return <audio controls preload="metadata" ref={ref} aria-label="试听录音"/>
}
type Draft={track:Track;original?:string;start:string;end:string;markers:string[]}
function draft(t:Track,existing=false):Draft{
 return {track:t,original:existing?t.id:undefined,start:String(+t.start.toFixed(3)),end:String(+t.end.toFixed(3)),markers:Array.from({length:3},(_,i)=>t.breaks[i]===undefined?'':String(t.breaks[i]))}
}
export function AudioManager(){
 const {library,media,paper:loaded,notify,go}=useStudy()
 const paper=loaded!
 const input=useRef<HTMLInputElement>(null)
 const [files,queue]=useState<Draft[]>([]),[busy,wait]=useState(false),[error,fail]=useState(''),[remove,del]=useState(''),[replace,confirm]=useState<Track[]>()
 const list=useLiveQuery(()=>db.tracks.where('paperId').equals(paper.id).sortBy('part'),[paper.id],[])
 const [listen,choose]=useState('')
 const source=list.find(t=>t.id===listen)
 function change(i:number,patch:Partial<Draft>,edit:Partial<Track>={}){
  queue(prev=>prev.map((r,j)=>i!==j?r:{...r,...patch,track:{...r.track,...edit}}))
 }
 async function select(selected:File[]){
  if(!selected.length)return
  wait(true);fail('')
  const newFiles:Draft[]=[]
  try{
   for(const f of selected){
    const guessed=guessTrack(f.name,paper.id)
    const target=library.some(row=>row.id===guessed.paperId)?guessed.paperId:paper.id
    const t=await makeTrack(f,f.name,target,guessed.part)
    newFiles.push(draft(t))
   }
   queue(prev=>[...prev,...newFiles])
  }catch(e){fail(errorText(e))}
  finally{wait(false)}
 }
 async function commit(tracks:Track[]){
  wait(true);fail('');confirm(undefined)
  try{
   await putTracks(tracks,files.flatMap(f=>f.original?[f.original]:[]));queue([]);choose('')
   notify('已保存 '+tracks.length+' 个本地录音，只有核对后的录音可用于严格模拟。')
  }catch(e){fail(errorText(e))}
  finally{wait(false)}
 }
 async function save(){
  try{
   const next=files.map(f=>{
    const t=f.track
    const track={...t,id:trackId(t.paperId,t.part),start:parseSeconds(f.start),end:Math.min(t.duration,parseSeconds(f.end)),breaks:t.part||f.markers.every(s=>!s.trim())?[]:f.markers.map(parseSeconds)}
    checkTrack(track);return track
   })
   if(next.some(t=>/-synthetic-reading-P[1-4]\.mp3$/i.test(t.name)))throw Error('请用「导入题库」载入精听 ZIP，合成朗读请勿放入模拟位置。')
   if(next.some((t,i)=>t.id!==files[i].original&&media.some(m=>m.id===t.id)))confirm(next)
   else await commit(next)
  }catch(e){fail(errorText(e))}
 }
 return <>
  <Title subtitle={paper.title} actions={<Btn icon="left" onClick={()=>go({page:'library',book:paper.book})}>返回题库</Btn>}>听力录音</Title>
  <div className="stack">
  <section className="panel">
   <div className="panel-top"><h2>本地音频</h2><div className="actions">
    <input type="file" multiple hidden ref={input} aria-label="导入音频文件" accept="audio/*,.wav,.aac,.m4a,.mp3,.ogg,.flac,.webm" onChange={e=>{const selected=Array.from(e.target.files??[]);e.target.value='';void select(selected)}}/>
    <Btn icon="upload" styleType="primary" disabled={busy} onClick={()=>input.current?.click()}>{busy?'正在检查…':'导入录音'}</Btn>
    <Btn onClick={()=>go({page:'setup',id:paper.id,subject:'L',mode:'practice'})}>前往听力训练</Btn></div></div>
   <p>支持一段整卷录音或四个 Part 分开导入。请核对文件与文字稿的开头、结尾和题号。文件名只能辅助匹配，无法证明录音内容。</p>
   <div className="tracks">{list.map(t=><div key={t.id}>
    <strong>{t.part?'Part '+t.part:'整卷'}</strong><span>{t.name}<small>{audioClock(t.duration)} · {bytes(t.blob.size)} · {t.narrated?'原文合成朗读 · 仅供练习':t.synthetic?'原创合成':t.verified?'已核对':'待核对'}</small></span>
    <div className="actions"><Btn onClick={()=>choose(listen===t.id?'':t.id)}>{listen===t.id?'收起':'试听'}</Btn>
     {!t.narrated&&<Btn disabled={files.some(f=>f.original===t.id)} onClick={()=>queue([...files,draft(t,true)])}>调整</Btn>}
     <Tool label={'移除 '+t.name} icon="trash" onClick={()=>del(t.id)}/></div></div>)}
    {!list.length&&<Empty icon="headset" title="本卷尚未绑定录音"><p>可导入你有权使用的配套音频。建议命名为 C20-T1-P1.mp3。</p></Empty>}
    {source&&<AudioPreview blob={source.blob}/>}
   </div>
  </section>
  {files.map((f,i)=>{
   const t=f.track
   return <section className="panel audio-edit" key={t.hash+i}>
    <div className="panel-top"><h2>{t.name}</h2><Tool icon="cross" label="取消这段录音" onClick={()=>queue(files.filter((_,j)=>i!==j))}/></div>
    <div className="audio-info"><AudioPreview blob={t.blob}/><span>文件时长 {audioClock(t.duration)}　·　{bytes(t.blob.size)}</span></div>
    <div className="form-grid">
     <label>试卷<select value={t.paperId} disabled={t.synthetic} onChange={e=>change(i,{},{paperId:e.target.value,verified:false})}>{library.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
     <label>对应部分<select value={t.part} disabled={t.synthetic} onChange={e=>change(i,{},{part:+e.target.value,verified:false})}>{[0,1,2,3,4].map(n=><option value={n} key={n}>{n?'Part '+n:'整卷（4 个部分）'}</option>)}</select></label>
     <label>开始（秒或 分:秒）<input value={f.start} onChange={e=>change(i,{start:e.target.value})}/></label>
     <label>截止（秒或 分:秒）<input value={f.end} onChange={e=>change(i,{end:e.target.value})}/></label>
     {t.part===0&&[2,3,4].map((n,j)=><label key={n}>Part {n} 起点<input value={f.markers[j]} onChange={e=>change(i,{markers:f.markers.map((s,k)=>k===j?e.target.value:s)})} placeholder="留空则按提示手动切换"/></label>)}
     {[0,4].includes(t.part)&&<label>末尾检查时间<select value={t.review} onChange={e=>change(i,{},{review:+e.target.value})}><option value={120}>未含检查，另加 2 分钟</option><option value={60}>已含 1 分钟，再加 1 分钟</option><option value={0}>已含完整检查，不增加时间</option></select></label>}
    </div>
    <p className="hint">若有开头说明或纸笔誊写时间，请按试听结果修正开始与截止点。整卷起点需同时填写三处或全部留空。分段文件齐全时优先使用分段。</p>
    <label className="switch"><input type="checkbox" checked={t.verified} onChange={e=>change(i,{},{verified:e.target.checked})}/>我已核对试卷、分段及末尾检查时间，允许用于模拟考试</label>
   </section>
  })}
  {error&&<p role="alert" className="alert">{error}</p>}
  {!!files.length&&<div className="actions"><Btn styleType="primary" icon="save" disabled={busy} onClick={save}>保存 {files.length} 个匹配</Btn><Btn onClick={()=>{queue([]);fail('')}}>放弃更改</Btn></div>}
  <section className="panel intro-snippets"><h2>本卷录音核对</h2><p className="hint">考前请避免提前阅读原文。需要核查文件内容时，可展开每部分片段。</p>
   {paper.listening.map(p=><details key={p.n}><summary>Part {p.n} · {p.title}</summary><p>{p.transcript?.slice(0,200)} … {p.transcript?.slice(-160)}</p></details>)}
  </section>
  </div>
  {remove&&<Modal title="移除本地录音？" close={()=>del('')} actions={<><Btn onClick={()=>del('')}>取消</Btn><Btn styleType="danger" onClick={async()=>{try{await putTracks([],[remove]);notify('已移除录音。')}catch(e){fail(errorText(e))}del('')}}>移除录音</Btn></>}><p>将从此设备的题库中移除录音，已保存的考试记录不会删除。</p></Modal>}
  {replace&&<Modal title="替换已绑定的录音？" close={()=>confirm(undefined)} actions={<><Btn onClick={()=>confirm(undefined)}>取消</Btn><Btn styleType="primary" onClick={()=>commit(replace)}>确认替换</Btn></>}><p>部分位置已有录音。保存会用本次导入的文件替换相应位置。请确认已经保留原文件。</p></Modal>}
 </>
}
