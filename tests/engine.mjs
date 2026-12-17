/** A local Chrome channel or the installed Linux Chromium. Never fetch a browser at runtime. */
import {existsSync} from 'node:fs'
export function browserOptions(channel=process.env.TRAINER_CHROME){
 const binary=process.env.TRAINER_CHROMIUM_PATH
 if(binary){
  if(!existsSync(binary))throw Error('TRAINER_CHROMIUM_PATH does not exist: '+binary)
  return {executablePath:binary}
 }
 if(!channel && process.platform==='linux' && existsSync('/usr/bin/chromium'))return {executablePath:'/usr/bin/chromium'}
 return {channel:channel||'chrome'}
}

// This controlled setting is committed by Dexie and reflected by a live query.
// Playwright's uncheck() can sample React's previous value before that commit.
export async function disableDailyGate(page){
 const name='专项前先完成每日四练'
 const toggle=page.getByRole('checkbox',{name,exact:true})
 if(await toggle.isChecked())await toggle.click()
 await page.getByRole('checkbox',{name,exact:true,checked:false}).waitFor()
}
