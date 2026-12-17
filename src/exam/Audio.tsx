import {useCallback,useEffect,useRef,useState} from 'react'
import type {Cue,Paper} from '../bank'
import type {Attempt,Segment,Track} from '../core/types'
import {audioClock,clamp,qPart} from '../core/util'
import {locate,timeline} from '../core/media'
import {audioCheckpoint,beginPlayback,checkingTime,expectedPosition} from '../core/session'
import {Tool,useApp} from '../ui/common'
import {Icon} from '../ui/Icon'
type Props={attempt:Attempt;playingChange:(v:boolean)=>void;gatedChange:(v:boolean)=>void;paper:Paper;tracks:Track[];update:(p:Partial<Attempt>)=>void;jumpPart:(part:number)=>void;finish:()=>void}
export function Volume(){
 const {prefs,settings}=useApp()
 return <label className="volume"><Icon name="sound" size={18}/><input aria-label="Volume" type="range" min="0" max="1" step=".01" value={prefs.volume} onChange={e=>settings({volume:+e.target.value})}/></label>
}
function newPlayer(){
 const player=new Audio()
 player.preload='auto'
 player.disableRemotePlayback=true
 player.setAttribute('controlslist','nodownload nofullscreen noremoteplayback')
 return player
}
function release(player:HTMLAudioElement){
 const url=player.getAttribute('src')
 player.pause()
 player.removeAttribute('src')
 player.load()
 if(url)URL.revokeObjectURL(url)
}
export function Player({attempt:a,tracks,paper,update,jumpPart,finish,playingChange,gatedChange}:Props){
 const {prefs}=useApp()
 const audio=a.audio!,strict=a.mode==='mock'||a.mode==='probe',dict=a.mode==='dictation'
 const {segments,duration}=timeline(tracks,a.ids,a.mode==='mock',a.narrated)
 const host=useRef<HTMLSpanElement>(null),prepared=useRef<{id:string;player:HTMLAudioElement}|null>(null)
 const output=useRef<AudioContext|null>(null),source=useRef<MediaElementAudioSourceNode|null>(null)
 const generation=useRef(0)
 const el=useRef<HTMLAudioElement>(null),segRef=useRef<Segment|null>(null),want=useRef(false),switching=useRef(false),alive=useRef(true)
 const [position,setPosition]=useState(audio.at),[playing,playState]=useState(false),[rate,speed]=useState(1)
 const [fault,setFault]=useState(''),[repeat,loop]=useState(false),[left,setLeft]=useState<number>(),[right,setRight]=useState<number>()
 const [revealed,reveal]=useState(false),[activeCue,showCue]=useState<number>()
 const state=useRef({a,position,rate,repeat,left,right})
 state.current={a,position,rate,repeat,left,right}
 const moveRef=useRef(jumpPart),finishRef=useRef(finish)
 moveRef.current=jumpPart;finishRef.current=finish
 const action=useRef(update);action.current=update
 const lastSave=useRef(0),lastJump=useRef(0)
 const segment=segments.length?locate(segments,position).segment:null
 const cues=(a.narrated?tracks.find(t=>t.id===segment?.id)?.cues:paper.listening.find(p=>p.n===segment?.part)?.cues)??[]
 const cueNow=segment?cues.findIndex(c=>position-segment.from+segment.begin>=c.start&&position-segment.from+segment.begin<c.end):-1
 const cueIndex=activeCue??(cueNow>=0?cueNow:Math.max(0,cues.findLastIndex(c=>c.start<=position-(segment?.from??0)+(segment?.begin??0))))
 const cue=cues[cueIndex],cueKey=(segment?.part||qPart(a.active))+'-'+cueIndex
 const save=(at:number,force=false)=>{
  if(!alive.current)return
  const p=clamp(at,0,duration);setPosition(p);state.current.position=p
  if(force||Date.now()-lastSave.current>=900){
   const continuous=!force&&want.current&&!document.hidden&&!el.current?.paused&&!el.current?.seeking
   action.current(audioCheckpoint(state.current.a,p,continuous));lastSave.current=Date.now()
  }
 }
 const interrupted=useCallback((msg:string)=>{
  if(!alive.current||!want.current)return
  want.current=false;playState(false);el.current?.pause();setFault(msg)
 },[])
 // Long-form speech can tolerate a small output buffer. This keeps short
 // CPU scheduling delays from starving Chromium's default audio sink.
 // Open the context only inside Play/Resume. A device that cannot start a
 // Web Audio graph retains the media element's native output.
 function openOutput(){
  if(!strict||!window.AudioContext)return
  if(output.current){
   const ctx=output.current
   if(ctx.state!=='running')void ctx.resume().catch(()=>{
    if(ctx===output.current)interrupted('Check your audio output, then resume the recording.')
   })
   return
  }
  try{
   const ctx=new AudioContext({latencyHint:0.1})
   if(ctx.state!=='running'){void ctx.close().catch(()=>{});return}
   output.current=ctx
   ctx.onstatechange=()=>{
    if(ctx===output.current&&ctx.state!=='running'&&source.current){
     interrupted('Your audio output was interrupted. Check your headphones, then resume.')
    }
   }
  }catch{/* Web Audio unavailable; native playback is still usable. */}
 }
 function closeOutput(){
  const ctx=output.current
  if(!ctx)return
  output.current=null
  ctx.onstatechange=null
  source.current?.disconnect()
  source.current=null
  void ctx.close().catch(()=>{})
 }
 function connectOutput(player:HTMLAudioElement){
  const ctx=output.current
  if(!ctx||source.current?.mediaElement===player)return
  source.current?.disconnect()
  try{
   const node=ctx.createMediaElementSource(player)
   node.connect(ctx.destination)
   source.current=node
  }catch{closeOutput()}
 }
 // Warm just the following local recording. No audio plays or time is
 // charged while this detached element is preparing. An unsplit recording
 // shares the same decoder across parts and needs no spare element.
 function prepareAfter(current:Segment){
  if(!strict)return
  const i=segments.findIndex(s=>s.id===current.id&&s.part===current.part)
  const next=segments[i+1]
  if(prepared.current&&prepared.current.id!==next?.id){
   release(prepared.current.player);prepared.current=null
  }
  if(!next||next.id===current.id||prepared.current)return
  const track=tracks.find(t=>t.id===next.id)
  if(!track)return
  const player=newPlayer()
  prepared.current={id:next.id,player}
  player.src=URL.createObjectURL(track.blob)
 }
 function start(at:number,auto=true,sync=true){
  if(!segments.length||!el.current||!alive.current)return
  let player=el.current
  const request=++generation.current
  const {segment:next,position:local}=locate(segments,clamp(at,0,duration-.001))
  const track=tracks.find(t=>t.id===next.id)
  if(!track){setFault('The recording is missing. Return to the library to restore it.');return}
  switching.current=true
  setFault('');want.current=auto
  if(segRef.current?.id!==next.id||player.error||!player.src){
   const ready=prepared.current
   if(ready&&ready.id===next.id&&!ready.player.error){
    const previous=player
    player=el.current=ready.player
    prepared.current=null
    host.current!.replaceChildren(player)
    release(previous)
   }else{
    const previous=player.getAttribute('src')
    player.src=URL.createObjectURL(track.blob)
    if(previous)URL.revokeObjectURL(previous)
   }
  }
  segRef.current=next
  player.playbackRate=strict?1:state.current.rate;player.volume=prefs.volume
  connectOutput(player)
  if(Math.abs(player.currentTime-local)>.04)player.currentTime=local
  if(sync&&next.part&&next.part!==lastJump.current){lastJump.current=next.part;moveRef.current(next.part)}
  setPosition(at);state.current.position=at
  const started=()=>{switching.current=false;if(alive.current)playState(!player.paused)}
  if(auto){
   player.play().then(()=>{
    if(!alive.current||request!==generation.current)return
    started()
    if(!want.current)return
    prepareAfter(next)
    const a=state.current.a
    if(!a.audio?.begun)action.current(beginPlayback(a))
   }).catch((e:Error)=>{
    if(request!==generation.current)return
    switching.current=false
    if(e.name!=='AbortError'&&alive.current)interrupted('Playback was interrupted. Check your headphones, then resume.')
   })
  }else{player.pause();started()}
 }
 const seek=(at:number,play=want.current)=>{
  if(strict)return
  const target=clamp(at,0,duration-.005)
  start(target,play);save(target,true)
 }
 const advance=()=>{
  const s=segRef.current
  if(!s||!want.current||!alive.current||switching.current)return
  if(!strict&&state.current.repeat){start(s.from);return}
  const index=segments.findIndex(seg=>seg.id===s.id&&seg.part===s.part)
  const next=segments[index+1]
  if(next){start(next.from);save(next.from,true);showCue(undefined);reveal(false);return}
  want.current=false;playState(false);el.current?.pause();setPosition(duration)
  if(strict){
   beginReview(!document.hidden)
  }else save(duration,true)
 }
 function beginReview(continuous:boolean){
  want.current=false;playState(false);el.current?.pause();setPosition(duration);setFault('')
  const patch=checkingTime(state.current.a,continuous)
  if(patch.audio)action.current(patch)
  if(!audio.review||(patch.deadline??0)<=Date.now())finishRef.current()
 }
 const tick=()=>{
  if(!el.current||!segRef.current||!want.current||switching.current)return
  const p=el.current,s=segRef.current
  const at=s.from+p.currentTime-s.begin
  const {left,right}=state.current
  if(!strict&&left!==undefined&&right!==undefined&&at>=right){
   start(left);return
  }
  if(p.currentTime>=s.end-.025&&p.duration>s.end+.03){advance();return}
  if(!p.seeking)save(at)
 }
 const pause=()=>{
  if(strict)return
  want.current=false;el.current?.pause();playState(false);save(state.current.position,true)
 }
 const latest=useRef({start,seek,pause,advance,tick})
 latest.current={start,seek,pause,advance,tick}
 useEffect(()=>{
  const container=host.current!
  el.current=newPlayer()
  container.replaceChildren(el.current)
  alive.current=true
  const device=()=>{if(!el.current?.paused&&want.current)interrupted('Your audio device changed. Check the output before resuming.')}
  const page=()=>{if(want.current&&segRef.current&&el.current)save(segRef.current.from+el.current.currentTime-segRef.current.begin,true)}
  const pick=(e:Event)=>{
   if(strict)return
   const part=(e as CustomEvent<number>).detail
   const s=segments.find(r=>r.part===part)
   if(s){latest.current.seek(s.from);showCue(undefined);setLeft(undefined);setRight(undefined)}
  }
  function handlePause(){
   const audioEl=el.current
   if(!audioEl||audioEl.ended||switching.current||!want.current)return
   if(!strict){if(audioEl.paused){want.current=false;playState(false);page()}return}
   window.setTimeout(()=>{if(audioEl===el.current&&audioEl.paused&&!audioEl.ended&&!switching.current&&alive.current)interrupted('Audio paused outside the test. Check the device, then resume.')},250)
  }
  const visibility=()=>{
   if(document.hidden){page();return}
   const audioEl=el.current
   if(!strict||!want.current||!audioEl)return
   if(audioEl.paused){handlePause();return}
   const position=expectedPosition(state.current.a),current=segRef.current
   if(position>=duration){beginReview(false);return}
   if(current&&position>current.from+audioEl.currentTime-current.begin+1.25)latest.current.start(position)
  }
  // Media events do not bubble. Capture on the stable host so that a
  // detached, discarded recording cannot pause or advance the active one.
  const events:Record<string,()=>void>={
   pause:handlePause,timeupdate:()=>latest.current.tick(),ended:()=>latest.current.advance(),
   playing:()=>{if(want.current){playState(true);setFault('')}},
   error:()=>interrupted('The recording could not be played. Check your local file before resuming.')
  }
  for(const [type,fn] of Object.entries(events))container.addEventListener(type,fn,true)
  navigator.mediaDevices?.addEventListener('devicechange',device)
  window.addEventListener('pagehide',page);document.addEventListener('visibilitychange',visibility)
  window.addEventListener('trainer:audio-part',pick)
  if(!strict&&segments.length)latest.current.start(audio.at,false,false)
  if(strict&&navigator.mediaSession){
   for(const name of ['pause','play','seekto','seekbackward','seekforward','previoustrack','nexttrack','stop'] as MediaSessionAction[])try{navigator.mediaSession.setActionHandler(name,()=>{})}catch{/* unsupported */}
  }
  return ()=>{
   alive.current=false;want.current=false;generation.current++
   for(const [type,fn] of Object.entries(events))container.removeEventListener(type,fn,true)
   closeOutput()
   if(el.current)release(el.current)
   if(prepared.current)release(prepared.current.player)
   el.current=null;prepared.current=null;container.replaceChildren()
   navigator.mediaDevices?.removeEventListener('devicechange',device)
   window.removeEventListener('pagehide',page);document.removeEventListener('visibilitychange',visibility)
   window.removeEventListener('trainer:audio-part',pick)
   if(strict&&navigator.mediaSession)for(const name of ['pause','play','seekto','seekbackward','seekforward','previoustrack','nexttrack','stop'] as MediaSessionAction[])try{navigator.mediaSession.setActionHandler(name,null)}catch{/* unsupported */}
  }
 },[a.id])
 useEffect(()=>{if(el.current){el.current.volume=prefs.volume;el.current.playbackRate=strict?1:rate}},[prefs.volume,rate,strict])
 function resume(){
  let at=audio.at
  if(strict&&audio.begun){
   at=expectedPosition(a)
   if(at>=duration){beginReview(false);return}
  }
  openOutput()
  start(at)
 }
 function repeatCue(i:number){
  const c=cues[i]
  if(!c||!segment)return
  const t=segment.from+c.start-segment.begin
  setLeft(t);setRight(segment.from+c.end-segment.begin);showCue(i);reveal(false)
  seek(t,true)
 }
 const gate=strict&&!audio.ended&&!playing
 useEffect(()=>playingChange(playing),[playing])
 useEffect(()=>gatedChange(gate||!!fault),[gate,fault])
 return <>
  <span hidden ref={host}/>
  {(gate||fault)&&<div className="audio-gate" role="dialog" aria-modal="true" aria-label="Listen to the recording">
   <Icon name="headset" size={102} weight={2.5}/>
   <p>{fault||(audio.begun?'Your test is still timed. Resume the recording at the current test position.':'You will hear the recording once. You cannot pause, rewind or skip the recording during this test.')}</p>
   <p>{audio.begun?'To continue, click Resume.':'To continue, click Play.'}</p>
   <button className="black" autoFocus onClick={resume}><Icon name="play" fill size={18}/>{audio.begun?'Resume':'Play'}</button>
   {fault&&<button className="audio-exit" onClick={()=>window.dispatchEvent(new Event('trainer:exit'))}>Exit and save</button>}
  </div>}
  {!strict&&<div className="audio-tools" role="region" aria-label="Practice playback">
   <div className="transport">
    <Tool label={playing?'Pause':'Play'} icon={playing?'pause':'play'} onClick={()=>playing?pause():start(position>=duration-.05?0:position)} weight={2.4}/>
    {[-10,-5].map(s=><button key={s} onClick={()=>seek(position+s)}>{s}s</button>)}
    <span>{audioClock(position)}</span><input aria-label="Recording position" type="range" min="0" max={duration} step=".05" value={position} onChange={e=>seek(+e.target.value)}/>
    <span>{audioClock(duration)}</span>
    {[5,10].map(s=><button key={s} onClick={()=>seek(position+s)}>+{s}s</button>)}
    <select value={rate} aria-label="Playback speed" onChange={e=>speed(+e.target.value)}>{[.5,.65,.75,.8,.9,1,1.1,1.2,1.25,1.5,1.75,2].map(n=><option key={n} value={n}>{n}×</option>)}</select>
    <button aria-pressed={left!==undefined} title="Set loop start" onClick={()=>{setLeft(position);setRight(undefined);showCue(undefined)}}>A{left!==undefined?' '+audioClock(left):''}</button>
    <button aria-pressed={right!==undefined} title="Set loop end" disabled={left===undefined||position<=left+.25} onClick={()=>{setRight(position);if(left!==undefined)seek(left,true)}}>B{right!==undefined?' '+audioClock(right):''}</button>
    <button disabled={left===undefined} onClick={()=>{setLeft(undefined);setRight(undefined);showCue(undefined)}}>Clear A–B</button>
    <button aria-pressed={repeat} onClick={()=>loop(!repeat)}><Icon name="refresh" size={14}/> Repeat part</button>
   </div>
   {dict&&<div className="dictation">
    <div><strong>Dictation</strong> · {cues.length?'Sentence '+(cueIndex+1)+' / '+cues.length:'Part '+qPart(a.active)}
     {cues.length>0&&<><Tool icon="prev" label="Previous sentence" disabled={cueIndex<=0} onClick={()=>repeatCue(cueIndex-1)}/><button onClick={()=>repeatCue(cueIndex)}>Loop sentence</button><Tool icon="next" label="Next sentence" disabled={cueIndex>=cues.length-1} onClick={()=>repeatCue(cueIndex+1)}/></>}
     <button onClick={()=>reveal(!revealed)}>{revealed?'Hide':'Show'} transcript</button></div>
    <textarea aria-label="Dictation" placeholder="Type what you hear" autoCapitalize="none" spellCheck={false} autoCorrect="off" value={a.dictation[cueKey]||''} onFocus={()=>{if(cue&&activeCue===undefined&&right===undefined)repeatCue(cueIndex)}} onChange={e=>update({dictation:{...a.dictation,[cueKey]:e.target.value}})}/>
    {revealed&&<p>{cue?.text||paper.listening.find(p=>p.n===qPart(a.active))?.transcript||'No transcript for this part.'}</p>}
   </div>}
  </div>}
 </>
}
