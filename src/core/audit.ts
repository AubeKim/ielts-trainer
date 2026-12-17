import {sha256} from '@noble/hashes/sha2.js'
import {bytesToHex} from '@noble/hashes/utils.js'
import type {Block,Group,Paper,Subject} from '../bank.ts'
import type {CatalogPaper,FullBank} from './types.ts'
import {kinds} from './types.ts'
import {allIds,blocksText,control,distinct,parts,radioOptions} from './util.ts'
import {approaches,evidenceText} from './coaching.ts'
import {norm,withinLimit} from './scoring.ts'
export const digest=(data:Uint8Array|string)=>bytesToHex(sha256(typeof data==='string'?new TextEncoder().encode(data):data))
export const safeId=(id:unknown)=>typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{1,70}$/.test(id)
const text=(x:unknown)=>typeof x==='string'&&x.trim().length>0
const page=(x:unknown)=>Number.isInteger(x)&&Number(x)>0
function assert(condition:unknown,message:string):asserts condition{
 if(!condition)throw Error('题库校验失败 · '+message)
}
export function images(p:Paper){
 const blocks=[...p.writing.flatMap(t=>t.prompt),...[...p.reading,...p.listening].flatMap(part=>[...part.passage??[],...part.groups.flatMap(g=>g.blocks??[])])]
 return blocks.filter((b):b is Extract<Block,{type:'image'}>=>typeof b!=='string'&&b.type==='image')
}
function blocks(a:Block[],id:string){
 assert(Array.isArray(a),id+' 缺少内容块')
 for(const b of a){
  if(typeof b==='string')continue
  if(b.type==='table'){
   assert(b.rows.length&&b.rows.every(r=>Array.isArray(r)&&r.every(s=>typeof s==='string'))&&(!b.headers||b.headers.every(s=>typeof s==='string')),id+' 表格错误')
  }else if(b.type==='image'){
   assert(text(b.alt)&&/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(b.src)&&b.src.length>120,id+' 缺少本地图像')
   if(b.labels)assert(b.labels.every(l=>[l.x,l.y,l.size].every(x=>Number.isFinite(x)&&x>=0&&x<=100)&&text(l.text)),id+' 图中标记无效')
  }else if(b.type==='flow')assert(b.steps?.length&&b.steps.every(text),id+' 流程图格式错误')
  else assert(['text','bullet','footnote','subtitle','title','quote'].includes(b.type)&&typeof b.text==='string',id+' 段落错误')
 }
}
function checkGroup(g:Group,prefix:string,warnings:string[]){
 assert(Object.hasOwn(kinds,g.kind)&&text(g.instructions)&&g.questions?.length,prefix+' 题组信息不全')
 blocks(g.blocks??[],prefix)
 const c=control(g),shared=c==='multiple'
 assert(['text','radio','multiple','match','select'].includes(c),prefix+' 控件无效')
 const embeds=[...blocksText(g.blocks).matchAll(/\{\{(\d+)\}\}/g)].map(m=>Number(m[1]))
 assert(distinct(embeds).length===embeds.length&&embeds.every(n=>g.questions.some(q=>q.n===n)),prefix+' 填空编号未对应')
 if(g.maxWords!==undefined)assert(page(g.maxWords),prefix+' 字数上限无效')
 if(c==='match'||shared){
  assert(g.options?.length&&g.questions.every(q=>!q.options),prefix+' 配对或多选题需要完整的共用选项')
  if(c==='match'&&!g.reusable)assert(distinct(g.questions.map(q=>norm(q.answers[0]))).length===g.questions.length,prefix+' 不可复用的匹配答案有重复')
 }
 if(shared){
  assert(g.questions.length>=2&&text(g.prompt)&&g.options?.length,prefix+' 多选题缺少共享题干、选项或题号')
  assert(distinct(g.questions.map(q=>q.answers[0])).length===g.questions.length,prefix+' 多选答案重复')
 }
 for(const q of g.questions){
  assert(q.id===prefix+'-Q'+String(q.n).padStart(2,'0')&&page(q.n)&&page(q.page)&&page(q.keyPage),q.id+' 编号或页码异常')
  if(q.unverified)warnings.push(q.id+' '+q.unverified)
  assert(q.answers?.length&&q.answers.every(text),q.id+' 缺少参考答案')
  assert(text(q.prompt)||embeds.includes(q.n)||shared,q.id+' 缺少题目或填空')
  if(c!=='text'){
   const opts=q.options??g.options??(['tfng','ynng'].includes(g.kind)?radioOptions(g.kind):[])
   assert(opts.length>=2&&opts.every(o=>text(o.key)&&typeof o.text==='string')&&distinct(opts.map(o=>norm(o.key))).length===opts.length,q.id+' 选项缺失或重复')
   assert(q.answers.every(a=>opts.some(o=>norm(o.key)===norm(a))),q.id+' 答案与选项不匹配')
  }else{
   assert(q.answers.every(a=>withinLimit(a,g)),q.id+' 参考答案超过限制 '+q.answers.join('/'))
  }
 }
}
export function audit(p:Paper):CatalogPaper{
 assert(p&&safeId(p.id)&&text(p.book)&&text(p.title)&&page(p.test)&&['cambridge','original','custom'].includes(p.source),'试卷信息无效')
 const warnings:string[]=[]
 assert([p.reading,p.listening,p.writing].every(Array.isArray),p.id+' 缺少科目数组')
 const counts:[number,number,number]=[allIds(p,'L').length,allIds(p,'R').length,p.writing.length]
 for(const s of ['L','R'] as Subject[]){
  const sections=parts(p,s)
  const nums=sections.flatMap(sec=>sec.groups.flatMap(g=>g.questions.map(q=>q.n)))
  assert(distinct(nums).length===nums.length,p.id+' '+s+' 题号重复')
  if(sections.length!==(s==='L'?4:3)||nums.length!==40||!nums.every((n,i)=>n===i+1))warnings.push(s+' 非完整卷')
  for(const [i,sec] of sections.entries()){
   const key=p.id+'-'+s+'-'+(s==='L'?'S':'P')+sec.n
   assert(sec.n===i+1&&text(sec.title)&&sec.pages?.length&&sec.pages.every(page)&&sec.groups?.length,key+' 分节信息错误')
   if(s==='R')assert(sec.passage?.length&&text(blocksText(sec.passage)),key+' 缺少文章')
   if(s==='L'&&sec.groups.flatMap(g=>g.questions).length!==10)warnings.push(key+' 非 10 题')
   blocks(sec.passage??[],key)
   for(const g of sec.groups)checkGroup(g,key,warnings)
   if(sec.transcript!==undefined)assert(text(sec.transcript),key+' 文字稿无效')
   if(sec.cues)assert(sec.cues.every((c,j)=>text(c.text)&&c.start>=0&&c.end>c.start&&(!j||sec.cues![j-1].end<=c.start+.05)),key+' 时间轴异常')
  }
 }
 if(p.writing.length!==2)warnings.push('W 非完整卷')
 for(const [i,t] of p.writing.entries()){
  assert(t.n===i+1&&t.id===p.id+'-W-TASK'+t.n&&t.pages?.length&&t.pages.every(page)&&t.prompt?.length,t.id+' 写作题不完整')
  blocks(t.prompt,t.id)
  if(t.unverified)warnings.push(t.id+' '+t.unverified)
 }
 assert(counts.some(n=>n>0),p.id+' 空卷')
 if(p.speaking){
  const u=p.speaking
  assert(u.id===p.id+'-S'&&page(u.page)&&text(u.prompt)&&[u.first,u.cues,u.last].every(list=>Array.isArray(list)&&list.length>0&&list.every(text)),p.id+' 口语题缺失')
 }
 if(p.guides){
  for(const subject of ['reading','listening'] as const){
   const list=p.guides[subject]
   if(!list)continue
   const ids=allIds(p,subject==='reading'?'R':'L')
   assert(Array.isArray(list)&&list.length===ids.length,p.id+' 解析数量与题目不一致')
   for(const [i,row] of list.entries()){
    assert(row.id===ids[i]&&text(row.reason)&&text(row.trap)&&Object.hasOwn(approaches,row.skill)&&text(row.quote),ids[i]+' 解析标识或内容不全')
    const part=p[subject].find(pt=>pt.groups.some(g=>g.questions.some(q=>q.id===row.id)))!
    const body=evidenceText(subject==='reading'?blocksText(part.passage):part.transcript??'')
    for(const quotation of [row.quote,row.second])if(quotation)assert(body.includes(evidenceText(quotation)),row.id+' 解析与原文不对应')
   }
  }
  if(p.guides.writing)assert(p.guides.writing.length===p.writing.length&&p.guides.writing.every((g,i)=>g.id===p.writing[i].id&&[g.target,g.model,g.revise,g.trap].every(text)&&g.evidence?.length&&g.evidence.every(text)&&g.plan?.length&&g.plan.every(text)),p.id+' 写作指导异常')
 }
 const json=new TextEncoder().encode(JSON.stringify(p))
 return {id:p.id,book:p.book,title:p.title,test:p.test,source:p.source,counts,canMock:warnings.length===0,warnings,bytes:json.length,hash:digest(json)}
}
export function validateBank(b:FullBank){
 assert(b?.version===1&&Array.isArray(b.papers)&&b.papers.length&&b.papers.length<=400,'版本应为 1，试卷数须为 1–400')
 assert(distinct(b.papers.map(p=>p.id)).length===b.papers.length,'试卷编号重复')
 if(b.rubrics)for(const task of Object.values(b.rubrics))for(const r of Object.values(task))assert(r.length===4&&r.every(text),'写作评分描述格式错误')
 return b.papers.map(audit)
}
export async function decodeImages(papers:Paper[]){
 for(const p of papers)for(const b of images(p)){
  const img=new Image()
  img.src=b.src
  try{await img.decode()}catch{throw Error(p.id+' 图像损坏 · '+b.alt)}
  if(!img.naturalWidth||img.naturalWidth*img.naturalHeight>25000000)throw Error('图像尺寸异常 · '+b.alt)
 }
}

// SHA-256 without materialising a complete audio file on the JS heap.
export async function hashBlob(blob:Blob){
 const hash=sha256.create(),reader=blob.stream().getReader()
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   hash.update(value)
  }
  return bytesToHex(hash.digest())
 }finally{reader.releaseLock()}
}
