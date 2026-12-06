const {test}=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const archive=require('../project-archive.cjs'),{TaskStore,decode}=require('../task-store.cjs')
async function setup(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-k-unit-'))
 const data=path.join(root,'data'),out=path.join(root,'导出 空格')
 await fs.mkdir(data);await fs.mkdir(out)
 let store=new TaskStore(data);await store.open()
 t.after(async()=>{await store.close();await fs.rm(root,{recursive:true,force:true,maxRetries:6,retryDelay:80})})
 const send=(action,input={})=>store.request({action,requestId:crypto.randomUUID(),...input})
 const ok=async(action,input)=>{const r=await send(action,input);assert.ok(r.ok,r.error?.message);return r.snapshot}
 await ok('initialize')
 await ok('projectAdd',{project:{id:'a',name:'报告:研究/测试',description:'项目简介 C:\\Users\\Synthetic\\private.txt'}})
 await ok('projectAdd',{project:{id:'b',name:'报告:研究/测试',description:'其他项目秘文'}})
 return{root,data,out,get store(){return store},send,ok,reopen:async()=>{await store.close();store=new TaskStore(data);await store.open();await ok('initialize')}}
}
test('K same-name copy, edit, missing/relink, failure and removal retain original/backup',async t=>{
 const ctx=await setup(t),{root,data,send,ok}=ctx
 const source=path.join(root,'同名.txt');await fs.writeFile(source,'合成成果')
 const file=await archive.stageAttachment(data,source),second=await archive.stageAttachment(data,source)
 assert.notEqual(file.blob,second.blob);assert.equal(file.sha256,second.sha256)
 await assert.rejects(archive.stageAttachment(data,path.join(root,'missing.txt')))
 await assert.rejects(archive.stageAttachment(data,ctx.store.file),/密钥文件/)
 const body={id:'one',projectId:'a',operationId:'first',name:'同名.txt',note:'原说明',file}
 await ok('archiveCommit',body);await ok('archiveCommit',body)
 await ok('archiveCommit',{...body,id:'two',file:second,operationId:'second'})
 assert.equal(ctx.store.attachments.length,2)
 assert.equal((await send('archiveEdit',{...body,projectId:'b',operationId:'invalid',expectedRev:1})).ok,false)
 await ok('archiveEdit',{...body,operationId:'edit',expectedRev:1,note:'新说明'})
 await fs.unlink(await archive.checkedFile(data,ctx.store.attachments[0]))
 await assert.rejects(archive.checkedFile(data,ctx.store.attachments[0]))
 const replacement=await archive.stageAttachment(data,source),relink={...body,operationId:'relink',expectedRev:2,file:replacement}
 const io=ctx.store.io;ctx.store.io={...io,rename:async()=>{throw Error('synthetic')}}
 assert.equal((await send('archiveCommit',relink)).ok,false);assert.equal(ctx.store.attachments[0].blob,file.blob)
 ctx.store.io=io;await ok('archiveCommit',relink)
 await archive.checkedFile(data,ctx.store.attachments[0])
 await ok('archiveRemove',{id:'one',projectId:'a',expectedRev:3})
 assert.equal(await fs.readFile(source,'utf8'),'合成成果')
 const backups=await fs.readdir(ctx.store.backups)
 let name
 for(const entry of backups){
  const state=decode(await fs.readFile(path.join(ctx.store.backups,entry),'utf8'))
  if(state.attachments?.some(a=>a.id==='one'&&a.blob===replacement.blob&&!a.removed)){name=entry;break}
 }
 assert.ok(name);await ok('recover',{backupName:name});await ctx.reopen()
 assert.equal(ctx.store.attachments[0].removed,false)
 await archive.checkedFile(data,ctx.store.attachments[0])
})
test('K export protects scope, names, existing output, cancellation, hashes and incomplete writes',async t=>{
 const {root,data,out,store,ok}=await setup(t)
 await ok('add',{tasks:[{id:'a-task',title:'同名任务',projectId:'a',isCompleted:true,duration:12,source:'合成通知'},{id:'b-task',title:'同名任务',projectId:'b',source:'私有聊天原文'}]})
 const refs={tasks:['a-task'],records:[],contributions:[]}
 const fields={background:'我负责校验',role:'校验',method:'合成测试',result:'',evidenceNote:'',warnings:[]}
 await ok('portfolioSave',{id:'done',projectId:'a',kind:'contribution',refs,fields})
 await ok('portfolioConfirm',{id:'done',kind:'contribution',expectedRev:1})
 await ok('portfolioSave',{id:'draft',projectId:'a',kind:'contribution',refs,fields:{...fields,background:'草稿不默认导出'}})
 const source=path.join(root,'sample.txt');await fs.writeFile(source,'附件原始字节')
 const metadata=await archive.stageAttachment(data,source)
 await ok('archiveCommit',{id:'f',projectId:'a',operationId:'add-f',name:'../COM1?.txt',note:'成果说明',file:metadata,outcomeId:'done'})
 const snapshot=store.snapshot(),options={attachmentIds:['f']},id=crypto.randomUUID()
 assert.equal(archive.exportScope(snapshot,'a',options).contributions,1)
 assert.equal(archive.exportScope(snapshot,'a',{...options,history:true}).contributions,2)
 assert.throws(()=>archive.exportScope(snapshot,'b',options),/附件/)
 assert.equal(archive.safeName('NUL.txt'),'项目文件')
 const pack=await archive.writePackage(data,out,snapshot,'a',options,id)
 assert.equal(path.dirname(pack),out)
 const report=await fs.readFile(path.join(pack,'报告.md'),'utf8'),raw=await fs.readFile(path.join(pack,'project.json'),'utf8'),json=JSON.parse(raw)
 assert.match(report,/合成通知/);assert.match(report,/我负责校验/)
 assert.equal(json.tasks[0].id,'a-task')
 assert.equal(json.attachments[0].outcomeId,'done')
 assert.equal(json.formatVersion,1);assert.equal(json.progress.done,1)
 assert.doesNotMatch(raw+report,/b-task|其他项目秘文|草稿不默认导出|Users|私有聊天原文/)
 const manifest=JSON.parse(await fs.readFile(path.join(pack,'manifest.json'),'utf8'))
 for(const f of manifest.files){
  const bytes=await fs.readFile(path.join(pack,f.file))
  assert.equal(f.sha256,crypto.createHash('sha256').update(bytes).digest('hex'))
  assert.equal(f.size,bytes.length)
 }
 await assert.rejects(archive.writePackage(data,out,snapshot,'a',options,id),/已存在/)
 const controller=new AbortController();controller.abort()
 await assert.rejects(archive.writePackage(data,out,snapshot,'a',options,crypto.randomUUID(),{signal:controller.signal}),/已取消/)
 await assert.rejects(archive.writePackage(data,out,snapshot,'a',options,crypto.randomUUID(),{copy:async(_,dest)=>{await fs.writeFile(dest,'partial');throw Error('synthetic copy failure')}}),/synthetic/)
 assert.deepEqual(await fs.readdir(out),[path.basename(pack)])
 await fs.unlink(await archive.checkedFile(data,snapshot.attachments[0]))
 await assert.rejects(archive.writePackage(data,out,snapshot,'a',options,crypto.randomUUID()),/缺失/)
 const noFile=await archive.writePackage(data,out,snapshot,'a',{attachmentIds:[]},crypto.randomUUID())
 assert.equal(JSON.parse(await fs.readFile(path.join(noFile,'project.json'),'utf8')).attachments[0].omitted,'未选择包含。')
})
test('K upgrades v6 and v7, preserving J, rejects malformed records',async t=>{
 const {store,ok}=await setup(t)
 await ok('rehearsalCreate',{id:'s',projectId:'a',goal:'课程汇报',refs:{tasks:[],contributions:[],experiences:[]}})
 for(const version of [7,6]){
  const base=JSON.parse(await fs.readFile(store.file,'utf8'));base.version=version;delete base.attachments
  const originalJ=base.rehearsals
  if(version===6)delete base.rehearsals
  await fs.writeFile(store.file,JSON.stringify(base));await ok('initialize')
  const updated=JSON.parse(await fs.readFile(store.file,'utf8'))
  assert.equal(updated.version,9);assert.deepEqual(updated.attachments,[])
  assert.deepEqual(updated.rehearsals,version===7?originalJ:[])
 }
 assert.throws(()=>archive.decode([{blob:'../user-data'}]))
})
