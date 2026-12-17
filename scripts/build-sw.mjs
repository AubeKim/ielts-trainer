import {build} from 'vite'
import {createHash} from 'node:crypto'
import {readFile,writeFile,readdir,rename,rm,mkdir} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
const root=fileURLToPath(new URL('../',import.meta.url))
process.chdir(root)
const staging=path.join(root,'.build-next')
await build({root,build:{outDir:staging,emptyOutDir:true}})
const licenses=['IELTS TRAINER · third-party notices\n\nKokoro-82M · hexgrad · Apache 2.0\nhttps://huggingface.co/hexgrad/Kokoro-82M\nLocal speech rendering only. The model weights are not embedded.']
for(const name of ['react','react-dom','scheduler','dexie','dexie-react-hooks','@zip.js/zip.js','@noble/hashes','fflate']){
 const root=path.join('node_modules',name),pkg=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'))
 licenses.push(name+' '+pkg.version+'\n'+await readFile(path.join(root,'LICENSE'),'utf8'))
}
await writeFile(path.join(staging,'licenses.txt'),licenses.join('\n\n---------------\n\n'))
const paths=(await readdir(staging,{recursive:true,withFileTypes:true})).filter(d=>d.isFile()).map(d=>path.relative(staging,path.join(d.parentPath,d.name)).replaceAll('\\','/')).sort()
const table={}
for(const item of paths){
 if(!/^(?:index\.html|manifest\.webmanifest|local-catalog\.json|original\.zip|licenses\.txt|daily\/(?:modules\.json|[0-9]{2}\.mp3)|maskable-512\.png|icon-(?:192|512)\.png|assets\/[a-zA-Z0-9._-]+)$/.test(item))throw Error('Non-application asset '+item)
 if(item==='local-catalog.json')continue
 const file=await readFile(path.join(staging,item))
 table[item]=createHash('sha256').update(file).digest('hex')
}
const template=await readFile('scripts/service-worker.js','utf8')
const status=createHash('sha256').update(template).update(JSON.stringify(table)).update(process.env.TRAINER_BUILD_SALT||'').digest('hex').slice(0,16)
await writeFile(path.join(staging,'sw.js'),"const BUILD='"+status+"', FILES="+JSON.stringify(table,null,2)+';\n'+template)
const dist=path.join(root,'dist'),old=path.join(root,'.build-previous')
await rm(old,{recursive:true,force:true})
try{await rename(dist,old)}catch(e){if(e.code!=='ENOENT')throw e}
await rename(staging,dist)
await rm(old,{recursive:true,force:true})
console.log('Offline cache version',status,'resources',Object.keys(table).length)
