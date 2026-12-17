import type {Clip} from '../daily/types.ts'
import {unpack,pack,jsonBlob,readJson,jsonLen,type Bundle,type OnVerify} from './archive.ts'
import {saneHistory,type History} from './history.ts'
import type {Paper} from '../bank.ts'
import type {FullBank,Rubrics,Track,TrackInfo} from './types.ts'
import {defaults} from './types.ts'
import {db,flush,getPrefs,updatePrefs} from './db.ts'
import {decodeImages,hashBlob,validateBank,safeId,audit} from './audit.ts'
import {asInfo,checkNarration,audioTypes,checkDuplicates,checkTrack,makeTrack,inspectAudio,trackId,timeline} from './media.ts'
import {dateKey,saveFile,allIds} from './util.ts'

type Incoming={bank?:FullBank;tracks:Track[];history?:History;clips?:Clip[]}
export async function readPackage(blob:Blob,progress?:OnVerify):Promise<Incoming>{
 if(!blob.size)throw Error('文件为空')
 let files:Bundle
 const head=new Uint8Array(await blob.slice(0,4).arrayBuffer())
 if(head[0]===80&&head[1]===75)files=await unpack(blob,progress)
 else{
  if(blob.size>jsonLen)throw Error('JSON 文件过大，请按册导入')
  const obj=await readJson(blob)
  files={[obj?.attempts?'history.json':'bank.json']:blob}
 }
 const bank:FullBank|undefined=files['bank.json']&&await readJson(files['bank.json'])
 const history:History|undefined=files['history.json']&&await readJson(files['history.json'])
 if(history)saneHistory(history)
 if(bank){progress?.('核验试卷和题图…');validateBank(bank);await decodeImages(bank.papers)}
 const media:TrackInfo[]=files['media.json']?await readJson(files['media.json']):[]
 if(!Array.isArray(media)||new Set(media.map(i=>i.id)).size!==media.length)throw Error('音频清单无效或含重复项')
 const supplement=!bank&&!history&&!!media.length&&media.every(m=>m.narrated)&&!!files['checksums.json']
 if(!bank&&!history&&!supplement)throw Error('请选择题库、训练备份或配套的精听朗读包')
 for(const item of media)checkTrack(item)
 const localPapers=supplement?await db.papers.toArray():[]
 const tracks:Track[]=[]
 const count=Object.keys(files).filter(name=>name.startsWith('audio/')).length
 for(const [path,bytes] of Object.entries(files)){
  const m=path.match(/^audio\/([A-Za-z0-9_-]+)\/([pn])([0-4])\.([a-z0-9]+)$/i)
  if(!m)continue
  const [,paperId,slot,part,ext]=m,narrated=slot.toLowerCase()==='n'
  const paper=(bank?.papers??localPapers).find(p=>p.id===paperId)
  if(!paper||!safeId(paperId))throw Error('请先导入对应的个人题库 · '+paperId)
  const info=media.find(i=>i.id===trackId(paperId,+part,narrated))
  if(supplement&&!narrated||narrated&&!info?.narrated)throw Error('朗读文件和清单不一致 · '+path)
  if(info?.narrated)checkNarration(info,paper.listening.find(s=>s.n===+part)?.transcript)
  const type=audioTypes[ext]||info?.type
  if(typeof type!=='string'||!type.startsWith('audio/'))throw Error('不支持的音频格式 · '+ext)
  progress?.('核验音频 '+(tracks.length+1)+' / '+count)
  const t=await makeTrack(bytes.slice(0,bytes.size,type),info?.name||path,paperId,+part,paper.source==='original'&&paperId==='ORIG-T1')
  if(info){
   if(t.hash!==info.hash||t.blob.size!==info.bytes||Math.abs(info.duration-t.duration)>2||info.paperId!==t.paperId||info.part!==t.part)throw Error('音频内容或时长不匹配 · '+path)
   // Never spread imported data over the verified Blob, size or content type.
   if(narrated){
    t.narrated=true;t.id=trackId(paperId,+part,true);t.sourceHash=info.sourceHash;t.cues=info.cues
   }
   t.start=info.start;t.end=Math.min(t.duration,info.end);t.review=info.review
   t.verified=info.verified;t.breaks=info.breaks;t.synthetic=info.synthetic===true
  }
  checkTrack(t)
  if(tracks.some(old=>old.id===t.id))throw Error('同一个录音位置包含多个文件 · '+path)
  tracks.push(t)
 }
 if(media.some(i=>!tracks.some(t=>t.id===i.id)))throw Error('音频清单与文件不对应')
 checkDuplicates(tracks)
 const clips:Clip[]=[]
 for(const info of history?.extension?.clips??[]){
  progress?.('检查录音 '+(clips.length+1)+' / '+history?.extension?.clips?.length)
  const part=files['recordings/'+info.id+'.bin']
  if(!part||part.size!==info.bytes||await hashBlob(part)!==info.hash)throw Error('口语录音不完整 · '+info.id)
  clips.push({id:info.id,updated:info.updated,duration:info.duration,bytes:info.bytes,type:info.type,blob:part.slice(0,part.size,info.type)})
 }
 if(Object.keys(files).filter(name=>name.startsWith('recordings/')).length!==clips.length)throw Error('口语录音与备份记录不匹配')
 return {bank,history,tracks,clips}
}
export async function install({bank,tracks,history,clips=[]}:Incoming,restore=false){
 if(history&&!restore)throw Error('这是学习备份，请选择「恢复备份」')
 const rows=bank?validateBank(bank):[]
 return db.transaction('rw',db.tables,async()=>{
  const existing=await db.library.toArray()
  const active=await db.attempts.where('finished').equals(0).toArray()
  const incoming=tracks.map(t=>t.id)
  const old=await db.media.toArray()
  const combined=[...old.filter(t=>!incoming.includes(t.id)),...tracks]
  checkDuplicates(combined)
  for(const t of combined.filter(t=>t.narrated)){
   const current=bank?.papers.find(p=>p.id===t.paperId)
   if(current||incoming.includes(t.id)){
    const paper=current??await db.papers.get(t.paperId)
    checkNarration(t,paper?.listening.find(s=>s.n===t.part)?.transcript)
   }
  }
  for(const a of active){
   const row=rows.find(p=>p.id===a.paperId)
   if(row&&row.hash!==existing.find(e=>e.id===row.id)?.hash)throw Error('请先完成使用旧版试卷的练习 · '+a.paperTitle)
   if(a.audio?.trackIds.some(id=>{
    if(!incoming.includes(id))return false
    const before=old.find(t=>t.id===id),after=tracks.find(t=>t.id===id)!
    return !before||before.hash!==after.hash||before.review!==after.review||before.verified!==after.verified||Math.abs(before.start-after.start)>.01||Math.abs(before.end-after.end)>.01||JSON.stringify(before.breaks)!==JSON.stringify(after.breaks)
   }))throw Error('录音正在使用，请先交卷')
  }
  if(bank){
   await db.papers.bulkPut(bank.papers);await db.library.bulkPut(rows)
   if(bank.rubrics)await db.meta.put({id:'rubrics',value:bank.rubrics})
   for(const r of rows)await db.meta.delete('removed:'+r.book)
  }
  if(tracks.length){await db.tracks.bulkPut(tracks);await db.media.bulkPut(tracks.map(asInfo))}
  if(history){
   saneHistory(history)
   for(const a of history.attempts){
    const previous=await db.attempts.get(a.id)
    if(previous&&(previous.finished&&!a.finished||previous.updated>=a.updated))continue
    if(!a.finished){
     const p=await db.papers.get(a.paperId)
     if(!p||a.ids.some(id=>!allIds(p,a.subject).includes(id)))throw Error('恢复未交卷练习前，请先导入对应题库 · '+a.paperTitle)
     if(a.audio){
      const parts=await db.media.bulkGet(a.audio.trackIds)
      const audio=timeline(parts.filter((t):t is TrackInfo=>!!t),a.ids,a.mode==='mock',a.narrated)
      if(parts.some(t=>!t)||audio.missing||Math.abs(audio.duration-a.audio.total)>2||(a.mode==='probe'?a.ids.length===40?120:60:audio.review)!==a.audio.review)throw Error('恢复听力练习缺少匹配的录音 · '+a.paperTitle)
     }
    }
    await db.attempts.put(a)
   }
   for(const r of history.reviews){
    const prev=await db.reviews.get(r.id)
    if(!prev||(prev.updated??prev.changed??0)<=(r.updated??r.changed??0))await db.reviews.put(r)
   }
   const ext=history.extension
   for(const reflection of history.reflections??[]){
    const old=await db.reflections.get(reflection.id)
    if(!old||old.updated<reflection.updated)await db.reflections.put(reflection)
   }
   if(ext){
    for(const d of ext.days){
     const old=await db.days.get(d.id)
     if(!old||old.updated<d.updated&&(!old.finished||d.finished))await db.days.put(d)
    }
    for(const c of ext.cards){
     const old=await db.cards.get(c.id)
     if(!old||old.updated<c.updated)await db.cards.put(c)
    }
    for(const t of ext.talks){
     const old=await db.talks.get(t.id)
     if(!old||old.updated<t.updated&&(!old.finished||t.finished))await db.talks.put(t)
    }
    for(const clip of clips){
     const old=await db.clips.get(clip.id)
     if(!old||old.updated<clip.updated)await db.clips.put(clip)
    }
   }
   // Reflections are dated work, even though legacy exports store them with preferences.
   const local=await getPrefs()
   const sprintReviews={...local.sprintReviews}
   for(const [date,review] of Object.entries(history.prefs.sprintReviews??{})){
    if(!sprintReviews[date]||sprintReviews[date].at<review.at)sprintReviews[date]=review
   }
   const lastBackup=Math.max(local.lastBackup??0,history.prefs.lastBackup??0)||undefined
   await db.prefs.put({...defaults,...history.prefs,sprintReviews,lastBackup})
  }
  return {count:rows.length,tracks:tracks.length,attempts:history?.attempts.length??0}
 })
}
export async function loadPack(url:string,filter?:string[],version?:string){
 const response=await fetch(url,{cache:'no-store',credentials:'same-origin'})
 if(!response.ok)throw Error('找不到资源包，请用本地文件导入')
 const pkg=await readPackage(await response.blob())
 if(!pkg.bank)throw Error('缺少题库数据')
 if(filter){
  pkg.bank.papers=pkg.bank.papers.filter(p=>filter.includes(p.id))
  pkg.tracks=pkg.tracks.filter(t=>filter.includes(t.paperId))
 }
 const result=await install(pkg)
 if(version)await db.meta.put({id:'starter',value:version})
 return result
}
// Full verification can clear a warning. A successful reading-only check
// cannot establish whether a previously broken listening file was repaired.
export async function recheck(id:string,required?:string[]){
 const previous=await db.library.get(id)
 try{
  const result=await verifyPaper(id,required)
  if(!required&&previous?.resourceError)await db.library.where('id').equals(id)
   .and(r=>r.hash===previous.hash&&r.resourceError===previous.resourceError).modify(r=>{delete r.resourceError})
  return result
 }catch(e){
  if(previous)await db.library.where('id').equals(id).and(r=>r.hash===previous.hash)
   .modify({resourceError:e instanceof Error?e.message:'资源校验失败'}).catch(()=>{})
  throw e
 }
}
async function verifyPaper(id:string,required?:string[]){
 const p=await db.papers.get(id)
 if(!p)throw Error('试卷未安装')
 const catalog=await db.library.get(id),row=audit(p)
 if(catalog?.hash!==row.hash)throw Error('题库已损坏，请重新导入')
 await decodeImages([p])
 const media=await db.media.where('paperId').equals(id).toArray()
 if(required?.some(key=>!media.some(t=>t.id===key)))throw Error('所需录音已移除，请重新导入')
 for(const t of media){
  if(required&&!required.includes(t.id))continue
  checkTrack(t)
  if(t.narrated)checkNarration(t,p.listening.find(s=>s.n===t.part)?.transcript)
  const audio=await db.tracks.get(t.id)
  if(!audio||audio.blob.size!==t.bytes||t.hash!==await hashBlob(audio.blob))throw Error('音频缺失或损坏 · '+t.name)
  const duration=await inspectAudio(audio.blob,t.name)
  if(Math.abs(duration-t.duration)>2)throw Error('录音时长不一致')
 }
 return row
}
export async function exportData(which:'all'|'bank'|'history',ids?:string[],download=true){
 await flush()
 // Take one consistent IndexedDB snapshot. Blob hashing is deliberately outside
 // the transaction, so the browser cannot close it during a long media read.
 const snapshot=await db.transaction('r',db.tables,async()=>{
  const files:Bundle={}
  if(which!=='history'){
   const papers:Paper[]=ids?(await db.papers.bulkGet(ids)).filter((p):p is Paper=>!!p):await db.papers.toArray()
   if(!papers.length)throw Error('当前没有可导出的题库')
   const rubrics=(await db.meta.get('rubrics'))?.value as Rubrics|undefined
   files['bank.json']=jsonBlob({version:1,title:'IELTS TRAINER 本地资源包',papers,rubrics})
   const tracks=await db.tracks.where('paperId').anyOf(papers.map(p=>p.id)).toArray()
   files['media.json']=jsonBlob(tracks.map(asInfo))
   for(const t of tracks){
    const ext=Object.keys(audioTypes).find(e=>audioTypes[e]===t.type)??'bin'
    files['audio/'+t.paperId+(t.narrated?'/n':'/p')+t.part+'.'+ext]=t.blob
   }
  }
  if(which==='bank')return {files}
  const history:History={version:2,created:Date.now(),prefs:await getPrefs(),reviews:await db.reviews.toArray(),attempts:await db.attempts.toArray(),
   extension:{days:await db.days.toArray(),cards:await db.cards.toArray(),talks:await db.talks.toArray(),clips:[]},
   reflections:await db.reflections.toArray()}
  return {files,history,clips:await db.clips.toArray()}
 })
 const {files,history,clips}=snapshot
 if(history&&clips){
  for(const {blob,...info} of clips){
   files['recordings/'+info.id+'.bin']=blob
   history.extension!.clips.push({...info,hash:await hashBlob(blob)})
  }
  saneHistory(history)
  files['history.json']=jsonBlob(history)
 }
 const blob=await pack(files)
 if(download){
  saveFile('IELTS-'+which+'-'+dateKey()+(ids?.length===1?'-'+ids[0]:'')+'.zip',blob)
  if(which!=='bank')await updatePrefs({lastBackup:Date.now()})
 }
 return blob
}
