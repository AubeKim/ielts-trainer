import type {Block,Kind,Group,Paper,Part,Question,Subject} from '../bank.ts'
import type {Attempt,Mark} from './types.ts'
export const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
export const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n))
export const pad=(n:number)=>String(n).padStart(2,'0')
export function clock(ms:number){
 const s=Math.max(0,Math.ceil(ms/1000))
 return (s>=3600?pad(Math.floor(s/3600))+':':'')+pad(Math.floor(s/60)%60)+':'+pad(s%60)
}
export function audioClock(sec:number){return clock(Math.floor(sec)*1000)}
export function duration(ms:number) {
 const m=Math.floor(ms/60000),s=Math.floor(ms/1000)%60
 return m>=60?Math.floor(m/60)+' 小时 '+m%60+' 分':m?m+' 分 '+(s?s+' 秒':''):s+' 秒'
}
export function dateKey(ms=Date.now()){const d=new Date(ms);return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')}
export function dayStart(ms=Date.now(),offset=0){const d=new Date(ms);d.setDate(d.getDate()+offset);d.setHours(0,0,0,0);return d.getTime()}
export function shortDate(ms:number){const d=new Date(ms);return pad(d.getMonth()+1)+'月'+pad(d.getDate())+'日 '+pad(d.getHours())+':'+pad(d.getMinutes())}
export const fullDate=(ms:number)=>new Date(ms).getFullYear()+'年'+shortDate(ms)
export const pct=(n:number,d:number)=>d?Math.round(n/d*100)+'%':'—'
export const bytes=(x:number)=>x>=1073741824?(x/1073741824).toFixed(1)+' GB':x>=1048576?(x/1048576).toFixed(1)+' MB':Math.round(x/1024)+' KB'
export const total=(xs:number[])=>xs.reduce((s,n)=>s+n,0)
export const effective=(m:Mark)=>m.manual??m.auto
export function escapeMd(s:string){return s.replace(/([*_[\]`#>])/g,'\\$1')}
export function blocksText(blocks:Block[]=[]):string{
 return blocks.map(b=>typeof b==='string'?b:b.type==='table'?[b.headers||[],...b.rows].map(r=>r.join(' | ')).join('\n'):b.type==='flow'?b.steps.join(' → '):b.type==='image'?'['+b.alt+']':b.text).join('\n\n')
}
export const parts=(paper:Paper,subject:Subject)=>subject==='L'?paper.listening:subject==='R'?paper.reading:[]
export const qs=(part:Part)=>part.groups.flatMap(g=>g.questions)
export function allIds(p:Paper,s:Subject){return s==='W'?p.writing.map(t=>t.id):parts(p,s).flatMap(qs).map(q=>q.id)}
export function qPart(id:string){return Number(id.match(/(?:-P|-S|-TASK)(\d+)(?:-Q\d+)?$/)?.[1])||1}
export function qNum(id:string){return Number(id.match(/(?:-Q|-TASK)(\d+)$/)?.[1])||1}
export const isMulti=(g:Group)=>g.control==='multiple'||g.kind==='multiple'
export const isAssigned=(a:Attempt,id:string)=>!!a.answers[id]?.trim()
export const radioOptions=(kind:Kind)=>(kind==='tfng'?['TRUE','FALSE','NOT GIVEN']:['YES','NO','NOT GIVEN']).map(key=>({key,text:key}))
export function control(g:Group):NonNullable<Group['control']>{
 if(g.control)return g.control
 if(isMulti(g))return 'multiple'
 if(['tfng','ynng','choice'].includes(g.kind))return 'radio'
 return g.options?.length?'match':'text'
}
export function getPrompt(g:Group,q:Question){
 if(g.prompt||q.prompt)return g.prompt||q.prompt||''
 const marker='{{'+q.n+'}}',s=blocksText(g.blocks)
 const lines=s.split('\n').filter(t=>t.includes(marker))
 const v=(lines[0]??s).replace(/\{\{(\d+)\}\}/g,(token,n)=>token===marker?token:'('+n+')')
 const i=v.indexOf(marker)
 return (i>100?'…':'')+v.slice(Math.max(0,i-100),i+112).replaceAll(marker,' _____ ').replace(/\{\{(\d+)\}\}/g,'($1)')+(v.length>i+112?'…':'')
}
export function groupRange(g:Group){const ns=g.questions.map(q=>q.n);return ns.length>1?'Questions '+ns[0]+'–'+ns.at(-1):'Question '+ns[0]}
export function saveFile(name:string,data:Blob|string,type='text/plain;charset=utf-8'){
 const url=URL.createObjectURL(typeof data==='string'?new Blob([data],{type}):data)
 const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
export const errorText=(e:unknown)=>e instanceof Error?e.message:String(e)
export function distinct<T>(a:T[]){return [...new Set(a)]}
export const answeredCount=(a:Attempt)=>a.ids.filter(id=>isAssigned(a,id)).length
