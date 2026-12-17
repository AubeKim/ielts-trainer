import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {wordCount} from '../core/scoring'
import {Tool} from '../ui/common'
type Edit={value:string;start:number;end:number}
export function Writer({id,n,value,change}:{id:string;n:number;value:string;change:(v:string)=>void}){
 const ref=useRef<HTMLTextAreaElement>(null)
 const past=useRef<Edit[]>([]),future=useRef<Edit[]>([]),before=useRef<Edit|undefined>(undefined),last=useRef(0)
 const [caret,setCaret]=useState<Edit>()
 const take=():Edit=>({value:ref.current!.value,start:ref.current!.selectionStart,end:ref.current!.selectionEnd})
 function move(undo:boolean){
  const next=(undo?past:future).current.pop()
  if(!next)return
  ;(undo?future:past).current.push(take())
  change(next.value);setCaret(next);last.current=0
 }
 useLayoutEffect(()=>{if(caret&&ref.current){ref.current.focus();ref.current.setSelectionRange(caret.start,caret.end)}},[caret])
 useEffect(()=>{
  const el=ref.current!
  const keep=()=>{
   if(el!==document.activeElement)return
   requestAnimationFrame(()=>{
    const pane=el.closest<HTMLElement>('.question-pane')
    if(pane&&el.closest('.exam.compact')){pane.scrollTop=0;return}
    const r=el.getBoundingClientRect(),vp=window.visualViewport
    if(r.bottom>(vp?.height??innerHeight)-44||r.top<(vp?.offsetTop??0))el.scrollIntoView({block:'center',behavior:'instant'})
   })
  }
  window.visualViewport?.addEventListener('resize',keep)
  el.addEventListener('focus',keep)
  return ()=>{window.visualViewport?.removeEventListener('resize',keep);el.removeEventListener('focus',keep)}
 },[])
 return <div className="editor" data-q={id}>
   <div className="edit-tools">
    <Tool icon="undo" size={16} label="Undo" disabled={!past.current.length} onMouseDown={e=>e.preventDefault()} onClick={()=>move(true)}/>
    <Tool icon="redo" size={16} label="Redo" disabled={!future.current.length} onMouseDown={e=>e.preventDefault()} onClick={()=>move(false)}/>
   </div>
   <textarea ref={ref} aria-label={'Task '+n+' answer'} value={value}
    autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} inputMode="text" lang="en" wrap="soft"
    onBeforeInput={()=>{before.current=take()}} onKeyDown={e=>{
     if((e.metaKey||e.ctrlKey)&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();move(e.key.toLowerCase()==='z'&&!e.shiftKey)}
    }}
    onChange={e=>{
     const v=e.currentTarget.value,now=Date.now(),delta=Math.abs(v.length-value.length)
     if(!past.current.length||now-last.current>700||delta>1||/\s$/.test(value)){
      past.current.push(before.current?.value===value?before.current:{value,start:value.length,end:value.length})
      if(past.current.length>350)past.current.shift()
     }
     before.current=undefined;future.current=[];last.current=now
     change(v)
    }}/>
    <div className="word-count">Words: <span>{wordCount(value)}</span></div>
  </div>
}
