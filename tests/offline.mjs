import {browserOptions} from './engine.mjs'
import {chromium} from 'playwright'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {join,resolve} from 'node:path'
import {existsSync,readFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {unzipSync,strFromU8} from 'fflate'
import {work,build,project,originalFile,privateFile,btn,click,check,assert,report,openExam,start,submit,home,leave,boot,nav,number,field,value,stored,shot,geometry,sharedMetrics,closeToast,download,server,watch,delay,fillRange} from './harness.mjs'
const sha=x=>createHash('sha256').update(x).digest('hex')
const inspect=file=>{
 const z=unzipSync(readFileSync(file))
 for(const [name,hash] of Object.entries(JSON.parse(strFromU8(z['checksums.json']))))assert.equal(sha(z[name]),hash,name)
 return Object.fromEntries(['bank','history','media'].map(k=>[k,z[k+'.json']?JSON.parse(strFromU8(z[k+'.json'])):undefined]))
}
async function imports(p,ctx,{main,app}){
 await boot(p,main)
 await click(p,'设置与备份')
 await p.locator('.checks').waitFor()
 const status=await value(p,'.checks')
 const protocol=await p.evaluate(async()=>{
  const reg=await navigator.serviceWorker.ready
  const files=(await caches.keys())
  const shell=await caches.open(files[0])
  return {secure:isSecureContext,scope:new URL(reg.scope).pathname,sw:reg.active.state,controlled:!!navigator.serviceWorker.controller,cache:files,files:(await shell.keys()).map(x=>new URL(x.url).pathname)}
 })
 check(protocol.secure&&protocol.controlled&&protocol.sw==='activated'&&protocol.cache.length===1&&protocol.files.every(url=>!url.includes('local-'))&&protocol.files.includes('/original.zip'),'Localhost is a secure, controlled context with only application assets in Cache Storage',protocol)
 check(status.includes('17 套已保存')&&status.includes('1 套含完整录音'),'Storage page distinguishes cached shell from installed papers and complete media')
 const cdp=await ctx.newCDPSession(p)
 const manifest=await cdp.send('Page.getAppManifest')
 const install=await cdp.send('Page.getInstallabilityErrors')
 const data=JSON.parse(manifest.data)
 check(!manifest.errors?.length&&data.display==='standalone'&&data.icons.length===3&&data.icons.some(x=>x.purpose==='maskable'),'Chrome accepts the standalone web app manifest and maskable icon',manifest.errors)
 report.privateContextRestrictions=install.installabilityErrors
 check(install.installabilityErrors.every(e=>e.errorId==='in-incognito'),'The only possible private-window install restriction is browsing mode',install.installabilityErrors)
 await click(p,'检查全部资源')
 await p.getByText(/17 套题库校验完成/).waitFor({timeout:30000})
 await shot(p,'settings',true)
 const base=await download(p,'完整备份',process.env.TRAINER_EMPTY_BACKUP||join(work,'empty.zip'))
 const starter=inspect(base)
 check(starter.bank.papers.length===17&&starter.media.length===4&&!starter.history.attempts.length&&!starter.history.reviews.length,'Fresh backup has complete material and zero study data',{files:starter.media.length,sha256:sha(readFileSync(base))})
 // Use a different localhost port with no private endpoint to force manual installation.
 await boot(p,app)
 check((await stored(p,'library')).length===1&&(await stored(p)).length===0,'Independent deployment starts with one original set and no private data')
 await click(p,'题库训练')
 const input=p.locator('input[aria-label="选择题库文件"]')
 await input.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"version":1,"papers":[]}')})
 await p.getByRole('dialog',{name:'未导入文件'}).waitFor()
 await p.locator('dialog footer button').click()
 check((await stored(p,'library')).length===1,'Invalid import rejected without partial writes')
 await input.setInputFiles(privateFile)
 await click(p,'确认导入')
 await p.getByText(/本机已保存 16 套真题/).waitFor()
 await closeToast(p)
 check((await stored(p,'library')).length===17,'Personal ZIP imports successfully without the Mac catalog endpoint')
 const exported=inspect(await download(p,'导出题库'))
 check(exported.bank.papers.length===17&&exported.media.length===4&&!exported.history,'Bank-only export has figures and audio but no activity')
 await home(p)
 await openExam(p,{id:'C20-T1',s:'R',mode:'practice',limit:2})
 await p.getByRole('radio').first().check()
 await p.locator('.paper-text p.text').first().dblclick({position:{x:70,y:12}})
 await click(p,'Note');await p.getByLabel('Note',{exact:true}).fill('Local annotation')
 await click(p,'Done');await click(p,'Close notes')
 await click(p,'Flag for review')
 await submit(p)
 await p.locator('.raw-score').waitFor()
 await click(p,'错题本');await p.locator('.mistakes>button').first().click()
 await p.getByLabel('个人备注').fill('Example review note');await click(p,'保存备注')
 await home(p)
 await openExam(p,{id:'C21-T1',s:'W',mode:'practice',part:2})
 await p.locator('.editor textarea').fill('An interrupted essay to be restored later.')
 await leave(p)
 await click(p,'设置与备份')
 const full=await download(p,'完整备份',join(work,'roundtrip.zip'))
 const limited=await download(p,'仅备份记录',join(work,'history.zip'))
 const complete=inspect(full),hist=inspect(limited)
 check(complete.history.attempts.length===2&&hist.history.attempts.length===2&&!hist.bank&&!hist.media&&complete.history.reviews.length===1,'Complete and records-only backups have consistent history and checksums')
 const other=await server(false)
 await boot(p,other.url);await click(p,'设置与备份')
 const restore=p.locator('input[aria-label="选择训练备份"]')
 await restore.setInputFiles(base)
 await click(p,'合并并恢复')
 await p.getByText(/已合并 0 条训练记录/).waitFor({timeout:26000})
 check((await stored(p,'library')).length===17&&!(await stored(p)).length,'Delivered zero-history backup restores to another clean origin')
 await restore.setInputFiles(full)
 await click(p,'合并并恢复')
 await p.getByText(/已合并 2 条训练记录/).waitFor({timeout:26000})
 await closeToast(p)
 const records=await stored(p)
 const objective=records.find(x=>x.subject==='R'),essay=records.find(x=>x.subject==='W')
 check(records.length===2&&objective.answers[objective.ids[0]]==='TRUE'&&objective.flags.length===1&&objective.notes[0].note==='Local annotation'&&essay.answers[essay.ids[0]].includes('restored later')&&!essay.finished&&(await stored(p,'reviews'))[0].note==='Example review note','Cross-origin restore retains flags, note, mistake, answer, essay and active state')
 await home(p);await click(p,'继续训练')
 await p.locator('.editor textarea').waitFor()
 check((await p.locator('.editor textarea').inputValue()).includes('restored later'),'Restored unfinished exercise actually reopens')
 await submit(p)
 await click(p,'题库训练');await click(p,'移除本册缓存');await click(p,'确认移除')
 await p.getByText(/已移除教材缓存/).waitFor()
 check((await stored(p,'library')).length===13&&(await stored(p)).length===2,'Removing one volume preserves all attempt records')
 await click(p,'训练记录')
 await p.locator('.record-row').filter({hasText:'Cambridge IELTS 20'}).first().click()
 await p.locator('.raw-score').waitFor()
 check((await value(p,'.raw-answer'))==='TRUE','Grades and raw answers viewable without installed material')
 await boot(p,main)
 await click(p,'题库训练');await click(p,'移除本册缓存');await click(p,'确认移除')
 await btn(p,'下载整套资源').waitFor()
 check((await stored(p,'library')).length===13,'Local catalog lists removed and not yet downloaded resources')
 await click(p,'下载整套资源')
 await p.getByText(/本机已保存 13 套真题/).waitFor()
 await click(p,'下载本册全部试卷')
 await p.getByText(/本机已保存 16 套真题/).waitFor()
 check((await stored(p,'library')).length===17,'One-click restoration of one paper and then a whole volume')
}
async function cold(p,ctx){
 const {url,child}=await server()
 const profile=mkdtempSync(join(work,'chrome-profile-'))
 let persistent
 try{
  const open=async offline=>{
   persistent=await chromium.launchPersistentContext(profile,{...browserOptions(),headless:true,offline,locale:'zh-CN',viewport:{width:1280,height:800},args:['--mute-audio']})
   const page=watch(persistent.pages()[0]||await persistent.newPage())
   await boot(page,url)
   return page
  }
  let x=await open(false)
  const cdp=await persistent.newCDPSession(x)
  report.installability=(await cdp.send('Page.getInstallabilityErrors')).installabilityErrors
  check(!report.installability.length,'Normal Chrome profile reports no Page.getInstallabilityErrors blockers',report.installability)
  const expected=readFileSync(originalFile).subarray(302,340).toString('hex')
  check((await stored(x,'library')).length===17,'Cold-start seed finished downloading both packages')
  await persistent.close()
  child.kill('SIGTERM');await once(child,'exit')
  check(!await fetch(url).then(()=>true,()=>false),'The dedicated installation server has been shut down')
  x=await open(true)
  const status=await x.evaluate(()=>[navigator.onLine,!!navigator.serviceWorker.controller,navigator.serviceWorker.controller?.state])
  check(!status[0]&&status[1]&&status[2]==='activated'&&(await stored(x,'library')).length===17,'New Chrome process boots offline, with server stopped and 17 papers available',status)
  await shot(x,'offline-home',true)
  const range=await x.evaluate(async()=>{
   const r=await fetch('./original.zip',{headers:{Range:'bytes=302-339'}})
   const suffix=await fetch('./original.zip',{headers:{Range:'bytes=-17'}})
   return {status:r.status,range:r.headers.get('Content-Range'),bytes:Array.from(new Uint8Array(await r.arrayBuffer()),b=>b.toString(16).padStart(2,'0')).join(''),suffix:(await suffix.arrayBuffer()).byteLength}
  })
  check(range.status===206&&range.bytes===expected&&range.suffix===17,'Service worker handles byte ranges and suffix requests offline',{status:range.status,range:range.range})
  await openExam(x,{id:'C20-T1'})
  await x.getByRole('radio',{name:'FALSE',exact:true}).first().check()
  await field(x,7).fill('bulbs')
  await submit(x)
  await x.locator('.raw-score').waitFor()
  check(/2\s*\/\s*40/.test(await value(x,'.raw-score')),'Offline reading, grading and submission')
  await home(x);await openExam(x,{s:'L',id:'ORIG-T1',mode:'practice',part:2})
  await click(x,'Play')
  await x.waitForFunction(()=>document.querySelector('audio')?.currentTime>.3)
  await fillRange(x.getByLabel('Recording position'),135)
  await x.waitForFunction(()=>document.querySelector('audio')?.currentTime>=135)
  check(await x.locator('.exam audio').evaluate(el=>!el.paused&&el.currentSrc.startsWith('blob:')&&el.readyState>=2),'Offline IndexedDB playback and random seek after full restart')
  await shot(x,'offline-listening')
  await submit(x)
  await x.locator('.transcript').waitFor()
  await home(x);await openExam(x,{id:'C21-T3',s:'W'})
  await x.locator('.task-prompt img').first().waitFor()
  check(await x.locator('.task-prompt img').first().evaluate(img=>img.complete&&img.naturalWidth>100),'Offline writing task figure decoded from local bank')
  await x.locator('.editor textarea').fill('A report written entirely offline.')
  await submit(x)
  await x.locator('.essay-copy').waitFor()
  await persistent.close()
  x=await open(true)
  await click(x,'训练记录');await x.locator('.record-row').first().waitFor()
  check(await x.locator('.record-row').count()===3,'Second offline process restart retains all three submitted results')
  await shot(x,'offline-history')
 }finally{
  await persistent?.close().catch(()=>{})
  rmSync(profile,{recursive:true,force:true})
 }
}
async function update(p,ctx,{app}){
 // Only change the build identifier on an isolated local copy of the worker.
 // The test does not alter a production directory or user database.
 let next=false,damage=false
 const host=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,app)
   const r=await fetch(url)
   const data=Buffer.from(await r.arrayBuffer())
   res.setHeader('content-type',r.headers.get('content-type')||'application/octet-stream')
   res.setHeader('cache-control','no-store')
   res.statusCode=r.status
   if(damage&&url.pathname==='/icon-192.png')res.end('intentionally invalid icon')
   else res.end(next&&url.pathname==='/sw.js'?data.toString('utf8').replace(build,build+(damage?'-bad':'-upgrade')):data)
  }catch{res.statusCode=500;res.end()}
 })
 host.listen(0,'127.0.0.1')
 await once(host,'listening')
 try{
  const url='http://127.0.0.1:'+host.address().port+'/'
  await boot(p,url)
  const previous=await p.evaluate(()=>caches.keys())
  assert.equal(previous.length,1)
  await p.evaluate(async()=>{const cache=await caches.open((await caches.keys())[0]);await cache.delete('./icon-192.png')})
  await click(p,'设置与备份');await click(p,'检查全部资源')
  await p.getByText(/通过逐文件校验/).waitFor({timeout:22000})
  const repaired=await p.evaluate(async()=>!!await (await caches.open((await caches.keys())[0])).match('./icon-192.png'))
  check(repaired,'Offline verification repairs a missing cached application file')
  await home(p)
  await openExam(p,{id:'ORIG-T1',s:'W',mode:'practice',part:1})
  await p.locator('.editor textarea').fill('Keep this text through an upgrade.')
  next=true
  damage=true
  await p.evaluate(async()=>{
   window.installEvents=[]
   navigator.serviceWorker.addEventListener('message',e=>{
    if(e.data?.type==='TRAINER_CACHE')window.installEvents.push(e.data.status)
   })
   await (await navigator.serviceWorker.ready).update()
  })
  await p.waitForFunction(()=>window.installEvents.includes('failed'),undefined,{timeout:35000})
  const intact=await p.evaluate(async()=>({keys:await caches.keys(),staged:!!(await navigator.serviceWorker.ready).waiting,progress:window.installEvents.includes('loading')}))
  check(intact.progress&&!intact.staged&&String(intact.keys)===String(previous)&&(await p.locator('.editor textarea').inputValue()).startsWith('Keep this text'),'A damaged upgrade is discarded after all parallel cache writers settle, with the old exam intact')
  damage=false
  await p.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
  await p.waitForFunction(async()=>!!(await navigator.serviceWorker.ready).waiting,undefined,{timeout:35000})
  const keys=await p.evaluate(()=>caches.keys())
  check(keys.length===2&&(await p.locator('.editor textarea').inputValue()).startsWith('Keep this text'),'Updated worker waits in the background without interrupting an exam',keys)
  await leave(p);await click(p,'设置与备份')
  check(await btn(p,'应用新版本').isDisabled(),'Manual activation disabled while a draft is still running')
  await home(p);await click(p,'继续训练');await p.locator('.editor textarea').waitFor()
  await submit(p);await p.locator('.essay-copy').waitFor()
  await click(p,'设置与备份')
  await Promise.all([p.waitForEvent('load'),click(p,'应用新版本')])
  await p.locator('.net.cached').waitFor({timeout:22000})
  const final=await p.evaluate(()=>caches.keys())
  const restored=(await stored(p))[0]
  check(final.length===1&&final[0].endsWith('-upgrade')&&restored.answers[restored.ids[0]]==='Keep this text through an upgrade.','New cache replaces old once applied and original essay remains',final)
 }finally{
  host.close();host.closeAllConnections()
 }
}
export const cases=[['import-export',imports],['cold-offline',cold],['upgrade',update]]
