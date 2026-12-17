/** Serve only the packaged app. The separate private pack is bound to the
 * loopback listener and is never part of the LAN file map. No npm install is
 * necessary to launch a prebuilt copy. */
import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {createHash} from 'node:crypto'
import {readFileSync,createReadStream,existsSync,statSync,realpathSync,mkdirSync,writeFileSync,unlinkSync} from 'node:fs'
import {dirname,join,extname,resolve,sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import QR from './qr.cjs'
const project=dirname(dirname(fileURLToPath(import.meta.url))),root=realpathSync(join(project,'dist'))
const cli=process.argv.slice(2)
const port=cli.includes('--port')?Number(cli[cli.indexOf('--port')+1]):4173
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('无效端口')
// The authenticated Cloud preview serves exactly the public app file list.
const preview=cli.includes('--cloud-preview')
const previewHost=process.env.CODEX_PREVIEW_HOST
if(preview&&(!previewHost||!/^[a-z0-9.-]+$/.test(previewHost)||!cli.includes('--no-private')))throw Error('Cloud preview requires an exact hostname and --no-private')
const loop='http://localhost:'+port+'/'
const index=join(root,'index.html'),privatePack=join(project,'..','题库','剑桥雅思18-21-个人题库.zip')
const ip=Object.entries(networkInterfaces()).sort(([a],[b])=>a==='en0'?-1:b==='en0'?1:a.localeCompare(b))
 .filter(([name])=>/^(en|eth|wlan|Wi-Fi|Ethernet)/i.test(name)).flatMap(([,a])=>a??[])
 .find(n=>!n.internal&&n.family==='IPv4'&&/^(192\.168\.|10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/.test(n.address))?.address
const narrationPack=join(project,'..','精听朗读','剑桥18-21-原文合成朗读-仅供练习.zip')
const hasPrivate=!cli.includes('--no-private')&&existsSync(privatePack)
const catalog=()=>hasPrivate?{narrationBytes:existsSync(narrationPack)?statSync(narrationPack).size:0,version:createHash('sha256').update(readFileSync(privatePack)).digest('hex'),papers:[20,21,19,18].flatMap(b=>[1,2,3,4].map(t=>({id:'C'+b+'-T'+t,title:'Cambridge IELTS '+b+' · Test '+t,book:'C'+b})))}:{}
const mime={'.mp3':'audio/mpeg','.txt':'text/plain; charset=utf-8','.html':'text/html; charset=utf-8','.webmanifest':'application/manifest+json','.json':'application/json','.png':'image/png','.zip':'application/zip','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'}
function handle(local){
 return function(req,res){
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; worker-src 'self' blob:; frame-ancestors 'none'; form-action 'none'")
  const reject=(code=404)=>{res.statusCode=code;res.end('Resource unavailable')}
  const host=req.headers.host
  const previewHosts=preview?[previewHost,previewHost+':443',previewHost+':'+port,'localhost:'+port,'127.0.0.1:'+port,...Object.values(networkInterfaces()).flatMap(items=>(items??[]).filter(n=>n.family==='IPv4').map(n=>n.address+':'+port))]:[]
  if(preview?!previewHosts.includes(host):!(local?['localhost','127.0.0.1','[::1]']:[ip]).some(h=>host===h+':'+port))return reject(403)
  if(req.method!=='GET'&&req.method!=='HEAD')return reject(405)
  const target=req.url.split('?')[0]
  if(!target.startsWith('/')||target.includes('%')||target.includes('..')||target.includes('\\'))return reject()
  const personal=local&&hasPrivate&&(target==='/local-catalog.json'||target==='/local-bank.zip'||target==='/local-narration.zip')
  let file
  if(personal){
   if(req.headers['sec-fetch-site']!=='same-origin'||req.headers['sec-fetch-mode']==='navigate')return reject(403)
   if(target==='/local-catalog.json'){res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(catalog()));return}
   file=target==='/local-narration.zip'?narrationPack:privatePack
   if(!existsSync(file))return reject()
  }else{
   if(!/^\/(?:index\.html|local-catalog\.json|manifest\.webmanifest|sw\.js|(?:icon-192|icon-512|maskable-512)\.png|original\.zip|licenses\.txt|daily\/(?:modules\.json|[0-9]{2}\.mp3)|assets\/[a-zA-Z0-9_-]+\.(?:css|js))?$/.test(target))return reject()
   file=target==='/'?index:join(root,target)
   if(!existsSync(file)||!realpathSync(file).startsWith(root+sep))return reject()
  }
  try{
   const size=statSync(file).size
   res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream')
   res.setHeader('Accept-Ranges','bytes')
   let start=0,end=size-1
   if(req.headers.range){
    const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
    if(!match||!match[1]&&!match[2])return reject(416)
    start=match[1]?+match[1]:Math.max(0,size-Number(match[2]))
    if(match[1]&&match[2])end=Math.min(end,+match[2])
    if(start>end||start>=size){res.setHeader('Content-Range','bytes */'+size);return reject(416)}
    res.statusCode=206
    res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
   }
   res.setHeader('Content-Length',end-start+1)
   if(req.method==='HEAD'){res.end();return}
   const stream=createReadStream(file,{start,end})
   stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res)
  }catch{reject()}
 }
}
async function makeQR(url){
  const dir=join(project,'docs');mkdirSync(dir,{recursive:true})
  const data=await QR.toBuffer(url,{width:580,margin:4,errorCorrectionLevel:'Q',color:{dark:'#10223b',light:'#ffffff'}})
  writeFileSync(join(dir,'LAN-QR.png'),data)
  writeFileSync(join(dir,'LAN.txt'),url+'\n')
  if(cli.includes('--open')&&process.platform==='darwin')spawn('/usr/bin/open',[join(dir,'LAN-QR.png')],{stdio:'ignore',detached:true}).unref()
}
const listeners=[]
async function listen(address,local){
 const srv=createServer(handle(local))
 await new Promise((resolve,reject)=>{srv.once('error',reject);srv.listen({host:address,port,ipv6Only:true},resolve)})
 listeners.push(srv)
}
const open=()=>{if(cli.includes('--open')&&process.platform==='darwin')spawn('/usr/bin/open',[loop],{stdio:'ignore',detached:true}).unref()}
if(preview){
 await listen('0.0.0.0',false)
 console.log('Authenticated preview · application files only · '+port)
}else{
try{
 await listen('127.0.0.1',true)
 await listen('::1',true).catch(()=>{})
}catch(e){
 if(e.code==='EADDRINUSE'){
  const ok=await fetch(loop,{signal:AbortSignal.timeout(2400)}).then(r=>r.text()).then(t=>t.includes('IELTS TRAINER')).catch(()=>false)
  if(ok){
   console.log('IELTS TRAINER 已在运行。',loop)
   if(ip&&!cli.includes('--local-only')){
    const url='http://'+ip+':'+port+'/'
    const available=await fetch(url,{signal:AbortSignal.timeout(1800)}).then(r=>r.text()).then(t=>t.includes('IELTS TRAINER')).catch(()=>false)
    if(available){console.log('同一 Wi-Fi 体验',url);await makeQR(url);open();process.exit(0)}
   }else{open();process.exit(0)}
  }else{console.error('已有其他程序占用端口 '+port);process.exit(1)}
 }
 if(e.code!=='EADDRINUSE'){console.error('无法启动本机服务器。请检查端口 '+port+' 是否被占用。',e.message);process.exit(1)}
}
console.log('IELTS TRAINER  |  Mac / USB',loop,hasPrivate?'（本机可导入私人题库）':'（独立应用）')
if(ip&&!cli.includes('--local-only')){
 const url='http://'+ip+':'+port+'/'
 try{
  await listen(ip,false)
  console.log('同一 Wi-Fi 体验',url,'（仅应用及原创卷）')
  await makeQR(url)
 }catch(e){console.warn('局域网服务未启动或二维码无法写入。',e.message)}
}else if(!cli.includes('--local-only'))console.warn('未找到私有局域网 IPv4 地址。可使用本机或 USB 安装方式。')
console.log('按 Control + C 可结束服务。')
open()
}
function close(){for(const s of listeners){s.close();s.closeAllConnections()}}
process.on('SIGINT',close);process.on('SIGTERM',close)
