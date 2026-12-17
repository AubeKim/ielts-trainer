/** Isolated component check using the installed browser, without a public server or a dist rebuild. */
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {unzipSync,strFromU8} from 'fflate'
import {build} from 'esbuild'
import {browserOptions} from './engine.mjs'

const source='../题库/剑桥雅思18-21-个人题库.zip'
const original=unzipSync(readFileSync('public/original.zip'))
const orig=JSON.parse(strFromU8(original['bank.json'])).papers[0]
const volume=existsSync(source)?JSON.parse(strFromU8(unzipSync(readFileSync(source),{filter:file=>file.name==='bank.json'})['bank.json'])).papers.find(p=>p.id==='C20-T2'):null
const js=await build({bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client'
import {StudyCtx} from './src/ui/common'
import {Coach} from './src/study/Coach'
import {Result} from './src/study/Records'
import {useLiveQuery} from 'dexie-react-hooks'
import {db} from './src/core/db'
import {grade} from './src/core/scoring'
import {asInfo} from './src/core/media'
import {defaults} from './src/core/types'
const root=createRoot(document.getElementById('evidence'))
window.records=()=>db.reflections.toArray()
function Review({paper}){
 const ids=paper.reading[0].groups[0].questions.slice(0,3).map(q=>q.id)
 const marks=grade(paper,'R',ids,{})
 const a={id:'reviewKeys',paperId:paper.id,paperTitle:'Review',mode:'practice',subject:'R',source:paper.source,ids,answers:{},marks,started:1,finished:2000,flags:[],times:{}}
 const reflections=useLiveQuery(window.records,[],[])
 const ctx={reflections,route:{id:a.id},records:[a],history:[a],active:[],paper,media:[],prefs:defaults,notify:()=>{}}
 return <StudyCtx.Provider value={ctx}><Result/></StudyCtx.Provider>
}
window.review=paper=>root.render(<Review paper={paper}/>)
window.evaluateResult=(paper,mode)=>{
 const subject=mode==='synthetic'||mode==='silent'?'L':'R'
 const qs=(subject==='R'?paper.reading:paper.listening).flatMap(p=>p.groups.flatMap(g=>g.questions))
 const ids=qs.map(q=>q.id),answers=Object.fromEntries(qs.slice(0,mode==='blank'?0:mode==='partial'?2:40).map(q=>[q.id,q.answers[0]]))
 const marks=grade(paper,subject,ids,answers)
 const a={id:mode,paperId:paper.id,paperTitle:'Score '+mode,mode:'mock',subject,source:paper.source,ids,answers,marks,started:1,finished:2000,minutes:60,flags:[],times:{},narrated:mode==='synthetic',silent:mode==='silent',dictation:{}}
 const records=mode==='repeat'?[{...a,id:'prior',started:0},a]:[a]
 const ctx={reflections:[],route:{id:a.id},records,history:records,active:[],paper,media:[],prefs:defaults,notify:()=>{}}
 root.render(<StudyCtx.Provider value={ctx}><Result key={mode}/></StudyCtx.Provider>)
}
window.renderAttempt=async({paper,subject,n,index=0,audio,silent=false})=>{
 const g=(subject==='R'?paper.reading:paper.listening).flatMap(p=>p.groups).find(g=>g.questions.some(q=>q.n===n))
 const qs=g.kind==='multiple'?g.questions:g.questions.filter(q=>q.n===n)
 const ids=qs.map(q=>q.id),answers=qs.length===2?{[ids[0]]:qs[1].answers[0]}:{}
 const marks=grade(paper,subject,ids,answers)
 const a={id:ids[0]+'-attempt',paperId:paper.id,subject,source:paper.source,ids,answers,marks,flags:[],times:{},silent}
 let media=[]
 if(audio){
  const blob=await fetch('/audio').then(r=>r.blob())
  const track={id:paper.id+'-A3',name:'p3.mp3',start:0,end:500,duration:500,part:3,synthetic:true,verified:true,review:120,breaks:[],paperId:paper.id,blob,hash:'test'}
  await db.tracks.put(track)
  media=[asInfo(track)]
 }
 const ctx={reflections:await window.records(),media,prefs:defaults,notify:()=>{}}
 root.render(<StudyCtx.Provider value={ctx}><Coach key={n+'-'+index} a={a} m={marks[index]} paper={paper} close={()=>{}}/></StudyCtx.Provider>)
}
`}})
const browser=await chromium.launch({...browserOptions(),headless:true,args:['--mute-audio']})
try{
 const page=await browser.newPage({viewport:{width:1024,height:600}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(30000)
 await page.route('**/*',route=>{
  const url=route.request().url()
  if(url==='http://localhost/audio')return route.fulfill({contentType:'audio/mpeg',body:Buffer.from(original['audio/ORIG-T1/p3.mp3'])})
  if(url==='http://localhost/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><div class="studio" id="evidence"></div>'})
  return route.abort()
 })
 await page.goto('http://localhost/')
 await page.addScriptTag({content:js.outputFiles[0].text})
 for(const path of ['src/ui/base.css','src/study/study.css','src/daily/daily.css'])await page.addStyleTag({path})
 async function render(paper,subject,n,index=0,audio=false,silent=false){
  await page.evaluate(a=>window.renderAttempt(a),{paper,subject,n,index,audio,silent})
  await page.getByRole('dialog',{name:new RegExp('第 '+n+'(–| )')}).waitFor()
 }
 const btn=name=>page.getByRole('button',{name,exact:true}).first()
 const submit=btn('提交盲改'),reveal=btn('直接看解析')
 const choose=k=>page.locator('.blind-question button b').getByText(k,{exact:true}).click()
 async function checkContext(){
  await btn('回到原文，查看上下文').click()
  const highlighted=page.locator('.quote-proof mark')
  await highlighted.waitFor()
  const quote=await page.locator('.quote-proof blockquote').first().textContent()
  assert.equal(await highlighted.textContent(),quote)
  await page.waitForFunction(()=>{const r=document.querySelector('.quote-proof mark')?.getBoundingClientRect();return r&&r.bottom>0&&r.top<innerHeight})
  await btn('收起原文').click()
 }
 if(volume){
  await render(volume,'R',23,1)
  assert.equal(await page.locator('.quote-proof,.blind-question [aria-pressed=true],.blind-question button:disabled').count(),0)
  await choose('C')
  assert.ok(await submit.isDisabled())
  await choose('A')
  await submit.click()
  await page.getByText(/^首答漏选 · A/).waitFor()
  await page.getByText(/^首答选中 · C/).waitFor()
  assert.match(await page.locator('.compare').innerText(),/1 \/ 2/)
  assert.equal(await page.locator('.evidence section').count(),2)
  await checkContext()
  await page.waitForFunction(async()=> (await window.records()).some(r=>r.blind==='C,A'&&r.blindOK))
  await render(volume,'R',23,0)
  await page.getByText(/^首答漏选 · A/).waitFor()
  assert.equal(await page.locator('.blind-question').count(),0)
  await render(volume,'R',27)
  await reveal.click()
  assert.equal(await page.locator('.quote-proof small').first().innerText(),'正文第 1 段')
  await checkContext()
  await render(volume,'L',21)
  assert.ok(await submit.isDisabled())
  await reveal.click()
  await page.locator('.evidence .notice').filter({hasText:'缺口'}).waitFor()
  assert.match(await page.locator('.quote-proof small').first().innerText(),/仅供定位/)
  console.log('PASS C20-T2 pair and shared reflection, Q27 location and transcript gap')
 }
 await render(orig,'L',21,1,true)
 const group=orig.listening[2].groups.find(g=>g.questions[0].n===21)
 for(const q of [...group.questions].reverse())await choose(q.answers[0])
 assert.ok(await submit.isDisabled())
 assert.equal(await page.locator('.quote-proof').count(),0)
 await btn('重听关键片段').click()
 await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).find(b=>b.textContent.includes('提交盲改')).disabled)
 assert.ok(await page.locator('.evidence-audio audio').evaluate(a=>a.played.length&&a.currentTime>1))
 await submit.click()
 await page.locator('.evidence section').first().waitFor()
 assert.equal(await page.locator('.evidence section').count(),2)
 assert.match(await page.locator('.quote-proof small').first().innerText(),/文字稿第/)
 await checkContext()
 console.log('PASS original audio playback gate, unordered group, evidence context and no page errors')
 await page.evaluate(paper=>window.review(paper),orig)
 const keys=()=>page.locator('.records-table tbody tr td:nth-of-type(3) > div').count()
 await btn('展开全部答案').waitFor()
 assert.equal(await keys(),0)
 await btn('调整第 1 题判分').click()
 await btn('判对').waitFor();await page.keyboard.press('Escape')
 await page.waitForFunction(async()=> (await window.records()).filter(r=>r.attemptId==='reviewKeys').length===1)
 await btn('第 1 题盲改与解析').click()
 await page.getByText('已查看参考答案，未计入盲改。').waitFor()
 await page.keyboard.press('Escape')
 await btn('第 2 题盲改与解析').click()
 await submit.waitFor()
 await page.keyboard.press('Escape')
 await btn('展开全部答案').click()
 await btn('隐藏全部答案').waitFor()
 assert.equal(await keys(),3)
 await btn('隐藏全部答案').click()
 assert.equal(await keys(),0)
 await btn('第 3 题盲改与解析').click()
 await page.getByText('已查看参考答案，未计入盲改。').waitFor()
 assert.ok(await page.evaluate(async()=> (await window.records()).filter(r=>r.attemptId==='reviewKeys').every(r=>r.seen&&r.blind===undefined&&r.blindOK===undefined)))
 console.log('PASS individual and batch disclosure mark only exposed questions and never generate blind credit')
 for(const mode of ['original',...(volume?['first','repeat','blank','partial','synthetic','silent']:[])]){
  await page.evaluate(({source,mode})=>window.evaluateResult(source,mode),{source:mode==='original'?orig:volume,mode})
  await page.locator('.page-title').filter({hasText:'Score '+mode}).waitFor()
  const summary=await page.locator('.raw-score').innerText()
  assert.equal(summary.includes('Estimated'),mode==='first',mode)
  if(mode==='first')assert.match(summary,/9[.]0/)
 }
 assert.deepEqual(errors,[])
 console.log('PASS reference bands restricted to credible unseen standard papers')
}finally{await browser.close()}
