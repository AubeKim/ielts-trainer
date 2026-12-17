/** User-initiated USB helper. Only one authorized USB device is targeted.
 * No downloads, system setting changes, app installs or replacement mappings. */
import {existsSync,readFileSync} from 'node:fs'
import {execFileSync,spawn} from 'node:child_process'
import {homedir} from 'node:os'
import {join,dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {setTimeout as delay} from 'node:timers/promises'

const self=fileURLToPath(import.meta.url),project=dirname(dirname(self))
const url='http://localhost:4173/',mapping='tcp:4173'
export function findAdb(){
 const bin=process.platform==='win32'?'adb.exe':'adb'
 const places=[process.env.ANDROID_HOME,process.env.ANDROID_SDK_ROOT,join(homedir(),'Library/Android/sdk'),join(homedir(),'Downloads'),project]
 for(const base of places.filter(Boolean)){
  const candidate=join(base,'platform-tools',bin)
  if(existsSync(candidate))return candidate
 }
 try{return execFileSync(bin==='adb'?'which':'where',[bin],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim().split('\n')[0]}catch{return ''}
}
export function authorizedDevice(list){
 const attached=list.split('\n').map(line=>line.trim().split(/\s+/)).filter(([serial,s])=>serial&&s&&serial!=='List'&&!serial.startsWith('*')&&!serial.includes(':')&&!serial.startsWith('emulator-')&&!serial.includes('._adb-'))
 if(!attached.length)throw Error('未看到 USB 平板。请用可传数据的线连接，打开平板的 USB 调试，解锁并允许本机调试。')
 if(attached.length!==1)throw Error('检测到多个 USB 设备，请只连接要安装的那一台平板。')
 if(attached[0][1]!=='device')throw Error('平板状态为 '+attached[0][1]+'。请解锁，确认信任自己的 Mac，再重新运行。')
 return attached[0][0]
}
export function forward(run){
 const serial=authorizedDevice(run(['devices','-l']))
 const cmd=(...args)=>run(['-s',serial,...args])
 const current=()=>cmd('reverse','--list').trim().split('\n').map(s=>s.trim().split(/\s+/)).find(row=>row.at(-2)===mapping)
 const prior=current()
 if(prior&&prior.at(-1)!==mapping)throw Error('平板的 4173 端口已有其他转发。未改动已有设置。')
 if(!prior)cmd('reverse','--no-rebind',mapping,mapping)
 if(current()?.at(-1)!==mapping)throw Error('未能确认端口映射，请查看 INSTALL_ANDROID.md 的 Chrome 端口转发方法。')
 try{
  const log=cmd('shell','am','start','-a','android.intent.action.VIEW','-d',url,'com.android.chrome')
  return !/(error|exception|denied|unable)/i.test(log)
 }catch{return false}
}
async function status(){
 try{
  const index=await fetch(url,{signal:AbortSignal.timeout(2000)})
  return index.ok&&(await index.text())===readFileSync(join(project,'dist/index.html'),'utf8')
 }catch{return false}
}
const manual=()=>{
 console.log('\n无需 ADB 的连接方法')
 console.log('1. 用 USB 数据线连接平板与 Mac，按指南启用 USB 调试并允许这台 Mac。')
 console.log('2. 在 Mac Chrome 地址栏输入 chrome://inspect/#devices')
 console.log('3. 选中 Discover USB devices，点 Port forwarding…')
 console.log('4. 左边填 4173，右边填 localhost:4173，勾选 Enable port forwarding 并点 Done。')
 console.log('5. 在平板的普通 Chrome 窗口打开 '+url)
}
function finish(){
 console.log('\n在平板打开“设置与备份”，点“检查全部资源”。')
 console.log('核对安全上下文、应用外壳以及 17 套试卷。通过 Chrome 菜单安装到主屏幕。')
 console.log('先从图标启动一次，再拔 USB、关 Wi-Fi、关掉应用，从图标重开，验证离线播放与交卷。')
 console.log('结束后可关闭 USB 调试。手册见 INSTALL_ANDROID.md。')
}
export async function main(){
 process.chdir(project)
 const adb=findAdb()
 console.log('IELTS TRAINER　·　Android 首次安装')
 console.log('本机 ADB　'+(adb||'尚未安装，可使用 Chrome 的端口转发'))
 if(process.argv.includes('--check')){
  console.log('应用构建　'+(existsSync('dist/sw.js')?'已找到':'缺少构建'))
  console.log('本机应用　'+(await status()?'已启动':'尚未启动或为另一版本'))
  console.log('仅检查本机，没有访问平板。')
  return
 }
 let child
 if(!await status()){
  child=spawn(process.execPath,['scripts/serve.mjs','--local-only'],{cwd:project,stdio:'inherit'})
  for(let i=0;i<60&&!await status();i++)await delay(130)
  if(!await status()){child.kill('SIGTERM');throw Error('无法在 4173 端口启动当前应用，请确认端口未被其他程序占用。')}
 }
 console.log('Mac 本机服务已运行，请保留服务窗口直至离线检查完成。')
 if(adb){
  try{
   const opened=forward(args=>execFileSync(adb,args,{encoding:'utf8',timeout:20000,stdio:['ignore','pipe','pipe']}))
   console.log('已确认 USB 转发。'+(opened?'已请求平板打开 Chrome。':'如未打开，请在平板 Chrome 手动输入 '+url))
  }catch(e){console.error(e.message);manual()}
 }else manual()
 finish()
 if(child)console.log('\n首次安装期间请保持此窗口打开，完成后可按 Control + C 结束。')
}
if(process.argv[1]&&resolve(process.argv[1])===self)main().catch(e=>{console.error(e.message);process.exitCode=1})
