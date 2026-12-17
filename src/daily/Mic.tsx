import {useEffect,useRef,useState} from 'react'
import {useLiveQuery} from 'dexie-react-hooks'
import {db} from '../core/db'
import {saveFile,clock,errorText,duration} from '../core/util'
import {useStudy,Btn,Modal} from '../ui/common'
import type {Clip} from './types'
export function Playback({clip,onHear}:{clip:Clip;onHear?:()=>void}){
 const ref=useRef<HTMLAudioElement>(null)
 useEffect(()=>{
  if(!ref.current)return
  const p=ref.current,url=URL.createObjectURL(clip.blob)
  p.src=url
  const fix=()=>{if(p.duration===Infinity){p.onseeked=()=>{p.onseeked=null;p.currentTime=0};p.currentTime=Number.MAX_SAFE_INTEGER}}
  p.onloadedmetadata=fix
  return ()=>{p.pause();p.onloadedmetadata=null;p.onseeked=null;p.removeAttribute('src');p.load();URL.revokeObjectURL(url)}
 },[clip.updated])
 return <audio controls ref={ref} aria-label="回听我的录音" onTimeUpdate={e=>{
  const audio=e.currentTarget
  if(onHear&&!audio.muted&&audio.volume>0&&audio.played.length&&audio.played.end(0)-audio.played.start(0)>=.2)onHear()
 }}/>
}
export function Mic({id,label='口语录音',readonly=false,max=900,finish,running,onHear}:{id:string;onHear?:()=>void;label?:string;readonly?:boolean;max?:number;finish?:(sec:number)=>void;running?:(v:boolean)=>void}){
 const {notify}=useStudy()
 const clip=useLiveQuery(()=>db.clips.get(id),[id])
 const [recording,set]=useState(false),[elapsed,change]=useState(0),[busy,wait]=useState(false),[msg,info]=useState(''),[confirm,ask]=useState('')
 const mic=useRef<MediaRecorder|null>(null),alive=useRef(true),timer=useRef(0),started=useRef(0),finishCb=useRef(finish),status=useRef(running)
 finishCb.current=finish;status.current=running
 const capable=globalThis.isSecureContext&&typeof MediaRecorder!=='undefined'&&!!navigator.mediaDevices?.getUserMedia
 const pending=useRef(false),locked=useRef(readonly)
 locked.current=readonly
 function stop(){
  window.clearInterval(timer.current)
  const r=mic.current
  if(r&&r.state!=='inactive'){if(alive.current)wait(true);r.stop()}
  r?.stream.getTracks().forEach(t=>t.stop())
  if(alive.current)set(false)
 }
 useEffect(()=>{
  alive.current=true
  const hide=()=>{if(document.hidden)stop()}
  document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',stop)
  return ()=>{alive.current=false;document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',stop);stop()}
 },[])
 useEffect(()=>{if(readonly)stop()},[readonly])
 async function start(){
  if(!capable||busy||recording||pending.current||locked.current)return
  pending.current=true;status.current?.(true)
  let capturing=false
  ask('');wait(true);info('')
  let stream:MediaStream|undefined
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
   if(!alive.current||document.hidden||locked.current){stream.getTracks().forEach(t=>t.stop());return}
   const mime=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg'].find(t=>MediaRecorder.isTypeSupported(t))
   const r=new MediaRecorder(stream,mime?{mimeType:mime,audioBitsPerSecond:64000}:undefined)
   const chunks:Blob[]=[]
   r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
   r.onerror=()=>{if(alive.current)info('录音中断，请改用计时和文字记录。');stop()}
   r.onstop=async()=>{
    window.clearInterval(timer.current)
    r.stream.getTracks().forEach(t=>t.stop())
    if(alive.current){set(false);wait(true)}
    try{
     const time=Date.now(),seconds=(time-started.current)/1000
     const type=chunks[0]?.type||r.mimeType||'audio/webm'
     const blob=new Blob(chunks,{type})
     if(!chunks.length||blob.size<100||seconds<.2)throw Error('录音太短，请再试一次。')
     await db.clips.put({blob,id,bytes:blob.size,type,duration:seconds,updated:time})
     if(alive.current)finishCb.current?.(seconds)
    }catch(e){if(alive.current)info(errorText(e));else notify(errorText(e))}
    finally{pending.current=false;mic.current=null;if(alive.current){wait(false);status.current?.(false)}}
   }
   mic.current=r;started.current=Date.now();r.start(1000)
   capturing=true;change(0);set(true)
   timer.current=window.setInterval(()=>{
    const ms=Date.now()-started.current
    if(ms>=max*1000){stop();return}
    change(ms)
   },500)
  }catch(e){
   stream?.getTracks().forEach(t=>t.stop())
   if(alive.current)info('麦克风无法使用。可检查当前站点的录音权限，或用无录音计时完成。')
  }finally{
   if(!capturing){pending.current=false;mic.current=null;if(alive.current)status.current?.(false)}
   if(alive.current)wait(false)
  }
 }
 async function remove(){
  ask('')
  try{await db.clips.delete(id)}catch(e){notify(errorText(e))}
 }
 if(readonly&&!clip)return null
 return <div className="mic-widget">
  <h3>{label} {clip&&!recording&&<small> · {duration(clip.duration*1000)}</small>}</h3>
  {!readonly&&<p className="hint">{capable?'可选。点击后才调用麦克风，音频只存本机并随备份导出。切换到后台会停止。':'当前地址不支持录音。可直接使用计时和文字记录，或在本机安全地址打开。'}</p>}
  <div className="actions">
   {!readonly&&capable&&(recording?<Btn styleType="danger" icon="stop" onClick={stop}>停止并保存 {clock(elapsed)}</Btn>:<Btn icon="mic" disabled={busy} onClick={()=>clip?ask('record'):void start()}>{busy?'正在准备…':clip?'重新录音':'开始录音'}</Btn>)}
   {clip&&!recording&&<><Playback clip={clip} onHear={onHear}/><Btn icon="download" onClick={()=>saveFile('IELTS-'+id+'.'+clip.type.split('/')[1].split(';')[0],clip.blob)}>导出录音</Btn>
    <Btn icon="trash" disabled={busy} styleType="quiet" onClick={()=>ask('delete')}>删除录音</Btn></>}
  </div>
  {msg&&<p className="notice" role="status">{msg}</p>}
  {!!confirm&&<Modal title={confirm==='delete'?'删除本机录音':'替换本机录音'} close={()=>ask('')} actions={<><Btn onClick={()=>ask('')}>取消</Btn><Btn styleType="danger" onClick={()=>confirm==='delete'?void remove():void start()}>{confirm==='delete'?'确认删除':'开始重新录音'}</Btn></>}>
   <p>{confirm==='delete'?'这段录音将从本机移除。文字记录会保留。':'新录音保存成功后会覆盖旧录音。'}如需留存，请先导出。</p>
  </Modal>}
 </div>
}
