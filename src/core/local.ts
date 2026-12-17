import {recoverMini} from '../daily/journal'
import {db,recover} from './db'
import {expired,finish,following} from './session'
import {commitSection} from './db'
import {audit} from './audit'
import {loadPack} from './portable'

export type LocalPack={version:string;narrationBytes?:number;papers:{id:string;title:string;book:string}[]}
export const isLoopback=()=>['localhost','127.0.0.1','[::1]'].includes(location.hostname)
export async function localCatalog():Promise<LocalPack|undefined>{
 if(!isLoopback()||import.meta.env.DEV||!navigator.onLine)return
 try{
  const res=await fetch('./local-catalog.json',{cache:'no-store',signal:AbortSignal.timeout(2400)})
  if(!res.ok)return
  const pack=await res.json() as LocalPack
  if(pack?.version&&Array.isArray(pack?.papers))return pack
 }catch{/* disconnected after installation */}
}
export async function expirePending(){
 const list=await db.attempts.where('finished').equals(0).toArray()
 for(let item of list){
  if(!expired(item))continue
  const paper=await db.papers.get(item.paperId)
  if(!paper)continue
  while(expired(item)){
   const result=finish({...item,paused:true},paper,'timeout')
   const next=await commitSection(result,following(result,paper))
   if(!next)break
   item=next
  }
 }
}
export async function boot(status:(s:string)=>void){
 await db.open()
 // Bring version-1 libraries up to date from their source data.
 if((await db.papers.count())!==(await db.library.count())){
  for(const p of await db.papers.toArray())await db.library.put(audit(p))
 }
 await recover();await recoverMini();await expirePending()
 const messages:string[]=[]
 if(!await db.meta.get('starter')&&!await db.meta.get('removed:ORIG')){
  try{
   status('正在验证内置题目和本地录音…')
   await loadPack('./original.zip',undefined,'1')
  }catch(e){messages.push('未载入原创卷，可在题库中重试。'+String(e))}
 }
 if(isLoopback()&&!await db.meta.get('private-loaded')){
  const pack=await localCatalog()
  if(pack){
   try{
    status('正在核验个人题库、题图和写作评分描述…')
    const result=await loadPack('./local-bank.zip')
    await db.meta.put({id:'private-loaded',value:pack.version})
    messages.push('已在这台设备导入 '+result.count+' 套个人试卷。')
   }catch(e){messages.push('个人题库导入失败，可手动导入。'+String(e))}
  }
 }
 return messages.join(' ')
}
