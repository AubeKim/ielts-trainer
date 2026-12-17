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
