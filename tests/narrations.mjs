/** A private production round trip on fresh Chromium profiles. No personal data in the report. */
import {join,resolve} from 'node:path'
import {statSync,writeFileSync} from 'node:fs'
import {disableDailyGate} from './engine.mjs'
import {launch,context,server,boot,click,stored,clean,check,report,home,privateFile,shot,work,btn,field,openExam,start,submit,closeToast} from './harness.mjs'

const file=process.env.TRAINER_NARRATION||resolve('../精听朗读/剑桥18-21-原文合成朗读-仅供练习.zip')
const count=Number(process.env.NARRATION_PARTS||64)
const target=join(process.env.TRAINER_REPORT_DIR||work,'narration-browser.json')
const long=240000
let browser
async function importPack(p,path,restore=false,expectedFail=false){
 const name=restore?'选择训练备份':'选择题库文件'
 await p.locator('input[aria-label="'+name+'"]').setInputFiles(path,{timeout:long})
 const dialog=p.locator('dialog[open]')
 await dialog.waitFor({timeout:long})
 const error=dialog.locator('[role="alert"]')
 if(expectedFail){
  check(await error.isVisible()&&/请先导入对应的个人题库/.test(await error.innerText()),'Narration ZIP alone is rejected before touching the local bank')
  await click(p,'关闭')
  await dialog.waitFor({state:'hidden'})
  return
 }
 if(await error.isVisible())throw Error(await error.innerText())
 if(path===file)check((await dialog.innerText()).includes(count+' 个音频文件'),'The import preview has every expected sound file')
 await click(p,restore?'合并并恢复':'确认导入')
 await dialog.waitFor({state:'hidden',timeout:long})
 await closeToast(p)
}
async function inspect(p,label){
 const tracks=await stored(p,'media'),n=tracks.filter(x=>x.narrated)
 const groups=new Map()
 for(const x of n)groups.set(x.paperId,(groups.get(x.paperId)||0)+1)
 const cues=n.reduce((k,x)=>k+x.cues.length,0)
 const hash=new Set(n.map(x=>x.hash))
 check(tracks.length===count+4&&n.length===count&&hash.size===count&&
  n.every(x=>x.synthetic&&!x.verified&&x.id===x.paperId+'-N'+x.part&&x.review===0&&x.cues.length&&x.duration>45&&x.cues.every((c,i)=>c.start>=(x.cues[i-1]?.end??0)&&c.end>c.start&&c.end<=x.duration+.001))&&
  [...groups.values()].every(x=>x===4)&&!tracks.some(x=>x.paperId.startsWith('C')&&x.verified),
  label+' has complete, distinct, ordered practice tracks and no verified publisher slots',{tracks:n.length,cues,papers:groups.size})
 return [...hash].sort().join(',')
}
async function play(p){
 await click(p,'Play')
 await p.waitForFunction(()=>[...document.querySelectorAll('.exam audio')].some(a=>!a.paused&&a.currentTime>.4&&a.currentSrc.startsWith('blob:')),null,{timeout:20000})
 await click(p,'Pause')
}
async function page(ctx,url){
 const p=await ctx.newPage()
 await p.addInitScript(()=>{
  window.mediaProgress=[]
  new MutationObserver(()=>{
   for(const node of document.querySelectorAll('[role=status]')){
    const text=node.textContent
    if(/^(解压中|校验文件|核验音频) \d+ \/ \d+$/.test(text)&&text!==window.mediaProgress.at(-1))window.mediaProgress.push(text)
   }
  }).observe(document,{subtree:true,characterData:true,childList:true})
 })
 await boot(p,url)
 return p
}
try{
 statSync(file)
 const app=await server(false)
 browser=await launch()
 report.chrome=browser.version()
 const ctx=await context(browser,{hasTouch:true,viewport:{width:1180,height:820}})
 const p=await page(ctx,app.url)
 await ctx.setOffline(true)
 await click(p,'题库训练')
 await importPack(p,file,false,true)
 check((await stored(p,'media')).length===4,'A rejected package does not partially install clips')
 await importPack(p,privateFile)
 await p.getByText(/本机已保存 16 套真题/).waitFor({timeout:30000})
 await importPack(p,file)
 const first=await inspect(p,'Offline import')
 const progress=await p.evaluate(()=>window.mediaProgress)
 check(progress.some(v=>v.startsWith('核验音频 ')&&v.endsWith(' / '+count)),'A long manual import displays live verification progress')
 await shot(p,'narration-library',true)
 await click(p,'设置与备份')
 await click(p,'检查全部资源')
 await p.getByText(/17 套题库校验完成.*1 套录音齐全.*逐文件校验/).waitFor({timeout:long})
 check((await p.locator('.checks').innerText()).includes(count+' 段'),'An offline recheck separates synthetic read-along from complete recordings')
 await disableDailyGate(p)
 await home(p)
 await openExam(p,{id:'C20-T1',s:'L',mode:'mock',confirm:false})
 check(await btn(p,'进入考前说明').isDisabled(),'A synthetic read-along cannot start a publisher mock exam')
 await home(p)
 await openExam(p,{id:'C20-T1',s:'L',mode:'dictation',part:1})
 await click(p,'Loop sentence')
 await p.waitForFunction(()=>[...document.querySelectorAll('audio')].some(a=>!a.paused&&a.currentTime>.5))
 await click(p,'Show transcript')
 const line=await p.locator('.dictation p').innerText()
 await click(p,'Next sentence')
 await p.waitForFunction(s=>{const t=document.querySelector('.dictation p')?.textContent;return t&&t!==s},line,{timeout:5000}).catch(async()=>{
  if(await btn(p,'Show transcript').isVisible())await click(p,'Show transcript')
 })
 check(line.trim().length>0&&(await p.locator('.dictation p').innerText())!==line,'Real narration seeks to the next sentence with new aligned text')
 await p.locator('.dictation textarea').fill('Test dictation for an isolated profile.')
 await shot(p,'narration-dictation')
 await submit(p)
 await home(p)
 await openExam(p,{id:'C20-T1',s:'L',mode:'practice',part:1,limit:1})
 await play(p)
 await field(p,1).fill('intentional error')
 await submit(p)
 await p.locator('.raw-score').waitFor()
 await click(p,'重练错题')
 await p.locator('.launch-card').waitFor()
 check((await p.locator('.launch-card').innerText()).includes('原文合成朗读'),'Review reuses the practice track without requiring the unavailable original')
 await start(p)
 await play(p)
 check(await field(p,1).inputValue()==='','A narrated review begins with the answer concealed')
 await field(p,1).fill('second attempt')
 await submit(p)
 await p.locator('.raw-score').waitFor()
 await click(p,'错题本')
 check(await p.locator('.mistakes>button').count()===1,'Only one question is queued after dictation and two wrong responses')
 const actual=await stored(p)
 check(actual.length===3&&actual.every(a=>a.finished&&a.narrated&&!a.silent)&&actual.some(a=>a.mode==='review')&&actual.every(a=>a.audio.trackIds[0]==='C20-T1-N1'),'All three finished sessions retain synthetic provenance')
 await home(p)
 if(count>=8){
  await openExam(p,{id:'C20-T2',s:'L',mode:'practice',part:3})
  await play(p)
  await submit(p)
  await p.locator('.raw-score').waitFor()
  check(/\/\s*7/.test(await p.locator('.raw-score').innerText())&&
   await p.getByText('缺稿 · 不计分',{exact:true}).count()===3&&
   await p.locator('.records-table tbody tr').count()===10,'The incomplete transcript keeps all ten responses but excludes three unsupported items')
  await shot(p,'narration-missing',true)
 }
 await click(p,'设置与备份')
 const [f]=await Promise.all([p.waitForEvent('download',{timeout:long}),click(p,'完整备份')])
 const zip=join(work,'narration-roundtrip.zip')
 await f.saveAs(zip)
 check(statSync(zip).size>=statSync(file).size,'Complete backup includes private recordings and bank',{bytes:statSync(zip).size})
 await ctx.close()
 const other=await context(browser)
 const q=await page(other,app.url)
 await other.setOffline(true)
 await click(q,'设置与备份')
 await importPack(q,zip,true)
 const response=await q.reload({waitUntil:'domcontentloaded'})
 await q.locator('.quick select').waitFor({timeout:30000})
 const second=await inspect(q,'Restored installation')
 check(first===second&&response.fromServiceWorker()&&(await stored(q)).length===(count>=8?4:3)&&(await stored(q,'library')).length===17,'Independent offline profile recovers the identical narration hashes, library and exercises')
 await openExam(q,{id:'C20-T1',s:'L',mode:'practice',part:1,limit:1})
 await play(q)
 check(report.errors.length===0,'Restored recording plays without browser or network errors',report.errors)
 await other.close()
 report.pass=true
}finally{
 report.finished=new Date().toISOString()
 writeFileSync(target,JSON.stringify(report,null,2))
 await browser?.close()
 await clean()
}
