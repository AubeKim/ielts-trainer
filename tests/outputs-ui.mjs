/** Test the real output components on an intercepted localhost origin. No server, learner data or disk build. */
import {build} from 'esbuild'
import {chromium} from 'playwright'
import {browserOptions} from './engine.mjs'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [unit]=JSON.parse(readFileSync('public/daily/modules.json','utf8'))
const app=await build({stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
import {createRoot} from 'react-dom/client'
import {StudyCtx} from './src/ui/common'
import {newDay} from './src/daily/core'
import {DailyWriting,DailySpeaking} from './src/daily/outputs'
import {useJournal,flushMini,recoverMini} from './src/daily/journal'
import {db} from './src/core/db'
import {dailyEvidence} from './src/daily/agenda'
const unit=${JSON.stringify(unit)}
const initial=()=>({...newDay(1,75),id:'lesson',step:'W',complete:['L','R'],targets:{
 W:{goal:'W-support',passed:0,failures:0,from:0}, S:{goal:'S-extend',passed:0,failures:0,from:0}
}})
function Lesson({day}) {
 const {view,patch}=useJournal(day)
 const Stage=view.step==='W'?DailyWriting:DailySpeaking
 return <StudyCtx.Provider value={{cards:[],notify:message=>console.error(message)}}>
 {view.finished?<output>{dailyEvidence('W',view)&&dailyEvidence('S',view)?'verified':'pending'}</output>:
 <Stage view={view} unit={unit} patch={patch} advance={()=>patch(view.step==='W'?{step:'S',complete:['L','R','W']}:{finished:Date.now(),complete:['L','R','W','S']})}/>}
 </StudyCtx.Provider>
}
window.snapshot=async()=>{await flushMini();return {day:await db.days.get('lesson'),clips:await db.clips.toArray().then(clips=>clips.map(({id,updated,bytes})=>({id,updated,bytes})).sort((a,b)=>a.id.localeCompare(b.id)))}}
async function render(){await recoverMini();const day=await db.days.get('lesson')||initial();createRoot(document.getElementById('root')).render(<Lesson day={day}/>)}
render()
`},write:false,bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}})
const browser=await chromium.launch({...browserOptions(),headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--mute-audio']})
try {
 const errors=[]
 async function fresh(){
 const p=await browser.newPage({viewport:{width:1024,height:600}})

 p.on('pageerror',e=>errors.push(String(e)))
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await p.route('http://localhost/**',r=>r.fulfill(r.request().url().endsWith('.js')?{contentType:'text/javascript',body:app.outputFiles[0].text}:{contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div id="root"></div><script src="/app.js"></script>'}))
 p.setDefaultTimeout(15000)
 await p.goto('http://localhost/')
 return p
 }
 let p=await fresh()
 const btn=name=>p.getByRole('button',{name,exact:typeof name==='string'})
 const click=async name=>btn(name).click()
 const field=name=>p.getByLabel(name,{exact:true})
 const snapshot=()=>p.evaluate(()=>window.snapshot())
 async function record(n){
  await click('开始录音')
  const stop=btn(/停止并保存/)
  await stop.waitFor()
  await p.waitForTimeout(1400)
  await stop.click()
  await p.waitForFunction(count=>document.querySelectorAll('audio').length===count,n)
  const audio=p.locator('audio').last()
  await audio.evaluate(el=>el.play())
  await p.waitForFunction(()=>[...document.querySelectorAll('audio')].at(-1).played.length>0&&[...document.querySelectorAll('audio')].at(-1).played.end(0)>.2)
  await audio.evaluate(a=>a.pause())
 }
 async function locked(before,other){
  const goal=field('本轮改进目标')
  assert(await goal.isDisabled())
  await goal.evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('change',{bubbles:true}))},other)
  const {day}=await snapshot()
  assert.equal(day.targets[before[0]].goal,before)
  return day.targets[before[0]]
 }
 await field('微写作首稿').fill('A council could lend a hall to clubs because hiring a private venue would cost too much for volunteers.')
 await click('锁定首稿，看示例')
 await field('微写作修改').fill('A local council might offer a short lease to a chess club.')
 await click('首答做到了')
 await field('自评依据').fill('hiring a private venue')
 assert.equal((await locked('W-support','W-grammar')).example,'hiring a private venue')
 await click('继续口语')
 await record(1)
 const first=(await snapshot()).clips[0]
 await field('题卡首答原话').fill('This used to be a post office.')
 await p.getByText('我已实际开口回答题卡').click()
 await click('锁定首答，进入追问')
 await field('追问首答原话').fill('Residents know what is missing locally.')
 await record(2)
 assert.equal(await p.locator('.expression-list').count(),0)
 const second=await snapshot()
 assert.deepEqual(second.clips[0],first)
 await p.reload()
 assert.equal(await field('追问首答原话').inputValue(),'Residents know what is missing locally.')
 assert.equal(await p.locator('.expression-list').count(),0)
 await p.getByText('我已独立作答追问').click()
 await click('锁定追问，看示例')
 await p.locator('.expression-list').waitFor()
 await record(3)
 await p.getByText('我已重新表达并回答了追问').click()
 await click('首答做到了')
 await field('自评依据').fill('I explained who should decide.')
 await field('明日提醒').fill('Give a counterexample.')
 assert.equal((await locked('S-extend','S-sound')).met,true)
 await click('完成今日四练')
 await p.locator('output').waitFor()
 assert.equal(await p.locator('output').textContent(),'verified')
 const final=await snapshot()
 assert.deepEqual(final.clips.filter(c=>!c.id.endsWith('-again')),second.clips)
 assert.deepEqual(final.clips.map(c=>c.id),['lesson','lesson-again','lesson-follow'])
 assert.equal(final.day.firstFollow,'Residents know what is missing locally.')
 assert.equal(final.day.firstOralQuote,'This used to be a post office.')
 // A denied microphone must not block an actual spoken answer with written evidence.
 await p.context().close()
 p=await fresh()
 await field('微写作首稿').fill('A community hall could provide free exercise classes for local residents who cannot afford a gym membership.')
 await click('锁定首稿，看示例')
 await field('微写作修改').fill('A teacher could use the hall to offer free evening classes.')
 await click('首答做到了')
 await p.getByText(/待证。请在依据/).waitFor()
 assert(await btn('继续口语').isEnabled())
 await click('继续口语')
 await p.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}})
 await click('开始录音')
 await p.getByText(/麦克风无法使用/).waitFor()
 await field('题卡首答原话').fill('I visited it last week.')
 await p.getByText('我已实际开口回答题卡').click()
 await click('锁定首答，进入追问')
 await field('追问首答原话').fill('Local people know which groups need help.')
 await p.getByText('我已独立作答追问').click()
 await click('锁定追问，看示例')
 await p.getByText('我已重新表达并回答了追问').click()
 await click('首答做到了')
 await field('自评依据').fill('I gave a reason.')
 await field('明日提醒').fill('Add a concrete example.')
 await click('完成今日四练')
 await p.locator('output').waitFor()
 assert.equal(await p.locator('output').textContent(),'pending')
 const denied=await snapshot()
 assert.equal(denied.clips.length,0)
 assert.equal(denied.day.firstFollow,'Local people know which groups need help.')
 assert.equal(denied.day.targets.W.example,undefined)
 assert.deepEqual(errors,[])
 console.log('PASS',browser.version(),'O04/O05/O07 pending evidence, denied microphone, goals locked, examples delayed through reload, 3 separate fake-mic clips recorded and replayed, first answers intact')
} finally {await browser.close()}
