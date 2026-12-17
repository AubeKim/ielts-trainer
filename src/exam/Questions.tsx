import {createPortal} from 'react-dom'
import {useLayoutEffect,useRef,useState,type DragEvent,type ReactNode} from 'react'
import type {Group,Option,Part,Question} from '../bank'
import type {AnswerMap,Attempt} from '../core/types'
import {blocksText,control,effective,isMulti,radioOptions} from '../core/util'
import {Line} from './Annotations'
import {Blocks} from './Blocks'
import {Icon} from '../ui/Icon'
import {Tool} from '../ui/common'

type Actions={focus:(id:string)=>void;answer:(id:string,changes:AnswerMap)=>void}
export function Questions({part,attempt:a,focus,answer,review=false}:{part:Part;attempt:Attempt;review?:boolean}&Actions){
 return <>{part.groups.map(g=>{
  const selected=g.questions.filter(q=>a.ids.includes(q.id))
  if(!selected.length)return null
  return <FieldGroup key={g.questions[0].id} {...{g,a,selected,focus,answer,review}}/>
 })}</>
}
function FieldGroup({g,a,selected,focus,answer,review}:{g:Group;a:Attempt;selected:Question[];review:boolean}&Actions){
 const [chosen,setChosen]=useState<{key:string;from?:string}>(),[over,setOver]=useState(''),[previous,remember]=useState<AnswerMap>()
 const c=control(g),multi=isMulti(g),key=g.questions[0].id,matching=c==='match'
 const options=g.options??[],fields=blocksText(g.blocks),ids=selected.map(q=>q.id)
 const groupRef=useRef<HTMLElement>(null)
 const [slots,place]=useState<HTMLElement[]>([]),[help,explain]=useState(false)
 useLayoutEffect(()=>{
  if(!matching||review||g.kind!=='headings')return
  const wrapper=groupRef.current?.closest('.exam-split')
  const items=ids.map(id=>wrapper?.querySelector<HTMLElement>('[data-heading-slot="'+CSS.escape(id)+'"]'))
  if(items.every((e):e is HTMLElement=>!!e))place(items)
 },[key,review,matching])
 const picked=selected.map(q=>a.answers[q.id]).filter(Boolean)
 const range=selected.length>1?'Questions '+selected[0].n+'–'+selected.at(-1)!.n:'Question '+selected[0].n
 const flag=(id:string)=>a.flags.includes(id)?<Icon name="flag" fill size={14}/>:null
 const status=(q:Question)=>{
  if(!review)return a.active===q.id?' current':''
  const m=a.marks.find(m=>m.id===q.id)
  return m?effective(m)?' right-answer':' wrong-answer':''
 }
 const numbers=(qs:Question[])=>qs.map(q=><span key={q.id} data-q={q.id} className={'item-number'+status(q)}>{q.n}{flag(q.id)}</span>)
 const optionText=(o:Option,anchor:string)=>o.text&&o.key!==o.text?<><b>{o.key}</b> <Line tag={anchor+'-opt-'+o.key} text={o.text}/></>:<Line tag={anchor+'-opt-'+o.key} text={o.key}/>
 const choose=(q:Question,o:Option)=>{
  if(review)return
  if(!multi){
   answer(q.id,{[q.id]:a.answers[q.id]===o.key?'':o.key});return
  }
  const next=picked.includes(o.key)?picked.filter(v=>v!==o.key):[...picked,o.key]
  if(next.length>selected.length)return
  const active=selected[Math.max(0,next.length-1)]
  answer(active.id,Object.fromEntries(selected.map((q,i)=>[q.id,next[i]||''])))
 }
 const choices=(q:Question)=>{
  const opts=q.options??g.options??radioOptions(g.kind)
  return <div className="choice-list" role={multi?'group':'radiogroup'} aria-label={'Question '+q.n}>{opts.map(o=>{
   const checked=multi?picked.includes(o.key):a.answers[q.id]===o.key
   return <label key={o.key} className={'choice'+(checked?' picked':'')}>
    <input type={multi?'checkbox':'radio'} name={q.id} aria-label={o.text||o.key} checked={checked} disabled={review||multi&&!checked&&picked.length>=selected.length}
     onClick={()=>{if(!multi&&checked)choose(q,o)}} onChange={()=>{if(multi||!checked)choose(q,o)}} onFocus={()=>focus(q.id)}/>
    <span>{optionText(o,q.id)}</span>
   </label>
  })}</div>
 }
 function startDrag(e:DragEvent,keyValue:string,from?:string){
  e.dataTransfer.effectAllowed='copyMove'
  e.dataTransfer.setData('application/x-trainer',JSON.stringify({key:keyValue,from,group:key}))
  setChosen({key:keyValue,from})
 }
 function put(q:Question,o?:{key:string;from?:string}){
  if(review)return
  focus(q.id)
  if(!o||!options.some(opt=>opt.key===o.key)){if(a.answers[q.id])setChosen({key:a.answers[q.id],from:q.id});return}
  if(o.from===q.id){setChosen(undefined);return}
  const prior=Object.fromEntries(selected.map(item=>[item.id,a.answers[item.id]||'']))
  const taken=o.from??(!g.reusable?selected.find(item=>prior[item.id]===o.key)?.id:undefined)
  const changes:AnswerMap={[q.id]:o.key}
  if(taken&&taken!==q.id&&ids.includes(taken))changes[taken]=prior[q.id]||''
  remember(prior);answer(q.id,changes);setChosen(undefined);setOver('')
 }
 function drop(e:DragEvent,q:Question){
  e.preventDefault();setOver('')
  try{
   const value=JSON.parse(e.dataTransfer.getData('application/x-trainer'))
   if(value.group===key)put(q,value)
  }catch{/* Ignore unrelated drops. */}
 }
 function skipTarget(id:string,direction:number){
  const next=selected[(ids.indexOf(id)+direction+selected.length)%selected.length]
  groupRef.current?.closest('.exam-split')?.querySelector<HTMLElement>('[data-q="'+CSS.escape(next.id)+'"]')?.focus()
 }
 function inline(n:number):ReactNode{
  const q=selected.find(item=>item.n===n)
  if(!q)return <span className="inactive-gap">{n}</span>
  const id=q.id,value=a.answers[id]||'',label='Question '+q.n
  const props={'data-q':id,'aria-label':label,onFocus:()=>focus(id)}
  if(c==='select')return <select {...props} className={'answer-select'+status(q)} value={value} disabled={review} onChange={e=>answer(id,{[id]:e.target.value})}>
   <option value="">{q.n}</option>
   {(q.options??options).map(o=><option key={o.key} value={o.key}>{o.key}{o.text&&o.text!==o.key?' – '+o.text:''}</option>)}
  </select>
  if(matching){
   const o=options.find(t=>t.key===value)
   return <span className={'drop-wrapper'+(value?' filled':'')}>
    <button type="button" {...props} className={'match-target'+status(q)+(over===q.id?' drag-over':'')+(chosen?.from===q.id?' selected-token':'')}
      disabled={review} draggable={!!value&&!review} onDragStart={e=>startDrag(e,value,id)}
      onDragOver={e=>{e.preventDefault();setOver(id)}} onDragLeave={()=>setOver('')} onDrop={e=>drop(e,q)}
      onClick={()=>put(q,chosen)} onKeyDown={e=>{if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remember(Object.fromEntries(selected.map(q=>[q.id,a.answers[q.id]||''])));answer(id,{[id]:''});setChosen(undefined)}
       if(!e.altKey&&['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();skipTarget(id,['ArrowDown','ArrowRight'].includes(e.key)?1:-1)}
       if(e.key==='Escape')setChosen(undefined)}}>
      {o?<span>{o.text?o.key+' · '+o.text:o.key}</span>:<strong>{q.n}</strong>}
    </button>{value&&!review&&<Tool icon="cross" size={14} label={'Clear answer '+n} onClick={()=>{remember(Object.fromEntries(selected.map(q=>[q.id,a.answers[q.id]||''])));answer(id,{[id]:''});setChosen(undefined)}}/>}
   </span>
  }
  return <span className="input-shell"><input {...props} className={'gap'+status(q)} placeholder={String(n)} value={value} type="text" readOnly={review} maxLength={150}
   autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} inputMode="text" enterKeyHint="next"
   onChange={e=>answer(id,{[id]:e.target.value})} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const next=a.ids[a.ids.indexOf(id)+1];if(next)window.dispatchEvent(new CustomEvent('trainer:jump',{detail:next}))}}}/>
   {flag(id)}</span>
 }
 const helpSlot=slots[0]?.closest('.paper-text')?.querySelector('[data-heading-help]')
 const helpButton=!review&&<button type="button" className="match-help" aria-pressed={help} onClick={()=>explain(!help)}><Icon name="keyboard" size={20}/>Help</button>
 const helpCopy=help&&<p className="match-instructions">Drag an option into a gap, or select it and then select the gap. To move an answer, select two gaps. With a keyboard, use Tab and Enter to choose an option, then the arrow keys to move between gaps and Enter to place it. Delete clears the answer.</p>
 const rows=<>
  {g.blocks?.length?<Blocks blocks={g.blocks} prefix={key} field={inline}/>:null}
  {multi?<div className="radio-question">
   <div className="prompt-line"><div>{numbers(selected)}</div><span><Line tag={key+'-prompt'} text={g.prompt||''} strong/></span></div>
   {choices(selected[0])}
  </div>:selected.map(q=>{
   if(fields.includes('{{'+q.n+'}}'))return null
   const radio=c==='radio'
   return <div className={radio?'radio-question':'answer-line'} key={q.id} onClick={()=>{if(!review&&window.getSelection()?.isCollapsed)focus(q.id)}}>
    {radio?<><div className="prompt-line"><div>{numbers([q])}</div><span><Line tag={q.id+'-prompt'} text={q.prompt||''}/></span></div>{choices(q)}</>:
    <><span><Line tag={q.id+'-prompt'} text={q.prompt||''}/></span> {inline(q.n)}</>}
   </div>
  })}
 </>
 return <section ref={groupRef} className={'question-group kind-'+g.kind} aria-label={range}>
  <h3>{range}</h3>
  <div className="instructions"><Line tag={key+'-instructions'} text={g.instructions} strong/></div>
  {matching?<div className={'matching-layout'+(slots.length?' alongside-passage':'')}>{slots.length?slots.map((el,i)=>createPortal(inline(selected[i].n),el,selected[i].id)):<div>{rows}</div>}<aside className="option-bank">
   <div className="bank-tools"><small>{g.kind==='headings'?'List of Headings':'Options'}</small>
   {helpSlot?createPortal(<>{helpButton}{helpCopy}</>,helpSlot):helpButton}
   {!review&&<Tool icon="undo" label="Undo match" size={16} disabled={!previous} onClick={()=>{if(previous){answer(ids.includes(a.active)?a.active:ids[0],previous);remember(undefined);setChosen(undefined)}}}/>}</div>
   {!helpSlot&&helpCopy}
   {options.map(o=>{
    const taken=!g.reusable&&picked.includes(o.key)
    return <button type="button" key={o.key} aria-label={'Option '+o.key+(o.text?' '+o.text:'')} aria-pressed={chosen?.key===o.key} disabled={review}
     className={'match-option'+(chosen?.key===o.key?' selected-token':'')+(taken?' taken':'')} draggable={!review}
     onDragStart={e=>startDrag(e,o.key)} onKeyDown={e=>{
      if(e.key==='Escape')setChosen(undefined)
      if(e.key==='Enter'||e.key===' '){e.preventDefault();setChosen({key:o.key});skipTarget(a.active,ids.includes(a.active)?0:1)}
     }} onClick={()=>setChosen(chosen?.key===o.key?undefined:{key:o.key})}>
     {optionText(o,key+'-bank')}
    </button>
   })}
  </aside></div>:rows}
 </section>
}
