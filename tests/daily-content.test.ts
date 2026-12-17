import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import type {DailyUnit} from '../src/daily/types'
import {markMini} from '../src/daily/core'
import {norm} from '../src/core/scoring'

const list:DailyUnit[]=JSON.parse(readFileSync('public/daily/modules.json','utf8'))
const inText=(s:string,key:string)=>new RegExp('(?<![\\p{L}\\p{N}])'+norm(key).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}])','u').test(norm(s))
describe('Release lessons',()=>{
 it('ships one matching MP3, timed transcript, output task and speaking prompt per unit',()=>{
  expect(list.length).toBeGreaterThanOrEqual(18)
  expect(new Set(list.map(x=>x.output.task)).size).toBe(list.length)
  expect(new Set(list.map(x=>x.output.speak.prompt)).size).toBe(list.length)
  for(const [i,row] of list.entries()){
   expect(row.n).toBe(i+1)
   const {listening:l,output:o}=row
   expect(readFileSync('public/daily/'+String(row.n).padStart(2,'0')+'.mp3').length).toBeGreaterThan(50000)
   expect([...o.words,o.frame,o.speak.phrase].every(w=>w.phrase&&w.meaning&&w.example)).toBe(true)
   for(const [j,c] of l.segments.entries()){
    expect(c.start).toBeGreaterThanOrEqual(l.segments[j-1]?.end??0)
    expect(c.end).toBeGreaterThan(c.start)
    expect(c.end).toBeLessThanOrEqual(l.duration)
   }
  }
 })
 it('keeps accepted gap answers out of titles, introductions, prompts and options and anchors each one in its citation',()=>{
  for(const u of list)for(const [mat,text] of [[u.listening,u.listening.segments.map(c=>c.text)],[u.reading,u.reading.paragraphs]] as const){
   const header=[mat.title,mat.intro,...mat.items.flatMap(q=>[q.prompt,...q.options?.map(o=>o.text)??[]])].join(' ')
   expect(mat.items).toHaveLength(6)
   for(const q of mat.items){
    const reason=u.n+' '+q.prompt
    expect(text[q.proof],reason).toBeTruthy()
    expect(q.goals?.length,reason).toBeGreaterThan(0)
    expect(markMini(q,''),reason).toBe(false)
    for(const answer of q.answers)expect(markMini(q,answer),reason).toBe(true)
    if(q.kind==='gap'){
     expect(q.answers.some(a=>inText(header,a)),reason).toBe(false)
     expect(q.answers.some(a=>inText(text[q.proof],a)),reason).toBe(true)
    }
   }
  }
 })
 it('accepts equivalent representations of eleven in the morning without accepting other times',()=>{
  const question=list[8].listening.items[2]
  for(const a of ['eleven',' 11 ','11:00','11.00'])expect(markMini(question,a)).toBe(true)
  for(const a of ['8','8:00','11:30','23:00'])expect(markMini(question,a)).toBe(false)
 })
})
