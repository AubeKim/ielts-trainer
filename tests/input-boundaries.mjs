/** Run against local source using an ephemeral Chromium context. All injected
 * state is synthetic. The test simulates missing files with network failures. */
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {chromium} from 'playwright'
import {browserOptions} from './engine.mjs'
import {readFile} from 'node:fs/promises'
const app=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'})
await app.listen()
const browser=await chromium.launch({...browserOptions(),args:['--mute-audio']})
const ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Europe/Paris',viewport:{width:1024,height:600}})
const p=await ctx.newPage()
const exceptions=[]
p.on('pageerror',e=>exceptions.push(String(e)))
p.setDefaultTimeout(30000)
const button=name=>p.getByRole('button',{name,exact:true}).first()
const click=name=>button(name).click()
const sample=()=>p.evaluate(async()=>{
 const {db}=await import('/src/core/db.ts')
 const {flushMini}=await import('/src/daily/journal.tsx')
 await flushMini()
 return db.days.get(history.state.id)
})
async function fixture(patch={}){
 await p.evaluate(async patch=>{
  const {db}=await import('/src/core/db.ts')
  const {newDay}=await import('/src/daily/core.ts')
  const d={...newDay(1,30),...patch}
  await db.days.put(d)
  history.replaceState({page:'daily',id:d.id},'')
  window.dispatchEvent(new PopStateEvent('popstate',{state:history.state}))
 },patch)
 await p.locator('.page-title h1').waitFor()
}
const recall={id:'MINI-L-1-0',skill:'L',kind:'gap',unit:1,index:0,from:Date.now()-86400000,reason:'专项首答失分',goal:'L-form',failures:1,level:0,
 next:{unit:2,index:0,exact:true}}
const audio=p.locator('.daily-source audio')
async function hear(){
 await audio.evaluate(a=>a.play())
 await p.waitForFunction(()=>document.querySelector('.daily-source audio')?.currentTime>1.3)
 await audio.evaluate(a=>a.pause())
}
try{
 await p.goto(app.resolvedUrls.local[0])
 await p.locator('.page-title h1').waitFor()
 let absent='01'
 await p.route('**/daily/*.mp3',route=>route.request().url().endsWith('/'+absent+'.mp3')?route.abort('internetdisconnected'):route.continue())
 await fixture()
 await button('听力待补，先练读写说').waitFor()
 await p.locator('[data-item="L1"] input').fill('retained')
 assert(await button('提交首答').isDisabled())
 await click('重试播放')
 await click('听力待补，先练读写说')
 await p.locator('.mini-article').waitFor()
 const deferred=await sample()
 assert.equal(deferred.answers.L1,'retained')
 assert.equal(deferred.step,'R')
 assert(!deferred.finished && !deferred.complete.length && !deferred.heard)
 await p.reload()
 await p.locator('.mini-article').waitFor()
 console.log('PASS I08 missing main track, retry, defer, restore reading without fake completion')
 await p.locator('[data-item=R1] button').first().click()
 await p.locator('[data-item=R2] button').last().click()
 await p.locator('[data-item=R4] input').fill('wheels')
 assert(await button('提交首答').isDisabled())
 await p.locator('[data-item=R6] button').nth(1).click()
 await click('提交首答')
 await button('跳过盲改，查看证据').waitFor()
 assert.equal(await p.locator('.explain-mini,.focus-para').count(),0)
 await p.locator('[data-item=R1] button').nth(1).click()
 await click('跳过盲改，查看证据')
 await p.getByText(/已跳过盲改/).waitFor()
 const skipped=await sample()
 assert.equal(skipped.answers.R1,'TRUE')
 assert.equal(skipped.secondTry.R1,'FALSE')
 assert.deepEqual(skipped.revised,{})
 assert.equal(await p.getByText(/盲改成功|盲改仍错/).count(),0)
 console.log('PASS I01 unanswered gate, hidden evidence, skipped draft kept unscored')
 await fixture({recalls:[recall]})
 await click('缺少资料，顺延')
 await button('听力待补，先练读写说').waitFor()
 const later=(await sample()).recalls[0]
 assert(later.skip&&!later.at&&later.ok===undefined)
 console.log('PASS I08 absent old audio cannot award an answer')
 absent='02'
 await fixture({recalls:[recall]})
 await p.locator('[data-item=L1] input').fill('ticket hall')
 assert(await button('锁定并核对').isDisabled())
 await hear()
 await click('锁定并核对')
 await click('换新题试一下')
 await button('缺少资料，顺延').waitFor()
 await p.reload()
 await button('缺少资料，顺延').waitFor()
 const pending=(await sample()).recalls[0]
 assert(pending.ok&&pending.at&&pending.transferOK===undefined&&!pending.tested)
 await click('缺少资料，顺延')
 const second=(await sample()).recalls[0]
 assert(second.skip&&second.ok&&second.transferOK===undefined)
 console.log('PASS I04 / I08 real playback, reload between old and new, no score on missing probe')
 absent=''
 await fixture({recalls:[pending]})
 await p.locator('[data-item=L1] button').nth(1).click()
 assert(await button('锁定并核对').isDisabled())
 await hear()
 await click('锁定并核对')
 await click('进入今日新题')
 const checked=(await sample()).recalls[0]
 assert(checked.transferOK&&checked.tested)
 console.log('PASS I08 restored probe still requires its own playback')
 const reportRecall={...recall,skill:'R',kind:'tfng',id:'MINI-R-1-0',goal:'R-absence',response:'FALSE',ok:true,at:Date.now(),next:{unit:3,index:1,exact:true},transfer:'NO',transferOK:false,tested:Date.now()}
 await fixture({...skipped,id:crypto.randomUUID(),finished:Date.now(),step:'L',complete:['R','W','S','L'],recalls:[reportRecall]})
 await p.locator('.recall-evidence summary').click()
 assert(await p.getByText('L1 · 缺少首答记录').isVisible())
 const content=await p.locator('.recall-evidence').innerText()
 const [file]=await Promise.all([p.waitForEvent('download'),click('导出四练')])
 const text=await readFile(await file.path(),'utf8')
 for(const key of ['U01-R1','U03-R2','专项首答失分','新题仍错','段落','参考','下次','本人作答']){
  assert(content.includes(key),key)
  assert(text.includes(key),key)
 }
 assert(text.includes('未交草稿'))
 assert.deepEqual(exceptions,[])
 console.log('PASS I09 history and export include separate IDs, response, evidence, objective and next action')
}finally{
 await browser.close()
 await app.close()
}
