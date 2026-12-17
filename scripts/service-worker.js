/* BUILD and FILES are injected by scripts/build-sw.mjs. Only application files
   and the original demo paper can enter this cache. All personal media is IDB. */
const root=new URL(self.registration.scope)
const pathURL=path=>new URL(path,root).href
const prefix='ielts-shell-'+root.pathname+'-'
const name=prefix+BUILD
const hashes=Object.fromEntries(Object.entries(FILES).map(([path,hash])=>[pathURL(path),hash]))
const hex=buf=>Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('')
async function verified(url){
 const r=await fetch(url,{cache:'no-store',credentials:'same-origin',redirect:'error'})
 if(!r.ok||!hashes[url])throw Error('Unavailable application file')
 const bytes=await r.arrayBuffer()
 if(hex(await crypto.subtle.digest('SHA-256',bytes))!==hashes[url])throw Error('Application checksum mismatch')
 const headers=new Headers(r.headers)
 for(const h of ['content-encoding','content-length','transfer-encoding'])headers.delete(h)
 headers.set('x-trainer-sha256',hashes[url])
 return new Response(bytes,{headers,status:200})
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const store=await caches.open(name)
 const urls=Object.keys(hashes)
 const clients=await self.clients.matchAll({includeUncontrolled:true,type:'window'})
 let done=0,next=0,failed
 function progress(status){
  for(const client of clients)if(client.url.startsWith(root.href)){
   try{client.postMessage({type:'TRAINER_CACHE',status,done,total:urls.length})}catch{}
  }
 }
 // Keep the connection busy without buffering a whole month of audio.
 // Wait for all writes to settle before discarding a failed build.
 async function worker(){
  while(!failed&&next<urls.length){
   const url=urls[next++]
   try{await store.put(url,await verified(url));done++;progress('loading')}
   catch(e){failed=e}
  }
 }
 progress('loading')
 await Promise.all([worker(),worker(),worker()])
 if(failed){await caches.delete(name);progress('failed');throw failed}
 progress('complete')
 // A running exam keeps its current version until the user applies the update.
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const old of await caches.keys())if(old.startsWith(prefix)&&old!==name)await caches.delete(old)
 await self.clients.claim()
})()))
self.addEventListener('message',event=>{
 if(event.data?.type==='APPLY')event.waitUntil(self.skipWaiting())
 if(event.data?.type==='VERIFY'||event.data?.type==='REPAIR')event.waitUntil((async()=>{
  const store=await caches.open(name)
  const missing=[]
  for(const url of Object.keys(hashes)){
   let r=await store.match(url)
   const checkBytes=event.data.type==='REPAIR'
   let ok=r&&r.headers.get('x-trainer-sha256')===hashes[url]
   if(ok&&checkBytes){
    try{ok=hex(await crypto.subtle.digest('SHA-256',await r.arrayBuffer()))===hashes[url]}catch{ok=false}
   }
   if(!ok&&checkBytes){
    try{await store.put(url,await verified(url));ok=true}catch{/* reconnect to repair a missing resource */}
   }
   if(!ok)missing.push(url)
  }
  event.ports[0]?.postMessage({ready:!missing.length,version:BUILD,missing})
 })())
})
async function range(response,header){
 const value=header.match(/^bytes=(\d*)-(\d*)$/i),content=await response.blob(),size=content.size
 const error=()=>new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}})
 if(!value||!value[1]&&!value[2])return error()
 const first=value[1]?Number(value[1]):Math.max(0,size-Number(value[2]))
 const last=value[1]&&value[2]?Math.min(size-1,Number(value[2])):size-1
 if(first<0||first>last||first>=size)return error()
 const headers=new Headers(response.headers)
 headers.set('Accept-Ranges','bytes');headers.set('Content-Range','bytes '+first+'-'+last+'/'+size);headers.set('Content-Length',String(last-first+1))
 return new Response(content.slice(first,last+1),{status:206,headers})
}
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url)
 if(req.method!=='GET'||u.origin!==root.origin||!u.pathname.startsWith(root.pathname))return
 const clean=u.origin+u.pathname
 if(clean===pathURL('local-catalog.json')){
  event.respondWith(fetch(req).catch(()=>new Response('{}',{headers:{'content-type':'application/json'}})));return
 }
 const url=clean===root.href?pathURL('index.html'):clean
 if(!hashes[url])return
 event.respondWith((async()=>{
  const store=await caches.open(name)
  let response=await store.match(url)
  if(!response){response=await verified(url);await store.put(url,response.clone())}
  const header=req.headers.get('range')
  return header?range(response,header):response
 })())
})
