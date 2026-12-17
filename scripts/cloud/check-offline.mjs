/** Smoke-test an installed build on loopback with isolated browser storage. */
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {server,launch,clean,context,boot,privateFile,build,report} from '../../tests/harness.mjs'
let browser
try {
 const units=JSON.parse(readFileSync('public/daily/modules.json'))
 assert(units.length>0&&units.length<=42)
 for (const [i,u] of units.entries()) {
  assert.equal(u.n,i+1)
  assert.equal(u.listening.items.length,6)
  assert.equal(u.reading.items.length,6)
  assert(existsSync(join('dist/daily',String(i+1).padStart(2,'0')+'.mp3')))
 }
 const local=await server(true), pure=await server(false)
 browser=await launch()
 const ctx=await context(browser)
 const page=await ctx.newPage()
 await boot(page,local.url)
 const packHash=createHash('sha256').update(readFileSync(privateFile)).digest('hex')
 const catalog=await page.evaluate(async()=>await (await fetch('/local-catalog.json')).json())
 assert.equal(catalog.version,packHash)
 assert.equal(catalog.papers.length,16)
 assert.equal((await fetch(local.url+'local-bank.zip')).status,403)
 assert.equal((await fetch(pure.url+'local-bank.zip')).status,404)
 assert.equal((await fetch(pure.url+'local-narration.zip')).status,404)
 assert.equal((await fetch(pure.url+'private/sources/20.pdf')).status,404)
 await ctx.setOffline(true)
 const res=await page.reload({waitUntil:'domcontentloaded'})
 assert(res?.fromServiceWorker())
 await page.locator('.page-title h1').waitFor()
 const offline=await page.evaluate(async()=>{
  const units=await (await fetch('/daily/modules.json')).json()
  const file=await fetch('/daily/'+String(units.length).padStart(2,'0')+'.mp3')
  return {lessons:units.length,audio:(await file.blob()).size,controlled:!!navigator.serviceWorker.controller}
 })
 assert.equal(offline.lessons,units.length)
 assert(offline.controlled&&offline.audio>50000)
 assert.deepEqual(report.errors,[])
 console.log(JSON.stringify({build,engine:browser.version(),personalBank:packHash,papers:catalog.papers.length,privateDownloadsBlocked:true,offline},null,2))
 await ctx.close()
} finally {
 await browser?.close()
 await clean()
}
