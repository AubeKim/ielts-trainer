/** IELTS Trainer portable bank schema. All text is plain UTF-8. Never render HTML. */
export type Subject='L'|'R'|'W'
export type Kind='tfng'|'ynng'|'choice'|'multiple'|'headings'|'information'|'features'|'endings'|'sentence'|'summary'|'note'|'table'|'flow'|'diagram'|'short'|'map'|'form'|'matching'
export type Option={key:string,text:string}
export type Block = string | {type:'title'|'subtitle'|'bullet'|'text'|'quote'|'footnote',text:string} |
 {type:'table',rows:string[][],headers?:string[]} | {type:'image',src:string,alt:string,width?:number,labels?:{text:string,x:number,y:number,size:number}[]} |
 {type:'flow',steps:string[]}
// Strings in group.blocks can contain {{1}} {{2}} etc. for inline fields or matching destinations.
export interface Question {
 id:string; n:number; answers:string[]; prompt?:string; options?:Option[]
 page:number; keyPage:number; unverified?:string
}
export interface Group {
 kind:Kind; instructions:string; questions:Question[]; options?:Option[]; blocks?:Block[]
 maxWords?:number; allowNumber?:boolean; reusable?:boolean
 // 'multiple': one shared set, prompt + options on group, one Question per point, in any order
 prompt?:string
 // override when a kind such as summary uses a list of options or a caption
 control?:'text'|'radio'|'match'|'select'|'multiple'
}
export type Cue={start:number,end:number,text:string}
export interface Part {
 n:number;title:string;pages:number[]; passage?:Block[]; groups:Group[]; transcript?:string; cues?:Cue[]
}
export interface Task {id:string;n:number;pages:number[];prompt:Block[];unverified?:string}
export type ReviewSkill='locate'|'paraphrase'|'scope'|'logic'|'absence'|'detail'|'gist'|'distractor'|'direction'|'form'|'pairs'
export type Lesson={id:string;quote:string;second?:string;reason:string;trap:string;skill:ReviewSkill;missing?:boolean}
export type WritingGuide={id:string;target:string;plan:string[];evidence:string[];trap:string;model:string;revise:string}
export type Guides={reading?:Lesson[];listening?:Lesson[];writing?:WritingGuide[]}
export type SpeakingSet={id:string;page:number;first:string[];prompt:string;cues:string[];last:string[]}
export interface Paper {
 id:string; book:string;test:number; title:string;source:'cambridge'|'original'|'custom'
 reading:Part[];listening:Part[];writing:Task[];guides?:Guides;speaking?:SpeakingSet
}
export interface Bank {version:1;title:string;papers:Paper[]}
