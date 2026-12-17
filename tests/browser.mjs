import {existsSync} from 'node:fs'
import {report,suite,launch,server,privateFile,clean,saveReport} from './harness.mjs'
const selected=process.argv.slice(2)
const run=name=>!selected.length||selected.includes(name)
if(!existsSync(privateFile))throw Error('完整验收需要与工程并列的个人题库 ZIP。独立部署不依赖此文件。')
let browser
try{
 browser=await launch()
 report.chrome=browser.version()
 const main=await server(),app=await server(false)
 const urls={main:main.url,app:app.url}
 for(const module of ['reading','writing','listening','offline','tablet']){
  if(!run(module))continue
  const {cases}=await import('./'+module+'.mjs')
  for(const [name,fn,config] of cases){
   await suite(browser,name,(p,ctx)=>fn(p,ctx,urls),config)
  }
 }
}finally{
 await browser?.close()
 saveReport(selected.length)
 await clean()
}
