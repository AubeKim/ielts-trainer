/** Verify a running installation. No changes are made to connected Android devices. */
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {authorizedDevice,forward} from '../scripts/android.mjs'
import {check,report,project,launch,context,assert,boot,openExam,submit,shot,click,stored,field,value,clean,home} from './harness.mjs'
const lan=readFileSync(join(project,'docs/LAN.txt'),'utf8').trim()
const loop='http://localhost:4173/'
const get=async(url,path,options)=>fetch(new URL(path,url),{signal:AbortSignal.timeout(6000),...options})
const mustReject=(list)=>assert.throws(()=>authorizedDevice('List of devices attached\n'+list))
for(const row of ['','test1 unauthorized','test1 offline','test1 device\ntest2 device','emulator-5554 device','192.0.2.1:5555 device'])mustReject(row)
check(true,'USB helper rejects empty, offline, unauthorized, ambiguous, emulator and network-only ADB lists')
const calls=[]
let mapped=''
function fake(cmd){
 calls.push(cmd.join(' '))
 if(cmd[0]==='devices')return 'List of devices attached\nTESTONLY\tdevice usb:20001\n'
 if(cmd[0]!=='-s'||cmd[1]!=='TESTONLY')throw Error('wrong target')
 if(cmd[2]==='shell')return 'Starting: Intent'
 if(cmd[3]==='--list')return mapped
 if(cmd[3]==='--no-rebind'){mapped='UsbFfs tcp:4173 tcp:4173\n';return ''}
 throw Error('unapproved command')
}
assert.equal(forward(fake),true)
assert.equal(forward(fake),true)
assert.equal(calls.filter(s=>s.includes('--no-rebind')).length,1)
assert.ok(calls.some(s=>s.endsWith('http://localhost:4173/ com.android.chrome')))
mapped='UsbFfs tcp:4173 tcp:8800\n'
assert.throws(()=>forward(fake),/已有其他转发/)
check(true,'Mock ADB command sequence verifies reverse mapping, protects existing routes, and requests Chrome localhost')
const saved=await get(loop,'/')
const online=await get(lan,'/')
check(saved.ok&&online.ok&&await saved.text()===await online.text(),'Localhost and current Wi-Fi serve the same production build',lan)
const routes=['local-bank.zip','local-narration.zip','package.json','src/main.tsx','docs/LAN.txt','references/reading-start.png','scripts/serve.mjs','outputs/','bank.json','materials/']
for(const target of routes){
 const response=await get(lan,target,{headers:{'Sec-Fetch-Site':'same-origin'}})
 assert.equal(response.status,404,'LAN must not serve '+target)
}
check((await get(loop,'local-bank.zip')).status===403&&Object.keys(await (await get(lan,'local-catalog.json')).json()).length===0,'LAN rejects private pack and project paths. Direct navigation cannot download the loopback bank.',routes)
const sample=await get(lan,'original.zip',{headers:{Range:'bytes=30-77'}})
const sub=Buffer.from(await sample.arrayBuffer())
check(sample.status===206&&sub.equals(readFileSync(join(project,'dist/original.zip')).subarray(30,78)),'HTTP byte range is exact')
const browser=await launch()
try{
 const ctx=await context(browser,{hasTouch:true,isMobile:true,viewport:{width:1180,height:820}})
 const p=await ctx.newPage()
 await boot(p,lan,false)
 check(!await p.evaluate(()=>isSecureContext)&&!(await p.evaluate(()=>'serviceWorker' in navigator))&&await p.locator('.net').innerText()==='局域网体验','LAN HTTP is correctly labeled online-only and no secure-context claim is made')
 check((await stored(p,'library')).length===1&&(await stored(p,'media')).length===4,'LAN auto-installs original data only')
 await shot(p,'lan-experience')
 await openExam(p,{id:'ORIG-T1',s:'R'})
 await p.getByRole('radio').first().tap();await submit(p)
 await p.locator('.raw-score').waitFor()
 check((await stored(p))[0].marks.length===40,'Wi-Fi host supports real reading, touch and grading')
 await home(p)
 await openExam(p,{id:'ORIG-T1',s:'L',mode:'practice'})
 await click(p,'Play');await p.waitForFunction(()=>document.querySelector('audio')?.currentTime>.3)
 check(true,'Wi-Fi host plays local audio')
 await ctx.close()
 const secure=await context(browser)
 const local=await secure.newPage()
 await boot(local,loop)
 const count=(await stored(local,'library')).length
 const state=await local.evaluate(()=>({secure:isSecureContext,sw:navigator.serviceWorker.controller?.state}))
 check(count===17&&state.secure&&state.sw==='activated','Real port 4173 on localhost installs all private papers and controls page',{count,...state})
 await secure.close()
}finally{await browser.close();await clean()}
assert.equal(report.errors.length,0,JSON.stringify(report.errors))
report.finished=new Date().toISOString()
writeFileSync(join(project,'docs/deployment-results.json'),JSON.stringify(report,null,2))
