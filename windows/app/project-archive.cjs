const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto')
const {constants}=require('node:fs')
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const digest=/^[a-f0-9]{64}$/
const isText=(v,max)=>typeof v==='string'&&v.length<=max
const isId=v=>isText(v,200)&&v.trim().length>0
const extension=v=>typeof v==='string'&&/^[a-z0-9]{1,20}$/.test(v)?v:'unknown'
const blobName=(blob,type)=>blob+(extension(type)==='unknown'?'':'.'+type)
const fold=v=>process.platform==='win32'?v.toLowerCase():v
const inside=(root,file)=>{
 const relative=path.relative(fold(root),fold(file))
 return relative===''||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep))
}
function safeName(value){
 const normalized=String(value).normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').trim()
 const name=Array.from(normalized).slice(0,55).join('').replace(/[ .]+$/,'')
 return !name||/^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i.test(name)?'项目文件':name
}
function decode(value){
 if(!Array.isArray(value))throw Error('项目附件列表损坏。')
 const ids=new Set()
 for(const a of value){
  if(!a||!isId(a.id)||ids.has(a.id)||!isId(a.projectId)||!uuid.test(a.blob)||!digest.test(a.sha256)||!Number.isSafeInteger(a.size)||a.size<0||!isId(a.name)||!isText(a.type,40)||!isText(a.note,4000)||!(a.outcomeId===null||isId(a.outcomeId))||!Number.isSafeInteger(a.rev)||a.rev<1||typeof a.removed!=='boolean')throw Error('项目附件记录无效。')
  ids.add(a.id)
 }
 return structuredClone(value)
}
function requireProject(state,id){
 const project=state.projects.find(p=>p.id===id)
 if(!project)throw Error('项目不存在。')
 return project
}
function operate(state,r){
 requireProject(state,r.projectId)
 if(!isId(r.id))throw Error('附件身份无效。')
 const attachments=decode(state.attachments),item=attachments.find(a=>a.id===r.id)
 if(item&&item.projectId!==r.projectId)throw Error('附件不属于这个项目。')
 if(r.action==='archiveRemove'){
  if(!item||item.removed)return attachments
  if(item.rev!==r.expectedRev)throw Error('附件已更新，请重新核对。')
  item.removed=true;item.rev++;return attachments
 }
 if(item?.removed)throw Error('附件关联已移除。')
 if(!item&&r.action!=='archiveCommit')throw Error('附件不存在。')
 if(item?.lastOperation===r.operationId&&isId(r.operationId))return attachments
 if(item&&item.rev!==r.expectedRev)throw Error('附件已更新，请重新核对。')
 if(!isId(r.operationId)||typeof r.name!=='string'||!isId(r.name.trim())||!isText(r.note,4000))throw Error('请填写有效名称与用途说明。')
 const outcomeId=r.outcomeId??null
 if(outcomeId!==null&&![...state.portfolio.contributions,...state.portfolio.experiences].some(o=>o.id===outcomeId&&o.projectId===r.projectId&&(o.status==='confirmed'||o.id===item?.outcomeId)))throw Error('关联成果不存在、未确认或不属于本项目。')
 const record={id:r.id,projectId:r.projectId,name:r.name.trim(),note:r.note,outcomeId,rev:(item?.rev??0)+1,lastOperation:r.operationId,removed:false}
 for(const key of ['blob','sha256','size','type'])record[key]=r.action==='archiveCommit'?r.file?.[key]:item[key]
 if(item)attachments[attachments.indexOf(item)]=record
 else attachments.push(record)
 return decode(attachments)
}
async function rootFor(data,create=false){
 const root=path.join(await fs.realpath(data),'project-attachments')
 if(create)await fs.mkdir(root,{recursive:true})
 if(fold(await fs.realpath(root))!==fold(root))throw Error('附件目录已被重定向。')
 return root
}
async function fingerprint(file){
 const handle=await fs.open(file,'r')
 try{
  const stat=await handle.stat()
  if(!stat.isFile()||stat.size>250*1024*1024)throw Error('请选择不超过 250 MiB 的普通文件。')
  const hash=crypto.createHash('sha256')
  let size=0
  for await(const chunk of handle.createReadStream({autoClose:false})){
   size+=chunk.length
   if(size>250*1024*1024)throw Error('文件过大。')
   hash.update(chunk)
  }
  const end=await handle.stat()
  if(size!==stat.size||size!==end.size||stat.mtimeMs!==end.mtimeMs)throw Error('文件在读取中变化，请重试。')
  return {size,sha256:hash.digest('hex')}
 }finally{await handle.close()}
}
async function stageAttachment(directory,selected){
 const source=await fs.realpath(selected),data=await fs.realpath(directory)
 if(inside(data,source)||/^(tasks\.json|deepseek\.key|cookies|login data|local state|\.env(?:\..*)?)$/i.test(path.basename(source))||/\.(key|pem|pfx|p12)$/i.test(source))throw Error('不能添加程序数据、登录资料或密钥文件。')
 const expected=await fingerprint(source)
 const blob=crypto.randomUUID(),type=extension(path.extname(source).slice(1).toLowerCase())
 const root=await rootFor(directory,true),target=path.join(root,blobName(blob,type))
 try{
  await fs.copyFile(source,target,constants.COPYFILE_EXCL)
  const actual=await fingerprint(target)
  if(actual.size!==expected.size||actual.sha256!==expected.sha256)throw Error('文件在复制中改变，未添加附件。')
  const handle=await fs.open(target,'r+');try{await handle.sync()}finally{await handle.close()}
  return {blob,...actual,type}
 }catch(error){
  if(error.code!=='EEXIST')await fs.unlink(target).catch(()=>{})
  throw error
 }
}
async function checkedFile(directory,item){
 if(!uuid.test(item.blob))throw Error('附件身份无效。')
 const target=path.join(await rootFor(directory),blobName(item.blob,item.type))
 if(fold(await fs.realpath(target))!==fold(target))throw Error('附件路径已重定向。')
 const actual=await fingerprint(target)
 if(actual.size!==item.size||actual.sha256!==item.sha256)throw Error('附件校验不匹配。')
 return target
}
async function discardUncommitted(directory,file){
 if(!uuid.test(file.blob))return
 const root=await rootFor(directory)
 await fs.unlink(path.join(root,blobName(file.blob,file.type)))
}
const select=(row,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]))
const taskKeys=['id','projectId','title','isCompleted','category','priority','duration','dueAt','plannedAt','plannedEndAt','source']
const projectKeys=['id','name','description']
const executionKeys=['id','taskId','projectId','title','ms','status','reviewed','source']
const outcomeKeys=['id','projectId','kind','status','rev','fields','basisChanged']
function omitPaths(value){
 if(typeof value==='string')return value.replace(/data:image\/[^;,\s]+;base64,[a-z\d+/=]+/gi,'[图片已省略]')
  .replace(/(?:[a-z]:[\\/]|\\\\[^\\\s]+\\|file:\/\/\/)[^\r\n"<>|]+/gi,'[本机路径已省略]')
 if(Array.isArray(value))return value.map(omitPaths)
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,omitPaths(v)]))
 return value
}
function summarizeEvidence(e,projectId){
 const data=e?.data
 if(!data)return null
 const scoped=(k,keys)=>(data[k]??[]).filter(row=>row.projectId===projectId).map(row=>select(row,keys))
 return {base:e.base,project:data.project?.id===projectId?select(data.project,projectKeys):undefined,
  tasks:scoped('tasks',taskKeys),records:scoped('records',executionKeys),contributions:scoped('contributions',outcomeKeys),experiences:scoped('experiences',outcomeKeys)}
}
function projection(state,projectId,options={}){
 const project=requireProject(state,projectId),historical=options.history===true
 const scoped=rows=>rows.filter(row=>row.projectId===projectId)
 const outcomes=rows=>scoped(rows).filter(o=>historical||o.status==='confirmed').map(o=>({...select(o,outcomeKeys),evidence:summarizeEvidence(o.evidence,projectId)}))
 const tasks=scoped(state.tasks),byTask=new Map(tasks.map(t=>[t.id,t]))
 const sources=state.candidates.filter(c=>c.status==='confirmed'&&byTask.has(c.taskId)).map(c=>({candidateId:c.id,taskId:c.taskId,source:c.source}))
 const rehearsals=options.rehearsals===true?scoped(state.rehearsals).map(s=>({
  ...select(s,['id','projectId','goal','status','createdAt','basisChanged']),evidence:summarizeEvidence(s.evidence,projectId),
  questions:s.questions.filter(q=>historical||q.submissions.length).map(q=>({
   ...select(q,['id','text','skipped','submissions']),...(historical?select(q,['draft','draftHistory']):{})
  }))
 })):[]
 return omitPaths({formatVersion:1,project:select(project,projectKeys),progress:{done:tasks.filter(t=>t.isCompleted).length,total:tasks.length},
  workspace:project.details?{type:project.details.type,goal:project.details.goal,role:project.details.role,deadline:project.details.deadline,status:project.details.status,contributions:project.details.contributions??[],drafts:project.details.drafts??[],materials:(project.details.materials??[]).map(({previewUrl,...m})=>m),evaluations:project.details.evaluations??[],reviews:options.rehearsals?project.details.reviews??[]:[]}:undefined,
  tasks:tasks.map(t=>select(t,taskKeys)),sources,execution:scoped(state.execution.records).map(r=>select(r,executionKeys)),
  contributions:outcomes(state.portfolio.contributions),experiences:outcomes(state.portfolio.experiences),rehearsals,pptStatus:'pending',
  scope:{includeHistory:historical,includeRehearsals:options.rehearsals===true,omissions:['候选原文、全量聊天、密钥、浏览器数据、临时截图和应用配置均未包含。','依据保留项目范围内的标识和摘要；附件内容仅按明确选择复制。']}})
}
function markdown(data){
 const escape=v=>String(v??'').replace(/[\\\x60*_\[\]<>#|!~]/g,'\\$&').replace(/\r?\n/g,'  \n  ')
 const date=v=>typeof v==='number'?new Date(v).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})+'（北京时间）':'未设置'
 const lines=['# '+escape(data.project.name),'',escape(data.project.description)||'暂无简介','',data.progress.total?'进度 '+data.progress.done+' / '+data.progress.total:'暂无任务','','## 正式任务']
 for(const t of data.tasks)lines.push('- '+escape(t.title)+' · '+(t.isCompleted?'完成':'未完成')+' · 截止 '+date(t.dueAt)+' · 执行 '+date(t.plannedAt)+(t.plannedEndAt?' 至 '+date(t.plannedEndAt):'')+' · 预计 '+(t.duration??'未设置')+(t.duration!=null?' 分钟':'')+' · 来源 '+escape(t.source||data.sources.find(s=>s.taskId===t.id)?.source||'未记录'))
 lines.push('','## 执行记录')
 for(const r of data.execution)lines.push('- '+escape(r.title)+' · '+(r.ms/60000).toFixed(2)+' 分钟 · '+escape(r.status)+' · '+escape(r.source))
 const status={draft:'草稿',confirmed:'已确认',withdrawn:'已撤回',discarded:'已放弃'}
 for(const [title,rows] of [['个人贡献',data.contributions],['项目经历',data.experiences]]){
  lines.push('','## '+title)
  for(const row of rows){lines.push('- '+escape(row.kind)+' · '+status[row.status]+(row.basisChanged?' · 依据已变化':''))
   for(const [key,label] of [['background','背景'],['role','职责'],['method','做法'],['result','结果'],['evidenceNote','证据备注']])if(row.fields[key])lines.push('  - '+label+' '+escape(row.fields[key]))
  }
 }
 lines.push('','## 彩排')
 if(!data.scope.includeRehearsals)lines.push('按选择未包含。')
 for(const s of data.rehearsals){lines.push('- '+s.goal+' · '+(s.status==='active'?'进行中':'已结束')+(s.basisChanged?' · 依据已变化':''));for(const q of s.questions){lines.push('  - 问题 '+escape(q.text));if(q.draft!==undefined)lines.push('    - 草稿 '+escape(q.draft));for(const a of q.submissions){lines.push('    - 已提交回答 '+escape(a.text));for(const f of a.feedback){
    lines.push('      - 内容反馈（建议）')
    for(const [key,label] of [['clear','清楚之处'],['expressionGaps','表达欠缺'],['factGaps','依据不符或无法核实'],['suggestions','补充建议']])if(f.content[key].length)lines.push('        - '+label+' '+escape(f.content[key].join('；')))
    if(f.content.reference)lines.push('        - 参考表达 '+escape(f.content.reference))
   }}}}
 if(data.workspace){lines.push('','## 项目成果整理');for(const c of data.workspace.contributions)lines.push('### '+escape(c.title),'职责：'+escape(c.responsibility),'问题：'+escape(c.problem),'判断：'+escape(c.decision),'结果：'+escape(c.result),'');for(const d of data.workspace.drafts)lines.push('### '+escape(d.label),escape(d.text),'');lines.push('','## 材料与分析');for(const m of data.workspace.materials)lines.push('- '+escape(m.name)+' · '+m.pages+' 页');for(const e of data.workspace.evaluations)for(const issue of e.issues??[])lines.push('- '+escape(issue.problem)+'：'+escape(issue.fix));lines.push('','## 答辩复盘');for(const r of data.workspace.reviews)for(const qa of r.qa??[])lines.push('- 问：'+escape(qa.question),'  - 答：'+escape(qa.answer))}
 lines.push('','## 附件与范围','PPT 生成与可编辑演示稿待队友交付。')
 for(const a of data.attachments)lines.push('- '+escape(a.name)+' · '+(a.file?escape(a.file):'未包含')+' · '+escape(a.note))
 lines.push(...data.scope.omissions,'','文件完整性请对照 manifest.json。本项目包用于阅读和分享。','','')
 return lines.join('\n')
}
async function writePackage(directory,parent,state,projectId,options,id,{copy=fs.copyFile,signal}={}){
 if(!uuid.test(id))throw Error('导出身份无效。')
 if(!Array.isArray(options.attachmentIds)||new Set(options.attachmentIds).size!==options.attachmentIds.length||options.attachmentIds.some(x=>!isId(x)))throw Error('附件选择无效。')
 const data=projection(state,projectId,options)
 const items=state.attachments.filter(a=>a.projectId===projectId&&!a.removed),ids=new Set(options.attachmentIds)
 for(const id of ids)if(!items.some(a=>a.id===id))throw Error('所选附件已变化，请刷新范围。')
 const targetParent=await fs.realpath(parent)
 if(inside(await fs.realpath(directory),targetParent))throw Error('请选择应用数据目录之外的导出位置。')
 const final=path.join(targetParent,safeName(data.project.name)+'-'+id)
 const staging=path.join(targetParent,'.saturday-export-'+id+'.partial')
 const files=[],managedPaths=new Set()
 const check=()=>{if(signal?.aborted)throw Error('已取消导出。')}
 check()
 try{await fs.lstat(final);throw Error('目标已存在，未覆盖。')}catch(e){if(e.code!=='ENOENT')throw e}
 await fs.mkdir(staging)
 try{
  const write=async(relative,content)=>{
   check()
   const target=path.join(staging,relative);managedPaths.add(target)
   await fs.writeFile(target,content,{flag:'wx'})
   files.push({file:relative,...await fingerprint(target)})
  }
  data.attachments=[]
  for(const a of items){
   check()
   const item=omitPaths(select(a,['id','name','note','outcomeId','type','size','sha256']))
   if(ids.has(a.id)){
    let source
    try{source=await checkedFile(directory,a)}catch{throw Error('选中的附件“'+a.name+'”缺失或校验失败，请重新关联或取消勾选。')}
    const relative='附件-'+a.blob+'-'+safeName(a.name)+(a.type!=='unknown'&&/^[a-z0-9]+$/.test(a.type)&&!a.name.toLowerCase().endsWith('.'+a.type)?'.'+a.type:'')
    const target=path.join(staging,relative);managedPaths.add(target)
    await copy(source,target,constants.COPYFILE_EXCL)
    const info=await fingerprint(target)
    if(info.sha256!==a.sha256||info.size!==a.size)throw Error('附件副本校验失败，未完成导出。')
    files.push({file:relative,...info});item.file=relative
   }else item.omitted='未选择包含。'
   data.attachments.push(item)
  }
  await write('project.json',JSON.stringify(data,null,2)+'\n')
  await write('报告.md',markdown(data))
  await write('manifest.json',JSON.stringify({formatVersion:1,projectId,files,omissions:data.scope.omissions,attachments:data.attachments},null,2)+'\n')
  check()
  await fs.rename(staging,final)
  return final
 }catch(e){
  for(const file of managedPaths)await fs.unlink(file).catch(()=>{})
  await fs.rmdir(staging).catch(()=>{})
  throw e
 }
}
function exportScope(state,projectId,options){
 const data=projection(state,projectId,options)
 const attachments=state.attachments.filter(a=>a.projectId===projectId&&!a.removed)
 const selected=options?.attachmentIds
 if(!Array.isArray(selected)||new Set(selected).size!==selected.length||selected.some(id=>!attachments.some(a=>a.id===id)))throw Error('附件选择无效或已发生变化。')
 return {
  token:crypto.createHash('sha256').update(JSON.stringify({data,attachments,selected})).digest('hex'),
  project:data.project.name,tasks:data.tasks.length,execution:data.execution.length,contributions:data.contributions.length,experiences:data.experiences.length,
  rehearsals:data.rehearsals.length,history:data.scope.includeHistory,omissions:data.scope.omissions,
  files:attachments.map(a=>({id:a.id,name:a.name,size:a.size,included:selected.includes(a.id)}))
 }
}
module.exports={decode,operate,stageAttachment,checkedFile,discardUncommitted,projection,writePackage,safeName,exportScope}
