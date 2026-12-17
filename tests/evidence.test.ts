import {describe,expect,it} from 'vitest'
import type {Part,Paper,Group} from '../src/bank'
import {example,originals,privatePapers} from './fixtures'
import {parts,isMulti,allIds} from '../src/core/util'
import {grade,scoreSummary} from '../src/core/scoring'
import {evidenceRows,locateQuote,sourceLines} from '../src/core/evidence'
import {blindReady,isBlindCorrect,evidenceText,needReason,blindSummary,reflectionFor,questionFor,type Reflection} from '../src/core/coaching'
import {lineFor} from '../src/study/Coach'

const books=[...originals,...privatePapers]
const volume=privatePapers.find(b=>b.id==='C20-T2')
function pair(p:Paper,s:'L'|'R',g:Group){
 const [first,second]=g.questions
 const ids=[first.id,second.id]
 const answers={[first.id]:second.answers[0]}
 return {...example(s),paperId:p.id,ids,answers,marks:grade(p,s,ids,answers)}
}

describe('Group-aware blind correction',()=>{
 it('retrieves both keys for either mark in each supplied pair, without changing first credit',{timeout:30000},()=>{
  let pairs=0
  for(const p of books)for(const s of ['L','R'] as const)for(const g of parts(p,s).flatMap(t=>t.groups).filter(isMulti)){
   const a=pair(p,s,g),[x,y]=g.questions.map(q=>q.answers[0])
   const before=structuredClone(a)
   for(const m of a.marks){
    const rows=evidenceRows(p,a,m)
    expect(rows.map(r=>r.guide?.id)).toEqual(a.ids)
    expect(rows.map(r=>r.selected)).toEqual([false,true])
    expect(rows.map(r=>r.option)).toEqual([x,y].map(k=>g.options!.find(o=>o.key===k)!.text))
    for(const v of ['',x,y,x+','+x,x+',',y+','+y,x+','+y+',Z']){
     expect(blindReady(m,v)).toBe(false)
     expect(isBlindCorrect(p,a,m,v)).toBe(false)
    }
    expect(isBlindCorrect(p,a,m,x+',Z')).toBe(false)
    expect(isBlindCorrect(p,a,m,x+','+y)).toBe(true)
    expect(isBlindCorrect(p,a,m,y+','+x)).toBe(true)
   }
   expect(a).toEqual(before)
   expect(scoreSummary(a.marks)).toMatchObject({correct:1,blank:1,count:2})
   pairs++
  }
  expect(pairs).toBeGreaterThan(0)
  console.log('Checked groups',pairs)
 })
 it.runIf(volume)('shows both missed and selected items for C20-T2 R23–24 even if the second answer was chosen first',()=>{
  const g=volume!.reading[1].groups.find(t=>t.questions[0].n===23)!
  const a=pair(volume!,'R',g)
  expect(evidenceRows(volume!,a,a.marks[1])).toMatchObject([{answer:'A',selected:false},{answer:'C',selected:true}])
  expect(a.marks.map(m=>m.auto)).toEqual([true,false])
 })
 it('counts two missed score slots as one decision and retains legacy notes',()=>{
  const p=originals[0],g=p.listening.flatMap(t=>t.groups).find(isMulti)!
  const a=pair(p,'L',g)
  a.marks=grade(p,'L',a.ids,{})
  const [m,n]=a.marks
  const r:Reflection={id:'ref',attemptId:a.id,questionId:n.id,seen:7,updated:8,cause:'trap',action:'verify'}
  expect(needReason(a,[])).toHaveLength(1)
  expect(needReason(a,[r])).toHaveLength(0)
  expect(reflectionFor(a,m,[r])).toBe(r)
  const legacy={...r,questionId:m.id,thought:'old'}
  expect(reflectionFor(a,m,[r,legacy])).toBe(legacy)
  expect(blindSummary(a,[r])).toEqual({wrong:1,reasoned:1,opened:1,done:0,self:0,uncorrected:0})
  expect(blindSummary(a,[{...r,blind:'B,D',blindOK:false}])).toMatchObject({done:1,uncorrected:1})
  expect(scoreSummary(a.marks).blank).toBe(2)
 })
})

describe('In-context source locations',()=>{
 it('round-trips every excerpt, including optional second evidence and cue references',{timeout:30000},()=>{
  let quotes=0,questions=0,cues=0,missing=0
  const sources=new Map<Part,ReturnType<typeof sourceLines>>()
  for(const p of books)for(const s of ['L','R'] as const)for(const id of allIds(p,s)){
   const {part}=questionFor(p,s,id)
   const guide=(s==='R'?p.guides!.reading!:p.guides!.listening!).find(g=>g.id===id)!
   if(!sources.has(part!))sources.set(part!,sourceLines(part!,s))
   const lines=sources.get(part!)!
   for(const q of [guide.quote,guide.second]){
    if(!q)continue
    const location=locateQuote(lines,q)
    expect(location,id).toBeDefined()
    const {index,start,end}=location!
    expect(evidenceText(lines[index].text.slice(start,end)),id).toBe(evidenceText(q))
    if(part?.cues&&!guide.missing){
     expect(lineFor(part.cues,q),id).toBeGreaterThanOrEqual(0)
     cues++
    }
    quotes++
   }
   if(guide.missing)missing++
   questions++
  }
  expect(questions).toBe(books.length*80)
  expect(missing).toBe(volume?3:0)
  console.log('Checked sources',{quotes,questions,cues,missing})
 })
 it('does not turn first-person I or articles into section numbers, and continues an actual section',()=>{
  const base:Part={title:'test',n:1,pages:[],groups:[],passage:[{type:'subtitle',text:'Overview'},'A few lines','I had a look','A second example']}
  expect(sourceLines(base,'R').slice(1).map(l=>l.label)).toEqual(['正文第 1 段','正文第 2 段','正文第 3 段'])
  expect(sourceLines({...base,passage:['A Start','continued','B End','I spoke']},'R').map(l=>l.label)).toEqual(['正文第 1 段 · 分区 A','正文第 2 段 · 分区 A','正文第 3 段 · 分区 B','正文第 4 段 · 分区 B'])
 })
 it.runIf(volume)('C20-T2 Q27 has no letter and part 2 continues F',()=>{
  const paragraphs=sourceLines(volume!.reading[2],'R')
  const guide=volume!.guides!.reading![26]
  expect(paragraphs[locateQuote(paragraphs,guide.quote)!.index].label).toBe('正文第 1 段')
  expect(paragraphs.every(t=>!t.label.includes('分区'))).toBe(true)
  expect(sourceLines(volume!.reading[1],'R').at(-1)?.label).toBe('正文第 7 段 · 分区 F')
 })
 it('highlights original characters with folded whitespace, quote style, ellipses and case',()=>{
  const text='Before  “It’s    true…”  after'
  const at=locateQuote([{text}],'"it\'s true..."')!
  expect(text.slice(at.start,at.end)).toBe('“It’s    true…”')
  expect(locateQuote([{text}],'missing')).toBeUndefined()
 })
})
