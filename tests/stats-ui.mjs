/** One-shot view test. All synthetic records are confined to an ephemeral context. */
import {chromium} from 'playwright'
import {browserOptions} from './engine.mjs'
import {createServer} from 'vite'
import assert from 'node:assert/strict'
const server=await createServer({server:{host:'127.0.0.1',port:0,watch:null,hmr:false},logLevel:'error'})
const issues=[]
let browser
try {
 await server.listen()
 const url=server.resolvedUrls.local[0]
 assert.equal(new URL(url).hostname,'127.0.0.1')
 browser=await chromium.launch({...browserOptions(),headless:true})
 const ctx=await browser.newContext({locale:'zh-CN',timezoneId:'Europe/Paris',viewport:{width:1024,height:600}})
 const p=await ctx.newPage()
 p.setDefaultTimeout(22000)
 p.on('pageerror',e=>{issues.push(e.message);console.error(e.message)})
 await p.clock.setFixedTime(new Date('2027-01-18T10:00:00+01:00'))
 await p.goto(url)
 await p.getByRole('button',{name:'查看总结',exact:true}).click()
 await p.locator('.calendar-grid button').first().waitFor()
 const text=await p.locator('main').innerText()
 assert(text.includes('2026-12-18 至 2027-01-17')&&text.includes('配套录音整卷待测')&&text.includes('待留首答依据'))
 assert.equal(await p.locator('.calendar-grid button').count(),31)
 console.log('Initial empty state OK')
 await p.evaluate(async()=>{
  const {db,updatePrefs}=await import('/src/core/db.ts')
  const {newDay}=await import('/src/daily/core.ts')
  const start=new Date('2026-12-18T09:30:00+01:00').getTime()
  const t=newDay(1,75,start)
  await db.days.put({...t,updated:start+60000,finished:start+60000,times:{'2026-12-18':60000},step:'S',complete:['L','R','W','S'],marks:{L1:false,R1:true},revised:{L1:true},firstWriting:'It was a lovely journey.',targets:{W:{from:0,met:true,goal:'W-support',passed:0,failures:0,example:'a lovely journey'}}})
  await db.talks.put({id:'s-test',updated:start,unit:1,part:2,started:start,finished:start+180000,revision:1,topic:'Example',prompt:'An item',notes:'',topicId:'a',seconds:180,ratings:[],feedback:'',rehearsed:true,goal:'S-flow',met:true,answerNote:'We arrived before sunset',times:{'2026-12-18':180000}})
  await updatePrefs({sprintReviews:{'2027-01-17':{at:start,notes:{L:'听力原声待测',R:'捕捉限定词',W:'跨段对比',S:'引用一句'}}}})
 })
 await p.getByText('四科复盘记录',{exact:true}).waitFor()
 await p.getByText('2027-01-17 · 查看四科笔记',{exact:true}).click()
 assert((await p.locator('main').innerText()).includes('听力原声待测'))
 assert((await p.locator('main').innerText()).includes('We arrived before sunset'))
 assert.equal(await p.locator('.kpi-row strong').first().innerText(),'4')
 assert.equal(await p.locator('.kpi-row strong').nth(1).innerText(),'50%')
 const sizes=[[1024,600],[1024,768],[1180,820],[1280,800],[1366,768],[1440,900],[1920,1080],[390,840]]
 for(const [width,height] of sizes){
  await p.setViewportSize({width,height})
  const delta=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
  console.log('Viewport',width,height,'overflow',delta)
  assert.equal(delta,0)
 }
 for(const [label,n] of [['7 天',7],['30 天',30],['90 天',90],['全部',32],['本轮 31 天',31]]){
  await p.getByRole('button',{name:label,exact:true}).click()
  assert.equal(await p.locator('.calendar-grid button').count(),n)
 }
 await p.reload()
 await p.getByText('四科复盘记录',{exact:true}).waitFor()
 assert.equal(await p.locator('.kpi-row strong').first().innerText(),'4')
 assert.deepEqual(issues,[])
 console.log('M08 summary, test-only data, ranges, persistence OK')
} finally {await browser?.close(); await server.close()}
