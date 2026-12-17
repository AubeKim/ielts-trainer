import {digest,hashBlob} from './audit.ts'
import type {Track,TrackInfo,Segment} from './types.ts'
import {distinct,qPart} from './util.ts'

export const trackId=(paper:string,part:number,narration=false)=>paper+(narration?'-N':'-A')+part
export const audioTypes:Record<string,string>={mp3:'audio/mpeg',m4a:'audio/mp4',mp4:'audio/mp4',wav:'audio/wav',aac:'audio/aac',ogg:'audio/ogg',opus:'audio/ogg',webm:'audio/webm',flac:'audio/flac'}
export function asInfo(t:Track):TrackInfo{const {blob,...info}=t;return {...info,bytes:blob.size}}
export function guessTrack(name:string,current:string){
 const src=name.normalize('NFKC').toLowerCase().replace(/\.[a-z0-9]+$/,'')
 const book=src.match(/(?:cambridge|ielts|book|剑桥|剑|c)?[\s_-]*(1[89]|2[01])(?!\d)/)?.[1]
 const test=src.match(/(?:^|[^a-z])(?:test|t|套题)[ ._-]*0?([1-4])(?:[^0-9]|$)/)?.[1]??src.match(/第?\s*0?([1-4])\s*套/)?.[1]
 const part=src.match(/(?:^|[^a-z])(?:part|section|pt|p|s)[ ._-]*0?([1-4])(?:[^0-9]|$)/)?.[1]??src.match(/第?\s*0?([1-4])\s*(?:段|部分)/)?.[1]??src.match(/^[0]?([1-4])$/)?.[1]
 const paperId=book&&test?'C'+book+'-T'+test:test&&current.startsWith('C')?current.replace(/-T\d+$/,'-T'+test):current
 return {part:part?Number(part):0,paperId,confident:!!(book&&test&&part)}
}
export async function inspectAudio(blob:Blob,name:string):Promise<number>{
 if(!(blob instanceof Blob)||blob.size<128)throw Error(name+' 文件为空或过小')
 const url=URL.createObjectURL(blob)
 const el=new Audio()
 try{
  return await new Promise<number>((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error(name+' 解码超时，请尝试转为 MP3')),25000)
   el.oncanplay=()=>{
    if(!Number.isFinite(el.duration)||el.duration<=0)return
    clearTimeout(timer);resolve(el.duration)
   }
   el.onerror=()=>{clearTimeout(timer);reject(Error(name+' 无法解码，请检查文件或转换格式'))}
   el.preload='auto';el.src=url;el.load()
  })
 }finally{el.oncanplay=null;el.onerror=null;el.removeAttribute('src');el.load();URL.revokeObjectURL(url)}
}
export async function makeTrack(blob:Blob,name:string,paperId:string,part:number,synthetic=false):Promise<Track>{
 const ext=name.split('.').at(-1)?.toLowerCase()??''
 const type=audioTypes[ext]??(blob.type.startsWith('audio/')?blob.type:'')
 if(!type)throw Error(name+' 无法识别音频格式')
 if(blob.type!==type)blob=blob.slice(0,blob.size,type)
 const duration=await inspectAudio(blob,name),hash=await hashBlob(blob)
 return {id:trackId(paperId,part),name,paperId,part,duration,type:blob.type,hash,start:0,end:duration,breaks:[],review:120,verified:synthetic,synthetic,blob}
}
export function checkTrack(t:Track|TrackInfo){
 if(typeof t.name!=='string'||!t.name.trim()||typeof t.verified!=='boolean'||![t.start,t.end,t.duration].every(Number.isFinite)||!Number.isInteger(t.part)||t.part<0||t.part>4||t.id!==trackId(t.paperId,t.part,t.narrated)||!Number.isFinite(t.duration)||!(t.start>=0&&t.end>t.start&&t.end<=t.duration+.05)||!Number.isFinite(t.review)||t.review<0||t.review>120)throw Error((t.name||'录音')+' 起止时间、分段或检查时长无效')
 if(t.narrated!==undefined&&typeof t.narrated!=='boolean')throw Error('录音类型异常')
 if(t.narrated){
  if(t.verified||!t.synthetic||!t.part||t.review||t.start||!t.sourceHash||!Array.isArray(t.cues)||!t.cues.length)throw Error('精听朗读不能用作正式模拟录音')
  if(!t.cues.every((c,i)=>typeof c.text==='string'&&c.text.trim()&&[c.start,c.end].every(Number.isFinite)&&c.start>=0&&c.end>c.start&&c.end<=t.duration+.1&&(!i||t.cues![i-1].end<=c.start)))throw Error('朗读时间轴异常')
 }else if(t.synthetic&&t.paperId!=='ORIG-T1')throw Error('独立朗读须导入精听专用位置')
 if(!Array.isArray(t.breaks)||t.breaks.length&&!(t.part===0&&t.breaks.length===3&&t.breaks.every((v,i)=>Number.isFinite(v)&&v>(t.breaks[i-1]??t.start)&&v<t.end)))throw Error('整卷音频需要按递增次序设置 3 个分段时间，或全部留空')
}
export function checkNarration(t:Track|TrackInfo,text?:string){
 if(!t.narrated)return
 checkTrack(t)
 const clean=(v:string)=>v.trim().replace(/\s+/g,' ')
 if(!text||t.sourceHash!==digest(text)||clean(t.cues!.map(c=>c.text).join(' '))!==clean(text))throw Error(t.id+' 朗读与文字稿不符，请检查个人题库版本')
}
export function parseSeconds(input:string){
 if(!input.trim())return NaN
 const parts=input.trim().split(':')
 if(parts.length>3||parts.some((s,i)=>!/^\d+(?:\.\d+)?$/.test(s)||i>0&&Number(s)>=60))return NaN
 return parts.reduce((s,n)=>s*60+Number(n),0)
}
export function timeline(tracks:(TrackInfo|Track)[],ids:string[],strict=false,narrated=false){
 const need=distinct(ids.map(qPart)).sort((a,b)=>a-b)
 // Supplementary read-alongs are isolated from the official recording slots.
 const allowed=tracks.filter(t=>!!t.narrated===narrated&&(!strict||!t.narrated&&t.verified))
 const split=need.every(n=>allowed.some(t=>t.part===n))
 const full=allowed.find(t=>!t.part)
 const segments:Segment[]=[]
 let offset=0,review=120
 function add(t:TrackInfo|Track,part:number,begin:number,end:number){
  checkTrack(t)
  segments.push({id:t.id,part,begin,end,from:offset,to:offset+end-begin});offset+=end-begin
  review=t.review
 }
 if(split)for(const n of need){
  const t=allowed.find(t=>t.part===n)!
  add(t,n,t.start,t.end)
 }else if(full?.breaks.length===3){
  const points=[full.start,...full.breaks,full.end]
  for(const n of need)add(full,n,points[n-1],points[n])
 }else if(full&&need.length===4)add(full,0,full.start,full.end)
 return {segments,duration:offset,review,missing:!segments.length,manual:segments[0]?.part===0}
}
export function locate(segments:Segment[],at:number){
 const segment=segments.find(s=>at<s.to)??segments.at(-1)!
 return {segment,position:Math.max(segment.begin,Math.min(segment.end,segment.begin+at-segment.from))}
}
export function checkDuplicates(tracks:(Track|TrackInfo)[]){
 const seen=new Map<string,string>()
 for(const t of tracks){
  const existing=seen.get(t.hash)
  if(existing&&existing!==t.id)throw Error('重复音频 · '+t.name+' 与 '+existing+' 内容相同。请重新匹配。')
  seen.set(t.hash,t.id)
 }
}
export function playTest(volume:number){
 const ctx=new AudioContext()
 const gain=ctx.createGain();gain.connect(ctx.destination)
 const now=ctx.currentTime
 for(let i=0;i<3;i++){
  const osc=ctx.createOscillator(),pan=ctx.createStereoPanner()
  osc.frequency.value=[440,554.37,659.26][i];pan.pan.value=[-1,1,0][i]
  const at=now+i*.54
  osc.connect(pan);pan.connect(gain);osc.start(at);osc.stop(at+.5)
  gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(volume*.14,at+.035);gain.gain.exponentialRampToValueAtTime(.0001,at+.47)
 }
 setTimeout(()=>void ctx.close(),1900);return ctx.resume()
}
