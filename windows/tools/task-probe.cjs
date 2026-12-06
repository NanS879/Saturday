const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(`(async()=>{${code}})()`),data=process.env.SATURDAY_DATA_DIR,file=path.join(data,'tasks.json'),expectedFile=path.join(data,'expected.json')
 const api=(action,args={})=>js(`return window.saturdayTasks.request(${JSON.stringify({action,requestId:crypto.randomUUID(),...args})})`)
 const count=()=>js(`return Number(document.querySelector('[data-task-count]').dataset.taskCount)`)
 const wait=async(condition,label)=>{for(let i=0;i<60;i++){if(await condition())return;await pause(50)}throw Error('Timeout: '+label)}
 const click=async selector=>{await js(`const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('Missing '+${JSON.stringify(selector)});el.click()`);await pause(100)}
 const input=async(selector,value)=>{await js(`const el=document.querySelector(${JSON.stringify(selector)});const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}))`);await pause(50)}
 const fault=kind=>fs.writeFileSync(path.join(data,'fault.json'),JSON.stringify({kind}))
 const disk=()=>JSON.parse(fs.readFileSync(file,'utf8')).tasks
 await pause(200);await js(`document.documentElement.classList.add('reduce-app-motion')`)
 if(process.env.SATURDAY_TASK_TEST_PHASE==='empty-restart'){assert.equal(await count(),0);assert.deepEqual(disk(),[]);return['empty-file-overrides-stale-cache-on-real-restart']}
 if(process.env.SATURDAY_TASK_TEST_PHASE==='restart'){
  assert.deepEqual(disk(),JSON.parse(fs.readFileSync(expectedFile,'utf8')));assert.equal(await count(),2)
  await click('.floating-controls');await click('[aria-label="日历"]')
  await js(`document.querySelector('.calendar-day.is-selected').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);await pause(100)
  assert.ok(await js(`return document.querySelector('.existing-event-list').textContent.includes('完整字段 A')`),'Calendar shares the stored task')
  const before=fs.readFileSync(file,'utf8');fault('rename');await click('[aria-label="删除日程：完整字段 A"]');assert.equal(fs.readFileSync(file,'utf8'),before);assert.ok(await js(`return !!document.querySelector('[aria-label="删除日程：完整字段 A"]')`));fault('')
  await click('[aria-label="删除日程：完整字段 A"]');await wait(async()=>await count()===1,'calendar deletes only A')
  assert.equal((await api('delete',{id:'b'})).ok,true);await wait(async()=>await count()===0,'last deletion reflected')
  await click('[aria-label="主要功能"]');await click('.todo-option')
  assert.equal(await js(`return document.querySelectorAll('.todo-item').length`),0);assert.ok(await js(`return document.querySelector('.todo-list').textContent.includes('暂无待办')`));assert.deepEqual(disk(),[])
  return['fields-and-completion-survive-real-restart','calendar-delete-failure-preserves-task-until-save-success','last-delete-produces-empty-ui-and-file']
 }
 const checks=[];assert.equal(await count(),0);assert.deepEqual(disk(),[]);assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).calendarMigrated,true);checks.push('fresh-user-empty-without-demo-calendar-migration-marker')
 const due=new Date();due.setHours(22,0,0,0)
 const task=id=>({id,title:'同名合成任务',category:'学习',time:'合成时间',priority:'high',isCompleted:false,duration:45,dueAt:due.getTime(),plannedAt:due.getTime()-3600000,plannedTime:'合成计划',rhythm:'green',source:'完全相同的合成原文'})
 const reply=await api('add',{tasks:[task('a'),task('b')]});assert.equal(reply.ok,true,JSON.stringify(reply));assert.equal(await count(),2)
 await api('add',{tasks:[task('a')]});assert.equal(disk().length,2)
 await click('.floating-controls');await click('[aria-label="主要功能"]');await click('.todo-option');assert.equal(await js(`return document.querySelectorAll('.todo-item').length`),2)
 await click('[data-task-id="a"]');await input('.todo-detail-card input[aria-label="待办事项"]','仅修改 A')
 const bytesBeforeInit=fs.readFileSync(file,'utf8'),editingSnapshot=(await api('initialize')).snapshot
 await js(`window.dispatchEvent(new CustomEvent('saturday-tasks',{detail:${JSON.stringify(editingSnapshot)}}));window.dispatchEvent(new CustomEvent('saturday-tasks',{detail:${JSON.stringify(editingSnapshot)}}))`)
 assert.equal(fs.readFileSync(file,'utf8'),bytesBeforeInit);assert.equal(await js(`return document.querySelector('.todo-detail-card input').value`),'仅修改 A');checks.push('initialization-and-repeated-snapshots-preserve-editor-draft-without-writing')
 for(const kind of ['write','rename','backup','read','ipc']){
  const before=fs.readFileSync(file,'utf8');fault(kind);await click('.todo-detail-card .add-todo-confirm')
  await wait(()=>js(`return !!document.querySelector('.todo-detail-error')`),'visible save error')
  assert.equal(fs.readFileSync(file,'utf8'),before);assert.equal(await js(`return document.querySelector('.todo-detail-card input[aria-label="待办事项"]').value`),'仅修改 A');assert.equal(disk().find(t=>t.id==='a').title,'同名合成任务');fault('')
 }checks.push('write-rename-backup-read-ipc-failures-preserve-file-input-and-visible-state')
 await click('.todo-detail-card .add-todo-confirm');await wait(()=>js(`return !document.querySelector('.todo-detail-card')`),'editor closes only after success');assert.equal(disk().find(t=>t.id==='b').title,'同名合成任务')
 const complete={...task('a'),title:'完整字段 A',category:'其他',duration:90,priority:'low',rhythm:'intense',source:'新的合成来源',plannedTime:'完整计划时间'}
 assert.equal((await api('update',{id:'a',task:complete})).ok,true);assert.deepEqual(disk().find(t=>t.id==='a'),{...complete,rhythm:'red'});checks.push('same-title-independent-edit-and-full-business-fields')
 await js(`window.dispatchEvent(new CustomEvent('saturday-start',{detail:${JSON.stringify(task('b'))}}))`);await wait(()=>js(`return !!document.querySelector('.focus-done')`),'acknowledged timer start');fault('rename');await click('.focus-done');await pause(100);assert.equal(disk().find(t=>t.id==='b').isCompleted,false);assert.ok(await js(`return !!document.querySelector('.focus-done')`));fault('')
 await click('.focus-done');await wait(async()=>disk().find(t=>t.id==='b').isCompleted,'acknowledged completion');assert.equal(disk().find(t=>t.id==='a').isCompleted,false);checks.push('pet-completion-failure-preserves-timer-then-targets-matching-id')
 await click('[aria-label="主要功能"]');await click('[aria-label="添加"]');await input('.add-todo-dialog-layer input[aria-label="待办事项"]','新增失败保留输入')
 fault('rename');await click('.add-todo-dialog-layer .add-todo-confirm');await wait(()=>js(`return document.querySelector('.add-todo-dialog-layer').textContent.includes('未保存')`),'add error');assert.equal(await js(`return document.querySelector('.add-todo-dialog-layer input').value`),'新增失败保留输入');fault('');checks.push('failed-new-task-stays-open-with-input')
 fault('ack');await click('.add-todo-dialog-layer .add-todo-confirm');await wait(()=>js(`return document.querySelector('.add-todo-dialog-layer').textContent.includes('未收到')`),'lost acknowledgement feedback');assert.equal(disk().length,3);const retryId=disk().find(task=>!['a','b'].includes(task.id)).id
 fault('');await click('.add-todo-dialog-layer .add-todo-confirm');await wait(()=>js(`return !document.querySelector('.add-todo-dialog-layer')?.getClientRects().length`),'retry acknowledged');assert.equal(disk().length,3);assert.equal(disk().filter(task=>task.id===retryId).length,1);await api('delete',{id:retryId});checks.push('committed-add-with-lost-receipt-retries-stable-id-without-duplication')
 await api('projectAdd',{project:{id:'d-project',name:'合成项目',description:''}})
 await js(`window.dispatchEvent(new CustomEvent('saturday-chat-review',{detail:{platform:'合成',sourceName:'合成聊天',suggestions:['请整理合成材料','请整理合成材料']}}))`);await pause(300)
 const queued=JSON.parse(fs.readFileSync(file,'utf8')).candidates.filter(c=>c.status==='pending');assert.equal(queued.length,2);assert.equal(disk().length,2)
 for(const c of queued){await api('candidateUpdate',{id:c.id,draft:{projectId:'d-project'}});assert.equal((await api('candidateConfirm',{id:c.id})).ok,true)}
 assert.equal(disk().length,4);const accepted=disk().filter(t=>!['a','b'].includes(t.id));assert.equal(new Set(accepted.map(t=>t.id)).size,2);for(const t of accepted)await api('delete',{id:t.id});checks.push('F-confirmation-gates-two-identical-source-candidates-with-independent-ids')
 const requests=Array.from({length:12},(_,i)=>({action:'add',requestId:'rapid-'+i,tasks:[task('rapid-'+i)]}))
 const replies=await js(`return Promise.all(${JSON.stringify(requests)}.map(request=>window.saturdayTasks.request(request)))`);assert.deepEqual(replies.map(r=>r.requestId),requests.map(r=>r.requestId));assert.ok(replies.every(r=>r.ok));assert.equal(disk().length,14)
 for(let i=0;i<12;i++)await api('delete',{id:'rapid-'+i})
 const snapshot=(await api('initialize')).snapshot;await js(`window.dispatchEvent(new CustomEvent('saturday-tasks',{detail:${JSON.stringify(snapshot)}}));window.dispatchEvent(new CustomEvent('saturday-tasks',{detail:${JSON.stringify(snapshot)}}))`);assert.equal(await count(),2);checks.push('rapid-request-receipts-and-duplicate-snapshot-idempotence')
 const valid=fs.readFileSync(file,'utf8'),backupName=`tasks-${Date.now()}-${crypto.randomUUID()}.json`;fs.writeFileSync(path.join(data,'task-backups',backupName),valid);fs.writeFileSync(file,'synthetic-damaged')
 await click('[aria-label="主要功能"]');await click('.todo-option');await click('[data-task-id="a"]');await input('.todo-detail-card input','损坏时仍保留的编辑');await click('.todo-detail-card .add-todo-confirm')
 await wait(()=>js(`return document.querySelector('[aria-label="任务存储状态"]')?.textContent.includes('损坏')`),'damaged file feedback');assert.equal(fs.readFileSync(file,'utf8'),'synthetic-damaged');assert.equal(await count(),2)
 await click('[aria-label="任务存储状态"] summary');await input('[aria-label="任务备份文件名"]',backupName);await click('[aria-label="任务存储状态"] details button');await wait(()=>js(`return !document.querySelector('[aria-label="任务存储状态"]')`),'recovery acknowledged')
 assert.deepEqual(disk(),JSON.parse(valid).tasks);assert.equal(await js(`return document.querySelector('.todo-detail-card input').value`),'损坏时仍保留的编辑');checks.push('damaged-file-not-empty-explicit-ui-recovery-preserves-draft')
 await js(`localStorage.setItem('saturday-tasks-v2',JSON.stringify([{id:'stale-only',title:'不能复活的旧缓存任务'}]))`)
 fs.writeFileSync(expectedFile,JSON.stringify(disk()));window.webContents.session.flushStorageData();await pause(150)
 return checks
}
module.exports={run}
