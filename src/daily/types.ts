import type {Cue,Option} from '../bank.ts'
import type {Route} from '../core/types.ts'
export const steps=['L','R','W','S'] as const
export type Skill=typeof steps[number]
export const skillLabels={L:'听力微练习',R:'阅读微练习',W:'微写作',S:'口语表达'}
export type Budget=30|45|60|75|90
export const schedule:Record<Budget,Record<Skill,number>>={
 30:{L:6,R:8,W:8,S:8},45:{L:10,R:12,W:12,S:11},60:{L:15,R:17,W:15,S:13},75:{L:18,R:20,W:20,S:17},90:{L:22,R:23,W:25,S:20}
}
export type TaskItem={
 kind:'gap'|'choice'|'tfng'|'ynng'|'match';prompt:string;answers:string[];proof:number;why:string
 goals?:string[];options?:Option[];limit?:number;allowNumber?:boolean
}
export type Material={title:string;format:string;intro:string;items:TaskItem[]}
export type ShortListen=Material & {segments:(Cue & {voice:string})[];duration:number}
export type ShortRead=Material & {paragraphs:string[]}
export type Expression={phrase:string;meaning:string;example:string}
export type OutputTopic={
 task:string;focus:string;frame:Expression;model:string;reason:string
 words:Expression[];speak:{warmup:string;prompt:string;clues:string[];phrase:Expression;model:string;follow:string}
}
export type DailyUnit={n:number;topic:string;en:string;listening:ShortListen;reading:ShortRead;output:OutputTopic}
type Stamp={id:string;updated:number}
export type StudyPeriod={started:number;finished:number;times:Record<string,number>;revision:number}
export type DayLog=Stamp & StudyPeriod & {
 ordinal:number;unit:number;budget:Budget;step:Skill;complete:Skill[]
 answers:Record<string,string>;marks:Record<string,boolean>;revised:Record<string,boolean>
 listeningDeferred?:boolean;listeningStage?:string
 listenAt:number;heard:boolean;dictation:string;evidence:string;writing:string;speaking:string
 rehearsed:boolean;applied:string[];checked:string[];intention:string;next?:Route
 firstWrittenAt?:number;firstSpokenAt?:number;firstOralQuote?:string
 followConfirmed?:boolean;followQuote?:string;firstFollow?:string;firstFollowAt?:number
 firstWriting?:string;firstSpeaking?:string;rewrite?:string;lessonDate?:string;reviewed?:string[]
 allocation?:Record<Skill,number>;recalls?:Recall[];targets?:Partial<Record<"W"|"S",Carry>>;stage?:string;listened?:number;stepTime?:Partial<Record<Skill,number>>;spokenSeconds?:number;speechRounds?:number;reviewedAt?:number
 secondTry?:Record<string,string>;studyNote?:string;heardMS?:number;notes?:Record<string,string>
}
export type Card=Stamp & Expression & {
 topic:string;unit:number;added:number;next:number;level:number;own:string
}
export type Talk=Stamp & StudyPeriod & {
 unit:number;part:0|1|2|3;planDate?:string;paperId?:string;topic:string;prompt:string;notes:string;rehearsed:boolean
 followShown?:boolean;followConfirmed?:boolean;firstHeard?:boolean;listenerFeedback?:string
 feedback:string;ratings:string[];seconds:number;phase?:number;question?:number;elapsed?:number;ended?:number;topicId?:string;goal?:string;met?:boolean;answerNote?:string;reviewed?:number;set?:{first:string[];prompt:string;cues:string[];last:string[];wrap?:string};attempted?:number[];exposed?:boolean
}
export type Clip=Stamp & {blob:Blob;type:string;duration:number;bytes:number}
export type ClipInfo=Omit<Clip,'blob'> & {hash:string}
export type MiniHistory={days:DayLog[];cards:Card[];talks:Talk[];clips:ClipInfo[]}
/** A single delayed retrieval and its independent, first-attempt transfer check. */
export type InputSkill='L'|'R'
export type Probe={unit:number;index:number;linked?:boolean;exact:boolean}
export type Recall={
 id:string;skill:InputSkill;kind:string;from:number;reason:string;goal:string;failures:number
 groupIds?:string[];attempt?:string;unit?:number;index?:number;level:number;next?:Probe
 revealed?:boolean;testedReveal?:boolean;response?:string;ok?:boolean;at?:number;skip?:string
 transfer?:string;transferOK?:boolean;tested?:number
}
export type Carry={
 goal:string;from:number;hint?:string;firstHeard?:boolean;listenerFeedback?:string;passed:number;failures:number;met?:boolean;example?:string
}
