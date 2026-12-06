const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const {TaskStore}=require('../task-store.cjs'),ai=require('../ai-service.cjs')
const req=(s,action,data={})=>s.request({action,requestId:crypto.randomUUID(),...data})
const candidate=id=>({id,taskId:'task:'+id,source:'合成AI',original:'明天交报告',status:'pending',audit:[],draft:{title:'同名报告',dueAt:null,duration:30,projectId:null}})
async function setup(t,initial){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-f-unit-')),s=new TaskStore(dir);if(initial)await fs.writeFile(s.file,initial);await s.open();t.after(async()=>{await s.close();await fs.rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:80})});await req(s,'initialize');return s}
test('F 候选不写任务，选择项目后原子确认、并发/丢回执重试幂等，同名独立',async t=>{
 const s=await setup(t);await req(s,'projectAdd',{project:{id:'p',name:'课程',description:''}})
 await req(s,'candidateEnqueue',{candidates:[candidate('a'),candidate('b')]});assert.equal(s.tasks.length,0)
 assert.equal((await req(s,'candidateConfirm',{id:'a'})).ok,false)
 await req(s,'candidateUpdate',{id:'a',draft:{title:'改稿',projectId:'p'}})
 const replies=await Promise.all([req(s,'candidateConfirm',{id:'a'}),req(s,'candidateConfirm',{id:'a'})]);assert.ok(replies.every(r=>r.ok));assert.equal(s.tasks.length,1);assert.equal(s.candidates[0].status,'confirmed')
 await req(s,'candidateEnqueue',{candidates:[candidate('a')]});assert.equal(s.candidates.length,2)
 await req(s,'candidateUpdate',{id:'b',draft:{projectId:'p'}});await req(s,'candidateConfirm',{id:'b'});assert.equal(s.tasks.length,2);assert.equal(s.tasks[0].title,'改稿');assert.equal(s.candidates[0].original,'明天交报告');assert.equal(s.candidates[0].audit.at(-1).event,'confirmed')
 const r=new TaskStore(s.directory,{readOnly:true});await req(r,'initialize');assert.deepEqual(r.snapshot().candidates,s.candidates)
})
test('F 忽略/关闭/重启不保存，版本2与旧备份升级保留项目归属',async t=>{
 const s=await setup(t,JSON.stringify({version:2,legacyMigrated:true,revision:2,projects:[{id:'p',name:'旧项目',description:''}],tasks:[{id:'old',title:'旧任务',projectId:'p',isCompleted:true}]}))
 assert.equal(s.projects[0].id,'p');assert.equal(s.tasks[0].isCompleted,true);assert.equal(JSON.parse(await fs.readFile(s.file,'utf8')).version,9)
 await req(s,'candidateEnqueue',{candidates:[candidate('close'),candidate('ignore')]});await req(s,'candidateIgnore',{id:'ignore'})
 const r=new TaskStore(s.directory,{readOnly:true});await req(r,'initialize');assert.equal(r.tasks.length,1);assert.equal(r.candidates[0].status,'pending');assert.equal(r.candidates[1].status,'ignored')
 const backups=await fs.readdir(s.backups);let legacyBackup;for(const name of backups)if(name.startsWith('tasks-')&&JSON.parse(await fs.readFile(path.join(s.backups,name),'utf8')).version===2){legacyBackup=name;break}assert.ok(legacyBackup);assert.equal((await req(s,'recover',{backupName:legacyBackup})).ok,true);assert.equal(s.tasks[0].projectId,'p');assert.deepEqual(s.candidates,[])
})
test('F 替换失败保留候选草稿和任务原文，确认结果无一半成功',async t=>{
 const s=await setup(t);await req(s,'projectAdd',{project:{id:'p',name:'课程',description:''}});await req(s,'candidateEnqueue',{candidates:[candidate('a')]});await req(s,'candidateUpdate',{id:'a',draft:{projectId:'p',title:'用户改稿'}})
 const before=await fs.readFile(s.file,'utf8'),io=s.io;s.io={...io,rename:async()=>{throw Error('synthetic')}}
 assert.equal((await req(s,'candidateConfirm',{id:'a'})).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),before);assert.equal(s.candidates[0].status,'pending');assert.equal(s.tasks.length,0)
 s.io=io;await req(s,'candidateConfirm',{id:'a'});assert.equal(s.tasks.length,1)
})
test('F AI解析拒绝无效JSON/字段/项目/建议ID，计划与闲聊没有可执行操作',()=>{
 const reply={reply:'合成',intent:'chat',tasks:[]};assert.equal(ai.parse(JSON.stringify(reply),{}).intent,'chat')
 for(const value of ['', 'xxx', '{}',JSON.stringify({...reply,intent:'delete'}),JSON.stringify({...reply,intent:'plan',suggestedTaskId:'unknown'}),JSON.stringify({...reply,intent:'add_tasks',tasks:[{title:'任务',duration:'30'}]}),JSON.stringify({...reply,intent:'add_tasks',tasks:[{title:'任务',projectId:'bad'}]})])assert.throws(()=>ai.parse(value,{}))
})
test('F 请求保持真实模型，HTTP错误/断网/取消/空回复不自动重试',async()=>{
 for(const status of [401,402,429,500]){let calls=0;await assert.rejects(ai.send({body:{model:'deepseek-v4-pro'},secret:'synthetic',messages:[],fetchImpl:async(_,opts)=>{calls++;assert.equal(JSON.parse(opts.body).model,'deepseek-v4-pro');return{ok:false,status}}}));assert.equal(calls,1)}
 await assert.rejects(ai.send({body:{model:'bad'},secret:'synthetic',messages:[],fetchImpl:()=>assert.fail('must not send')}))
 await assert.rejects(ai.send({body:{model:'deepseek-flash'},secret:'',messages:[]}))
 await assert.rejects(ai.send({body:{model:'deepseek-flash'},secret:'synthetic',messages:[],fetchImpl:async()=>{throw new TypeError('offline')}}),/网络/)
 const controller=new AbortController();await assert.rejects(ai.send({body:{model:'deepseek-flash'},secret:'synthetic',messages:[],signal:controller.signal,fetchImpl:async()=>{controller.abort();return{ok:true,json:async()=>({})}}}),/取消/)
})

test('F 空回复、坏响应与超时信号明确失败，草稿控制字段不能覆盖任务ID',async()=>{
 for(const content of ['', 'not-json',JSON.stringify({reply:'ok',intent:'add_tasks',tasks:[{title:'t',rhythm:'bad'}]})])await assert.rejects(ai.send({body:{model:'deepseek-flash'},secret:'synthetic',messages:[],fetchImpl:async()=>({ok:true,json:async()=>({choices:[{message:{content}}]})})}))
 const controller=new AbortController();controller.abort(new Error('synthetic timeout'));await assert.rejects(ai.send({body:{model:'deepseek-flash'},secret:'synthetic',messages:[],signal:controller.signal,fetchImpl:async()=>({ok:true})}),/取消或超时/)
 assert.throws(()=>require('../candidate-store.cjs').decode([{...candidate('a'),draft:{title:'t',id:'override'}}]))
})
