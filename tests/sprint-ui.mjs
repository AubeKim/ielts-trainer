/** Real Chrome, temporary browser context, test clock for calendar boundaries.
 * No practice state is inserted by this test. Uses the same controls as the learner.
 */
import {browserOptions} from './engine.mjs'
import {chromium} from 'playwright'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {context,work,project,server,watch,boot,closeToast,click,btn,home,stored,report,check,shot,clean,start,submit,field,number,download} from './harness.mjs'
const args=process.argv.slice(2)
const tests=args.length?args:['daily']
const units=JSON.parse(readFileSync('public/daily/modules.json','utf8'))
const resource=process.env.TRAINER_NARRATION||resolve(project,'../精听朗读/剑桥18-21-原文合成朗读-仅供练习.zip')
const browser=await chromium.launch({...browserOptions(),headless:true,args:['--mute-audio','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']})
const host=await server(),url=host.url
let p,ctx
async function move(to){
 await p.evaluate(s=>{localStorage.setItem('testOffset',String(Date.parse(s)-window.realClock()))},to)
}
async function setup(date='2026-12-18T08:30:00+01:00'){
 ctx=await context(browser)
 await ctx.addInitScript(start=>{
  if(location.protocol!=='http:'&&location.protocol!=='https:')return
  const NativeDate=Date;window.realClock=()=>NativeDate.now()
  if(!localStorage.getItem('testOffset'))localStorage.setItem('testOffset',String(NativeDate.parse(start)-NativeDate.now()))
  function current(){return NativeDate.now()+Number(localStorage.getItem('testOffset'))}
  window.Date=class extends NativeDate{constructor(...a){if(!a.length)super(current());else super(...a)}static now(){return current()}}
 },date)
 p=await ctx.newPage()
 await boot(p,url)
 p.setDefaultTimeout(20000)
}
async function mini(i,j,wrong=false,s='L'){
 const task=(s==='L'?units[i-1].listening:units[i-1].reading).items[j-1]
 const place=p.locator('[data-item="'+s+j+'"]')
 const expected=task.answers[0]
 if(task.kind==='gap'){await place.locator('input').fill(wrong?'mistake':expected);return}
 const buttons=place.locator('.mini-options button')
 const labels=await place.locator('.mini-options button b').allTextContents()
 const index=labels.findIndex(k=>wrong?k!==expected:k===expected)
 if(index<0)throw Error('Missing option '+expected)
 await buttons.nth(index).click()
}
async function reviewCarry(s,ok=false){
 await click(p,ok?'首答做到了':'仍需换题练')
 await p.getByLabel('自评依据',{exact:true}).fill(s==='W'?'I gave a reason but no example.':'I used a time marker to move on.')
}
async function capture(){
 await click(p,'开始录音')
 await btn(p,/停止并保存/).waitFor()
 await p.waitForTimeout(1450)
 await btn(p,/停止并保存/).click()
 const el=p.locator('audio[aria-label="回听我的录音"]').last()
 await el.waitFor()
 await el.evaluate(a=>a.play())
 await p.waitForFunction(()=>[...document.querySelectorAll('audio[aria-label="回听我的录音"]')].some(a=>a.currentTime>.25&&a.currentTime<5))
 await el.evaluate(a=>a.pause())
}
async function daily(){
 await setup()
 check((await p.locator('.today-steps.tests button').count())===4&&await p.locator('.date-day.rest').count()===4&&await p.locator('.date-day.test-day').count()===5,'Five checkpoints, four free days and four assessments on 18 Dec')
 await shot(p,'sprint-start')
 await p.setViewportSize({width:1024,height:600})
 await shot(p,'sprint-start-small')
 await p.setViewportSize({width:1280,height:800})
 await click(p,'专项训练')
 await click(p,'阅读专项')
 await p.getByLabel('练习范围',{exact:true}).selectOption('1')
 await p.getByLabel('题量',{exact:true}).selectOption('3')
 await p.getByPlaceholder('不限时').fill('8')
 await click(p,'进入考前说明')
 check(await p.locator('dialog[open]').getByText(/先完成今天的四科训练/).isVisible(),'Daily-first gate precedes new targeted sessions')
 await click(p,'开始今日四练')
 const audio=p.locator('.daily-source audio')
 await audio.waitFor()
 await ctx.setOffline(true)
 const res=await p.reload({waitUntil:'domcontentloaded'})
 await audio.waitFor()
 check(!!res?.fromServiceWorker()&&await p.locator('.mini-script').count()===0,'Offline lesson reload and concealed transcript')
 await audio.evaluate(a=>a.play())
 await p.waitForFunction(()=>document.querySelector('.daily-source audio')?.currentTime>1)
 check(!(await p.locator('.daily-source').innerText()).includes('ticket hall'),'Lesson title does not give the first answer away')
 console.log('Playing first minute of original lesson at 1× offline',new Date().toISOString())
 await shot(p,'sprint-listening')
 for(let j=1;j<=6;j++)await mini(1,j,j===2)
 check(await btn(p,'提交首答').isDisabled(),'A real listening pass is required before marking')
 await p.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('提交首答'))?.disabled,null,{timeout:112000})
 await click(p,'提交首答')
 await p.getByText('第二次独立作答',{exact:true}).waitFor()
 check(await p.locator('[data-item]').count()===1&&!await p.locator('.explain-mini').count(),'Blind correction shows only the failed item without its correct answer')
 await mini(1,2)
 await click(p,'提交盲改并核对')
 await p.locator('.mini-script').waitFor()
 check((await p.locator('.explain-mini.missed').innerText()).includes('盲改成功'),'Correcting did not overwrite the failed first response')
 await p.locator('.explain-mini .link').first().click()
 await p.waitForFunction(()=>document.querySelector('.daily-source audio').currentTime>10&&!document.querySelector('.daily-source audio').paused)
 await p.getByLabel('重点听写').fill('eighteen children')
 await click(p,'继续阅读')
 await p.locator('.mini-article').waitFor()
 await shot(p,'sprint-reading')
 for(let j=1;j<=6;j++)await mini(1,j,j===2,'R')
 await click(p,'提交首答')
 await mini(1,2,false,'R')
 await click(p,'提交盲改并核对')
 await p.locator('.explain-mini .link').first().click()
 check(await p.locator('.focus-para').count()===1,'Reading evidence button highlights the cited paragraph')
 await p.getByLabel('阅读证据').fill('No information on the size of the classes.')
 await click(p,'继续微写作')
 const first=p.getByLabel('微写作首稿')
 const text='A council could lend a hall to clubs because hiring a private venue would cost too much for volunteers.'
 await first.fill(text)
 await p.reload({waitUntil:'domcontentloaded'})
 await first.waitFor()
 check(await first.inputValue()===text&&!await p.locator('.expression-list').count(),'Writing draft survives immediate offline refresh, examples still concealed')
 await click(p,'锁定首稿，看示例')
 await p.locator('.expression-list').waitFor()
 await shot(p,'sprint-writing')
 await click(p,'收进素材本')
 await closeToast(p)
 await p.getByLabel('微写作修改').fill('For example, the chess club can now use its budget to replace damaged boards.')
 await reviewCarry('W')
 check(await p.getByLabel('本轮改进目标').isDisabled(),'Writing goal cannot be changed after example exposure')
 await click(p,'继续口语')
 await p.getByLabel('口语关键词').fill('a post office, light, meetings')
 await capture()
 await p.getByText('我已实际开口回答题卡').click()
 await p.getByLabel('题卡首答原话').fill('It used to be a post office.')
 await click(p,'锁定首答，进入追问')
 check(!await p.locator('.expression-list').count()&&await p.getByLabel('本轮改进目标').isDisabled(),'Follow-up precedes the model and speaking goal is locked')
 await p.getByLabel('追问首答原话').fill('Residents know what is missing locally.')
 await p.getByText('我已独立作答追问').click()
 await click(p,'锁定追问，看示例')
 await p.getByText('我已重新表达并回答了追问').click()
 await reviewCarry('S',true)
 await p.getByLabel('明日提醒').fill('Make the example concrete.')
 await shot(p,'sprint-speaking')
 await click(p,'完成今日四练')
 await p.locator('h1').filter({hasText:'四科练习已完成'}).waitFor()
 const finished=(await stored(p,'days'))[0]
 check(!!finished.finished&&finished.complete.join('')==='LRWS'&&finished.marks.L2===false&&finished.revised.L2===true&&finished.rewrite.includes('chess')&&finished.targets.W.met===false,'All four steps stored with original and corrected answers, rewrite and self-evidence')
 check((await stored(p,'clips')).length===1&&(await stored(p,'cards')).length===1,'Microphone sample and collected expression stored in local database')
 await click(p,'继续已选专项')
 await p.locator('.launch-card').waitFor()
 check(await p.getByLabel('题量',{exact:true}).inputValue()==='3'&&await p.getByLabel('练习范围',{exact:true}).inputValue()==='1'&&await p.getByPlaceholder('不限时').inputValue()==='8','Daily completion hands back the chosen paper, scope, limit and time')
 await click(p,'进入考前说明');await btn(p,'Start test').waitFor()
 await click(p,'Cancel')
 await move('2026-12-19T08:30:00+01:00')
 await home(p)
 await p.reload({waitUntil:'domcontentloaded'})
 await p.locator('.quick').waitFor()
 await shot(p,'sprint-next')
 await btn(p,/开始今日四练/).click()
 await p.locator('.recall-lab').waitFor()
 const day=(await stored(p,'days')).find(t=>t.ordinal===2)
 check(day.recalls.length===2&&day.recalls.every(r=>r.unit===1)&&day.targets.W.from>0,'Day two retrieves both prior mistakes and yesterday’s writing objective')
 await shot(p,'sprint-delayed')
 async function hearRecall(){
  check(await btn(p,'锁定并核对').isDisabled(),'A loaded recall cannot be passed without listening')
  await p.locator('.recall-lab audio').evaluate(a=>a.play())
  await p.waitForFunction(()=>document.querySelector('.recall-lab audio')?.currentTime>1.3)
 }
 await mini(1,2)
 await hearRecall()
 await click(p,'锁定并核对')
 await p.locator('.teach-tip').filter({hasText:'本次答对'}).waitFor()
 await btn(p,/换新题试一下|进入今日新题/).click()
 const task=day.recalls.find(t=>t.skill==='L')
 if(task.next&&!task.next.linked){
  await mini(task.next.unit,task.next.index+1,true)
  await hearRecall()
  await click(p,'锁定并核对')
  await click(p,'进入今日新题')
 }
 await click(p,'素材本')
 await click(p,'开始回忆')
 check(!await p.locator('dialog').getByText('put a building to use',{exact:true}).count(),'Due expression hides its English form until retrieval')
 await p.getByLabel('素材回忆例句').fill('We could put this building to use as a workshop.')
 await click(p,'对照表达');await click(p,'我能独立使用')
 await p.locator('dialog').waitFor({state:'hidden'})
 check((await stored(p,'cards'))[0].level===1,'Delayed retrieval advances card and stores the learner sentence')
 await home(p)
 await move('2026-12-24T11:00:00+01:00')
 await p.reload({waitUntil:'domcontentloaded'})
 await p.locator('.off-day').waitFor()
 check(!await btn(p,/开始今日四练/).count(),'Rest day does not schedule another session')
 await click(p,'设置与备份')
 const backup=await download(p,'仅备份记录',join(work,'mini-history.zip'))
 console.log('Backup path',backup)
 await ctx.close()
 await setup()
 await click(p,'设置与备份')
 await p.locator('input[aria-label="选择训练备份"]').setInputFiles(join(work,'mini-history.zip'))
 await click(p,'合并并恢复')
 await p.getByText(/已合并/).waitFor({timeout:30000})
 check((await stored(p,'days')).length===2&&(await stored(p,'clips')).length===1&&(await stored(p,'cards')).length===1,'Restored a completed day, an active day, collected card and voice blob into a fresh browser profile')
 await click(p,'素材本')
 await btn(p,/四练记录/).click()
 await p.locator('.record-row').filter({hasText:'已完成'}).first().click()
 await click(p,'口语')
 await p.locator('audio').evaluate(a=>a.play())
 await p.waitForFunction(()=>document.querySelector('audio').currentTime>.15)
 check(true,'Restored local microphone recording plays')
}

try{
 report.chrome=browser.version()
 for(const name of tests){
  if(name!=='daily')throw Error('Unknown sprint test: '+name)
  await daily()
  report.suites.push({name,passed:true})
  await ctx.close()
 }
 if(report.errors.length)throw Error('Unexpected browser errors: '+JSON.stringify(report.errors.slice(0,3)))
 report.passed=true
 console.log(report.checks.length+' sprint checks passed')
}catch(e){
 report.passed=false
 report.failure=String(e?.stack||e)
 if(p&&!p.isClosed())await shot(p,'sprint-failure').catch(()=>undefined)
 throw e
}finally{
 report.finished=new Date().toISOString()
 writeFileSync(process.env.TRAINER_SPRINT_REPORT||join(project,'docs','sprint-results.json'),JSON.stringify(report,null,2))
 await browser.close()
 await clean()
}
