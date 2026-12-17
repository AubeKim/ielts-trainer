// Keep large media in Blob storage. Read the central directory first, check
// declared sizes, then stream and check each entry before touching IndexedDB.
import {BlobReader,BlobWriter,ZipReader,ZipWriter} from '@zip.js/zip.js/lib/zip-core-native.js'
import {hashBlob} from './audit.ts'

export const jsonLen=100*1024**2
const maxTotal=3*1024**3,tooLarge='资源包太大，请按册或按套导入或导出'
export type Bundle=Record<string,Blob>
export const jsonBlob=(value:unknown)=>new Blob([JSON.stringify(value)],{type:'application/json'})
export async function readJson(file:Blob){return JSON.parse(await file.text())}
function sizeCheck(name:string,size:number,count:number,total:number){
 if(!Number.isSafeInteger(size)||size<=0||count>2500||total>maxTotal||name.endsWith('.json')&&size>jsonLen)throw Error(tooLarge)
}
export type OnVerify=(message:string)=>void
export async function unpack(file:Blob,progress?:OnVerify):Promise<Bundle>{
 if(file.size>maxTotal+2*1024**2)throw Error(tooLarge)
 const reader=new ZipReader(new BlobReader(file),{useWebWorkers:false,checkSignature:true,checkOverlappingEntry:true})
 const parts:Bundle=Object.create(null)
 try{
  let total=0,count=0
  const entries=await reader.getEntries()
  let index=0
  for(const entry of entries){
   progress?.('解压中 '+(++index)+' / '+entries.length)
   const name=entry.filename
   if(name.includes('..')||name.startsWith('/')||name.includes('\\'))throw Error('资源路径无效')
   if(entry.directory||!/^(?:(?:checksums|bank|media|history)\.json|recordings\/[a-zA-Z0-9_-]+\.bin|audio\/[A-Za-z0-9_-]+\/[pn][0-4]\.[a-zA-Z0-9]+)$/.test(name))continue
   if(Object.hasOwn(parts,name)||entry.encrypted)throw Error('条目重复或已加密 · '+name)
   sizeCheck(name,entry.uncompressedSize,++count,total+=entry.uncompressedSize)
   const part=await entry.getData(new BlobWriter())
   if(part.size!==entry.uncompressedSize)throw Error('资源长度异常 · '+name)
   parts[name]=part
  }
 }finally{await reader.close()}
 if(parts['checksums.json']){
  const sums=await readJson(parts['checksums.json'])
  if(!sums||typeof sums!=='object'||Array.isArray(sums))throw Error('完整性清单格式错误')
  const expected=Object.entries(sums)
  let index=0
  for(const [name,sha] of expected){
   progress?.('校验文件 '+(++index)+' / '+expected.length)
   if(!parts[name]||await hashBlob(parts[name])!==sha)throw Error('完整性检查失败 · '+name)
  }
  for(const name of Object.keys(parts))if(name!=='checksums.json'&&!Object.hasOwn(sums,name))throw Error('包内存在未校验资源 · '+name)
 }
 return parts
}
export async function pack(files:Bundle){
 let total=0,count=0
 const sums:Record<string,string>=Object.create(null)
 for(const [name,file] of Object.entries(files)){
  sizeCheck(name,file.size,++count,total+=file.size)
  sums[name]=await hashBlob(file)
 }
 const entries={...files,'checksums.json':jsonBlob(sums)}
 sizeCheck('checksums.json',entries['checksums.json'].size,++count,total+entries['checksums.json'].size)
 const writer=new ZipWriter(new BlobWriter('application/zip'),{useWebWorkers:false})
 for(const [name,part] of Object.entries(entries)){
  await writer.add(name,new BlobReader(part),{level:name.endsWith('.json')?4:0})
 }
 return writer.close()
}
