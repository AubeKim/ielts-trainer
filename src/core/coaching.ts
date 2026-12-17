import type {Attempt,Mark} from './types.ts'
import type {Lesson,Paper,ReviewSkill,Subject} from '../bank.ts'
import {control,effective,parts,qPart,total} from './util.ts'
import {checkAnswer,norm,grade,variants} from './scoring.ts'
export const approaches:Record<ReviewSkill,[string,string]>={
 locate:['题干定位','先圈题干中不易被替换的专名或数字，找到对应句后再看前后各一句。'],
 paraphrase:['同义转述','写出题干和原文中意思相同的一对短语。把选项代回原句，核对主语和动作。'],
 scope:['范围限定','比较 all、only、some、may 等词。把时间、人群、程度逐一对应。'],
 logic:['因果与态度','在证据中标出因果方向和转折点，区分作者自己的观点与引用的观点。'],
 absence:['反驳或未提及','用原文试着写出题干的反命题。能证明相反才选否定，两个方向都没有证据时选未提及。'],
 detail:['数字与细节','听取或读出数字后补上单位，分别给日期、地点、价格和人数做标记。'],
 gist:['段落主旨','先用一句话概括整段，再看标题。只复述一个例子的标题通常过窄。'],
 distractor:['干扰项与改口','列出最初提出的选项和最后确定的选项，标出改变决定的信号词。'],
 direction:['地图与方位','先确定起点和面朝方向，笔尖沿路线移动。每次转弯后重新确认左右。'],
 form:['词形与限制','先预测空格词性，最后检查拼写、单复数、数字和允许词数。'],
 pairs:['对应与配对','为每个选项找一条独立证据，核对是否允许重复，避免一条信息推断两项。']
}
export const causes={blank:'没来得及',lost:'定位困难',scope:'范围读偏',logic:'推理过度',word:'同义词没认出',form:'拼写或格式',trap:'被干扰项带走',sound:'声音没辨出',care:'操作或粗心',other:'其他'}
export type Cause=keyof typeof causes
export type Reflection={
 id:string;attemptId:string;questionId:string;updated:number;blind?:string;blindOK?:boolean;seen?:number
 cause?:Cause;thought?:string;action?:string;resolved?:boolean;followUp?:string
}
export const reflectionId=(a:string,q:string)=>a+'_'+q
export function lessonFor(paper:Paper|undefined,m:Mark,s:Subject){
 const set=s==='L'?paper?.guides?.listening:paper?.guides?.reading
 return set?.find(l=>l.id===m.id)
}
export function questionFor(paper:Paper,s:Subject,id:string){
 const part=parts(paper,s).find(s=>s.n===qPart(id))
 const g=part?.groups.find(g=>g.questions.some(q=>q.id===id))
 const q=g?.questions.find(q=>q.id===id)
 return {part,g,q}
}
export function groupMarks(a:Attempt,m:Mark){
 return m.group?a.marks.filter(t=>t.group===m.group):[m]
}
// Reuse the same reflection from either score slot. Older exports may contain
// separate reflections for each slot, so keep a direct match if present.
export function reflectionFor(a:Attempt,m:Mark,reflections:Reflection[]){
 const find=(id:string)=>reflections.find(r=>r.attemptId===a.id&&r.questionId===id)
 return find(m.id)??(m.group?groupMarks(a,m).map(t=>find(t.id)).find(Boolean):undefined)
}
export function blindReady(m:Mark,value:string){
 if(!m.group)return !!value.trim()
 const chosen=value.split(',').map(norm)
 return chosen.every(Boolean)&&chosen.length===m.expected.length&&new Set(chosen).size===chosen.length
}
export function isBlindCorrect(p:Paper,a:Attempt,m:Mark,v:string){
 const {g,q}=questionFor(p,a.subject,m.id)
 if(!g||!q)return false
 if(control(g)==='multiple'){
  if(!blindReady(m,v))return false
  const chosen=v.split(',')
  const ids=g.questions.map(t=>t.id)
  return chosen.length===ids.length&&grade(p,a.subject,ids,Object.fromEntries(ids.map((id,i)=>[id,chosen[i]]))).every(t=>t.auto)
 }
 return checkAnswer(v,q,g).auto
}
const folded=(x:string)=>norm(x).replace(/[\s.,’'\-]/g,'')
function nearSpelling(v:string,key:string){
 if(v.length<4||key.length<4||Math.abs(v.length-key.length)>1)return false
 const length=Math.max(v.length,key.length)
 let i=0
 while(i<length&&v[i]===key[i])i++
 if(i===length)return false
 if(v.length===key.length)return v.slice(i+1)===key.slice(i+1)||v[i]===key[i+1]&&v[i+1]===key[i]&&v.slice(i+2)===key.slice(i+2)
 return v.length>key.length?v.slice(i+1)===key.slice(i):v.slice(i)===key.slice(i+1)
}
export function inference(a:Attempt,m:Mark,guide?:Lesson){
 const v=norm(m.answer),keys=m.expected.flatMap(variants)
 const index=a.ids.indexOf(m.id)
 const ms=a.times[m.id]??0
 const mean=total(Object.values(a.times))/Math.max(1,a.ids.length)
 const finishBlanks=a.ids.slice(index).every(k=>!a.answers[k]?.trim())
 const evidence:string[]=[]
 let cause:Cause|undefined
 if(effective(m))evidence.push('首答已得分。')
 else if(!v){
  if(finishBlanks&&a.submittedBy==='timeout'&&a.ids.length-index>1){cause='blank';evidence.push('到时交卷，从这里起连续 '+(a.ids.length-index)+' 个得分点未填写。')}
  else evidence.push('首答留空。可以先判断当时是没时间，还是找不到证据。')
 }else if(m.reason==='超出字数限制'){cause='form';evidence.push('你的答案超过题目限制，先按题干删去多余的词。')}
 else if(['tfng','ynng'].includes(m.kind)&&[v,...keys].includes('not given')){
  cause='logic';evidence.push(v==='not given'?'你选了未提及。重读支持或反驳题干所需的那一步。':'你对原文没有明确说明的细节作了肯定或否定判断。')
 }else if(keys.some(k=>k===v+'s'||v===k+'s'||v===k+'es'||k===v+'es')){
  cause='form';evidence.push('你的答案与答案页的词尾不同。结合空前的数量词和后面的谓语再读一遍。')
 }else if(keys.some(k=>nearSpelling(folded(v),folded(k)))){
  cause='form';evidence.push('你的答案与参考词只差一处拼写。请逐字母核对，确认两个词的含义。')
 }else if(guide?.missing)evidence.push('所附文字稿不完整。保留答案页作为依据，先核原声再判断错因。')
 if(!cause&&guide)cause=({locate:'lost',paraphrase:'word',scope:'scope',logic:'logic',absence:'logic',detail:'care',gist:'lost',distractor:'trap',direction:'lost',form:'form',pairs:'lost'} as Record<ReviewSkill,Cause>)[guide.skill]
 if(a.flags.includes(m.id))evidence.push('你在考试中标记了这道题。')
 if(ms>20000&&ms>mean*1.7)evidence.push('停留 '+Math.round(ms/1000)+' 秒，约为本次每题平均的 '+(ms/mean).toFixed(1)+' 倍。停留时长也可能包含阅读原文。')
 return {evidence,cause}
}
function missedDecisions(a:Attempt){
 const keys=new Set<string>()
 return a.marks.filter(m=>{
  if(effective(m))return false
  const id=m.group??m.id
  if(keys.has(id))return false
  keys.add(id)
  return true
 })
}
export function blindSummary(a:Attempt,reflections:Reflection[]){
 const missed=missedDecisions(a)
 const inbound=missed.map(m=>reflectionFor(a,m,reflections)).filter((r):r is Reflection=>!!r)
 return {wrong:missed.length,done:inbound.filter(r=>r.blind!==undefined).length,self:inbound.filter(r=>r.blindOK).length,opened:inbound.filter(r=>r.seen).length,reasoned:inbound.filter(r=>r.cause&&r.action?.trim()).length,uncorrected:inbound.filter(r=>r.blindOK===false).length}
}
export function needReason(a:Attempt,reflections:Reflection[]){
 return missedDecisions(a).filter(m=>{
  const r=reflectionFor(a,m,reflections)
  return !r?.cause||!r.action?.trim()
 })
}
export function evidenceText(value:string){return norm(value).replace(/[“”]/g,'"').replace(/…/g,'...').replace(/\s+/g,' ')}
