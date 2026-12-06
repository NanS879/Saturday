const workspace=require('./workspace.cjs')
const archiveService=require('./project-archive.cjs')
const rehearsalService=require('./rehearsal.cjs')
const portfolioService=require('./portfolio.cjs')
const executionService=require('./execution.cjs')
const planning=require('./planning.cjs')
const candidateStore=require('./candidate-store.cjs')
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net')
const fields=['id','title','category','time','priority','isCompleted','duration','dueAt','plannedAt','plannedEndAt','plannedTime','rhythm','source','projectId','note','role','origin','taskSource']
const controls=['action','requestId','originalTitle']
class TaskError extends Error{constructor(code,message,details={}){super(message);this.code=code;Object.assign(this,details)}}
const fail=(code,message)=>{throw new TaskError(code,message)}
function record(value,strict=false,partial=false){
 if(!value||typeof value!=='object'||Array.isArray(value))fail('INVALID_TASK','任务格式无效，原数据未修改。')
 if(typeof value.id!=='string'||!value.id.trim()||value.id.length>200)fail('INVALID_TASK','任务缺少有效 ID，不能按标题猜测身份。')
 if(strict&&Object.keys(value).some(key=>!fields.includes(key)))fail('INVALID_TASK','任务包含不支持的字段，请重新打开编辑。')
 if(value.projectId!==undefined&&value.projectId!==null&&(typeof value.projectId!=='string'||!value.projectId.trim()))fail('INVALID_TASK','项目归属格式无效。')
 const task={...value};for(const key of controls)delete task[key]
 for(const key of ['title','category','time','plannedTime','source','note','role','origin','taskSource'])if(task[key]!==undefined&&typeof task[key]!=='string')fail('INVALID_TASK',`任务字段 ${key} 格式无效。`)
 if(strict&&(!partial||Object.hasOwn(task,'title'))&&(!task.title?.trim()||task.title.length>2000))fail('INVALID_TASK','请填写有效的任务名称。')
 if(task.isCompleted!==undefined&&typeof task.isCompleted!=='boolean')fail('INVALID_TASK','任务完成状态格式无效。')
 for(const key of ['duration','dueAt','plannedAt','plannedEndAt'])if(task[key]!==undefined&&task[key]!==null&&(!Number.isFinite(task[key])||task[key]<0))fail('INVALID_TASK',`任务字段 ${key} 必须是有效数字。`)
 for(const key of ['dueAt','plannedAt','plannedEndAt'])if(task[key]!==undefined&&task[key]!==null&&!Number.isFinite(new Date(task[key]).getTime()))fail('INVALID_TASK',`任务字段 ${key} 超出有效日期范围。`)
 if(task.priority!==undefined&&!['low','normal','high'].includes(task.priority))fail('INVALID_TASK','任务优先程度无效。')
 if(task.rhythm!==undefined){const rhythms={0:'green',1:'yellow',2:'red',gentle:'green',normal:'yellow',intense:'red',green:'green',yellow:'yellow',red:'red'};if(!Object.hasOwn(rhythms,task.rhythm))fail('INVALID_TASK','任务节奏无效。');task.rhythm=rhythms[task.rhythm]}
 return task
}
function records(value){if(!Array.isArray(value))fail('INVALID_FILE','任务文件不是有效列表。');const seen=new Set();return value.map(value=>{const task=record(value);if(seen.has(task.id))fail('INVALID_FILE','任务文件含重复 ID，已停止保存以保护原记录。');seen.add(task.id);return task})}
function projects(value){
 if(!Array.isArray(value))fail('INVALID_FILE','项目集合格式无效。')
 const seen=new Set();return value.map(value=>{const p=project(value);if(seen.has(p.id))fail('INVALID_FILE','项目 ID 重复。');seen.add(p.id);return p})
}
function project(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['id','name','description','details'].includes(k))||typeof value.id!=='string'||!value.id.trim()||value.id.length>200||typeof value.name!=='string'||!value.name.trim()||value.name.length>200||typeof value.description!=='string'||value.description.length>10000)fail('INVALID_PROJECT','请填写有效的项目名称和简介。')
 if(value.details!==undefined)workspace.details(value.details)
 return {...value,name:value.name.trim()}
}
function references(tasks,items){const ids=new Set(items.map(p=>p.id));for(const t of tasks)if(t.projectId!=null&&!ids.has(t.projectId))fail('INVALID_PROJECT','所属项目不存在，原数据未修改。')}
function decode(raw){
 let value;try{value=JSON.parse(raw)}catch{fail('INVALID_FILE','任务文件内容损坏，已停止保存，请从备份恢复。')}
 if(Array.isArray(value))return{tasks:records(value),projects:[],candidates:[],events:[],plans:[],calendarMigrated:false,execution:executionService.empty(),revision:0,legacy:true}
 if(![1,2,3,4,5,6,7,8,9].includes(value?.version)||value.legacyMigrated!==true||!Number.isSafeInteger(value.revision)||value.revision<0)fail('INVALID_FILE','任务文件版本或结构无效，原文件不会被覆盖。')
 const tasks=records(value.tasks),items=value.version>=2?projects(value.projects):[];references(tasks,items)
 if(value.version>=4&&typeof value.calendarMigrated!=='boolean')fail('INVALID_FILE','日程迁移标记损坏，已停止保存。')
 return{tasks,projects:items,candidates:value.version>=3?candidateStore.decode(value.candidates):[],events:value.version>=4?planning.events(value.events):[],plans:value.version>=4?planning.plans(value.plans):[],calendarMigrated:value.version>=4&&value.calendarMigrated===true,revision:value.revision,legacy:false,execution:value.version>=5?executionService.decode(value.execution):executionService.empty(),attachments:value.version>=8?archiveService.decode(value.attachments):[],rehearsals:value.version>=7?rehearsalService.decode(value.rehearsals):[],portfolio:value.version>=6?portfolioService.decode(value.portfolio):portfolioService.empty(),upgrade:value.version<9}
}
async function acquireWriter(directory){
 const real=await fs.realpath(directory),hash=crypto.createHash('sha256').update(process.platform==='win32'?real.toLowerCase():real).digest('hex')
 const address=process.platform==='win32'?`\\\\.\\pipe\\saturday-tasks-${hash}`:path.join(directory,'.saturday-task-writer.sock')
 const server=net.createServer(socket=>{socket.on('error',()=>{});socket.end()})
 await new Promise((resolve,reject)=>{server.once('error',()=>reject(new TaskError('LOCKED','这个数据目录已由另一个程序使用，请先关闭那个实例。')));server.listen(address,resolve)})
 return()=>new Promise(resolve=>server.close(resolve))
}
class TaskStore{
 constructor(directory,{io=fs,readOnly=false,onSnapshot=()=>{},clock={wall:()=>Date.now(),mono:()=>Number(process.hrtime.bigint()/1000000n)}}={}){this.clock=clock;this.attachments=[];this.rehearsals=[];this.portfolio=portfolioService.empty();this.execution=executionService.empty();this.anchor=null;this.directory=directory;this.io=io;this.readOnly=readOnly;this.onSnapshot=onSnapshot;this.file=path.join(directory,'tasks.json');this.backups=path.join(directory,'task-backups');this.tasks=[];this.projects=[];this.candidates=[];this.events=[];this.plans=[];this.calendarMigrated=false;this.revision=0;this.initialized=false;this.tail=Promise.resolve()}
 async open(){this.closing=false;this.stopping=false;if(!this.readOnly){await this.io.mkdir(this.directory,{recursive:true});this.release=await acquireWriter(this.directory)}}
 async close(){
  if(this.closePromise)return this.closePromise
  this.stopping=true
  this.closePromise=(async()=>{try{await this.tail;if(this.initialized&&!this.readOnly&&this.execution.records.some(r=>r.status==='running')){const r=await this.request({action:'executionQuit',requestId:crypto.randomUUID()});if(!r.ok)throw new TaskError('QUIT_FAILED',r.error.message)}this.closing=true;await this.tail;const release=this.release;this.release=null;await release?.()}catch(e){this.stopping=false;throw e}finally{this.closePromise=null}})()
  return this.closePromise
 }
 snapshot(){return{attachments:structuredClone(this.attachments),rehearsals:this.rehearsals.map(s=>({...structuredClone(s),basisChanged:rehearsalService.changed(this,s)})),portfolio:{contributions:this.portfolio.contributions.map(x=>({...structuredClone(x),basisChanged:portfolioService.changed(this,x)})),experiences:this.portfolio.experiences.map(x=>({...structuredClone(x),basisChanged:portfolioService.changed(this,x)}))},executionReference:executionService.summary(this.execution),execution:structuredClone(this.execution),revision:this.revision,tasks:structuredClone(this.tasks),projects:structuredClone(this.projects),candidates:structuredClone(this.candidates),events:structuredClone(this.events),plans:structuredClone(this.plans),calendarMigrated:this.calendarMigrated}}
 async raw(){try{return await this.io.readFile(this.file,'utf8')}catch(error){if(error.code==='ENOENT')return null;throw new TaskError('READ_FAILED','无法读取任务文件，请检查文件权限。原文件未修改。')}}
 async exclusive(file,text){const handle=await this.io.open(file,'wx',0o600);try{await handle.writeFile(text,'utf8');await handle.sync()}finally{await handle.close()}}
 async backup(raw,kind){
  const name=`${kind}-${Date.now()}-${crypto.randomUUID()}.json`,file=path.join(this.backups,name)
  try{await this.io.mkdir(this.backups,{recursive:true});await this.exclusive(file,raw)}catch{throw new TaskError('BACKUP_FAILED','无法保存可恢复备份，已停止操作，原任务文件未修改。')}
  return file
 }
 async load(){
  const raw=await this.raw();if(raw===null)return{raw,tasks:[],projects:[],candidates:[],events:[],plans:[],calendarMigrated:false,execution:executionService.empty(),revision:0,legacy:false}
  try{return{raw,...decode(raw)}}catch(error){
   if(this.readOnly)throw error
   const backupPath=await this.backup(raw,'damaged')
   throw new TaskError('INVALID_FILE',`${error.message} 原文件副本：${backupPath}`,{backupPath})
  }
 }
 async persist(tasks,previous,extras=[],items=this.projects,candidates=this.candidates,events=this.events,plans=this.plans,calendarMigrated=this.calendarMigrated,isCancelled,execution=this.execution,portfolio=this.portfolio,rehearsals=this.rehearsals,attachments=this.attachments){
  if(this.readOnly)fail('READ_ONLY','普通隔离启动检查不允许保存任务。')
  if(!this.release)fail('LOCKED','任务写入实例尚未就绪。')
  if(previous.raw!==null)await this.backup(previous.raw,previous.backupKind||'tasks')
  for(const raw of extras)await this.backup(raw,'legacy-cache')
  const revision=Math.max(previous.revision,this.revision)+1
  if(!Number.isSafeInteger(revision))fail('INVALID_FILE','任务版本号无效，已停止保存以保护原文件。')
  const tmp=this.file+`.${crypto.randomUUID()}.tmp`,contents=JSON.stringify({version:9,legacyMigrated:true,revision,tasks,projects:items,candidates,events,plans,calendarMigrated,execution,portfolio,rehearsals,attachments},null,2)
  try{await this.exclusive(tmp,contents);if(isCancelled?.())fail('CANCELLED','请求已取消，原数据保留。');await this.io.rename(tmp,this.file)}
  catch(error){if(error.code==='CANCELLED')throw error;throw new TaskError('WRITE_FAILED',`任务未保存（${error.code||'写入失败'}），请检查磁盘空间、权限或文件占用后重试；输入已保留。`)}
  finally{await this.io.unlink(tmp).catch(()=>{})}
  this.attachments=attachments;this.rehearsals=rehearsals;this.portfolio=portfolio;this.execution=execution;this.tasks=tasks;this.projects=items;this.candidates=candidates;this.events=events;this.plans=plans;this.calendarMigrated=calendarMigrated;this.revision=revision;this.rawValue=contents
 }
 async initialize(request){
  const loaded=await this.load();let legacy=null,invalid=false
  const needsLegacy=loaded.raw===null||loaded.legacy
  if(needsLegacy&&request.legacyError)invalid=true
  else if(needsLegacy&&request.legacyRaw!==null&&request.legacyRaw!==undefined){try{legacy=records(JSON.parse(request.legacyRaw))}catch{invalid=true}}
  if(loaded.raw===null&&invalid&&!this.readOnly)fail('INVALID_CACHE','旧任务缓存无法读取或格式无效，未创建空文件。请先保留旧缓存再排查。')
  let tasks=loaded.tasks,changed=false
  let attachments=loaded.attachments??[];let rehearsals=loaded.rehearsals??[];let portfolio=loaded.portfolio??portfolioService.empty();let execution=loaded.execution
  if(!this.readOnly&&!execution.migrated){if(execution.records.length)fail('INVALID_EXECUTION','执行迁移标记与记录不一致，原数据保留。');if(request.executionError)fail('INVALID_EXECUTION','无法读取旧计时缓存，未执行迁移。');try{execution=executionService.migrate(request.executionRaw)}catch(e){throw new TaskError('INVALID_EXECUTION',e.message)}}
  if(!this.anchor){execution=structuredClone(execution);for(const r of execution.records)if(r.status==='running'){r.status='interrupted';r.reviewed=false;r.audit.push({action:'crash-recovery',at:this.clock.wall()})}}

  let events=loaded.events,calendarMigrated=loaded.calendarMigrated
  if(!calendarMigrated&&!this.readOnly){
   if(request.calendarError)fail('INVALID_CALENDAR','无法读取旧日程缓存，未迁移或覆盖。')
   try{const imported=planning.migrate(request.calendarRaw);events=planning.events([...events,...imported.filter(e=>!events.some(old=>old.id===e.id))])}catch(e){throw new TaskError('INVALID_CALENDAR',e.message)}
   calendarMigrated=true
  }
  if(!this.readOnly&&(JSON.stringify(execution)!==JSON.stringify(loaded.execution)||loaded.legacy||loaded.upgrade||calendarMigrated!==loaded.calendarMigrated||loaded.raw===null&&legacy!==null)){
   if(loaded.raw===null&&legacy!==null)tasks=legacy
   else if(legacy){const byId=new Map(legacy.map(task=>[task.id,task]));tasks=tasks.map(task=>{const saved=byId.get(task.id),next={...task};if(saved)for(const key of fields)if(!Object.hasOwn(task,key)&&Object.hasOwn(saved,key))next[key]=saved[key];return next})}
   references(tasks,loaded.projects);await this.persist(tasks,loaded,[...(needsLegacy&&typeof request.legacyRaw==='string'?[request.legacyRaw]:[]),...(!loaded.calendarMigrated&&typeof request.calendarRaw==='string'?[request.calendarRaw]:[]),...(!loaded.execution.migrated&&request.executionRaw?[JSON.stringify(request.executionRaw)]:[])],loaded.projects,loaded.candidates,events,loaded.plans,calendarMigrated,undefined,execution,portfolio,rehearsals,attachments);changed=true
  }
  if(!changed){const revision=Math.max(this.revision,loaded.revision)+1;if(!Number.isSafeInteger(revision))fail('INVALID_FILE','任务版本号无效，已停止读取同步以保护原文件。');this.attachments=attachments;this.rehearsals=rehearsals;this.portfolio=portfolio;this.execution=execution;this.tasks=tasks;this.projects=loaded.projects;this.candidates=loaded.candidates;this.events=events;this.plans=loaded.plans;this.calendarMigrated=calendarMigrated;this.revision=revision;this.rawValue=loaded.raw}
  this.initialized=true
  return invalid?'旧缓存无效，已保留；当前以有效任务文件为准。':undefined
 }
 async recover(name){
  if(typeof name!=='string'||!/^tasks-\d+-[a-f\d-]+\.json$/.test(name))fail('INVALID_REQUEST','请选择有效的任务备份文件名。')
  let restored;try{restored=decode(await this.io.readFile(path.join(this.backups,name),'utf8'))}catch{fail('RECOVERY_FAILED','所选备份无法读取或损坏，恢复未执行。')}
  const raw=await this.raw();let backupKind='tasks';if(raw!==null)try{decode(raw)}catch{backupKind='damaged'}
  await this.persist(restored.tasks,{raw,revision:this.revision,backupKind},[],restored.projects,restored.candidates,restored.events,restored.plans,restored.calendarMigrated,undefined,{...restored.execution,records:restored.execution.records.map(r=>r.status==='running'?{...r,status:'interrupted',reviewed:false}:r)},restored.portfolio??portfolioService.empty(),restored.rehearsals??[],restored.attachments??[]);this.anchor=null;this.initialized=true
 }
 request(request){
  if(this.closing||this.stopping&&request?.action!=='executionQuit')return Promise.resolve({requestId:request?.requestId,ok:false,error:{code:'CLOSING',message:'程序正在退出，未接收这次保存，请保留输入。'}})
  const run=async()=>{
   const requestId=typeof request?.requestId==='string'?request.requestId:''
   try{
    if(!requestId||requestId.length>200||!['workspacePatch','archiveCommit','archiveEdit','archiveRemove','rehearsalCreate','rehearsalQuestion','rehearsalDraft','rehearsalSubmit','rehearsalSkip','rehearsalEnd','rehearsalFeedback','portfolioSave','portfolioConfirm','portfolioWithdraw','portfolioDiscard','executionStart','executionPause','executionResume','executionEnd','executionComplete','executionTick','executionSuspend','executionQuit','executionManual','executionRevise','executionExclude','executionPreferences','executionAdjustDraft','executionAdjustConfirm','initialize','add','update','delete','complete','recover','projectAdd','projectUpdate','candidateEnqueue','candidateUpdate','candidateConfirm','candidateIgnore','eventAdd','eventDelete','planGenerate','planConfirm','planCancel'].includes(request.action))fail('INVALID_REQUEST','任务请求格式无效。')
    if(request.action!=='initialize'&&this.readOnly)fail('READ_ONLY','普通隔离启动检查不允许保存任务。')
    let warning
    if(request.action==='initialize')warning=await this.initialize(request)
    else if(request.action==='recover')await this.recover(request.backupName)
    else{
     if(!this.initialized)fail('NOT_READY','任务尚未读取完成，请先重试读取。')
     const previous=await this.load()
     if(previous.raw!==this.rawValue)fail('EXTERNAL_CHANGE','任务文件在外部发生变化，请先重试读取，未覆盖外部修改。')
     let next=structuredClone(this.tasks),items=structuredClone(this.projects),candidates=structuredClone(this.candidates),events=structuredClone(this.events),plans=structuredClone(this.plans),execution=structuredClone(this.execution),nextAnchor=this.anchor,portfolio=structuredClone(this.portfolio),rehearsals=structuredClone(this.rehearsals),attachments=structuredClone(this.attachments)
     if(request.action==='workspacePatch'){const result=workspace.operate(this.snapshot(),request,{project,record,taskFields:fields});items=result.projects;next=result.tasks}
     else if(request.action.startsWith('archive')){try{attachments=archiveService.operate(this.snapshot(),request)}catch(e){throw new TaskError('ARCHIVE_ERROR',e.message)}}
     else if(request.action.startsWith('rehearsal')){try{rehearsals=rehearsalService.operate(this.snapshot(),request)}catch(e){throw new TaskError('REHEARSAL_ERROR',e.message)}}
     else if(request.action.startsWith('portfolio')){try{portfolio=portfolioService.operate(this.snapshot(),request)}catch(e){throw new TaskError('PORTFOLIO_ERROR',e.message)}}
     else if(request.action.startsWith('execution')){try{const result=executionService.operate(this.snapshot(),request,this.clock,this.anchor);execution=result.execution;next=result.tasks;nextAnchor=result.anchor}catch(e){throw new TaskError('EXECUTION_ERROR',e.message)}}
     else if(request.action.startsWith('plan')||request.action.startsWith('event')){let result;try{result=planning.operate(this.snapshot(),request)}catch(e){throw new TaskError(e.code||'INVALID_PLAN',e.message)};next=result.tasks;events=result.events;plans=result.plans}
     else if(request.action.startsWith('candidate')){let result;try{result=candidateStore.operate(candidates,request,next,items,record)}catch(error){throw new TaskError('INVALID_CANDIDATE',error.message)}candidates=result.candidates;next=result.tasks}
     else if(request.action==='projectAdd'||request.action==='projectUpdate'){
      const item=project(request.project),index=items.findIndex(p=>p.id===item.id)
      if(request.action==='projectAdd'){if(index<0)items.push(item)}else{if(index<0)fail('NOT_FOUND','项目已不存在。');items[index]=item}
     }else if(request.action==='add'){
      if(!Array.isArray(request.tasks)||!request.tasks.length||request.tasks.length>1000)fail('INVALID_REQUEST','新增任务列表无效。')
      const seen=new Set(next.map(task=>task.id));for(const task of request.tasks.map(value=>record(value,true))){if(!seen.has(task.id)){next.push(task);seen.add(task.id)}}
     }else{
      if(typeof request.id!=='string'||!request.id.trim()||request.id.length>200)fail('INVALID_REQUEST','请提供有效的任务 ID。')
      const index=next.findIndex(task=>task.id===request.id)
      if(request.action==='delete'){next=next.filter(task=>task.id!==request.id)}
      else{if(index<0)fail('NOT_FOUND','这条任务已不存在，请重新读取列表。');if(request.action==='complete')next[index]={...next[index],isCompleted:true};else{const task=record(request.task,true,true);if(task.id!==request.id)fail('INVALID_REQUEST','不能修改任务身份。');next[index]={...next[index],...task}}}
     }
     const live=execution.records.find(r=>['running','paused'].includes(r.status))
     if(live){const task=next.find(t=>t.id===live.taskId);if(!task||task.isCompleted){const result=executionService.operate({...this.snapshot(),tasks:task?next:this.tasks,execution},{action:task?'executionComplete':'executionEnd',id:live.id},this.clock,nextAnchor);execution=result.execution;nextAnchor=result.anchor}}
     if(request.isCancelled?.())fail('CANCELLED','请求已取消，原数据保留。')
     references(next,items)
     if(JSON.stringify(attachments)!==JSON.stringify(this.attachments)||JSON.stringify(rehearsals)!==JSON.stringify(this.rehearsals)||JSON.stringify(portfolio)!==JSON.stringify(this.portfolio)||JSON.stringify(next)!==JSON.stringify(this.tasks)||JSON.stringify(items)!==JSON.stringify(this.projects)||JSON.stringify(candidates)!==JSON.stringify(this.candidates)||JSON.stringify(events)!==JSON.stringify(this.events)||JSON.stringify(plans)!==JSON.stringify(this.plans)||JSON.stringify(execution)!==JSON.stringify(this.execution))await this.persist(next,previous,[],items,candidates,events,plans,this.calendarMigrated,request.isCancelled,execution,portfolio,rehearsals,attachments)
     this.anchor=nextAnchor
    }
    const snapshot=this.snapshot();try{this.onSnapshot(snapshot)}catch{console.error('[tasks] Snapshot notification failed; acknowledgement still contains the saved snapshot')};return{requestId,ok:true,snapshot,warning}
   }catch(error){return{requestId,ok:false,error:{code:error.code||'TASK_ERROR',message:error instanceof TaskError||error.code==='WORKSPACE_INVALID'?error.message:'任务操作失败，原数据未被确认更新，请重试。',backupPath:error.backupPath}}}
  }
  const result=this.tail.then(run);this.tail=result.catch(()=>{});return result
 }
}
module.exports={TaskStore,TaskError,acquireWriter,decode,record}
