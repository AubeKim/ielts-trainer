/**
 * Isolated Chromium check for speech output and the native fallback.
 * After a build, run node tests/audio-output.mjs. No private files required.
 * The unsupported-context case is injected only after the actual tone test.
 */
import {launch,server,clean,context,openExam,boot,click,check,report} from './harness.mjs'

const browser=await launch()
try{
 const {url}=await server(false)
 for(const fallback of [false,true]){
  const ctx=await context(browser)
  const page=await ctx.newPage()
  await boot(page,url)
  await openExam(page,{id:'ORIG-T1',s:'L'})
  const debug=await ctx.newCDPSession(page)
  const trace=[]
  debug.on('WebAudio.audioNodeCreated',({node})=>trace.push(node.nodeType))
  debug.on('WebAudio.contextCreated',({context})=>trace.push({buffer:context.callbackBufferSize,sampleRate:context.sampleRate}))
  await debug.send('WebAudio.enable')
  if(fallback)await page.evaluate(()=>{
   window.AudioContext=class extends AudioContext {
    constructor(options){
     if(options)throw Error('buffer hint unsupported')
     super()
    }
   }
  })
  await ctx.setOffline(true)
  await click(page,'Play')
  await page.waitForFunction(()=>document.querySelector('audio')?.currentTime>1.3)
  const output=await page.locator('.exam audio').evaluate(a=>({
   position:a.currentTime,rate:a.playbackRate,volume:a.volume,offline:!navigator.onLine
  }))
  console.log({fallback,output,trace})
  check(output.position>1&&output.rate===1&&output.offline,'Offline playback active')
  check(trace.some(t=>typeof t==='string'&&t.includes('MediaElement'))===!fallback,'Output path selected correctly')
  await ctx.close()
 }
 check(!report.errors.length,'No uncaught errors')
}finally{
 await browser.close()
 await clean()
}
