import type {Budget} from '../daily/types.ts'
import type {Kind, Paper, Subject, Cue} from '../bank.ts'
export const subjects={L:'听力', R:'阅读', W:'写作'} as const
export const sections={L:'Listening', R:'Academic Reading', W:'Academic Writing'} as const
export const modes={mock:'模拟考试',practice:'专项练习',intensive:'高压训练',review:'错题复习',dictation:'精听听写',probe:'合成首听测量'}
export type Mode=keyof typeof modes
export const kinds: Record<Kind,string>={tfng:'判断题 · T/F/NG',ynng:'判断题 · Y/N/NG',choice:'单项选择',multiple:'多项选择',headings:'段落标题匹配',information:'段落信息匹配',features:'特征匹配',endings:'句尾匹配',sentence:'句子填空',summary:'摘要填空',note:'笔记填空',table:'表格填空',flow:'流程图填空',diagram:'图示标注',short:'简答题',map:'地图定位',form:'表单填空',matching:'匹配题'}
export type Contrast='light'|'dark'|'yellow'|'paper'
export type DailyPlan={reading:number;listening:number;task1:number;task2:number;review:number;dictation:number}
export const goalNames={listening:'完整听力',reading:'完整阅读',task1:'写作 Task 1',task2:'写作 Task 2',review:'错题复习',dictation:'精听听写'}
export const defaultPlan:DailyPlan={listening:1,reading:1,task1:1,task2:1,review:30,dictation:20}
export type Preferences={id:'prefs';size:number;contrast:Contrast;volume:number;plan:DailyPlan;wake:boolean;preferred?:string;lastBackup?:number;name?:string;dailyMinutes?:Budget;dailyFirst?:boolean;sprintStart?:string;sprintReviews?:Record<string,{at:number;notes:Record<'L'|'R'|'W'|'S',string>}>;restIndex?:number;target?:number}
export const defaults:Preferences={id:'prefs',size:16,contrast:'light',volume:.8,plan:defaultPlan,wake:true,dailyMinutes:75,dailyFirst:true,sprintStart:'2026-12-18',restIndex:7,target:7}
export type AnswerMap=Record<string,string>
export type Annotation={id:string;part:number;key:string;start:number;end:number;text:string;note:string;set:string;attached?:boolean}
export type Mark={id:string;n:number;part:number;kind:Kind;answer:string;expected:string[];prompt:string;page:number;keyPage:number;auto:boolean;reason?:string;manual?:boolean;group?:string;skill?:string;missing?:boolean}
export type Appraisal={scores:string[];comment:string;goal?:string;met?:boolean;revised?:string;changed?:number}
export type SectionSpec={paperId:string;subject:Subject;mode:Mode;ids:string[];minutes:number;full?:boolean;transfer?:boolean;exposed?:boolean;planDate?:string;silent?:boolean;narrated?:boolean;scope?:{part:number;kind?:Kind;limit:number;ratio:number;custom:boolean}}
export type Attempt=SectionSpec & {
  id:string;paperTitle:string;book:string;source:Paper['source'];series?:string;started:number;deadline:number;finished:number;updated:number;revision:number
  active:string;answers:AnswerMap;flags:string[];notes:Annotation[];times:Record<string,number>;split:number;
  positions:Record<string,number>;lastTick:number;periods?:[number,number][];paused?:boolean;marks:Mark[];self:Record<string,Appraisal>;dictation:AnswerMap
  audio?:{at:number;total:number;review:number;ended?:number;begun?:boolean;trackIds:string[]}
  submittedBy?:'timeout'|'user'|'audio'; wordCounts?:Record<string,number>;prompts?:AnswerMap
}
export type ReviewState={id:string;note:string;updated?:number;mastered?:boolean;changed?:number}
export type ReviewItem={id:string;attempt:Attempt;mark:Mark;first:number;latest:number;next:number;incorrect:number;stage:number;history:{at:number;ok:boolean;answer:string;ms:number;attemptId:string;daily?:boolean;progress?:boolean;transfer?:boolean;comparable?:boolean}[];state:ReviewState;mastered:boolean}
export type Track={id:string;paperId:string;part:number;name:string;blob:Blob;type:string;duration:number;start:number;end:number;breaks:number[];review:number;hash:string;verified:boolean;synthetic?:boolean;narrated?:boolean;sourceHash?:string;cues?:Cue[]}
export type TrackInfo=Omit<Track,'blob'> & {bytes:number}
export type Segment={id:string;part:number;begin:number;end:number;from:number;to:number}
export type Rubrics=Record<string,Record<string,string[]>>
export type Page='daily'|'training'|'materials'|'speaking'|'home'|'library'|'setup'|'review'|'history'|'statistics'|'settings'|'exam'|'result'|'essays'|'audio'
export type Route={page:Page;id?:string;subject?:Subject;mode?:Mode;part?:number;kind?:Kind;ids?:string[];full?:boolean;silent?:boolean;book?:string;narrated?:boolean;repeatId?:string;limit?:number;ratio?:number;minutes?:number;unit?:number;planDate?:string;paperId?:string;target?:string}
export type Go=(route:Route)=>void
export type Notifier=(message:string)=>void
export type CatalogPaper=Pick<Paper,'id'|'book'|'test'|'source'|'title'> & {counts:[number,number,number];canMock:boolean;warnings:string[];bytes:number;hash:string;resourceError?:string}
export type FullBank={version:1;title:string;papers:Paper[];rubrics?:Rubrics}
