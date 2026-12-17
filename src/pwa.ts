import {useEffect,useState} from 'react'
interface Installer extends Event{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
export type InstallState={secure:boolean;standalone:boolean;cached:boolean;waiting:boolean;install?:()=>Promise<void>;update:()=>Promise<void>;activate:()=>void;error?:string;progress?:number}
let promptEvent:Installer|undefined,installed=false
const changed=()=>window.dispatchEvent(new Event('trainer:pwa'))
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e as Installer;changed()})
window.addEventListener('appinstalled',()=>{installed=true;promptEvent=undefined;changed()})
const standalone=()=>installed||matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true
async function install(){
 if(!promptEvent)return
 await promptEvent.prompt();await promptEvent.userChoice;promptEvent=undefined;changed()
}
let registration:ServiceWorkerRegistration|undefined
export async function cacheReady(repair=false){
 if(!('serviceWorker' in navigator)||!navigator.serviceWorker.controller)return false
 return new Promise<boolean>(resolve=>{
  const channel=new MessageChannel(),timer=setTimeout(()=>{channel.port1.close();resolve(false)},repair?30000:5000)
  channel.port1.onmessage=e=>{clearTimeout(timer);resolve(e.data?.ready===true);channel.port1.close()}
  navigator.serviceWorker.controller?.postMessage({type:repair?'REPAIR':'VERIFY'},[channel.port2])
 })
}
export function usePWA():InstallState{
 const [state,set]=useState({cached:false,waiting:false,standalone:standalone(),install:promptEvent?install:undefined,error:'',progress:undefined as number|undefined})
 useEffect(()=>{
  let mounted=true,reloading=false
  const verify=async()=>{
   const cached=await cacheReady()
   if(mounted)set(s=>({...s,standalone:standalone(),cached,waiting:!!registration?.waiting,install:promptEvent?install:undefined}))
  }
  window.addEventListener('trainer:pwa',verify)
  function progress(event:MessageEvent){
   const d=event.data
   if(!mounted||d?.type!=='TRAINER_CACHE'||!(d.total>0)||!(d.done>=0&&d.done<=d.total))return
   set(s=>({...s,progress:d.status==='loading'?Math.floor(100*d.done/d.total):undefined,
    error:d.status==='failed'?'下载或校验未完成。请检查网络与可用空间，重新连接安装地址后检查更新。':''}))
  }
  navigator.serviceWorker?.addEventListener('message',progress)
  if(navigator.serviceWorker?.controller)void verify()
  if(import.meta.env.PROD&&window.isSecureContext&&'serviceWorker' in navigator){
   navigator.serviceWorker.addEventListener('controllerchange',()=>{if(reloading)location.reload();else void verify()})
   navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{
    registration=reg
    const watch=()=>reg.installing?.addEventListener('statechange',()=>void verify())
    reg.addEventListener('updatefound',watch);watch();void verify()
    navigator.serviceWorker.ready.then(()=>void verify())
   }).catch(async e=>{await verify();if(mounted&&!navigator.serviceWorker.controller)set(s=>({...s,error:String(e)}))})
  }
  const apply=()=>{reloading=true;registration?.waiting?.postMessage({type:'APPLY'})}
  window.addEventListener('trainer:apply',apply)
  return ()=>{mounted=false;navigator.serviceWorker?.removeEventListener('message',progress);window.removeEventListener('trainer:pwa',verify);window.removeEventListener('trainer:apply',apply)}
 },[])
 return {...state,secure:window.isSecureContext,update:async()=>{
  if(!registration)throw Error('当前地址未注册离线服务')
  await registration.update();changed()
 },activate:()=>window.dispatchEvent(new Event('trainer:apply'))}
}
