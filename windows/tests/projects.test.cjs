const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto')
const {TaskStore}=require('../task-store.cjs')
const req=(s,action,data={})=>s.request({action,requestId:crypto.randomUUID(),...data})
const task=(id,extra={})=>({id,title:'同名',category:'学习',time:'待安排',priority:'normal',isCompleted:false,duration:42,source:'合成',...extra})
const project=id=>({id,name:'项目 '+id,description:'合成简介'})
async function setup(t,raw,io){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-project-unit-')),s=new TaskStore(dir,{io});if(raw!==undefined)await fs.writeFile(s.file,raw);await s.open();t.after(async()=>{await s.close();await fs.rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:80})});return s}
test('E 两项目同名任务独立，改归属不复制，快照/重启包含完整关联',async t=>{
 const s=await setup(t);await req(s,'initialize');for(const id of ['p','q'])assert.equal((await req(s,'projectAdd',{project:project(id)})).ok,true)
 await req(s,'projectAdd',{project:project('p')});assert.equal(s.projects.length,2)
 await req(s,'add',{tasks:[task('a',{projectId:'p'}),task('b',{projectId:'q'}),task('old')]})
 assert.equal((await req(s,'update',{id:'old',task:{id:'old',projectId:'p'}})).ok,true)
 await req(s,'update',{id:'old',task:{id:'old',projectId:'q'}});await req(s,'update',{id:'a',task:{id:'a',title:'只编辑A'}});await req(s,'complete',{id:'a'})
 assert.equal(s.tasks.length,3);assert.equal(s.tasks[1].title,'同名');assert.equal(s.tasks[2].duration,42)
 const r=new TaskStore(s.directory,{readOnly:true});await req(r,'initialize');assert.deepEqual(r.tasks,s.tasks);assert.deepEqual(r.projects,s.projects)
 await req(s,'delete',{id:'a'});assert.equal(s.tasks.length,2);assert.equal(s.projects.length,2)
 const before=await fs.readFile(s.file,'utf8');assert.equal((await req(s,'update',{id:'old',task:{id:'old',projectId:'missing'}})).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),before)
 assert.equal((await req(s,'projectUpdate',{project:{...project('p'),name:'改名'}})).ok,true);assert.equal(s.projects[0].name,'改名')
})
test('E D容器与数组迁移保存原ID字段/完成状态/迁移标记，备份可恢复，缓存不复活',async t=>{
 for(const raw of [JSON.stringify([task('old',{isCompleted:true})]),JSON.stringify({version:1,legacyMigrated:true,revision:7,tasks:[task('old',{isCompleted:true})]})]){
 const s=await setup(t,raw);assert.equal((await req(s,'initialize',{legacyRaw:JSON.stringify([task('rogue')])})).ok,true);assert.deepEqual(s.tasks,[task('old',{isCompleted:true})]);assert.deepEqual(s.projects,[])
 const saved=JSON.parse(await fs.readFile(s.file,'utf8'));assert.equal(saved.version,9);assert.equal(saved.legacyMigrated,true)
 const backup=(await fs.readdir(s.backups)).find(n=>n.startsWith('tasks-'));assert.equal(await fs.readFile(path.join(s.backups,backup),'utf8'),raw)
 await req(s,'projectAdd',{project:project('p')});assert.equal((await req(s,'recover',{backupName:backup})).ok,true);assert.deepEqual(s.projects,[]);assert.deepEqual(s.tasks,[task('old',{isCompleted:true})])
 }
})
test('E 迁移与关联保存替换失败时原文/项目/任务不出现半成功',async t=>{
 let broken=true;const io={...fs,rename:async(...args)=>{if(broken)throw Object.assign(Error('synthetic'),{code:'EACCES'});return fs.rename(...args)}}
 const raw=JSON.stringify({version:1,legacyMigrated:true,revision:2,tasks:[task('old')]}),s=await setup(t,raw,io)
 assert.equal((await req(s,'initialize')).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),raw)
 broken=false;await req(s,'initialize');await req(s,'projectAdd',{project:project('p')});const before=await fs.readFile(s.file,'utf8'),snapshot=s.snapshot()
 broken=true;assert.equal((await req(s,'update',{id:'old',task:{id:'old',projectId:'p'}})).ok,false);assert.deepEqual(s.snapshot(),snapshot);assert.equal(await fs.readFile(s.file,'utf8'),before)
 assert.equal((await req(s,'projectAdd',{project:project('q')})).ok,false);assert.deepEqual(s.snapshot(),snapshot)
 broken=false;assert.equal((await req(s,'update',{id:'old',task:{id:'old',projectId:'p'}})).ok,true)
})
test('E 拒绝悬空关联、重复项目与未知文件版本，普通隔离模式不能写项目',async t=>{
 const {decode}=require('../task-store.cjs');assert.throws(()=>decode(JSON.stringify({version:99,legacyMigrated:true,revision:1,projects:[],tasks:[]})));assert.throws(()=>decode(JSON.stringify({version:2,legacyMigrated:true,revision:1,projects:[project('p'),project('p')],tasks:[]})))
 const s=await setup(t,JSON.stringify({version:2,legacyMigrated:true,revision:1,projects:[],tasks:[task('a',{projectId:'missing'})]}));assert.equal((await req(s,'initialize')).ok,false)
 const readonly=new TaskStore(s.directory,{readOnly:true});assert.equal((await req(readonly,'projectAdd',{project:project('p')})).error.code,'READ_ONLY')
})

test('E 卡片统计：空/全完成/未知截止/多个截止及无截止顺序',()=>{
 const {projectSummary}=require('../../Frontend/LegacyUI/src/projectLogic.ts')
 assert.deepEqual(projectSummary([]),{done:0,total:0,due:undefined,next:undefined})
 assert.equal(projectSummary([task('done',{isCompleted:true,dueAt:1})]).next,undefined)
 const list=[task('first'),task('late',{dueAt:500}),task('early',{dueAt:100}),task('completed',{dueAt:1,isCompleted:true})]
 assert.equal(projectSummary(list).next.id,'early');assert.equal(projectSummary(list).due,100)
 assert.equal(projectSummary(list.slice(0,1)).next.id,'first');assert.equal(projectSummary(list.slice(0,1)).due,undefined)
})
