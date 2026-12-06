const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const {TaskStore}=require('../task-store.cjs'),E=require('../execution.cjs')
const req=(s,action,args={})=>s.request({action,requestId:crypto.randomUUID(),...args})
async function setup(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-h2-unit-'));let mono=0,wall=2000000000000;const clock={mono:()=>mono,wall:()=>wall},s=new TaskStore(dir,{clock});await s.open();t.after(async()=>{s.io=fs;await s.close();await fs.rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:80})});await req(s,'initialize');await req(s,'projectAdd',{project:{id:'p',name:'合成',description:''}});await req(s,'add',{tasks:['a','b'].map(id=>({id,title:'同名',projectId:'p',isCompleted:false,duration:30}))});return {s,clock,step:n=>{mono+=n;wall+=n},wall:n=>{wall+=n}}}
test('H2 稳定ID/多入口重复开始、暂停继续、短时、系统钟改变、结束与完成',async t=>{
 const {s,step,wall}=await setup(t);await req(s,'executionStart',{id:'r',taskId:'a'});step(250);await req(s,'executionStart',{id:'other',taskId:'a'});assert.equal(s.execution.records.length,1);assert.equal((await req(s,'executionStart',{id:'b',taskId:'b'})).ok,false)
 wall(-99999999);await req(s,'executionPause',{id:'r'});assert.equal(s.execution.records[0].ms,250);step(99999);await req(s,'executionResume',{id:'r'});assert.equal((await req(s,'executionResume',{id:'r'})).ok,true);step(500);await req(s,'executionEnd',{id:'r'});assert.equal(s.tasks[0].isCompleted,false);assert.equal(s.execution.records[0].ms,750)
 await req(s,'executionStart',{id:'r2',taskId:'a'});step(1000);await req(s,'complete',{id:'a'});assert.equal(s.execution.records[1].status,'completed');assert.equal(s.execution.records[1].ms,1000);await req(s,'complete',{id:'a'});assert.equal(s.execution.records.length,2)
 await req(s,'update',{id:'a',task:{id:'a',isCompleted:false}});await req(s,'executionStart',{id:'r3',taskId:'a'});assert.equal(s.execution.records.length,3)
})
test('H2 检查点、休眠、不可信长间隔、正常退出与异常重启不计离线',async t=>{
 const {s,step,clock}=await setup(t);await req(s,'executionStart',{id:'r',taskId:'a'});step(5000);await req(s,'executionTick');step(100);await req(s,'executionSuspend');step(100000);assert.equal(s.execution.records[0].ms,5100);await req(s,'executionResume',{id:'r'});step(60000);await req(s,'executionTick');assert.equal(s.execution.records[0].status,'interrupted');assert.equal(s.execution.records[0].reviewed,false);assert.equal(s.execution.records[0].ms,5100)
 await req(s,'executionStart',{id:'crash',taskId:'b'});step(200);await req(s,'executionTick');const ro=new TaskStore(s.directory,{readOnly:true,clock});await req(ro,'initialize');assert.equal(ro.execution.records.at(-1).status,'interrupted');assert.equal(ro.execution.records.at(-1).ms,200)
 await s.close();await s.open();await req(s,'initialize');assert.equal(s.execution.records.at(-1).status,'paused')
})
test('H2 原子失败/丢回执重试、完成与记录一致，转移删除保留历史',async t=>{
 const {s,step}=await setup(t);await req(s,'executionStart',{id:'r',taskId:'a'});step(1000);const before=await fs.readFile(s.file,'utf8');s.io={...fs,rename:async()=>{throw Error('synthetic')}};assert.equal((await req(s,'executionComplete',{id:'r'})).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),before);assert.equal(s.tasks[0].isCompleted,false)
 s.io=fs;await req(s,'executionComplete',{id:'r'});await req(s,'executionComplete',{id:'r'});assert.equal(s.execution.records.length,1);assert.equal(s.execution.records[0].ms,1000)
 await req(s,'update',{id:'a',task:{id:'a',projectId:null,title:'改名'}});await req(s,'delete',{id:'a'});assert.equal(s.execution.records[0].projectId,'p');assert.equal(s.execution.records[0].title,'同名')
})
test('H2 旧缓存幂等、损坏不覆盖、偏好明确保存、样本数量与排除',async t=>{
 const {s}=await setup(t);const e=E.migrate({'saturday-focus-v2':'{"id":"unknown","running":true}','saturday-history-v1':'[{"title":"旧标题"}]','saturday-ai-user-habits':'喜欢安静'});assert.equal(e.legacy.length,3);assert.equal(e.records.length,0);assert.equal(e.preferences.enabled,false);assert.throws(()=>E.migrate({'saturday-focus-v2':'bad'}))
 for(let i=0;i<3;i++){await req(s,'executionStart',{id:'r'+i,taskId:'a'});await req(s,'executionComplete',{id:'r'+i});await req(s,'update',{id:'a',task:{id:'a',isCompleted:false}})}
 await req(s,'executionPreferences',{text:'明确偏好',enabled:true});assert.equal(E.summary(s.execution).samples,3);await req(s,'executionExclude',{id:'r0',excluded:true});assert.equal(E.summary(s.execution).averageMinutes,null)
 await req(s,'executionManual',{id:'m',taskId:'b',ms:1250,reason:'人工补录'});await req(s,'executionManual',{id:'m',taskId:'b',ms:1250,reason:'人工补录'});await req(s,'executionRevise',{id:'m',ms:2000,reason:'查验后修正'});assert.equal(s.execution.records.at(-1).audit.at(-1).previousMs,1250)
})
test('H2 调整安排消除自冲突、真实冲突/资料变化拒绝、取消不改截止计时',async t=>{
 const {s}=await setup(t);const start=+new Date('2030-01-01T09:00');await req(s,'update',{id:'a',task:{id:'a',plannedAt:start,plannedEndAt:start+1800000,dueAt:start+86400000}})
 const args={id:'adj',taskId:'a',reason:'合成调整',input:{projectId:'p',date:'2030-01-01',totalMinutes:30,energy:'medium',preference:'deadline',windows:[{startAt:start+60000,endAt:start+1860000}],estimates:{}},slots:[{taskId:'a',startAt:start+60000,endAt:start+1860000,reason:'合成'}]}
 assert.equal((await req(s,'executionAdjustDraft',args)).ok,true);assert.equal(s.tasks[0].plannedAt,start);await req(s,'executionAdjustConfirm',{id:'adj'});assert.equal(s.tasks[0].dueAt,start+86400000);assert.equal(s.tasks[0].plannedAt,start+60000)
 await req(s,'executionAdjustDraft',{...args,id:'stale'});await req(s,'eventAdd',{event:{id:'e',title:'占用',startAt:start,endAt:start+3600000}});assert.equal((await req(s,'executionAdjustConfirm',{id:'stale'})).ok,false);assert.equal((await req(s,'executionAdjustDraft',{...args,id:'conflict'})).ok,false)
 await req(s,'executionAdjustDraft',{id:'cancel',taskId:'a',cancel:true,reason:'取消'});await req(s,'executionAdjustConfirm',{id:'cancel'});assert.equal(s.tasks[0].plannedAt,undefined);assert.equal(s.tasks[0].dueAt,start+86400000)
})
test('H2 v4迁移备份、失败原文保留、旧缓存不重导，恢复旧备份先重读',async t=>{
 const {s}=await setup(t);const v=JSON.parse(await fs.readFile(s.file,'utf8'));v.version=4;delete v.execution;const raw=JSON.stringify(v);await fs.writeFile(s.file,raw)
 s.io={...fs,rename:async()=>{throw Error('synthetic')}};assert.equal((await req(s,'initialize',{executionRaw:{'saturday-ai-user-habits':'旧偏好'}})).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),raw)
 s.io=fs;assert.equal((await req(s,'initialize',{executionRaw:{'saturday-ai-user-habits':'旧偏好'}})).ok,true);assert.equal(s.execution.legacy.length,1);await req(s,'initialize',{executionRaw:{'saturday-ai-user-habits':'另一份'}});assert.equal(s.execution.legacy[0].value,'旧偏好')
 let backup;for(const name of await fs.readdir(s.backups))if(name.startsWith('tasks-')&&JSON.parse(await fs.readFile(path.join(s.backups,name),'utf8')).version===4)backup=name
 assert.ok(backup);await req(s,'recover',{backupName:backup});assert.equal((await req(s,'executionStart',{taskId:'a',id:'blocked'})).ok,false);await req(s,'initialize');assert.equal(s.execution.migrated,true)
})
