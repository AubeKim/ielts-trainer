import {createContext,useContext,useRef,useState,useEffect,type ReactNode,type RefObject} from 'react'
import {type Annotation} from '../core/types'
import {clamp,distinct,uid} from '../core/util'
import {Icon} from '../ui/Icon'
import {Tool} from '../ui/common'

type Marking={marks:Annotation[];view:(a:Annotation)=>void;editable:boolean}
type SelectionMenu={selected:Annotation[];x:number;y:number;existing?:boolean}
export const NotesContext=createContext<Marking>({marks:[],view:()=>{},editable:false})
export function Line({tag,text,strong=false}:{tag:string;text:string;strong?:boolean}){
 const {marks,view,editable}=useContext(NotesContext)
 const list=marks.filter(a=>a.key===tag&&a.start>=0&&text.slice(a.start,a.end)===a.text)
 const cuts=distinct([0,...list.flatMap(a=>[a.start,a.end]),text.length]).sort((a,b)=>a-b)
 const content=(s:string)=>strong?s.split(/(\b[A-Z][A-Z/]*(?: [A-Z][A-Z/]*)*\b)/g).map((w,i)=>i%2?<strong key={i}>{w}</strong>:w):s
 return <span data-anchor={tag}>{cuts.slice(1).map((end,i)=>{
  const start=cuts[i],mark=list.filter(a=>a.start<=start&&a.end>=end).at(-1)
  const value=text.slice(start,end)
  return mark?<mark key={start} data-set={mark.set} className={mark.note||mark.attached?'with-note':''} title={mark.note||'Highlight'} onClick={e=>{if(!editable||!document.getSelection()?.isCollapsed)return;e.preventDefault();e.stopPropagation();view(mark)}}>{content(value)}</mark>:<span key={start}>{content(value)}</span>
 })}</span>
}
function offset(el:HTMLElement,node:Node,position:number){
 const r=document.createRange();r.selectNodeContents(el);r.setEnd(node,position);return r.toString().length
}
function selection(box:HTMLElement,part:number):SelectionMenu|undefined{
 const s=document.getSelection()
 if(!s||s.isCollapsed||!s.rangeCount||!s.toString().trim())return
 const range=s.getRangeAt(0),start=range.startContainer,end=range.endContainer
 if(!box.contains(start)||!box.contains(end))return
 const nodes=Array.from(box.querySelectorAll<HTMLElement>('[data-anchor]')).filter(e=>range.intersectsNode(e))
 const set=uid(),selected:Annotation[]=[]
 for(const el of nodes){
  const v=el.textContent||''
  const a=el.contains(start)?offset(el,start,range.startOffset):0
  const b=el.contains(end)?offset(el,end,range.endOffset):v.length
  const chunk=v.slice(a,b)
  if(chunk.trim())selected.push({id:uid(),key:el.dataset.anchor!,set,start:a,end:b,text:chunk,note:'',part})
 }
 if(!selected.length)return
 const rects=Array.from(range.getClientRects()).filter(r=>r.height>0&&r.width>0)
 const r=rects.at(-1)??range.getBoundingClientRect()
 return {selected,x:r.right-20,y:r.bottom+7}
}
// Some touch browsers dispatch a context menu without selecting the word.
// Only fill in a collapsed selection; leave native selection handles intact.
function wordRange(anchor:Element,x:number,y:number){
 const pos=document.caretPositionFromPoint?.(x,y)
 const fallback=pos?null:document.caretRangeFromPoint?.(x,y)
 const node=pos?.offsetNode??fallback?.startContainer,at=pos?.offset??fallback?.startOffset
 if(!node||node.nodeType!==Node.TEXT_NODE||!anchor.contains(node)||at===undefined)return
 const content=node.textContent??''
 const words=Array.from(content.matchAll(/[\p{L}\p{N}\p{M}]+(?:['’\-][\p{L}\p{N}\p{M}]+)*/gu))
 const word=words.find(m=>at>=m.index&&at<=m.index+m[0].length)
 if(!word)return
 const r=document.createRange()
 r.setStart(node,word.index);r.setEnd(node,word.index+word[0].length)
 return r
}
export function useNotes(root:RefObject<HTMLElement|null>,marks:Annotation[],part:number,update:(value:Annotation[])=>void){
 const [menu,show]=useState<SelectionMenu>(),[editing,edit]=useState(''),[drawer,toggle]=useState(false)
 const current=useRef(marks);current.current=marks
 const selectionLocked=useRef(false)
 function clear(){show(undefined);document.getSelection()?.removeAllRanges()}
 function view(a:Annotation){
  if(a.note||a.attached){editGroup(marks.filter(m=>m.set===a.set));return}
  const el=root.current?.querySelector<HTMLElement>('[data-set="'+CSS.escape(a.set)+'"]'),rect=el?.getBoundingClientRect()
  show({selected:marks.filter(m=>m.set===a.set),x:rect?rect.left+rect.width/2:innerWidth/2,y:(rect?.bottom??100)+8,existing:true})
 }
 useEffect(()=>{
  let handle=0
  const box=root.current
  if(!box)return
  const trigger=()=>{
   if(selectionLocked.current)return
   clearTimeout(handle)
   handle=window.setTimeout(()=>{
    if(selectionLocked.current)return
    const next=selection(box,part)
    if(next)show(next)
    else show(prev=>prev?.existing?prev:undefined)
   },75)
  }
  const hide=(e:Event)=>{
   if((e.target as Element)?.closest?.('.select-menu'))return
   if((e.target as Element)?.closest?.('mark'))return
   show(undefined)
  }
  let press:{x:number;y:number;id:number;anchor:Element}|undefined,held=0,skipClick=0
  function selectWord(){
   if(!press||!box||!press.anchor.isConnected)return
   const selected=selection(box,part)
   if(!selected){
    const range=wordRange(press.anchor,press.x,press.y)
    if(!range)return
    const sel=getSelection()
    sel?.removeAllRanges();sel?.addRange(range)
   }
   skipClick=Date.now()+650;trigger()
  }
  function stopPress(){clearTimeout(held);press=undefined}
  function touchStart(e:PointerEvent){
   skipClick=0;stopPress()
   if(!e.isPrimary||e.pointerType!=='touch'||!(e.target instanceof Element)||e.target.closest('input,button,textarea,select,[contenteditable]'))return
   const anchor=e.target.closest('[data-anchor]')
   if(!anchor)return
   press={x:e.clientX,y:e.clientY,id:e.pointerId,anchor}
   held=window.setTimeout(selectWord,520)
  }
  function touchMove(e:PointerEvent){
   if(press&&press.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>9)stopPress()
  }
  function suppress(e:MouseEvent){
   if(Date.now()<skipClick){e.preventDefault();e.stopPropagation();skipClick=0}
  }
  const context=(e:Event)=>{
   if((e.target as Element)?.closest?.('input,textarea,select,[contenteditable]'))return
   if(selection(box,part)||(e.target as Element)?.closest?.('[data-anchor]')){e.preventDefault();selectWord();trigger()}
  }
  const scroll=()=>{stopPress();show(undefined)}
  const unlock=()=>{stopPress();selectionLocked.current=false}
  window.addEventListener('pointerup',unlock);window.addEventListener('pointercancel',unlock)
  document.addEventListener('selectionchange',trigger)
  document.addEventListener('pointerdown',hide)
  box.addEventListener('pointerdown',touchStart)
  box.addEventListener('pointermove',touchMove)
  box.addEventListener('click',suppress,true)
  box.addEventListener('pointerup',trigger)
  box.addEventListener('contextmenu',context)
  box.addEventListener('scroll',scroll,true)
  return ()=>{stopPress();clearTimeout(handle)
   box.removeEventListener('pointerdown',touchStart)
   box.removeEventListener('pointermove',touchMove)
   box.removeEventListener('click',suppress,true)
   window.removeEventListener('pointerup',unlock);window.removeEventListener('pointercancel',unlock);document.removeEventListener('selectionchange',trigger);document.removeEventListener('pointerdown',hide);box.removeEventListener('pointerup',trigger);box.removeEventListener('contextmenu',context);box.removeEventListener('scroll',scroll,true)}
 },[part,root])
 function setMarks(group:Annotation[],comment:string,attached=false,typing=false){
  const set=group[0].set
  const next=current.current.some(a=>a.set===set)
   ?current.current.map(a=>a.set===set?{...a,note:comment,attached}:a)
   :[...current.current,...group.map(a=>({...a,note:comment,attached}))]
  current.current=next;update(next)
  if(!typing)clear()
 }
 function remove(set:string){update(current.current.filter(a=>a.set!==set));clear()}
 function editGroup(group:Annotation[]){
  setMarks(group,group[0].note,true);toggle(true);edit(group[0].set)
  requestAnimationFrame(()=>{
   const el=document.querySelector<HTMLTextAreaElement>('.notes-drawer article.active textarea')
   if(el){el.scrollIntoView({block:'nearest'});el.focus({preventScroll:true})}
  })
 }
 const noteGroups=distinct(marks.map(m=>m.set)).map(set=>marks.filter(a=>a.set===set))
 const popup=<>
  {menu&&<div className="select-menu" role="toolbar" aria-label="Text selection" style={{left:clamp(menu.x,menu.existing?91:65,innerWidth-(menu.existing?91:65)),top:menu.y+66>innerHeight-52?Math.max(3,menu.y-103):menu.y}}
    onPointerDown={()=>{selectionLocked.current=true}} onPointerUp={()=>{selectionLocked.current=false}} onPointerCancel={()=>{selectionLocked.current=false}} onMouseDown={e=>e.preventDefault()}>
    <button onClick={()=>editGroup(menu.selected)}><Icon name="quote" size={17} />{menu.existing&&menu.selected[0].note?'Edit note':'Note'}</button>
    {menu.existing?<button onClick={()=>remove(menu.selected[0].set)}><Icon name="trash" size={17}/>Delete Highlight</button>:<button onClick={()=>setMarks(menu.selected,'')}><Icon name="mark" size={17}/>Highlight</button>}
  </div>}
 </>
 const panel=(jump:(a:Annotation)=>void)=>drawer&&<aside className="notes-drawer">
  <header><strong>Notes</strong><Tool label="Close notes" icon="cross" onClick={()=>toggle(false)}/></header>
  {!noteGroups.length&&<div className="notes-empty"><strong>Your private notes will show here</strong><p>Select text to highlight or create a note.</p></div>}
  {noteGroups.map(group=>{
   const a=group[0]
   const writing=editing===a.set
   return <article key={a.set} className={writing?'active':''}>
    <button className="notes-text" onClick={()=>jump(a)}><strong>Part {a.part}</strong> <em>{group.map(m=>m.text).join(' ')}</em></button>
    {writing?<textarea aria-label="Note" placeholder="Start typing your note" rows={Math.min(6,Math.max(2,Math.ceil(a.note.length/30)))} value={a.note}
      onChange={e=>setMarks(group,e.currentTarget.value,true,true)}
      onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();edit('')}}}/>:a.note&&<p onClick={()=>editGroup(group)}>{a.note}</p>}
    <footer>
     {writing?<button onClick={()=>edit('')}>Done</button>:<button onClick={()=>editGroup(group)}>{a.note||a.attached?'Edit note':'Add note'}</button>}
     {(a.note||a.attached)&&<button onClick={()=>{setMarks(group,'');edit('')}}>Delete note</button>}
     <Tool icon="trash" label="Remove highlight" size={17} onClick={()=>remove(a.set)}/></footer>
   </article>
  })}
 </aside>
 return {ctx:{marks:marks.filter(a=>a.part===part),view,editable:true},popup,panel,drawer,toggle,clear}
}
export function NotePreview({marks,part,children}:{marks:Annotation[];part:number;children:ReactNode}){
 return <NotesContext.Provider value={{marks:marks.filter(m=>m.part===part),view:()=>{},editable:false}}>{children}</NotesContext.Provider>
}
