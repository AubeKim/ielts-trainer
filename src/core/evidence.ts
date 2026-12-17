import type {Part,Paper,Block,Subject} from '../bank.ts'
import type {Attempt,Mark} from './types.ts'
import {blocksText} from './util.ts'
import {evidenceText,groupMarks,questionFor} from './coaching.ts'
import {norm} from './scoring.ts'

export function evidenceRows(paper:Paper,a:Attempt,m:Mark){
 const {g,q}=questionFor(paper,a.subject,m.id)
 const keys=m.group?g?.questions:q?[q]:[]
 const guides=a.subject==='L'?paper.guides?.listening:paper.guides?.reading
 const initial=groupMarks(a,m)
 return (keys??[]).map(item=>({
  id:item.id,
  answer:item.answers.join(' / '),
  option:m.group?g?.options?.find(o=>item.answers.includes(o.key))?.text:undefined,
  selected:initial.some(t=>item.answers.some(v=>norm(v)===norm(t.answer))),
  guide:guides?.find(t=>t.id===item.id)
 }))
}

const body=(b:Block)=>typeof b==='string'||b.type==='text'

// A and I also occur as words. A labelled passage starts its body with A,
// continues to B, and advances only on the next consecutive section marker.
export function sourceLines(part:Part,s:Subject){
 if(s==='L')return (part.transcript??'').split(/\r?\n/).filter(t=>t.trim()).map((text,i)=>({text,label:'文字稿第 '+(i+1)+' 行'}))
 const blocks=part.passage??[]
 const paras=blocks.filter(body).map(t=>blocksText([t]))
 const labelled=/^A\s/.test(paras[0]??'')&&paras.some(t=>/^B\s/.test(t))
 let count=0,section=''
 return blocks.map(b=>{
  const text=blocksText([b])
  if(!body(b))return {text,label:typeof b!=='string'&&b.type==='footnote'?'脚注':'正文附注'}
  count++
  const letter=text.match(/^([A-Z])\s/)?.[1]
  if(labelled&&letter===String.fromCharCode(section?section.charCodeAt(0)+1:65))section=letter
  return {text,label:'正文第 '+count+' 段'+(section?' · 分区 '+section:'')}
 })
}

// Find the original range even if punctuation, whitespace or casing differ.
// Preserve original display text and UTF-16 offsets when folds expand.
export function locateQuote(lines:{text:string}[],quote:string){
 const key=evidenceText(quote)
 if(!key)return
 for(let index=0;index<lines.length;index++){
  const start=lines[index].text.indexOf(quote)
  if(start>=0)return {index,start,end:start+quote.length}
 }
 for(let index=0;index<lines.length;index++){
  const {text}=lines[index]
  if(!evidenceText(text).includes(key))continue
  let search=''
  const offsets:number[]=[]
  for(const token of text.matchAll(/\s+|\S/gu)){
   const part=token[0].trim()?evidenceText(token[0]):' '
   search+=part
   for(let j=0;j<part.length;j++)offsets.push(token.index!)
  }
  const pos=search.indexOf(key)
  if(pos>=0)return {index,start:offsets[pos],end:offsets[pos+key.length]??text.length}
 }
}
