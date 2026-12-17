import {existsSync,readFileSync} from 'node:fs'
import {unzipSync,strFromU8} from 'fflate'
import {images,validateBank,digest} from '../src/core/audit.ts'
import {allIds} from '../src/core/util.ts'
import {grade} from '../src/core/scoring.ts'
import type {FullBank} from '../src/core/types.ts'
import type {Subject} from '../src/bank.ts'
const standard=['public/original.zip','../题库/剑桥雅思18-21-个人题库.zip'].filter(existsSync)
if(!process.argv.slice(2).length&&!standard.length)throw Error('未找到可校验的题库')
for(const path of process.argv.slice(2).length?process.argv.slice(2):standard){
 const data=readFileSync(path)
 const zip=path.endsWith('.json')?null:unzipSync(data)
 if(zip?.['checksums.json'])for(const [file,hash] of Object.entries(JSON.parse(strFromU8(zip['checksums.json'])))){
  if(!zip[file]||digest(zip[file])!==hash)throw Error(file+' hash mismatch')
 }
 const b:FullBank=JSON.parse(zip?strFromU8(zip['bank.json']):data.toString('utf-8'))
 const summaries=validateBank(b)
 for(const [i,p] of b.papers.entries()){
  for(const s of ['L','R'] as Subject[]){
   const ks=Object.fromEntries((s==='L'?p.listening:p.reading).flatMap(sec=>sec.groups.flatMap(g=>g.questions.map(q=>[q.id,q.answers[0]]))))
   const rows=grade(p,s,allIds(p,s),ks)
   if(rows.some(m=>!m.auto))throw Error(p.id+' 判分自检失败')
  }
  console.log(p.id,summaries[i].counts.join('/'),images(p).length+' images',p.listening.filter(s=>s.transcript).length+' scripts',summaries[i].warnings.join(', ')||'OK')
 }
 console.log(path, summaries.length,'papers',digest(data))
}
