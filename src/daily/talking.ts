import {uid} from '../core/util.ts'
import type {Talk,Skill} from './types.ts'
import type {SpeakingSet} from '../bank.ts'
export const talkPhases=[
 {n:1,label:'Part 1 · Interview',guide:'逐题作答。先回答问题，再加一条具体事实。',seconds:255},
 {n:2,label:'Part 2 · Preparation',guide:'准备一分钟。记下时间、地点、转折、感受几个关键词。',seconds:60},
 {n:2,label:'Part 2 · Long turn',guide:'围绕题卡连续讲 1 至 2 分钟。',seconds:120},
 {n:2,label:'Part 2 · Follow-up',guide:'用一两句话回答追问。',seconds:25},
 {n:3,label:'Part 3 · Discussion',guide:'讨论一般情况，解释原因并考虑可能的反例。',seconds:270}
]
export const speechAspects=[
 ['流利与连贯','能持续说下去，停顿主要用于组织观点。用具体细节推进内容。','S-flow'],
 ['词汇资源','能够解释想不起的词，搭配自然，避免反复用同一句式。','S-lexis'],
 ['语法范围与准确性','长短句结合，能说清时间、因果与条件，多句没有明显语法问题。','S-grammar'],
 ['发音','重音和意群帮助理解，不熟悉你口音的听者也能较轻松跟上。','S-sound']
]
export const talkSequence=(t:Pick<Talk,'part'>)=>talkPhases.filter(p=>!t.part||p.n===t.part)
export type Stage={label:string;n:number;seconds:number;guide:string;index:number;remaining:number;duration:number;end:boolean;items:string[]}
export function talkPosition(t:Talk,ms:number):Stage{
 const list=talkSequence(t)
 const seconds=ms/1000,duration=list.reduce((v,p)=>v+p.seconds,0)
 let done=0
 for(const [index,p] of list.entries()){
  done+=p.seconds
  if(done>seconds||index===list.length-1){
   const items=t.set?(p.n===1?t.set.first:p.n===3?t.set.last:p===talkPhases[3]?[t.set.wrap||'What is the one detail you would most like someone to remember?']:[t.set.prompt]):[t.prompt]
   return {...p,index,remaining:Math.max(0,done-seconds),duration,end:seconds>=duration,items}
  }
 }
 throw Error('没有可用题目')
}
export function talkTime(t:Talk,now=Date.now()){
 const length=talkSequence(t).reduce((v,p)=>v+p.seconds*1000,0)
 return Math.max(0,Math.min(length,(t.ended||now)-t.started))
}
export function makeTalk(set:NonNullable<Talk['set']>,part:Talk['part'],unit:number,topic:string,paperId?:string,planDate?:string,now=Date.now()):Talk{
 const prompt=part===1?set.first[0]:part===3?set.last[0]:set.prompt
 return {id:uid(),unit,topic,part,paperId,planDate,set,prompt,started:now,updated:now,finished:0,times:{},revision:1,notes:'',rehearsed:false,feedback:'',ratings:['','','',''],seconds:0,question:0,phase:0,attempted:[]}
}
