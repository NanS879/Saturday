const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto')
const P=require('../planning.cjs'),{TaskStore,decode}=require('../task-store.cjs'),AI=require('../ai-service.cjs')
const at=(time)=>+new Date('2030-06-10T'+time),input=(extra={})=>({projectId:'p',date:'2030-06-10',totalMinutes:120,energy:'medium',preference:'deadline',windows:[{startAt:at('09:00'),endAt:at('11:00')}],estimates:{},...extra})
const task=(id,extra={})=>({id,title:'同名任务',projectId:'p',duration:60,isCompleted:false,...extra})
const state=(tasks=[task('a'),task('b')],events=[])=>({tasks,projects:[{id:'p',name:'合成项目',description:''},{id:'q',name:'其他项目',description:''}],events,plans:[],calendarMigrated:true})
const req=(s,action,data={})=>s.request({action,requestId:crypto.randomUUID(),...data})
test('H1 中文时间要求只提取时长/精力，不推测具体开始',()=>{
 const {planningHints}=require('../../Frontend/LegacyUI/src/planningInput.ts')
 assert.deepEqual(planningHints('今天有两小时、精力一般'),{totalMinutes:120,energy:'medium'})
 assert.deepEqual(planningHints('三十分钟，很累'),{totalMinutes:30,energy:'low'})
 assert.deepEqual(planningHints('1.5小时'),{totalMinutes:90});assert.deepEqual(planningHints('尽快安排'),{})
})
async function setup(t,raw,io){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-h1-unit-')),s=new TaskStore(dir,{io});if(raw!=null)await fs.writeFile(s.file,raw);await s.open();t.after(async()=>{await s.close();await fs.rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:80})});return s}
async function seed(t,io){const s=await setup(t,null,io);assert.equal((await req(s,'initialize')).ok,true);await req(s,'projectAdd',{project:state().projects[0]});await req(s,'add',{tasks:[task('a',{dueAt:at('10:00')}),task('b')]});return s}
test('H1 两小时全排、部分排、完全排不下；不压缩、不改截止',()=>{
 const s=state();assert.equal(P.generate(s,input()).slots.length,2)
 const part=P.generate(s,input({totalMinutes:60}));assert.equal(part.slots.length,1);assert.equal(part.omitted.length,1)
 const none=P.generate(s,input({totalMinutes:20}));assert.equal(none.slots.length,0);assert.equal(none.omitted.length,2)
 assert.deepEqual(s,state());assert.throws(()=>P.input(input({windows:[]})),/具体可用时段/)
})
test('H1 多时段、跨日、跨项目同名占用；未知截止、缺估时明确建议',()=>{
 const s=state([task('a',{duration:undefined}),task('b',{dueAt:1}),task('other',{projectId:'q',plannedAt:at('09:00'),duration:30})])
 const result=P.generate(s,input({windows:[{startAt:at('09:00'),endAt:at('09:30')},{startAt:at('23:30'),endAt:+new Date('2030-06-11T01:00')}]}))
 assert.equal(result.slots.length,2);assert.equal(result.slots[0].taskId,'b');assert.ok(result.warnings.some(w=>w.includes('逾期')));assert.ok(result.warnings.some(w=>w.includes('建议估时')));assert.ok(result.warnings.some(w=>w.includes('截止未设置')))
 assert.ok(!result.slots.some(s=>s.taskId==='other'));assert.equal(result.slots[0].startAt,at('23:30'))
})
test('H1 本机拒绝未知/重复/已安排/项目外ID、坏格式、冲突和超预算',()=>{
 const s=state([task('a'),task('b'),task('other',{projectId:'q'}),task('scheduled',{plannedAt:at('08:00')})],[{id:'e',title:'日程',startAt:at('10:00'),endAt:at('11:00')}])
 const slot={taskId:'a',startAt:at('09:00'),endAt:at('10:00'),reason:'合成依据'}
 for(const slots of [[{...slot,taskId:'x'}],[slot,slot],[{...slot,taskId:'other'}],[{...slot,taskId:'scheduled'}],[{...slot,startAt:'wrong'}],[{...slot,endAt:at('09:30')}],[{...slot,startAt:at('10:00'),endAt:at('11:00')}],[slot,{...slot,taskId:'b'}]])assert.throws(()=>P.validate(s,input(),slots))
 assert.throws(()=>P.validate(s,input({totalMinutes:30}),[slot]),/总可用/)
 assert.throws(()=>P.validate(s,input({windows:[{startAt:at('08:00'),endAt:at('09:00')}]}),[slot]),/可用时段/)
})
test('H1 草稿不改任务；确认批量原子失败、重试及丢回执幂等，重启恢复',async t=>{
 let broken=false;const io={...fs,rename:async(...a)=>{if(broken)throw Object.assign(Error('synthetic'),{code:'EACCES'});return fs.rename(...a)}}
 const s=await seed(t,io),original=structuredClone(s.tasks)
 assert.equal((await req(s,'planGenerate',{id:'plan',input:input()})).ok,true);assert.deepEqual(s.tasks,original)
 const before=await fs.readFile(s.file,'utf8');broken=true;assert.equal((await req(s,'planConfirm',{id:'plan'})).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),before);assert.deepEqual(s.tasks,original)
 broken=false;assert.equal((await req(s,'planConfirm',{id:'plan'})).ok,true);const confirmed=await fs.readFile(s.file,'utf8'),rev=s.revision
 assert.equal(s.tasks[0].dueAt,original[0].dueAt);assert.ok(s.tasks.every(t=>t.plannedAt&&t.plannedEndAt));assert.equal(s.plans[0].status,'confirmed')
 assert.equal((await req(s,'planConfirm',{id:'plan'})).ok,true);assert.equal(s.revision,rev);assert.equal(await fs.readFile(s.file,'utf8'),confirmed)
 const r=new TaskStore(s.directory,{readOnly:true});assert.equal((await req(r,'initialize')).ok,true);assert.deepEqual(r.tasks,s.tasks);assert.deepEqual(r.plans,s.plans)
})
test('H1 核对期间完成/编辑/改归属/新增日程，确认停止并要求重核对',async t=>{
 for(const action of ['complete','update','move','event']){
  const s=await seed(t);await req(s,'projectAdd',{project:state().projects[1]});await req(s,'planGenerate',{id:'p1',input:input()})
  if(action==='event')await req(s,'eventAdd',{event:{id:'e',title:'合成占用',startAt:at('09:00'),endAt:at('09:10')}})
  else if(action==='complete')await req(s,'complete',{id:'a'})
  else await req(s,'update',{id:'a',task:{id:'a',...(action==='move'?{projectId:'q'}:{title:'改稿'})}})
  const before=await fs.readFile(s.file,'utf8'),reply=await req(s,'planConfirm',{id:'p1'});assert.equal(reply.ok,false);assert.match(reply.error.message,/已变化/);assert.equal(await fs.readFile(s.file,'utf8'),before)
 }
})
test('H1 取消、恢复草稿、独立日程增删保存，重复事件身份安全',async t=>{
 const s=await seed(t);await req(s,'planGenerate',{id:'draft',input:input()});await req(s,'planGenerate',{id:'cancel',input:input()});await req(s,'planCancel',{id:'cancel'});assert.equal((await req(s,'planConfirm',{id:'cancel'})).ok,false);assert.ok(s.tasks.every(t=>!t.plannedAt))
 const r=new TaskStore(s.directory,{readOnly:true});await req(r,'initialize');assert.equal(r.plans[0].status,'draft')
 const event={id:'e',title:'活动',startAt:at('12:00'),endAt:at('13:00')};await req(s,'eventAdd',{event});await req(s,'eventAdd',{event});assert.equal(s.events.length,1);assert.equal((await req(s,'eventAdd',{event:{...event,title:'不同'}})).ok,false);await req(s,'eventDelete',{id:'e'});assert.equal(s.events.length,0)
})
test('H1 数组/v1～3迁移旧日程一次、备份、无样例注入及损坏迁移不覆盖',async t=>{
 const legacy=JSON.stringify([{id:100,year:2030,month:5,date:10,title:'合成旧日程',category:'工作',startTime:'12:00',endTime:'13:00'}])
 for(const version of [0,1,2,3]){
  const raw=JSON.stringify(version?{version,legacyMigrated:true,revision:1,tasks:[task('old',{projectId:undefined})],...(version>=2?{projects:[]}:{}),...(version===3?{candidates:[]}:{} )}:[task('old',{projectId:undefined})]),s=await setup(t,raw)
  assert.equal((await req(s,'initialize',{calendarRaw:legacy})).ok,true);assert.equal(s.events[0].id,'legacy-event:100');assert.equal(s.tasks[0].id,'old');assert.equal(decode(await fs.readFile(s.file,'utf8')).calendarMigrated,true)
  await req(s,'eventDelete',{id:'legacy-event:100'});await req(s,'initialize',{calendarRaw:legacy});assert.equal(s.events.length,0)
  assert.ok((await fs.readdir(s.backups)).some(n=>n.startsWith('legacy-cache-')))
  const backup=(await fs.readdir(s.backups)).find(n=>n.startsWith('tasks-'));assert.equal((await req(s,'recover',{backupName:backup})).ok,true)
 }
 const raw='[]',s=await setup(t,raw);assert.equal((await req(s,'initialize',{calendarRaw:'broken'})).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),raw)
 const empty=await setup(t);await req(empty,'initialize');assert.deepEqual(empty.tasks,[]);assert.deepEqual(empty.events,[])
 const readonly=new TaskStore(empty.directory,{readOnly:true});assert.equal((await req(readonly,'planGenerate',{id:'p',input:input()})).error.code,'READ_ONLY')
})
test('H1 任务安排/截止分开、跨日拆分、今日不被未来截止隐藏',()=>{
 const {calendarRows,isFutureTask}=require('../../Frontend/LegacyUI/src/calendarLogic.ts')
 const t=task('a',{plannedAt:at('23:30'),plannedEndAt:+new Date('2030-06-11T00:30'),dueAt:+new Date('2030-06-14T18:00')})
 const rows=calendarRows([t],[]);assert.equal(rows.filter(r=>r.kind==='task').length,2);assert.equal(rows.find(r=>r.kind==='deadline').date,14);assert.equal(isFutureTask(t,at('10:00')),false);assert.equal(rows[0].id,rows[1].id)
})
test('H1 AI结构独立验证、使用实际模型、最小资料、格式/断网/超时/取消失败',async()=>{
 const c=P.context(state(),input()),controller=new AbortController();let sent
 const args={body:{model:'deepseek-flash'},context:c,project:state().projects[0],getSecret:()=> 'synthetic-not-a-key',signal:controller.signal}
 const reply=await AI.plan({...args,fetchImpl:async(url,options)=>{
  sent=JSON.parse(options.body)
  return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({slots:P.generate(state(),input()).slots})}}]})}
 }})
 assert.equal(sent.model,'deepseek-flash');assert.equal(reply.slots.length,2);assert.ok(!JSON.stringify(sent).includes('其他项目'));assert.equal(sent.messages.length,2)
 for(const content of ['', '{}','invalid',JSON.stringify({slots:[{taskId:1}]})])assert.throws(()=>AI.parsePlan(content))
 await assert.rejects(AI.plan({...args,fetchImpl:async()=>{throw new TypeError('offline')}}),/网络连接/)
 await assert.rejects(AI.plan({...args,fetchImpl:async()=>({ok:false,status:504})}),/超时/)
 for(const status of [401,402,429])await assert.rejects(AI.plan({...args,fetchImpl:async()=>({ok:false,status})}))
 controller.abort();await assert.rejects(AI.plan({...args,fetchImpl:async()=>({ok:true})}),/取消/)
})
