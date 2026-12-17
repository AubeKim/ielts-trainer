import {createContext,useContext,useEffect,useRef,type ReactNode,type ButtonHTMLAttributes} from 'react'
import type {Go,Notifier,Preferences,Route,Attempt,CatalogPaper,ReviewItem,ReviewState,TrackInfo} from '../core/types'
import {Icon,type Glyph} from './Icon'
import type {InstallState} from '../pwa'
import type {DayLog,Talk,Card} from '../daily/types'
import type {Reflection} from '../core/coaching'
import type {Paper} from '../bank'
export type AppContext={go:Go;notify:Notifier;route:Route;prefs:Preferences;settings:(x:Partial<Preferences>)=>void;pwa:InstallState}
export type StudyContext=AppContext&{days:DayLog[];cards:Card[];talks:Talk[];reflections:Reflection[];library:CatalogPaper[];media:TrackInfo[];records:Attempt[];history:Attempt[];active:Attempt[];reviews:ReviewItem[];reviewStates:ReviewState[];paper?:Paper}
export const AppCtx=createContext<AppContext>(null!)
export const StudyCtx=createContext<StudyContext>(null!)
export const useApp=()=>useContext(AppCtx)
export const useStudy=()=>useContext(StudyCtx)
export function Btn({icon,styleType='normal',children,className='',...rest}:ButtonHTMLAttributes<HTMLButtonElement>&{icon?:Glyph;styleType?:'normal'|'primary'|'quiet'|'danger'|'ink'}){
 return <button type="button" className={'btn '+styleType+' '+className} {...rest}>{icon&&<Icon name={icon} size={17}/>}{children}</button>
}
export function Tool({icon,label,size=20,weight,children,...rest}:ButtonHTMLAttributes<HTMLButtonElement>&{icon:Glyph;label:string;size?:number;weight?:number}){
 return <button type="button" aria-label={label} title={label} {...rest}><Icon name={icon} size={size} weight={weight}/>{children}</button>
}
export function Modal({title,children,close,wide=false,actions,english=false}:{title:string;children:ReactNode;close:()=>void;wide?:boolean;actions?:ReactNode;english?:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{
  const dialog=ref.current!
  if(!dialog.open)dialog.showModal()
  return ()=>{dialog.close()}
 },[])
 return <dialog ref={ref} aria-label={title} className={'modal'+(wide?' wide':'')+(english?' modal-exam':'')} onCancel={e=>{e.preventDefault();close()}}>
  <header><h2>{title}</h2><Tool icon="cross" label={english?'Close':'关闭'} onClick={close}/></header>
  <div className="modal-body">{children}</div>
  {actions&&<footer>{actions}</footer>}
 </dialog>
}
export function Loading({children='正在读取本地数据…'}:{children?:ReactNode}){return <div className="loading" role="status"><i/>{children}</div>}
export function Empty({icon='file',title,children}:{icon?:Glyph;title:string;children?:ReactNode}){return <div className="empty"><Icon name={icon} size={29} weight={1.5}/><strong>{title}</strong>{children}</div>}
export function Title({children,subtitle,actions}:{children:ReactNode;subtitle?:ReactNode;actions?:ReactNode}){return <div className="page-title"><div><h1>{children}</h1>{subtitle&&<p>{subtitle}</p>}</div><div className="actions">{actions}</div></div>}
export function Progress({value,max=1}:{value:number;max?:number}){return <div className="progress" role="progressbar" aria-valuenow={value} aria-valuemax={max}><i style={{width:Math.min(100,max?value/max*100:0)+'%'}}/></div>}
export function Tabs<T extends string>({items,selected,change,label}:{items:[T,string][];selected:T;change:(k:T)=>void;label:string}){
 return <div className="seg" role="group" aria-label={label}>{items.map(([v,t])=><button type="button" key={v} aria-pressed={v===selected} onClick={()=>change(v)}>{t}</button>)}</div>
}
