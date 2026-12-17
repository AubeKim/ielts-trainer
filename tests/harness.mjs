import {browserOptions,disableDailyGate} from './engine.mjs'
import {chromium} from 'playwright'
import {spawn} from 'node:child_process'
import {existsSync,readFileSync,mkdirSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {once} from 'node:events'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {createServer} from 'node:net'
export {assert,delay}
export const project=fileURLToPath(new URL('../',import.meta.url))
const output=resolve(process.env.TRAINER_SHOT_DIR||join(project,'screenshots'))
export const privateFile=resolve(project,'../题库/剑桥雅思18-21-个人题库.zip')
export const originalFile=resolve(project,'public/original.zip')
export const work=process.env.TRAINER_TEST_DIR||mkdtempSync(join(tmpdir(),'ielts-e2e-'))
for(const d of [output,work,join(project,'docs')])mkdirSync(d,{recursive:true})
export const build=readFileSync(join(project,'dist/sw.js'),'utf8').match(/BUILD='([^']+)'/)[1]
export const report={build,started:new Date().toISOString(),suites:[],checks:[],metrics:{},errors:[],screenshots:[],network:{requests:0,offlineResponses:0}}
const sessions=[]
export async function freshPort(){
 const listener=createServer()
 listener.listen(0,'127.0.0.1')
 await once(listener,'listening')
 const port=listener.address().port
 await new Promise(r=>listener.close(r))
 return port
}
export async function server(privateData=true){
 const port=await freshPort()
 const child=spawn(process.execPath,['scripts/serve.mjs','--port',String(port),'--local-only',...privateData?[]:['--no-private']],{cwd:project,stdio:['ignore','pipe','inherit']})
 sessions.push(child)
 const url='http://localhost:'+port+'/'
 for(let i=0;i<60;i++){
  if(child.exitCode!==null)throw Error('Local test server failed')
  if(await fetch(url).then(r=>r.ok,()=>false))return {url,child}
  await delay(100)
 }
 throw Error('Local test server timed out')
}
export async function launch(){
 return chromium.launch({...browserOptions(),headless:true,args:['--mute-audio']})
}
export async function clean(){
 for(const p of sessions)if(p.exitCode===null){p.kill('SIGTERM');await Promise.race([once(p,'exit'),delay(1000)])}
 if(!process.env.TRAINER_TEST_DIR)rmSync(work,{recursive:true,force:true})
}
export const check=(condition,name,details='')=>{
 assert.ok(condition,name+(details?' '+JSON.stringify(details).slice(0,420):''))
 console.log(' ✓',name)
 report.checks.push({name,details})
}
export const nav=(p,n)=>p.locator('.part-tab[aria-label^="Part '+n+'."]')
export const btn=(p,name)=>p.getByRole('button',{name,exact:typeof name==='string'}).first()
export const click=(p,name)=>btn(p,name).click()
export const field=(p,n)=>p.locator('[data-q$="-Q'+String(n).padStart(2,'0')+'"]')
export const number=(p,n)=>p.locator('.qnums').getByRole('button',{name:new RegExp('^Question '+n+'(?: |–)')})
export const value=(p,css)=>p.locator(css).first().innerText()
export const closeToast=async p=>{const el=p.locator('.toast button');if(await el.isVisible())await el.click({timeout:2000}).catch(()=>{})}
export async function shot(p,title,extra=false){
 await p.evaluate(()=>document.fonts.ready)
 await p.mouse.move(2,2).catch(()=>{})
 await p.waitForTimeout(100)
 const name=title+'.png'
 await p.screenshot({path:join(output,name),fullPage:extra,timeout:16000,animations:'disabled'})
 report.screenshots.push(name)
}
export async function geometry(p,label,selectors){
 report.metrics[label]=await p.evaluate(selectors=>Object.fromEntries(Object.entries(selectors).map(([k,selector])=>{
  const e=document.querySelector(selector);if(!e)return [k,null]
  const s=getComputedStyle(e),{x,y,width,height}=e.getBoundingClientRect()
  return [k,{box:[x,y,width,height].map(v=>Math.round(v*10)/10),font:[s.fontFamily,s.fontSize,s.lineHeight,s.fontWeight],color:s.color,bg:s.backgroundColor,border:s.border,padding:s.padding}]
 })),selectors)
}
export const sharedMetrics={header:'.exam-header',footer:'.exam-footer',guide:'.part-guide',split:'.divider',handle:'.divider>span',leftTitle:'.paper-text h2',text:'.paper-text p',question:'.question-group h3',input:'.gap',answer:'.choice',box:'.choice input',next:'.arrows button:last-child',check:'.review-check',tab:'.part-tab',tab2:'.nav-part:nth-child(2) .part-tab',nav:'.qnums>button>span',editor:'.editor textarea',words:'.word-count',menu:'[aria-label="Options"]'}
export function watch(p){
 p.setDefaultTimeout(10500)
 p.setDefaultNavigationTimeout(25000)
 p.on('dialog',async d=>{if(d.type()!=='beforeunload')report.errors.push({type:'dialog',text:d.message()});await d.accept().catch(()=>{})})
 p.on('pageerror',e=>{report.errors.push({type:'exception',text:e.message.slice(0,600)});console.error('PAGE',e.message.slice(0,150))})
 p.on('console',m=>{if(m.type()==='error'||m.type()==='warning'){
  const text=m.text().slice(0,520)
  report.errors.push({type:m.type(),text})
  console.error('CONSOLE',m.type(),text.slice(0,160))
 }})
 p.on('response',r=>{
  if(!r.url().startsWith('http'))return
  report.network.requests++
  if(r.fromServiceWorker())report.network.offlineResponses++
  if(!r.ok()&&r.status()!==304)report.errors.push({type:'response',url:r.url().slice(0,160),status:r.status()})
 })
 p.on('requestfailed',r=>{
  if(!r.url().startsWith('http'))return
  const why=r.failure()?.errorText
  if(why!=='net::ERR_ABORTED')report.errors.push({type:'network',url:r.url().slice(0,160),why})
 })
 return p
}
export async function context(browser,config={}){
 const ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Europe/Paris',viewport:{width:1280,height:800},acceptDownloads:true,...config})
 ctx.on('page',watch)
 return ctx
}
export async function boot(p,url,wait=true){
 await p.goto(url,{waitUntil:'domcontentloaded'})
 await p.locator('.page-title h1').waitFor({timeout:40000})
 if(wait)await p.locator('.net.cached').waitFor({timeout:30000})
 await closeToast(p)
}
export async function openExam(p,{id='C20-T1',s='R',mode='mock',all=false,part=0,kind='',limit=0,minutes,confirm=true,silent=false}={}){
 await p.locator('.quick select').waitFor()
 if((mode!=='mock'||silent)&&(await stored(p,'prefs'))[0]?.dailyFirst!==false){
  await click(p,'设置与备份')
  await disableDailyGate(p)
  await home(p)
 }
 await p.locator('.quick select').selectOption(id)
 if(all)await p.locator('.quick .block').click()
 else await click(p,{R:'阅读',L:'听力',W:'写作'}[s])
 await p.locator('.launch-card').waitFor()
 if(mode!=='mock')await click(p,{practice:'专项练习',intensive:'高压训练',dictation:'精听听写'}[mode])
 if(silent)await click(p,'无音频自习')
 if(part)await p.getByLabel('练习范围',{exact:true}).selectOption(String(part))
 if(kind)await p.getByLabel('题型',{exact:true}).selectOption(kind)
 if(limit)await p.getByLabel('题量',{exact:true}).selectOption(String(limit))
 if(minutes!==undefined)await p.locator('.settings-form input[type=number]').fill(String(minutes))
 if(!confirm)return
 await start(p)
}
export async function start(p){
 await click(p,'进入考前说明')
 await p.locator('dialog[open]').waitFor({timeout:20000})
 if(await p.locator('.sound-test').count()&&await btn(p,'Start test').isDisabled()){
  await click(p,'Play test sound');await p.locator('.sound-test input[type=checkbox]').check()
 }
 await click(p,'Start test')
 await p.locator('.exam').waitFor()
}
export async function submit(p,snap=false,next=false){
 await click(p,'Review your answers')
 if(snap)await shot(p,'reading-review')
 await p.locator('.review-page .black').click()
 if(snap)await shot(p,'reading-confirm')
 await click(p,'Submit')
 if(next)await p.locator('.subject-'+next).waitFor()
 else await p.locator('.page-title h1').waitFor()
}
export async function leave(p){
 await click(p,'Options');await click(p,'Save and exit');await p.locator('dialog .black').click()
 await p.locator('.quick').waitFor()
}
export async function home(p){
 await click(p,'学习首页');await p.locator('.quick').waitFor();await closeToast(p)
}
export async function stored(p,table='attempts'){
 return p.evaluate(table=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('ielts-trainer')
  req.onsuccess=()=>{
   const db=req.result,t=db.transaction(table,'readonly'),rows=t.objectStore(table).getAll()
   rows.onsuccess=()=>{db.close();resolve(rows.result)}
   rows.onerror=()=>reject(rows.error)
  };req.onerror=()=>reject(req.error)
 }),table)
}
export async function download(p,name,out){
 const [file]=await Promise.all([p.waitForEvent('download',{timeout:45000}),click(p,name)])
 const path=out||join(work,file.suggestedFilename())
 await file.saveAs(path)
 return path
}
export async function fillRange(locator,v){
 await locator.evaluate((el,v)=>{
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(v))
  el.dispatchEvent(new Event('input',{bubbles:true}))
  el.dispatchEvent(new Event('change',{bubbles:true}))
 },v)
}
export async function suite(browser,name,task,config){
 const start=Date.now(),ctx=await context(browser,config)
 let result={name}
 console.log('\n▶',name)
 try{
  const p=await ctx.newPage()
  await task(p,ctx)
  result.pass=true
 }catch(e){
  result.pass=false;result.error=String(e.stack??e).slice(0,1200)
  process.exitCode=1;console.error('FAILED',result.error)
  const p=ctx.pages().at(-1)
  if(p){
   await p.screenshot({path:join(work,'failure-'+name+'.png'),timeout:6000}).catch(()=>{})
   await p.locator('body').ariaSnapshot({timeout:3000}).then(s=>writeFileSync(join(work,'failure-'+name+'.txt'),s)).catch(()=>{})
  }
 }finally{
  await ctx.close().catch(()=>{})
  result.ms=Date.now()-start
  report.suites.push(result)
 }
}
export function saveReport(selected){
 report.finished=new Date().toISOString()
 writeFileSync(selected?join(work,'browser-selected.json'):join(process.env.TRAINER_REPORT_DIR||join(project,'docs'),'browser-results.json'),JSON.stringify(report,null,2))
 if(report.errors.length){process.exitCode=1;console.error('Unexpected browser events:',report.errors.length,JSON.stringify(report.errors.slice(0,5)))}
 console.log('Passed checks',report.checks.length,'Suites',report.suites.filter(s=>s.pass).length,'/',report.suites.length)
}
