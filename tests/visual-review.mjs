// Run after the core suite with TRAINER_SHOT_DIR and TRAINER_REPORT_DIR set.
// Private PNGs stay in memory until the comparison is written to the QA directory.
import {createHash} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'
import {browserOptions} from './engine.mjs'

const references=fileURLToPath(new URL('../references/',import.meta.url))
function directory(key){
 if(!process.env[key]?.trim())throw Error('Set '+key+' for this QA run')
 return resolve(process.env[key])
}
const shots=directory('TRAINER_SHOT_DIR')
const output=directory('TRAINER_REPORT_DIR')
const metricsPath=join(output,'browser-results.json')
const suite=existsSync(metricsPath)?JSON.parse(readFileSync(metricsPath,'utf8')):null
const viewport={width:1280,height:800}

// State names refer to the contents of the images, not just their filenames.
const cases=[
 ['reading','阅读','reading-start','reading-start','reading','不同文章及题干，比较左右栏、题头和选择控件。','Different passages and prompts'],
 ['listening','听力','listening-playing','listening-playing','listening','参考为笔记，当前为分栏表格。比较播放栏、输入框和导航，表格线单列。','Notes vs table form'],
 ['writing','写作','writing-start','writing-start','writing','参考为柱状图，当前为地图。比较编辑框、字数位置和任务切换。','Different figures and prompts'],
 ['navigation','题号导航','reading-answered','reading-answered','answered','均已选答，标旗状态有别。观察题号边框、进度条、下一题和交卷入口。','Different flag state'],
 ['selection','文字选择菜单','reading-selected','reading-selected','selection','所选文字的行号、长度和终点有别。比较菜单尺寸、图标与锚点。','Different selection anchors'],
 ['highlight','文章高亮','reading-highlight','reading-highlight','highlight','文字与选答状态有别。比较标记色和高度，长度取决于选词。','Different marked text and answers'],
 ['gap','填空','reading-gap','reading-gap',null,'第 7 题分别为空白与已填。题干换行及滚动位置不同。','Blank vs filled field'],
 ['matching','匹配','reading-part2','reading-headings','headings','标题数量、编号和内容不同。比较虚线框、选项间距和 Help 位置。','Different headings and group sizes'],
 ['confirmation','交卷确认','reading-submission','reading-confirm',null,'参考为官网介绍页，缺少同状态弹窗。仅测模拟器弹窗，不做两图差异计算。','NO MODAL REFERENCE - landing page vs trainer dialog'],
 ['settings','设置','reading-options','reading-options','options','比较标题、关闭按钮及前三个共有选项。另查模拟器扩展选项。','Shared options and additional trainer controls'],
 ['review','交卷前检查','reading-review','reading-review',null,'参考仅显示 Next 提示，模拟器另有答题卡。比较共同的下一步按钮。','Next prompt vs answer summary'],
 ['notes','笔记抽屉','reading-note-dialog','reading-notes','notes','笔记数量和编辑状态不同。比较抽屉标题、分屏位置及操作按钮。','Different note count and text'],
 ['audio','听力开始','listening-start','listening-start','listening-gate','遮罩下方题型及提示文案不同。比较耳机图标、遮罩和播放入口。','Different underlying paper and instructions'],
 ['essay','写作第二题','writing-part2','writing-task2',null,'题干及已作答内容不同。核对编辑区和底部任务切换。','Different essay prompts and prior answers']
].map(([id,title,reference,shot,metricsKey,scope,caption])=>({id,title,reference,shot,metricsKey,scope,caption}))

const sha256=data=>createHash('sha256').update(data).digest('hex')
function source(folder,id){
 const file=id+'.png', data=readFileSync(join(folder,file))
 if(data.toString('hex',0,8)!=='89504e470d0a1a0a')throw Error('Expected PNG: '+file)
 const width=data.readUInt32BE(16),height=data.readUInt32BE(20)
 if(width!==viewport.width||height!==viewport.height)throw Error(file+' needs a new 1280x800 capture, got '+width+'x'+height)
 return {meta:{file,width,height,sha256:sha256(data)},url:'data:image/png;base64,'+data.toString('base64')}
}

// Browser-side measurements. No image scaling, resampling, registration or text replacement.
async function compare({spec,urls,viewport}){
 const {width:w,height:h}=viewport
 const {id,caption}=spec
 const canvas=document.createElement('canvas')
 const pad=16, top=76
 canvas.width=w*2+pad*3
 canvas.height=h+top+54
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 ctx.fillStyle='#13243b'
 ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.fillStyle='#f6fafc'
 ctx.font='bold 21px Arial, sans-serif'
 ctx.fillText(id.toUpperCase()+'     /     '+caption,pad,30)
 ctx.font='16px Arial, sans-serif'
 const pixels=[]
 for(const [i,url] of urls.entries()){
  const image=new Image()
  image.src=url
  await image.decode()
  if(image.naturalWidth!==w||image.naturalHeight!==h)throw Error('Unexpected image dimensions')
  const x=pad+i*(w+pad)
  ctx.fillText((i?'TRAINER     '+spec.shot:'REFERENCE     '+spec.reference)+'.png     |     1280 x 800',x,60)
  ctx.drawImage(image,x,top)
  pixels.push(ctx.getImageData(x,top,w,h).data)
 }
 const offset=(x,y)=>(y*w+x)*4
 const normal=!['settings','confirmation','review','audio'].includes(id)
 const end=id==='notes'?980:w // Fixed comparison crop for an open sidebar
 const blue=(r,g,b)=>b>155&&b-r>85&&b-g>24
 const dark=(r,g,b)=>Math.max(r,g,b)<105
 function measure(data,trainer){
  // Use the inclusive extent of matching pixels within each search area.
  const result={}
  function box(key,[x,y,width,height],test){
   let x1=w,y1=h,x2=-1,y2=-1
   const colors=new Map()
   for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++){
    const k=offset(i,j), r=data[k],g=data[k+1],b=data[k+2]
    if(!test(r,g,b))continue
    x1=Math.min(i,x1); y1=Math.min(j,y1); x2=Math.max(i,x2); y2=Math.max(j,y2)
    const rgb=(r<<16)|(g<<8)|b
    colors.set(rgb,(colors.get(rgb)||0)+1)
   }
   if(x2<x1){result[key]=null;return}
   const [mode]=[...colors].sort((a,b)=>b[1]-a[1])[0]
   result[key]={search:[x,y,width,height],box:[x1,y1,x2-x1+1,y2-y1+1],modeRGB:'#'+mode.toString(16).padStart(6,'0')}
  }
  if(normal){
   // Find a thin continuous top rule and a light grey submit block at bottom right.
   const red=(x,y)=>data[offset(x,y)]
   let header=null,footer=null,split=null
   for(let y=35;y<70;y++){
    let count=0
    for(let x=0;x<end;x++)if(red(x,y)<230&&red(x,y-1)>245&&red(x,y+1)>245)count++
    if(count>end*.85){header=y+1;break}
   }
   for(let y=h-1;y>=700;y--){
    if(red(end-8,y)>249)break
    footer=h-y
   }
   if(id!=='listening'){
    for(let x=Math.floor(end*.33);x<end*.67;x++){
     let count=0
     for(let y=165;y<730;y++)if(red(x,y)>=70&&red(x,y)<175)count++
     if(count>490){split=x;break}
    }
   }
   result.headerPx=header
   result.footerPx=footer
   result.splitXPx=split
   result.splitViewportPercent=split===null?null:Math.round(10000*split/w)/100
   // Select long horizontal bands before detecting edges so incidental text does not expand the box.
   function band(key,x,y,width,height,max){
    const rows=[]
    for(let j=y;j<y+height;j++){
     let count=0
     for(let i=x;i<x+width;i++)if(red(i,j)<max)count++
     if(count>width*.70)rows.push(j)
    }
    if(!rows.length){result[key]=null;return}
    box(key,[x,rows[0],width,rows.at(-1)-rows[0]+1],r=>r<max)
   }
   band('guide',0,70,end,95,250)
   band('arrowButtons',end-146,590,114,130,235)
   if(['reading','navigation','selection','highlight','matching','gap'].includes(id))box('activeNumber',[0,754,870,45],blue)
   if(id==='reading'){
    // Repeated distances between rows of ink estimate the baseline pitch in the text column.
    const pitches=new Map()
    let last=null,ink=false
    for(let y=225;y<710;y++){
     let count=0
     for(let x=16;x<595;x++)if(red(x,y)<150)count++
     if(count>12&&!ink){
      const step=y-last
      if(last!==null&&step>=16&&step<=34)pitches.set(step,(pitches.get(step)||0)+1)
      last=y
     }
     ink=count>12
    }
    const best=[...pitches].sort((a,b)=>b[1]-a[1])[0]
    result.textPitchPx=best?.[1]>=3?best[0]:null
   }
  }
  if(id==='selection'){
   box('selection',[0,170,615,400],blue)
   // The pop-up has a continuous bottom border. Locate it below the selected line.
   const selection=result.selection?.box
   if(selection){
    const [left,y,width,height]=selection
    const endY=y+height
    let best=0
    for(let j=endY+25;j<Math.min(endY+90,h);j++){
     let run=0
     for(let i=Math.max(0,left+width-180);i<Math.min(left+width+150,w);i++){
      const c=data[offset(i,j)]
      run=c>=60&&c<=190?run+1:0
      if(run>best&&run>=75){
       best=run
       result.menuRuleWidthPx=run
       result.menuBottomGapPx=j+1-endY
      }
     }
    }
   }
  }
  if(id==='highlight')box('highlight',[0,170,615,400],(r,g,b)=>r-g>30&&r-b>20&&b<145)
  if(id==='navigation')box('pickedAnswer',[650,220,590,400],(r,g,b)=>r>150&&b-r>35&&b>215)
  if(id==='gap')box('activeInput',[650,200,600,440],blue)
  if(id==='matching')box('headingSlot',[0,230,610,100],blue)
  if(id==='listening'){
   box('activeInput',[0,205,1220,390],blue)
   const lines=[]
   for(let y=190;y<600;y++){
    let count=0
    for(let x=0;x<1150;x++)if(data[offset(x,y)]<170)count++
    if(count>850)lines.push(y)
   }
   result.longRuleRows=lines
  }
  if(id==='writing'||id==='essay'){
   box('editorArea',[650,165,620,245],(r,g,b)=>Math.min(r,g,b)<160)
   box('secondTabInk',[550,760,570,34],dark)
  }
  if(id==='settings')box('firstActionFill',[140,55,1000,130],(r,g,b)=>r>170&&g<80&&b<115)
  if(id==='audio')box('headphones',[540,235,200,155],(r,g,b)=>Math.min(r,g,b)>210)
  if(id==='review')box('next',[820,65,315,100],dark)
  if(id==='confirmation'&&trainer)box('dialog',[210,130,860,540],(r,g,b)=>Math.min(r,g,b)>235)
  return result
 }
 const reference=measure(pixels[0],false), trainer=measure(pixels[1],true)
 const delta={}
 for(const [key,value] of Object.entries(trainer)){
  const from=reference[key]
  if(typeof value==='number'&&typeof from==='number')delta[key]=Math.round((value-from)*100)/100
  else if(value?.box&&from?.box)delta[key]=value.box.map((v,i)=>v-from.box[i])
 }
 // Only compare fixed regions of shared controls. A different state has no pixel delta.
 const areas=normal?{
  tools:[end-235,0,235,55], submit:[end-80,746,80,54],
  arrows:[end-148,id==='listening'?598:654,120,62],
  ...(id==='notes'?{drawerTitle:[980,0,300,56]}:{}),
  ...(id==='navigation'?{numbers:[0,747,420,53]}:{}),
  ...(id==='writing'?{editor:[653,210,577,226]}:{})
 }:{
  audio:{headphones:[535,260,210,125],play:[575,470,130,65]},
  review:{next:[900,65,170,65]},
  settings:{heading:[520,0,240,65],sharedOptions:[280,75,720,258],close:[1200,0,80,65]},
  confirmation:{}
 }[id]
 const regions={}
 for(const [name,rect] of Object.entries(areas)){
  const [x,y,width,height]=rect
  let sum=0,changedPixels=0
  for(let j=y;j<y+height;j++)for(let i=x;i<x+width;i++){
   const k=offset(i,j)
   let max=0
   for(let c=k;c<k+3;c++){
    const d=Math.abs(pixels[0][c]-pixels[1][c])
    sum+=d;max=Math.max(max,d)
   }
   if(max>24)changedPixels++
  }
  regions[name]={rect,changedPixels,totalPixels:width*height,meanAbsRGB:+(sum/(width*height*3)).toFixed(2)}
 }
 const footer=id==='confirmation'?'No equivalent reference. Measure only the trainer dialog.':
  'Native scale    /    Compare shared controls only. Content, timer, branding and state can differ. See visual-results.json for measurements.'
 ctx.fillText(footer,pad,top+h+33)
 return {png:canvas.toDataURL('image/png').split(',')[1],reference,trainer,delta,regions}
}

const report={
 generatedAt:new Date().toISOString(),build:suite?.build??null,viewport,
 method:[
  '本地 Chromium 离线解码两份 PNG，固定 1280 × 800，原尺寸并排，左侧参考、右侧模拟器。尺寸不符会终止。',
  'reference 与 trainer 是截图估计值。box 和 rect 依次为左、上、宽、高（像素）。modeRGB 取候选像素众数。delta 为模拟器减参考。未找到可靠边界时为空。',
  '顶部取横向分隔线，底部取右端交卷按钮色块。分屏取长竖线相对整个视口的位置，抽屉打开时包含抽屉宽度。textPitchPx 是相邻正文墨迹行起点的常见间距。',
  '色块边界仅估计可见像素，题文、换行和抗锯齿会影响结果。longRuleRows 是听力正文内长横线的纵坐标，题型不同会导致表线数量不同。',
  'regions 仅取共同控件的固定矩形，changedPixels 统计任一 RGB 通道差异超过 24 的像素，meanAbsRGB 为各通道绝对差均值。无整页评分。品牌、倒计时、标记和题目内容须人工区分。',
  '若存在同轮 browser-results.json，dom 按 metricsKey 提供模拟器实测字体、行高、字重、颜色、内边距及控件布局。DOM 可能含屏外元素。参考图无法证明字体名称或点击行为，导航逻辑另查浏览器交互测试。'
 ],
 comparisons:[]
}
mkdirSync(join(output,'comparisons'),{recursive:true})
const browser=await chromium.launch({...browserOptions(),headless:true})
try{
 report.chromium=browser.version()
 const context=await browser.newContext({viewport,deviceScaleFactor:1,offline:true,serviceWorkers:'block'})
 await context.route('**/*',route=>route.abort())
 const page=await context.newPage()
 for(const spec of cases){
  const left=source(references,spec.reference), right=source(shots,spec.shot)
  const {png,...measurements}=await page.evaluate(compare,{spec,urls:[left.url,right.url],viewport})
  const file='comparisons/'+spec.id+'.png'
  const bytes=Buffer.from(png,'base64')
  writeFileSync(join(output,file),bytes)
  const dom=spec.metricsKey&&suite?.screenshots?.includes(right.meta.file)?suite.metrics?.[spec.metricsKey]??null:null
  report.comparisons.push({
   id:spec.id,title:spec.title,scope:spec.scope,comparison:spec.id==='confirmation'?'trainer-only':'shared-controls',
   sources:{reference:left.meta,trainer:right.meta},file,sha256:sha256(bytes),...measurements,
   metricsKey:spec.metricsKey,dom
  })
 }
}finally{await browser.close()}
writeFileSync(join(output,'visual-results.json'),JSON.stringify(report,null,2)+'\n')
console.log('Visual inspection sheets:',report.comparisons.length,'(confirmation has no matching reference)')
