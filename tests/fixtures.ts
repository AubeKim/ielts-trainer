import {existsSync,readFileSync} from 'node:fs'
import {unzipSync,strFromU8} from 'fflate'
import type {Subject,Paper} from '../src/bank.ts'
import type {Attempt,FullBank,Mode,Track} from '../src/core/types.ts'
import {allIds} from '../src/core/util.ts'
import {createSession} from '../src/core/session.ts'
import {timeline,trackId} from '../src/core/media.ts'

const papers=(file:string):Paper[]=>{
 const files=unzipSync(readFileSync(file),{filter:f=>f.name==='bank.json'})
 return (JSON.parse(strFromU8(files['bank.json'])) as FullBank).papers
}
const personal='../题库/剑桥雅思18-21-个人题库.zip'
export const originals=papers('public/original.zip')
export const privatePapers=existsSync(personal)?papers(personal):[]
export const paper=originals[0]
export const id=paper.id
export const t0=new Date(2026,1,1,12).getTime()
export const mockTracks:Track[]=[1,2,3,4].map(n=>({
 id:trackId(id,n),paperId:id,part:n,name:'test-'+n+'.wav',start:3,duration:72,end:63,breaks:[],review:120,verified:true,
 hash:'test-'+n,blob:new Blob([String(n)],{type:'audio/wav'}),type:'audio/wav'
}))
export function example(s:Subject='R',mode:Mode='mock',now=t0):Attempt{
 const ids=allIds(paper,s)
 return createSession(paper,{paperId:id,subject:s,mode,minutes:mode==='mock'?60:0,ids},timeline(mockTracks,ids).segments,120,now)
}
