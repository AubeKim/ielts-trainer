/** Simulate a clean installation with no local catalog, then import manually and go offline. */
import {launch,context,server,boot,click,stored,clean,check,report,home,privateFile,shot} from './harness.mjs'
let browser
try {
 const app=await server(false)
 browser=await launch()
 const ctx=await context(browser,{hasTouch:true,viewport:{width:1180,height:820}})
 const p=await ctx.newPage()
 await p.clock.setFixedTime(new Date('2026-12-18T07:00:00Z'))
 await boot(p,app.url)
 check((await stored(p,'library')).length===1,'Only original material is preloaded')
 await click(p,'题库训练')
 await p.locator('input[aria-label="选择题库文件"]').setInputFiles(privateFile)
 await p.getByRole('button',{name:'确认导入'}).click({timeout:60000})
 await p.getByText(/本机已保存 16 套真题/).waitFor({timeout:50000})
 await home(p)
 await ctx.setOffline(true)
 const res=await p.reload({waitUntil:'domcontentloaded'})
 await p.locator('.today-steps.tests button').first().waitFor({timeout:30000})
 check(res.fromServiceWorker()&&(await stored(p,'library')).length===17,'Manual import survives disconnection')
 const titles=await p.locator('.today-steps.tests button').allInnerTexts()
 console.log(titles)
 check(titles.length===4,'D1 shows four choices')
 const bytes=await p.evaluate(async()=>{
  const units=await (await fetch('./daily/modules.json')).json()
  const a=new Audio('./daily/01.mp3')
  a.muted=true
  await a.play()
  await new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('Playback timed out')),15000);a.ontimeupdate=()=>{if(a.currentTime>.3){a.pause();clearTimeout(t);ok()}}})
  return [units.length,a.duration]
 })
 check(bytes[1]>45,'First daily recording plays offline',bytes)
 await shot(p,'cloud-first-day')
 check(report.errors.length===0,'No console or page errors',report.errors)
 await ctx.close()
}finally{await browser?.close();await clean()}
