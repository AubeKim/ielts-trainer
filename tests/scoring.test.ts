import {describe,it,expect} from 'vitest'
import type {Question,Group} from '../src/bank'
import type {Attempt} from '../src/core/types'
import {audit,validateBank} from '../src/core/audit'
import {allIds,control,effective,isMulti,parts} from '../src/core/util'
import {buildReviews,estimate,groupScores,grade,norm,reviewIds,scoreSummary,variants,wordCount,withinLimit,checkAnswer} from '../src/core/scoring'
import {originals,privatePapers,paper,example,t0} from './fixtures'
const books=[...originals,...privatePapers]
const q:Question={id:'item',n:1,page:3,keyPage:70,prompt:'Starts at _____',answers:['10.45','ten forty-five']}
const group:Group={kind:'sentence',instructions:'up to two words',maxWords:2,allowNumber:true,questions:[q]}
const test=(raw:string,key:string[],g=group)=>checkAnswer(raw,{...q,answers:key},g)
describe('English marking rules',()=>{
 it('trims and folds case and repeated spaces but retains spelling and plural',()=>{
  expect(norm("  Jane’S  BLUE   coat\n")).toBe("jane's blue coat")
  expect(test('  BUlBs ',['bulbs']).auto).toBe(true)
  expect(test('bulb',['bulbs']).auto).toBe(false)
  expect(test('bulps',['bulbs']).auto).toBe(false)
  expect(test('cafe',['café']).auto).toBe(false)
  expect(test('not  given',['NOT GIVEN']).auto).toBe(true)
 })
 it('accepts explicit alternatives without fuzzy guessing',()=>{
  expect(test('colour',['color','colour']).auto).toBe(true)
  expect(test('ten',['10','ten']).auto).toBe(true)
  expect(test('ten',['10']).auto).toBe(false)
  expect(test('10:45',['10.45']).auto).toBe(true)
  expect(test('1,200',['1,200']).auto).toBe(true)
  expect(test('1200',['1,200']).auto).toBe(true)
  expect(test('020 7222 3290',['02072223290']).auto).toBe(true)
  expect(test('CF4 5XE',['CF45XE']).auto).toBe(true)
 })
 it('interprets parentheses in explicitly optional answers',()=>{
  expect(variants('(the) student(s)')).toEqual(expect.arrayContaining(['student','students','the student','the students']))
  expect(test('sheets',['sheet(s)']).auto).toBe(true)
 })
 it('enforces word and number allowances',()=>{
  expect(test('the old house',['the old house']).reason).toBe('超出字数限制')
  expect(withinLimit('13th of June',{...group,maxWords:1})).toBe(true)
  expect(withinLimit('eighty-five days',{...group,maxWords:1})).toBe(true)
  expect(withinLimit('3 days 4 nights',group)).toBe(false)
  expect(withinLimit('paper clips',{...group,maxWords:1,allowNumber:false})).toBe(false)
  expect(withinLimit('paper-clips',{...group,maxWords:1,allowNumber:false})).toBe(true)
  expect(test('   ',['one']).reason).toBe('未作答')
 })
 it('counts English writing, punctuation, numeric and hyphenated forms',()=>{
  expect(wordCount("We've re-used 1,200.55 tons.\nNext: 24-hour service…")).toBe(7)
  expect(wordCount(" - / — !   ")).toBe(0)
  expect(wordCount('They’re late.')).toBe(2)
 })
 it('records original input including whitespace, and distinguishes blank vs wrong',()=>{
  const ids=allIds(paper,'R').slice(0,3)
  const raw='  '+paper.reading[0].groups[0].questions[0].answers[0].toLowerCase()+'  '
  const marks=grade(paper,'R',ids,{[ids[0]]:raw,[ids[1]]:'Typo'})
  expect(marks[0].answer).toBe(raw)
  expect(scoreSummary(marks)).toEqual({count:3,wrong:1,blank:1,correct:1,accuracy:1/3})
  marks[1].manual=true
  expect(effective(marks[1])).toBe(true)
  expect(marks[1].auto).toBe(false)
  expect(groupScores(marks,x=>x.kind)[0].correct).toBe(2)
  expect(estimate('R',marks)).toBeNull()
 })
 it('maps average estimates only for 40 marks',()=>{
  const marks=grade(paper,'R',allIds(paper,'R'),{})
  for(const [count,l,r] of [[40,'9.0','9.0'],[32,'7.5','7.0'],[30,'7.0','7.0'],[16,'5.0','5.0'],[0,'< 4.0','< 2.5']] as const){
   const list=marks.map((m,i)=>({...m,manual:i<count}))
   expect(estimate('L',list)).toBe(l);expect(estimate('R',list)).toBe(r)
   expect(estimate('W',list)).toBeNull()
  }
 })
})
describe('All supplied papers',()=>{
 it('has unique stable IDs, valid resource links and exactly 40/40/2 per paper',()=>{
  const rows=validateBank({title:'Training',version:1,papers:books})
  expect(rows.every(p=>p.canMock&&p.counts.join()==='40,40,2')).toBe(true)
  const ids=books.flatMap(p=>[...allIds(p,'R'),...allIds(p,'L'),...allIds(p,'W')])
  expect(new Set(ids).size).toBe(82*books.length)
 })
 it('replays each published answer and every variant through normalization and limits',()=>{
  for(const p of books)for(const s of ['R','L'] as const){
   const keys:Record<string,string>={}
   for(const g of parts(p,s).flatMap(x=>x.groups)){
    for(const item of g.questions){
     keys[item.id]=item.answers[0]
     for(const correct of item.answers){
      expect(checkAnswer('  '+correct.toUpperCase()+' ',item,g).auto,item.id+' '+correct).toBe(true)
     }
    }
   }
   expect(scoreSummary(grade(p,s,allIds(p,s),keys)).correct,p.id+s).toBe(40)
  }
 })
 it('accepts reversed order, refuses repeats, awards partial credit, preserves shared groups',()=>{
  for(const p of books)for(const s of ['R','L'] as const)for(const g of parts(p,s).flatMap(x=>x.groups).filter(isMulti)){
   const ids=g.questions.map(q=>q.id),correct=g.questions.map(q=>q.answers[0]).reverse()
   const score=(a:string[])=>scoreSummary(grade(p,s,ids,Object.fromEntries(ids.map((id,i)=>[id,a[i]]))))
   expect(score(correct).correct).toBe(ids.length)
   expect(score([correct[0],correct[0]]).correct).toBe(1)
   expect(score([correct[0],'WRONG']).correct).toBe(1)
   expect(reviewIds(p,s,[ids[0]])).toEqual(ids)
  }
 })
 it('does not silently allow restricted duplicate matches in a group',()=>{
  for(const p of books)for(const section of [...p.reading,...p.listening])for(const g of section.groups){
   if(control(g)!=='match'||g.reusable)continue
   const values=g.questions.map(q=>q.answers[0])
   expect(new Set(values).size,g.questions[0].id).toBe(values.length)
  }
 })
 it('rejects duplicate IDs, answer/option mismatch and unsafe remote assets',()=>{
  expect(()=>validateBank({version:1,title:'x',papers:[paper,paper]})).toThrow()
  const b=structuredClone(paper)
  b.reading[0].groups[0].questions[0].answers=['NEITHER']
  expect(()=>audit(b)).toThrow(/选项/)
  const c=structuredClone(paper)
  c.writing[0].prompt.push({type:'image',src:'https://example.invalid/track',alt:'remote'})
  expect(()=>audit(c)).toThrow(/图像/)
 })
 it('rejects a guide left behind after removing its writing task',()=>{
  const p=structuredClone(paper)
  expect(p.guides?.writing).toHaveLength(p.writing.length)
  p.writing.pop()
  expect(()=>audit(p)).toThrow(/写作指导异常/)
 })
 it('allows an incomplete bank only for exercises and flags unverified content',()=>{
  const p=structuredClone(paper)
  p.writing.pop()
  p.guides?.writing?.pop()
  p.reading[0].groups[0].questions[0].unverified='check negative'
  const result=audit(p)
  expect(result.canMock).toBe(false);expect(result.warnings).toHaveLength(2)
 })
})
describe('Mistakes and spaced repetitions',()=>{
 const first=example(),id=first.ids[0],mark=grade(paper,'R',[id],{[id]:'raw answer'})[0]
 const attempt=(i:number,ok:boolean):Attempt=>({...first,id:'try'+i,finished:t0+i*86400000,times:{[id]:10500},marks:[{...mark,auto:ok}]})
 it('tracks only mistakes and remembers history in chronological order',()=>{
  expect(buildReviews([attempt(0,true)],[])).toHaveLength(0)
  const r=buildReviews([attempt(2,true),attempt(0,true),attempt(1,false)],[])[0]
  expect(r.first).toBe(t0+86400000);expect(r.history.map(h=>h.ok)).toEqual([true,false,true])
  expect(r.history[1]).toMatchObject({answer:'raw answer',ms:10500})
  expect(r.incorrect).toBe(1)
 })
 it('schedules 1, 3, 7, 14 and 30 days, then mastery and reset on error',()=>{
  const history=[attempt(0,false)]
  let elapsed=0
  for(const days of [1,3,7,14,30]){
   const r=buildReviews(history,[])[0]
   expect(r.mastered).toBe(false);expect(r.next).toBe(new Date(2026,1,1+elapsed+days).getTime())
   elapsed+=days
   history.push(attempt(elapsed,true))
  }
  expect(buildReviews(history,[])[0].mastered).toBe(true)
  const r=buildReviews([...history,attempt(elapsed+1,false)],[])[0]
  expect(r).toMatchObject({stage:0,mastered:false,incorrect:2})
 })
 it('keeps manual notes, honors overrides and recomputes after corrections',()=>{
  const states=[{id,note:'read the verb',mastered:true,changed:t0+1000}]
  expect(buildReviews([attempt(0,false)],states)[0].mastered).toBe(true)
  const r=buildReviews([attempt(0,false),attempt(1,false)],states)[0]
  expect(r.mastered).toBe(false);expect(r.state.note).toBe('read the verb')
  const corrected=attempt(0,false);corrected.marks[0].manual=true
  expect(buildReviews([corrected],states)).toHaveLength(0)
 })
})
