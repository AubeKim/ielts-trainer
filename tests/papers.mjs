/**
 * Replay complete local papers against a production build via browser controls.
 * Start node scripts/serve.mjs --port 4217 --local-only first. Run this with
 * node tests/papers.mjs or select papers with node tests/papers.mjs C20-T1.
 * Requires the separate personal zip. Override PAPERS_PORT, PAPERS_PACK,
 * PAPERS_REPORT or PAPERS_CHANNEL when testing a different local installation.
 * The only source of expected answers is the corresponding local ZIP file.
 */
import {browserOptions,disableDailyGate} from './engine.mjs'
import {chromium} from 'playwright'
import {unzipSync} from 'fflate'
import {createHash} from 'node:crypto'
import {readFileSync, writeFileSync, renameSync, mkdirSync, existsSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'

const project=dirname(dirname(fileURLToPath(import.meta.url)))
const port=Number(process.env.PAPERS_PORT??4217)
const origin='http://127.0.0.1:'+port
const privateZip=resolve(process.env.PAPERS_PACK??resolve(project,'../题库/剑桥雅思18-21-个人题库.zip'))
const originalZip=resolve(project,'dist/original.zip')
const args=process.argv.slice(2)
const selected=new Set(args)
const output=process.env.PAPERS_REPORT?resolve(process.env.PAPERS_REPORT):selected.size?null:resolve(project,'docs/paper-results.json')
const viewport={width:1280,height:800}
const sha=b=>createHash('sha256').update(b).digest('hex')
const data=path=>{
 const bytes=readFileSync(path)
 const zip=unzipSync(bytes,{filter:f=>f.name==='bank.json'})
 return {hash:sha(bytes),papers:JSON.parse(new TextDecoder().decode(zip['bank.json'])).papers}
}
const privatePack=data(privateZip), original=data(originalZip)
const papers=[...privatePack.papers,...original.papers].filter(p=>!selected.size||selected.has(p.id))
const check=(condition,detail)=>{if(!condition)throw Error(detail)}
check(papers.length===(selected.size||17),'Unexpected number of papers for this selection')
const normalize=s=>s.normalize('NFKC').replace(/\s+/gu,' ').trim()
const tally=(target,k,n=1)=>{target[k]=(target[k]??0)+n}
const total=o=>Object.values(o).reduce((a,b)=>a+b,0)
const started=Date.now()
const report={
 startedUTC:new Date(started).toISOString(),
 build:readFileSync(resolve(project,'dist/sw.js'),'utf8').match(/BUILD\s*=\s*['"]([^'"]+)/)?.[1],
 zipSHA256:{personal:privatePack.hash,original:original.hash},
 viewport, browser:'', input:'Playwright click, fill and selectOption in a single fresh browser context',
 audio:'Personal papers use text-only practice. Original paper uses synthesised practice audio.',
 totals:{papers:0,correct:0,attempted:0,reviewed:0,writingTasks:0,writingSaved:0,passages:0,transcripts:0,images:0,writingImages:0,writingTables:0,sharedGroupsReversed:0,audioPartsSampled:0},
 controls:{},kinds:{},papers:[],issues:[],consoleErrors:[],pageErrors:[],httpErrors:[],warnings:[],passed:false
}
const brief=m=>String(m).split('\n')[0].replaceAll(project,'[project]').replace(/\/Users\/[^/ ]+/g,'[home]').replace(/data:image\/\S+/g,'[image]').slice(0,240)
function save(){
 if(!output)return
 mkdirSync(dirname(output),{recursive:true})
 writeFileSync(output+'.tmp',JSON.stringify(report,null,2)+'\n')
 renameSync(output+'.tmp',output)
}
let scope='boot'
function problem(message,id=scope){
 const issue={id,message:brief(message)}
 report.issues.push(issue)
 console.error('ISSUE',id,issue.message)
}
const channel=process.env.PAPERS_CHANNEL??process.env.TRAINER_CHROME??(existsSync(chromium.executablePath())?'chromium':undefined)
const browser=await chromium.launch({...browserOptions(channel),headless:true,args:['--mute-audio']})
report.browser=browser.version()
const context=await browser.newContext({viewport,locale:'zh-CN',hasTouch:true,deviceScaleFactor:1})
const page=await context.newPage()
page.setDefaultTimeout(15000)
page.setDefaultNavigationTimeout(90000)
page.on('pageerror',err=>report.pageErrors.push({id:scope,message:brief(err.message)}))
page.on('console',message=>{
 const kind=message.type()
 if(kind==='warning'||kind==='error'){
  const errors=kind==='error'?report.consoleErrors:report.warnings
  const msg=brief(message.text())
  const same=errors.find(v=>v.message===msg)
  if(same)same.count++
  else errors.push({id:scope,message:msg,count:1})
 }
})
page.on('response',res=>{
 if(res.status()>=400)report.httpErrors.push({id:scope,status:res.status(),path:new URL(res.url()).pathname})
})
const button=(name,root=page)=>root.getByRole('button',{name,exact:true})
const step=async name=>button(name).click()
const nav=async()=>{
 await button('题库训练',page.locator('.study-header nav')).click({timeout:90000})
 await page.locator('.library-grid').waitFor()
}
async function prepare(){
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'})
 await step('设置与备份')
 await disableDailyGate(page)
 await nav()
 report.script=await page.locator('script[src]').first().getAttribute('src')
 const imported=page.getByText(/已保存 16 套真题和 1 套原创模拟/)
 if(!await imported.count()){
  await page.locator('input[aria-label="选择题库文件"]').setInputFiles(privateZip)
  await button('确认导入').click({timeout:90000})
  report.import='file picker'
 }else report.import='loopback auto-import'
 await imported.waitFor({timeout:90000})
}
async function start(p,subject){
 scope=p.id+'-'+subject+' setup'
 if(!await page.locator('.library-grid').count())await nav()
 const label=p.book==='ORIG'?'原创模拟':'剑桥雅思 '+p.book.slice(1)
 await page.locator('.book-nav button').filter({hasText:label}).click()
 const card=page.locator('.paper-card').filter({has:page.getByRole('heading',{name:p.title,exact:true})})
 await button(({L:'听力',R:'阅读',W:'写作'})[subject],card.locator('.paper-buttons')).click()
 const setup=page.locator('.launch-card')
 await setup.waitFor()
 check((await setup.textContent()).includes(p.title),'Different paper in setup')
 if(subject==='L'){
  if(p.source==='original')await step('专项练习')
  else await step('无音频自习')
 }
 await step('进入考前说明')
 await button('Start test').click({timeout:90000})
 await page.locator('.exam.subject-'+subject+' .question-pane').waitFor({timeout:90000})
 if(subject==='L'&&p.source!=='original'){
  check(await page.locator('.exam-header').getByText('Text-only practice',{exact:true}).isVisible(),'Missing text-only mode')
 }
}
const tab=n=>page.locator('.part-tab[aria-label^="Part '+n+'."]')
const field=id=>'[data-q="'+id+'"]'
// A headings target can be next to its passage paragraph, with its bank in the opposite pane.
const fieldById=id=>page.locator('.exam-split').locator(field(id))
async function openPart(n,id){
 if(n!==1)await tab(n).click()
 await fieldById(id).waitFor()
}
async function submit(assigned){
 await step('Review your answers')
 const review=page.locator('.review-page')
 await review.waitFor()
 const done=await review.locator('.review-grid .done').count()
 if(done!==assigned)problem('Review shows '+done+' of '+assigned+' attempted')
 await review.locator('button.black').click()
 await step('Submit')
 await page.locator('.studio .study-body').waitFor({timeout:90000})
 return done
}
async function checkMedia(blocks,panel,writing=false){
 const images=blocks.filter(b=>b.type==='image')
 const tables=blocks.filter(b=>b.type==='table')
 const figures=panel.locator('button.figure-button')
 check(await figures.count()===images.length,'Image count mismatch')
 const sizes=[]
 for(const [i,meta] of images.entries()){
  const figure=figures.nth(i),img=figure.locator('img')
  await figure.scrollIntoViewIfNeeded()
  const info=await img.evaluate(async el=>{
   await el.decode()
   const r=el.getBoundingClientRect()
   return {natural:[el.naturalWidth,el.naturalHeight],display:[Math.round(r.width),Math.round(r.height)],alt:el.alt}
  })
  check(info.alt===meta.alt&&info.natural.every(n=>n>0)&&info.display.every(n=>n>0),'Missing or hidden figure')
  const labels=await figure.locator('.figure-art b').allTextContents()
  check(labels.join('')===(meta.labels??[]).map(l=>l.text).join(''),'Missing manual label')
  await figure.click()
  const view=page.locator('dialog.figure-dialog[open]')
  await view.waitFor()
  await button('Zoom in',view).click()
  check((await view.locator('header').textContent()).includes('125%'),'Image zoom did not change')
  await view.locator('img').evaluate(el=>el.decode())
  await button('Close image',view).click()
  await view.waitFor({state:'detached'})
  sizes.push(info.natural.join('x'))
  report.totals.images++
  if(writing)report.totals.writingImages++
 }
 const grids=panel.locator('table.exam-table')
 check(await grids.count()===tables.length,'Table count mismatch')
 for(const [i,t] of tables.entries()){
  const cells=await grids.nth(i).evaluate(el=>Array.from(el.rows,r=>Array.from(r.cells,c=>c.textContent)))
  const expected=t.headers?.length?[t.headers,...t.rows]:t.rows
  check(cells.length===expected.length&&cells.every((r,i)=>r.length===expected[i].length),'Table cells lost')
  if(writing){
   check(cells.every((r,i)=>r.every((v,j)=>normalize(v)===normalize(expected[i][j]))),'Writing table text mismatch')
   report.totals.writingTables++
  }
 }
 return {images:sizes,tables:tables.length}
}
function encoding(g){
 if(g.control)return g.control
 if(g.kind==='multiple')return 'multiple'
 if(['tfng','ynng','choice'].includes(g.kind))return 'radio'
 return g.options?.length?'match':'text'
}
async function answer(g,q,group,key,method){
 const target=fieldById(q.id)
 check(await target.isVisible(),'Question is missing or hidden')
 if(method==='text'){
  check(await target.isEditable(),'Input is disabled')
  await target.fill(key)
  check(await target.inputValue()===key,'Text not retained')
 }else if(method==='select'){
  await target.selectOption(key)
  check(await target.inputValue()===key,'Selection not retained')
 }else if(method==='match'){
  const i=g.options.findIndex(o=>o.key===key)
  check(i>=0,'Option missing in bank')
  const option=group.locator('button.match-option').nth(i)
  check((await option.getAttribute('aria-label')).split(' ')[1]===key,'Rendered option order mismatch')
  await option.click()
  await target.click()
  check((await target.textContent()).split(' · ')[0]===key,'Selected token did not reach target')
 }else {
  const multiple=method==='multiple'
  const choices=q.options??g.options
  const keys=choices?.map(o=>o.key)??(g.kind==='tfng'?['TRUE','FALSE','NOT GIVEN']:['YES','NO','NOT GIVEN'])
  const name=multiple?g.questions[0].id:q.id
  const fields=group.locator('input[type="'+(multiple?'checkbox':'radio')+'"][name="'+name+'"]')
  const i=keys.indexOf(key)
  check(i>=0&&await fields.count()===keys.length,'Choice count or key mismatch')
  const option=fields.nth(i)
  check((await option.getAttribute('aria-label'))===(choices?.[i].text||key),'Rendered choice order mismatch')
  await option.click()
  check(await option.isChecked(),'Choice was not checked')
 }
}
async function checkScript(parts,row){
 const pane=page.locator('.transcript')
 await pane.waitFor({timeout:60000})
 row.transcripts=0
 for(const part of parts){
  scope=row.id+' transcript '+part.n
  await button('Part '+part.n,pane).click()
  const texts=part.cues?.length?await pane.locator('.transcript-body button span').allTextContents():await pane.locator('.transcript-body p').allTextContents()
  const expected=part.cues?.length?part.cues.map(c=>c.text):[part.transcript]
  if(texts.length!==expected.length||!texts.every((t,i)=>normalize(t)===normalize(expected[i])))problem('Script text differs from bank')
  else {row.transcripts++;report.totals.transcripts++}
 }
}
async function objective(p,subject){
 const listening=subject==='L'
 const parts=listening?p.listening:p.reading
 const ordered=parts.flatMap(pt=>pt.groups.flatMap(g=>g.questions))
 const result={id:p.id+'-'+subject,mode:!listening?'mock':p.source==='original'?'audio-practice':'text-only',
  parts:[],controls:{},kinds:{},incorrect:[],inputMismatches:[],attempted:0,correct:0}
 const expected=new Map()
 await start(p,subject)
 for(const part of parts){
  const pid=result.id+'-'+(listening?'S':'P')+part.n
  scope=pid
  const questions=part.groups.flatMap(g=>g.questions)
  await openPart(part.n,questions[0].id)
  const pane=page.locator('.exam-work')
  const groups=pane.locator('section.question-group')
  check(await groups.count()===part.groups.length,'Question group count mismatch')
  if(!listening){
   const passage=pane.locator('.paper-text')
   check(normalize(await passage.locator('h2').first().textContent())===normalize(part.title),'Wrong passage')
   const rendered=normalize(await passage.textContent())
   const paragraphs=part.passage.map(b=>typeof b==='string'?b:b.text).filter(Boolean)
   check(rendered.length>300&&paragraphs.every(s=>rendered.includes(normalize(s))),'Passage text missing')
   report.totals.passages++
  }else if(p.source==='original'){
   await page.waitForFunction(()=>{const a=document.querySelector('.exam audio');return a&&a.readyState>=1&&a.duration>0},null,{timeout:30000})
   await step('Play')
   await page.waitForFunction(()=>{const a=document.querySelector('.exam audio');return a&&!a.paused&&a.currentTime>.25})
   await step('Pause')
   report.totals.audioPartsSampled++
  }
  const blocks=[...(part.passage??[]),...part.groups.flatMap(g=>g.blocks??[])]
  const media=await checkMedia(blocks,pane)
  const piece={part:part.n,questions:questions.length,groups:part.groups.length,...media}
  result.parts.push(piece)
  for(const [index,g] of part.groups.entries()){
   const group=groups.nth(index)
   const method=encoding(g)
   const count=g.questions.length
   check(await group.evaluate((el,k)=>el.classList.contains('kind-'+k),g.kind),'Group type mismatch')
   const ids=g.questions.map(q=>field(q.id))
   check(await pane.locator('.exam-split').locator(ids.join(',')).count()===count,'Rendered question count mismatch')
   check(normalize(await group.locator('.instructions').textContent())===normalize(g.instructions),'Instruction text differs')
   const keys=g.questions.map(q=>q.answers[0])
   if(method==='multiple'){keys.reverse();report.totals.sharedGroupsReversed++}
   for(const [j,q] of g.questions.entries()){
    scope=q.id
    expected.set(q.n,keys[j])
    try{
     await answer(g,q,group,keys[j],method)
     for(const target of [report,result]){
      tally(target.controls,method)
      tally(target.kinds,g.kind)
     }
    }catch(e){problem(e.message)}
   }
  }
  scope=pid
  // One navigation button may represent both points in a shared multiple-answer item.
  const progress=(await tab(part.n).getAttribute('aria-label'))?.match(/(\d+) of (\d+) attempted/)
  check(progress&&Number(progress[2])===questions.length,'Part total in navigation differs from the bank')
  piece.answered=Number(progress[1])
  if(piece.answered!==questions.length)problem('Navigation still marks unanswered questions')
 }
 scope=result.id+' submission'
 result.attempted=await submit(40)
 const rows=page.locator('.answers-panel table.records-table tbody tr')
 await rows.first().waitFor({timeout:60000})
 const marks=await rows.evaluateAll(items=>items.map(r=>({
  n:Number(r.querySelector('th')?.textContent),ok:r.querySelector('.mark-status')?.classList.contains('success'),
  value:r.querySelector('.raw-answer')?.textContent,score:r.querySelector('.mark-status')?.textContent.trim()
 })))
 check(marks.length===40&&marks.every((m,i)=>m.n===i+1),'Expected 40 ordered Results rows')
 result.correct=marks.filter(m=>m.ok&&m.score==='正确').length
 result.score=normalize(await page.locator('.raw-score strong').first().textContent())
 for(const mark of marks){
  const id=ordered[mark.n-1].id
  if(!mark.ok||mark.score!=='正确')result.incorrect.push(id)
  if(mark.value!==expected.get(mark.n))result.inputMismatches.push(id)
 }
 if(result.score.replaceAll(' ','')!=='40/40'||result.correct!==40)problem('Score below 40/40')
 if(result.inputMismatches.length)problem('Input mismatch in '+result.inputMismatches.join(', '))
 report.totals.attempted+=result.attempted
 report.totals.reviewed+=marks.length
 report.totals.correct+=result.correct
 if(listening)await checkScript(parts,result)
 console.log(result.id,result.score,'·',total(result.controls),'controls')
 return result
}
async function writing(p){
 const result={id:p.id+'-W',tasks:[],attempted:0,saved:0}
 const samples=[]
 await start(p,'W')
 for(const t of p.writing){
  scope=t.id
  await openPart(t.n,t.id)
  const panel=page.locator('.task-prompt')
  const prompt=normalize(await panel.textContent())
  const texts=t.prompt.map(b=>typeof b==='string'?b:b.text).filter(Boolean)
  check(texts.length>0&&texts.every(s=>prompt.includes(normalize(s))),'Task prompt text missing')
  const media=await checkMedia(t.prompt,panel,true)
  const sample='This browser checks writing for paper '+p.test+' and task '+t.n+'.\n'+(t.n===1?'The figures are visible.':'The second answer stays separate from the first.')
  samples.push(sample)
  const box=page.getByRole('textbox',{name:'Task '+t.n+' answer',exact:true})
  await box.fill(sample)
  const count=Number(await page.locator('.word-count span').textContent())
  check(count===sample.split(/\s+/).length,'Wrong live word count')
  check(await box.inputValue()===sample,'Editor did not retain the sample')
  result.tasks.push({task:t.n,prompt:true,words:count,...media})
  report.totals.writingTasks++
 }
 for(const i of [1,2]){
  await tab(i).click()
  check(await page.locator('.editor textarea').inputValue()===samples[i-1],'Draft lost when changing tasks')
 }
 scope=result.id+' submission'
 result.attempted=await submit(2)
 const viewer=page.locator('.essay-view')
 await viewer.waitFor({timeout:60000})
 for(const i of [1,2]){
  await button('Task '+i,viewer.locator('.seg')).click()
  check(await viewer.locator('.essay-copy p').first().textContent()===samples[i-1],'Saved writing differs from input')
  result.saved++
  report.totals.writingSaved++
 }
 console.log(result.id,result.saved+'/2 writing tasks')
 return result
}
try{
 await prepare()
 for(const p of papers){
  const r={id:p.id}
  report.papers.push(r)
  r.reading=await objective(p,'R')
  r.listening=await objective(p,'L')
  r.writing=await writing(p)
  report.totals.papers++
 }
 check(report.totals.correct===80*papers.length&&report.totals.reviewed===80*papers.length,'Objective totals mismatch')
 check(total(report.controls)===80*papers.length&&total(report.kinds)===80*papers.length,'Missing input coverage')
 check(report.totals.writingSaved===2*papers.length,'Missing writing coverage')
 check(report.totals.transcripts===4*papers.length&&report.totals.passages===3*papers.length,'Script or passage coverage incomplete')
}catch(e){
 problem(e.message)
 console.error(e.stack?.split('\n').slice(-5).join('\n'))
 if(process.env.PAPERS_SCREENSHOT){
  await page.screenshot({path:resolve(process.env.PAPERS_SCREENSHOT)}).catch(()=>{})
 }
}finally{
 await context.close()
 await browser.close()
 report.durationSeconds=Math.round((Date.now()-started)/100)/10
 report.passed=!report.issues.length&&!report.consoleErrors.length&&!report.pageErrors.length&&!report.httpErrors.length&&report.totals.papers===papers.length
 save()
 if(!report.passed)process.exitCode=1
 console.log(JSON.stringify({passed:report.passed,totals:report.totals,elapsed:report.durationSeconds,
 errors:[...report.issues,...report.consoleErrors,...report.pageErrors,...report.httpErrors].slice(0,5)}))
}
