/** Isolated deployment fixture. No change to system DNS, interfaces or the installed app. */
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {constants,copyFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync} from 'node:fs'
import {request} from 'node:http'
import {basename,join,resolve,sep} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'
import {fileURLToPath} from 'node:url'
import png from 'pngjs'
import QR from 'qrcode'
import {chromium} from 'playwright'
import {browserOptions} from './engine.mjs'

const simulatedIP='192.168.65.123'
const project=fileURLToPath(new URL('../',import.meta.url))
const root=resolve(project,'../../work/deploy-test')

// harness.mjs reads the screenshot destination during module initialization.
export function prepareOutputs(){
 process.env.TRAINER_REPORT_DIR||=join(root,'reports')
 process.env.TRAINER_SHOT_DIR||=join(root,'screenshots')
 process.env.TRAINER_TEST_DIR||=root
 for(const dir of [root,process.env.TRAINER_REPORT_DIR,process.env.TRAINER_SHOT_DIR]){
  mkdirSync(dir,{recursive:true})
  const path=realpathSync(dir)
  for(const name of ['docs','screenshots']){
   assert.ok(!(path+sep).startsWith(resolve(project,name)+sep),'Isolated runs require a separate output directory')
  }
 }
}

function verifyQR(app,lan,check){
 assert.equal(readFileSync(join(app,'docs/LAN.txt'),'utf8').trim(),lan)
 const {width,height,data}=png.PNG.sync.read(readFileSync(join(app,'docs/LAN-QR.png')))
 assert.equal(width,580)
 assert.equal(height,580)
 // Compare every cell and the quiet zone with the expected URL, independent
 // of the generated text file and PNG compression settings.
 const {modules}=QR.create(lan,{errorCorrectionLevel:'Q'})
 const span=modules.size+8
 const center=i=>Math.floor((i+.5)*width/span)
 for(let row=0;row<span;row++)for(let col=0;col<span;col++){
  const inside=row>=4&&col>=4&&row<span-4&&col<span-4
  const dark=inside&&!!modules.get(row-4,col-4)
  const offset=4*(width*center(row)+center(col))
  assert.equal(data[offset+3],255)
  assert.equal(data[offset]<128,dark,'QR mismatch at '+row+','+col)
 }
 check(true,'模拟局域网 · Generated LAN.txt and QR matrix match the expected URL',{lan,width,height,cells:modules.size})
}

// Node fetch may replace the explicit Host header. Use a fixed socket
// destination and keep the original authority, including on browser requests.
function loopbackGet(address,port,host,path,{headers={},method='GET'}={}){
 return new Promise((resolve,reject)=>{
  const req=request({hostname:address,port,path,method,headers:{Host:host,...headers},
   agent:false,signal:AbortSignal.timeout(15000)},res=>{
   const chunks=[]
   res.on('data',chunk=>chunks.push(chunk))
   res.on('error',reject)
   res.on('end',()=>{
    const headers=new Headers(res.headers)
    for(const key of ['connection','keep-alive','transfer-encoding'])headers.delete(key)
    const body=method==='HEAD'||[204,304].includes(res.statusCode)?null:Buffer.concat(chunks)
    resolve(new Response(body,{status:res.statusCode,headers}))
   })
  })
  req.on('error',reject)
  req.end()
 })
}

export async function isolatedDeployment({privateFile,freshPort,check},verify){
 const temp=mkdtempSync(join(root,'run-'))
 const app=join(temp,'app')
 let child
 try{
  mkdirSync(join(app,'scripts'),{recursive:true})
  for(const name of ['serve.mjs','qr.cjs'])copyFileSync(join(project,'scripts',name),join(app,'scripts',name))
  cpSync(join(project,'dist'),join(app,'dist'),{recursive:true,mode:constants.COPYFILE_FICLONE})
  // The actual pack stays outside the web root and is never copied.
  assert.ok(existsSync(privateFile),'Private pack required for localhost checks')
  mkdirSync(join(temp,'题库'))
  symlinkSync(privateFile,join(temp,'题库',basename(privateFile)))
  const port=await freshPort()
  const lan='http://'+simulatedIP+':'+port+'/',loop='http://localhost:'+port+'/'
  const preload=new URL('./deploy-loopback.mjs',import.meta.url)
  child=spawn(process.execPath,['--import',preload.href,'scripts/serve.mjs','--port',String(port)],
   {cwd:app,stdio:['ignore','ignore','inherit','ipc']})
  let spawnError
  child.on('error',e=>{spawnError=e})
  for(let i=0;i<100&&!existsSync(join(app,'docs/LAN.txt'));i++){
   if(spawnError)throw spawnError
   if(child.exitCode!==null||child.signalCode)throw Error('Isolated serve.mjs stopped before generating the QR')
   await delay(100)
  }
  verifyQR(app,lan,check)
  const get=(url,path,options)=>{
   assert.ok(url===lan||url===loop)
   return loopbackGet(url===lan?'127.0.0.2':'127.0.0.1',port,new URL(url).host,'/'+path.replace(/^\//,''),options)
  }
  for(const [url,other] of [[lan,loop],[loop,lan]]){
   assert.equal((await get(url,'/',{headers:{Host:new URL(other).host}})).status,403)
  }
  check(true,'模拟局域网 · Both listeners reject the other listener’s Host header')
  const launch=()=>chromium.launch({...browserOptions(),headless:true,args:['--mute-audio',
   '--host-resolver-rules=MAP '+simulatedIP+' 127.0.0.2, MAP localhost 127.0.0.1, MAP * ~NOTFOUND']})
  // Route the LAN page through the same HTTP listener without sending
  // packets to a LAN IP, even if a browser bypasses DNS for IP literals.
  const routeLAN=ctx=>ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url())
   if(url.protocol==='blob:'||url.protocol==='data:')return route.continue()
   if(url.origin!==new URL(lan).origin||!['GET','HEAD'].includes(req.method()))return route.abort()
   const headers={}
   for(const [key,value] of Object.entries(req.headers())){
    if(['range','sec-fetch-mode','sec-fetch-site'].includes(key))headers[key]=value
   }
   const res=await get(lan,url.pathname+url.search,{method:req.method(),headers})
   return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())})
  })
  await verify({lan,loop,get,launch,routeLAN})
 }finally{
  if(child?.pid&&child.exitCode===null&&!child.signalCode){
   const ended=once(child,'exit')
   child.kill('SIGTERM')
   if(!await Promise.race([ended.then(()=>true),delay(2000,false,{ref:false})])){
    child.kill('SIGKILL')
    await ended
   }
  }
  rmSync(temp,{recursive:true,force:true})
 }
}
