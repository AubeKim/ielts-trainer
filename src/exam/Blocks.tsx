import {Fragment,useState,type ReactNode} from 'react'
import type {Block} from '../bank'
import {Line} from './Annotations'
import {Tool} from '../ui/common'
type Figure=Extract<Block,{type:'image'}>
export function ImageBlock({b}:{b:Figure}){
 const [zoom,set]=useState(0)
 const figure=<div className="figure-art" style={{maxWidth:b.width?b.width+'px':undefined}}>
  <img loading="eager" decoding="async" alt={b.alt} src={b.src} draggable={false}/>
  {b.labels?.map((l,i)=><b key={i} style={{left:l.x+'%',top:l.y+'%',fontSize:l.size+'cqw'}}>{l.text}</b>)}
 </div>
 return <><button type="button" className="figure-button" title="Enlarge image" aria-label={'Enlarge image · '+b.alt} onClick={()=>set(100)}>{figure}</button>
 {zoom>0&&<dialog className="figure-dialog" aria-label="Image viewer" ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={()=>set(0)}>
  <header><span>{b.alt}</span><Tool icon="minus" label="Zoom out" disabled={zoom<=50} onClick={()=>set(zoom-25)}/>{zoom}%<Tool icon="plus" label="Zoom in" disabled={zoom>=350} onClick={()=>set(zoom+25)}/><Tool icon="cross" label="Close image" onClick={()=>set(0)}/></header>
  <div><div style={{width:zoom+'%'}}>{figure}</div></div>
 </dialog>}</>
}
export function Blocks({blocks,prefix,field,passage=false,headings}:{blocks:Block[];prefix:string;field?:(n:number)=>ReactNode;passage?:boolean;headings?:Record<string,string>}){
 const labelled=passage&&['A','B'].every(c=>blocks.some(t=>typeof t==='string'&&t.startsWith(c+' ')))
 function rich(t:string,key:string,body=false){
  const pieces=t.split(/(\{\{\d+\}\})/g)
  return pieces.map((s,i)=>{
   const m=s.match(/^\{\{(\d+)\}\}$/)
   if(m)return <Fragment key={i}>{field?field(+m[1]):' ('+m[1]+') '}</Fragment>
   if(!s)return null
   const head=body&&labelled&&i===0?s.match(/^([A-Z])\s+/):null
   return head?<Fragment key={i}><strong className="para-letter">{head[1]}</strong> <Line tag={key+'-'+i} text={s.slice(head[0].length)}/></Fragment>:<Line key={i} tag={key+'-'+i} text={s}/>
  })
 }
 return <>{blocks.map((raw,i)=>{
  const b=typeof raw==='string'?{type:'text' as const,text:raw}:raw
  const k=prefix+'-b'+i
  if(b.type==='table')return <div className="table-scroll" key={k}><table className="exam-table">
   {b.headers?.length?<thead><tr>{b.headers.map((v,j)=><th key={j} scope="col">{rich(v,k+'-h'+j)}</th>)}</tr></thead>:null}
   <tbody>{b.rows.map((row,r)=><tr key={r}>{row.map((v,j)=><td key={j}>{rich(v,k+'-r'+r+'-'+j)}</td>)}</tr>)}</tbody>
  </table></div>
  if(b.type==='flow')return <div key={k} className="flow-chart">{b.steps.map((t,j)=><Fragment key={j}>{j>0&&<span aria-hidden="true">↓</span>}<div>{rich(t,k+'-step'+j)}</div></Fragment>)}</div>
  if(b.type==='image')return <ImageBlock b={b} key={k}/>
  if(b.type==='title')return <h2 key={k}>{rich(b.text,k)}</h2>
  if(b.type==='subtitle')return <h4 key={k}>{rich(b.text,k)}</h4>
  if(b.type==='quote')return <blockquote key={k}>{rich(b.text,k)}</blockquote>
  const letter=passage&&typeof raw==='string'&&raw.match(/^([A-Z])\s+/)?.[1]
  if(letter&&headings?.[letter])return <Fragment key={k}>
   <div className="heading-slot" data-heading-slot={headings[letter]}/>
   <p className={b.type}>{rich(b.text,k,true)}</p>
  </Fragment>
  return <p key={k} className={b.type}>{rich(b.text,k,typeof raw==='string')}</p>
 })}</>
}
