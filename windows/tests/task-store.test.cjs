const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process')
const {TaskStore}=require('../task-store.cjs')
const task=(id,extra={})=>({id,title:'同名任务',category:'学习',time:'原始时间文本',priority:'high',isCompleted:false,duration:45,dueAt:1900000000000,plannedAt:1899990000000,plannedTime:'计划文本',rhythm:'yellow',source:'合成原文',...extra})
const request=(store,action,data={})=>store.request({action,requestId:crypto.randomUUID(),...data})
async function setup(t,initial,options){const directory=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-task-unit-'));const store=new TaskStore(directory,options);if(initial!==undefined)await fs.writeFile(store.file,initial);await store.open();t.after(async()=>{await store.close();await fs.rm(directory,{recursive:true,force:true,maxRetries:6,retryDelay:80})});return store}
const read=async store=>JSON.parse(await fs.readFile(store.file,'utf8'))
test('不同 ID 同名及同原文任务独立操作，新增同 ID 重试幂等，空快照重启为空',async t=>{
 const snapshots=[],s=await setup(t,undefined,{onSnapshot:value=>snapshots.push(value)});assert.equal((await request(s,'initialize',{legacyRaw:null})).ok,true)
 await request(s,'add',{tasks:[task('a'),task('b')]});await request(s,'add',{tasks:[task('a',{title:'重试不能覆盖'} )]});assert.equal(s.tasks.length,2)
 await request(s,'update',{id:'a',task:task('a',{title:'只编辑 A',category:'其他',duration:70,priority:'low',rhythm:'red'})});await request(s,'complete',{id:'b'})
 const restored=new TaskStore(s.directory,{readOnly:true});await request(restored,'initialize');assert.deepEqual(restored.tasks,s.tasks);assert.equal(restored.tasks[0].duration,70);assert.equal(restored.tasks[1].isCompleted,true)
 await request(s,'delete',{id:'a'});assert.equal(s.tasks[0].id,'b');await request(s,'delete',{id:'b'});assert.deepEqual(snapshots.at(-1).tasks,[])
 await request(restored,'initialize',{legacyRaw:JSON.stringify([task('stale')])});assert.deepEqual(restored.tasks,[]);assert.deepEqual((await read(s)).tasks,[])
})
test('快速连续操作串行且请求 ID 不串位，所有业务字段完整保存',async t=>{
 const s=await setup(t);await request(s,'initialize');const requests=Array.from({length:30},(_,i)=>({action:'add',requestId:'request-'+i,tasks:[task('id-'+i)]}))
 const replies=await Promise.all(requests.map(r=>s.request(r)));assert.deepEqual(replies.map(r=>r.requestId),requests.map(r=>r.requestId));assert.ok(replies.every(r=>r.ok));assert.equal(s.tasks.length,30)
 assert.deepEqual((await read(s)).tasks,requests.map(r=>r.tasks[0]));assert.ok(replies.every((r,i)=>r.snapshot.tasks.length===i+1))
})
test('迁移按 ID 补缺失字段；冲突保留文件，缓存独有 ID 不复活，旧节奏兼容且只迁移一次',async t=>{
 const original=JSON.stringify([{id:'a',title:'文件标题',rhythm:0},{id:'b',title:'同名任务',duration:null}]);const s=await setup(t,original)
 const cache=JSON.stringify([task('a',{title:'缓存标题',rhythm:2}),task('b',{duration:60}),task('only-cache')]);assert.equal((await request(s,'initialize',{legacyRaw:cache})).ok,true)
 assert.equal(s.tasks.length,2);assert.equal(s.tasks[0].title,'文件标题');assert.equal(s.tasks[0].rhythm,'green');assert.equal(s.tasks[0].duration,45);assert.equal(s.tasks[1].duration,null)
 const backups=await fs.readdir(s.backups);assert.ok(backups.some(n=>n.startsWith('legacy-cache-')));assert.equal(await fs.readFile(path.join(s.backups,backups.find(n=>n.startsWith('tasks-'))),'utf8'),original)
 const bytes=await fs.readFile(s.file,'utf8');await request(s,'initialize',{legacyRaw:JSON.stringify([task('new-cache-id')])});assert.equal(await fs.readFile(s.file,'utf8'),bytes);assert.equal((await request(s,'initialize',{legacyRaw:'ignored-invalid-cache'})).warning,undefined)
})
test('有效空任务文件优先于非空缓存，不自动注入演示任务',async t=>{
 const s=await setup(t,'[]');await request(s,'initialize',{legacyRaw:JSON.stringify([task('demo')])});assert.deepEqual(s.tasks,[]);assert.deepEqual((await read(s)).tasks,[])
 const fresh=await setup(t);await request(fresh,'initialize',{legacyRaw:null});assert.deepEqual(fresh.tasks,[]);assert.deepEqual((await read(fresh)).tasks,[]);assert.equal((await read(fresh)).calendarMigrated,true)
})
test('文件缺失才导入有效缓存，原文保留且重复迁移不重复导入；无效缓存不建空文件',async t=>{
 const s=await setup(t),raw=JSON.stringify([task('old',{rhythm:'gentle'})]);await request(s,'initialize',{legacyRaw:raw});assert.equal(s.tasks[0].rhythm,'green');assert.equal((await read(s)).legacyMigrated,true)
 await request(s,'delete',{id:'old'});await request(s,'initialize',{legacyRaw:raw});assert.deepEqual(s.tasks,[])
 const bad=await setup(t);assert.equal((await request(bad,'initialize',{legacyRaw:'bad'})).ok,false);await assert.rejects(fs.stat(bad.file),{code:'ENOENT'})
})
test('损坏、重复 ID、缺少身份不能变为空文件或套用缓存导入',async t=>{
 for(const raw of ['damaged',JSON.stringify([task('a'),task('a')]),JSON.stringify([{title:'缺少 ID'}])]){
  const s=await setup(t,raw);const reply=await request(s,'initialize',{legacyRaw:JSON.stringify([task('cache')])});assert.equal(reply.ok,false);assert.equal(await fs.readFile(s.file,'utf8'),raw);assert.ok(reply.error.backupPath);assert.equal((await request(s,'add',{tasks:[task('new')]})).ok,false)
 }
})
test('写入、替换、备份和读取失败均不改变原文件、不发布成功快照',async t=>{
 for(const kind of ['write','rename','backup','read']){
  let fault=false;const failure=()=>{const e=Error('synthetic');e.code='EACCES';throw e};const io={...fs,
   readFile:(file,...args)=>fault&&kind==='read'&&path.basename(file)==='tasks.json'?failure():fs.readFile(file,...args),
   rename:(...args)=>fault&&kind==='rename'?failure():fs.rename(...args),
   open:async(file,...args)=>{if(fault&&kind==='backup'&&file.includes('task-backups'))failure();const handle=await fs.open(file,...args);if(fault&&kind==='write'&&file.endsWith('.tmp'))return{writeFile:failure,sync:()=>handle.sync(),close:()=>handle.close()};return handle}
  };const snapshots=[],s=await setup(t,undefined,{io,onSnapshot:s=>snapshots.push(s)});await request(s,'initialize');await request(s,'add',{tasks:[task('a')]});const before=await fs.readFile(s.file,'utf8'),count=snapshots.length;fault=true
  const reply=await request(s,'update',{id:'a',task:task('a',{title:'不会保存'})});assert.equal(reply.ok,false,kind);assert.equal(await fs.readFile(s.file,'utf8'),before);assert.equal(s.tasks[0].title,'同名任务');assert.equal(snapshots.length,count)
 }
})
test('备份可明确恢复；恢复替换失败保留损坏原文件，不虚报成功',async t=>{
 let failRename=false;const s=await setup(t,undefined,{io:{...fs,rename:(...args)=>{if(failRename){const e=Error('synthetic');e.code='EPERM';throw e}return fs.rename(...args)}}});await request(s,'initialize');await request(s,'add',{tasks:[task('a')]});await request(s,'add',{tasks:[task('b')]})
 const entries=(await fs.readdir(s.backups)).filter(n=>n.startsWith('tasks-'));let backup;for(const name of entries){const saved=JSON.parse(await fs.readFile(path.join(s.backups,name),'utf8'));if(saved.tasks?.length===1)backup=name}assert.ok(backup);await fs.writeFile(s.file,'damaged');assert.equal((await request(s,'initialize')).ok,false)
 failRename=true;assert.equal((await request(s,'recover',{backupName:backup})).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),'damaged')
 failRename=false;assert.equal((await request(s,'recover',{backupName:backup})).ok,true);assert.deepEqual(s.tasks,[task('a')]);assert.equal((await request(s,'recover',{backupName:'../tasks.json'})).ok,false)
})
test('IPC 控制字段不写入业务数据，错误字段及跨 ID 编辑被拒绝',async t=>{
 const s=await setup(t);await request(s,'initialize');await request(s,'add',{tasks:[task('a')],title:'控制层标题',originalTitle:'控制层原名'});assert.equal(Object.hasOwn((await read(s)).tasks[0],'action'),false)
 assert.equal((await request(s,'add',{tasks:[{...task('b'),requestId:'nested'}]})).ok,false);assert.equal((await request(s,'update',{id:'a',task:task('b')})).ok,false)
 assert.equal((await request(s,'add',{tasks:[task('bad-date',{dueAt:1e30})]})).ok,false)
})
test('同目录跨进程只允许一个写入实例，不同临时目录可独立写；关闭后可重新取得锁',async t=>{
 const s=await setup(t),other=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-task-lock-'));t.after(()=>fs.rm(other,{recursive:true,force:true,maxRetries:6,retryDelay:80}))
 const code=`const {TaskStore}=require(process.argv[1]);const s=new TaskStore(process.argv[2]);s.open().then(()=>s.close()).then(()=>process.exit(0)).catch(()=>process.exit(7))`
 const run=directory=>spawnSync(process.execPath,['-e',code,require.resolve('../task-store.cjs'),directory],{timeout:10000,encoding:'utf8'})
 assert.equal(run(s.directory).status,7);assert.equal(run(other).status,0);await s.close();s.release=null;assert.equal(run(s.directory).status,0)
})
test('普通隔离启动只读：不导入缓存、不写正式任务、恢复也被拒绝',async t=>{
 const s=await setup(t,undefined,{readOnly:true});assert.equal((await request(s,'initialize',{legacyRaw:JSON.stringify([task('not-imported')])})).ok,true);assert.deepEqual(s.tasks,[])
 for(const action of ['add','update','delete','complete','recover'])assert.equal((await request(s,action,{tasks:[task('x')],id:'x'})).error.code,'READ_ONLY')
 assert.deepEqual(await fs.readdir(s.directory),[])
})
test('任务专项写入必须同时满足临时路径、标记与随机凭证；普通检查不能用单个开关绕过',async t=>{
 const {allowTaskTest}=require('../runtime-config.cjs'),directory=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-tasks-test-'));t.after(()=>fs.rm(directory,{recursive:true,force:true,maxRetries:6,retryDelay:80}))
 const token=crypto.randomUUID();await fs.writeFile(path.join(directory,'task-test.json'),JSON.stringify({token}))
 assert.equal(allowTaskTest(directory,{SATURDAY_SMOKE_TEST:'1'}),false)
 assert.throws(()=>allowTaskTest(directory,{SATURDAY_SMOKE_TEST:'1',SATURDAY_TASK_TEST_DIR:directory,SATURDAY_TASK_TEST_TOKEN:'wrong'}))
 assert.equal(allowTaskTest(directory,{SATURDAY_SMOKE_TEST:'1',SATURDAY_TASK_TEST_DIR:directory,SATURDAY_TASK_TEST_TOKEN:token}),true)
})
test('初始读取权限失败不能套用缓存导入；退出等待已排队的写入并拒绝新请求',async t=>{
 let deny=true;const s=await setup(t,JSON.stringify([task('a')]),{io:{...fs,readFile:(...args)=>{if(deny){const e=Error('synthetic');e.code='EACCES';throw e}return fs.readFile(...args)}}})
 const reply=await request(s,'initialize',{legacyRaw:JSON.stringify([task('cache')])});assert.equal(reply.error.code,'READ_FAILED');assert.deepEqual(JSON.parse(await fs.readFile(s.file,'utf8')),[task('a')])
 deny=false;await request(s,'initialize');const write=request(s,'add',{tasks:[task('b')]});const closing=s.close();assert.equal((await request(s,'delete',{id:'a'})).error.code,'CLOSING');assert.equal((await write).ok,true);await closing;assert.equal((await read(s)).tasks.length,2)
})
test('迁移替换失败不改原数组；重试成功后不再套用缓存，重复读取不写文件',async t=>{
 let deny=true;const raw=JSON.stringify([{id:'a',title:'原档标题'}]),cache=JSON.stringify([task('a')]),s=await setup(t,raw,{io:{...fs,rename:(...args)=>{if(deny){const e=Error('synthetic');e.code='EPERM';throw e}return fs.rename(...args)}}})
 assert.equal((await request(s,'initialize',{legacyRaw:cache})).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),raw);deny=false
 assert.equal((await request(s,'initialize',{legacyRaw:cache})).ok,true);const current=await fs.readFile(s.file,'utf8');await request(s,'initialize',{legacyRaw:JSON.stringify([task('other')])});assert.equal(await fs.readFile(s.file,'utf8'),current);assert.equal(s.tasks[0].title,'原档标题')
})
test('中文空格与特殊字符数据目录支持写入和目录互斥',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-task-path-')),dir=path.join(root,'中文 空格 ! &');await fs.mkdir(dir)
 const s=new TaskStore(dir);await s.open();t.after(async()=>{await s.close();await fs.rm(root,{recursive:true,force:true,maxRetries:6,retryDelay:80})});await request(s,'initialize');assert.equal((await request(s,'add',{tasks:[task('unicode')]})).ok,true);assert.equal((await read(s)).tasks[0].id,'unicode')
 const second=new TaskStore(dir);await assert.rejects(second.open(),{code:'LOCKED'})
})
test('同一 ID 的快速字段更新由服务合并，不用旧整条任务覆盖其他已保存字段',async t=>{
 const s=await setup(t);await request(s,'initialize');await request(s,'add',{tasks:[task('a')]})
 const replies=await Promise.all([request(s,'update',{id:'a',task:{id:'a',title:'新标题'}}),request(s,'update',{id:'a',task:{id:'a',rhythm:'red'}}),request(s,'complete',{id:'a'})]);assert.ok(replies.every(reply=>reply.ok));assert.deepEqual(s.tasks[0],task('a',{title:'新标题',rhythm:'red',isCompleted:true}))
})
