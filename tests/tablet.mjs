import {btn,click,check,assert,report,openExam,start,submit,home,leave,boot,nav,number,field,value,stored,shot,geometry,sharedMetrics,closeToast,fillRange} from './harness.mjs'
const sizes=[[1024,600],[1024,768],[1180,820],[1280,800],[1366,768],[1440,900],[1920,1080],[820,1180],[768,1024],[600,1024]]
const mobile={isMobile:true,hasTouch:true,deviceScaleFactor:1,userAgent:'Mozilla/5.0 (Linux; Android 15; Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'}
async function resize(p,[width,height]){
 await p.setViewportSize({width,height})
 await p.waitForFunction(([w,h])=>Math.abs(window.innerWidth-w)<2&&Math.abs(window.innerHeight-h)<2,[width,height])
 await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))
}
async function inspectLayout(p,name){
 const status=await p.evaluate(()=>{
  function rect(s){const el=document.querySelector(s);if(!el)return null
   const {x,y,width,height}=el.getBoundingClientRect()
   return {x,y,width,height,right:x+width,bottom:y+height}
  }
  const header=rect('.exam-header'),footer=rect('.exam-footer'),divider=rect('.divider'),timer=rect('.timer'),tools=rect('.exam-tools'),canvas=rect('.exam-split'),right=rect('.question-pane'),left=rect('.paper-text'),button=rect('.review-check')
  const root=document.documentElement
  const warnings=[]
  if(root.scrollWidth>innerWidth+2)warnings.push('global horizontal overflow')
  if(header){
   if(header.y<-.5||header.height<37)warnings.push('header')
   if(Math.abs(footer.bottom-innerHeight)>1||footer.height<40||button.right>innerWidth+1)warnings.push('footer')
   if(timer.right>tools.x+1)warnings.push('timer collides with controls')
   if(!right||right.height<100||right.width<250||right.bottom>footer.y+1)warnings.push('right pane')
   if(left&&(left.height<75||left.width<200))warnings.push('left pane')
   if(divider&&innerWidth>720&&Math.abs(divider.x-innerWidth/2)>1)warnings.push('split ratio')
   if(divider&&innerWidth<=720&&divider.width<innerWidth-1)warnings.push('portrait stack')
   const nav=document.querySelector('.numbers')
   if(nav.clientWidth<280)warnings.push('question navigation')
  }
  return {w:innerWidth,h:innerHeight,coarse:matchMedia('(pointer:coarse)').matches,header,footer,timer,tools,canvas,right,left,divider,button,warnings}
 })
 report.metrics[name]=status
 assert.ok(status.coarse)
 return status.warnings.map(x=>name+' '+x)
}
async function gesture(cdp,x,y,endX=x,endY=y,ms=0){
 const send=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:Math.round(x),y:Math.round(y),radiusX:3,radiusY:3,force:.6,id:1}]})
 await send('touchStart',x,y)
 if(ms)await new Promise(r=>setTimeout(r,ms))
 if(endX!==x||endY!==y)for(let i=1;i<=12;i++){
  await send('touchMove',x+(endX-x)*i/12,y+(endY-y)*i/12)
  await new Promise(r=>setTimeout(r,12))
 }
 await send('touchEnd',endX,endY)
}
async function layouts(p,ctx,{main}){
 await boot(p,main)
 const issues=[]
 for(const size of sizes){
  await resize(p,size);issues.push(...await inspectLayout(p,'home-'+size.join('x')))
 }
 await resize(p,[1280,800])
 for(const s of ['R','W','L']){
  await openExam(p,{id:s==='R'?'C20-T1':s==='W'?'C20-T2':'ORIG-T1',s,mode:s==='L'?'practice':'mock'})
  for(const size of sizes){
   const label='tablet-'+s+'-'+size.join('x')
   await resize(p,size)
   issues.push(...await inspectLayout(p,label))
   if(s==='R'||[600,1024,1280,1920].includes(size[0])&&size[1]!==768)await shot(p,label)
  }
  await resize(p,[1280,800])
  if(s==='R'){
   await p.getByRole('radio').nth(1).tap();await number(p,7).tap();await field(p,7).fill('bulbs')
   await resize(p,[600,1024])
   const sep=await p.locator('.divider').boundingBox()
   check(sep.width>500&&await field(p,7).inputValue()==='bulbs','Portrait rotation keeps typed answer and stacks reading panels')
   await resize(p,[1024,600])
   check(await field(p,7).inputValue()==='bulbs'&&await p.getByRole('radio').nth(1).isChecked(),'Landscape rotation restores same selection and answer')
  }
  if(s==='W'){
   const el=p.locator('.editor textarea')
   const text=Array.from({length:45},(_,i)=>'Example line '+(i+1)+' with several words.').join('\n')
   await el.tap();await el.fill(text);await el.press('End')
   await resize(p,[1024,354]);await el.press('End');await p.keyboard.type(' Last.')
   await p.waitForTimeout(300)
   const visible=await el.evaluate(el=>{
    const rect=el.getBoundingClientRect()
    return {start:rect.top,bottom:rect.bottom,foot:document.querySelector('.exam-footer').getBoundingClientRect().top,scrolled:el.scrollTop,atEnd:el.selectionEnd===el.value.length,tail:el.scrollHeight-el.scrollTop-el.clientHeight}
   })
   await shot(p,'tablet-keyboard-resize')
   check(visible.start>=34&&visible.bottom<=visible.foot+2&&visible.atEnd&&visible.tail<30,'Reduced viewport for soft keyboard keeps long essay caret visible',visible)
   await resize(p,[1280,800])
   assert.equal(await el.inputValue(),text+' Last.')
  }
  await submit(p)
  await home(p)
 }
 console.log('Layout warnings',issues)
 check(!issues.length,'Ten tablet viewports × dashboard and three exam sections without clipped navigation or timer overlap',issues)
}
async function touch(p,ctx,{main}){
 await boot(p,main)
 await openExam(p,{id:'C20-T3'})
 await nav(p,2).tap()
 const option=p.locator('.match-option').first(),target=p.locator('.heading-slot .match-target').first()
 await option.tap();await target.tap()
 check((await target.innerText()).includes((await option.innerText()).slice(-8)),'Touch alternative selects a heading, then places it in the left-side gap')
 await btn(p,'Undo match').tap()
 assert.equal(await target.innerText(),'14')
 await nav(p,1).tap()
 const cdp=await ctx.newCDPSession(p)
 const splitter=await p.locator('.divider>span').boundingBox()
 await gesture(cdp,splitter.x+18,splitter.y+18,716,405)
 check(Number(await p.locator('.divider').getAttribute('aria-valuenow'))>54,'Touch drag resizes the two panels')
 const first=p.locator('.paper-text p.text').first()
 const rect=await first.boundingBox()
 await gesture(cdp,rect.x+67,rect.y+11,rect.x+67,rect.y+11,790)
 await p.locator('.select-menu').waitFor({timeout:4000})
 const selection=await p.evaluate(()=>getSelection().toString())
 await shot(p,'tablet-longpress')
 await btn(p,'Highlight').tap()
 const color=p.locator('.paper-text mark')
 await color.first().waitFor()
 check((await color.first().innerText())===selection&&!!selection.trim(),'Touch long press opens custom selection menu and applies exact highlight',selection)
 await color.first().tap()
 await btn(p,'Delete Highlight').tap()
 check(await color.count()===0,'Touch removes a highlight')
 await gesture(cdp,120,625,120,266)
 await p.waitForTimeout(550)
 check(await p.locator('.paper-text').evaluate(el=>el.scrollTop>0)&&await p.locator('.question-pane').evaluate(el=>el.scrollTop===0),'Touch scroll keeps other pane stationary')
 await p.keyboard.press('Alt+ArrowRight')
 await p.waitForFunction(()=>document.querySelector('.qnums [aria-current=true]').textContent.trim()==='2')
 await p.keyboard.press('Alt+f')
 check(await p.locator('.qnums .flagged').count()===1,'Hardware keyboard shortcut changes and flags the active question')
 await submit(p)
}
export const cases=[['tablet-sizes',layouts,mobile],['touch',touch,mobile]]
