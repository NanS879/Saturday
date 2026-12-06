const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const data=process.env.SATURDAY_DATA_DIR,disk=()=>JSON.parse(fs.readFileSync(path.join(data,'tasks.json'),'utf8'))
 const js=code=>window.webContents.executeJavaScript(`(async()=>{${code}})()`)
 const api=(action,args={})=>js(`return window.saturdayTasks.request(${JSON.stringify({action,requestId:crypto.randomUUID(),...args})})`)
 const click=async text=>{await js(`const e=[...document.querySelectorAll('[aria-label="执行与工作习惯"] button')].find(e=>e.textContent===${JSON.stringify(text)});if(!e||e.disabled)throw Error('Missing '+${JSON.stringify(text)});e.click()`);await pause(180)}
 if(process.env.SATURDAY_TASK_TEST_PHASE==='crash'){await api('update',{id:'t',task:{id:'t',isCompleted:false}});await api('executionStart',{id:'crash-session',taskId:'t'});await api('executionTick');return ['app-exit-with-running-checkpoint-for-crash-recovery']}
 if(process.env.SATURDAY_TASK_TEST_PHASE==='restart'){assert.equal(disk().execution.records[0].status,'completed');assert.equal(disk().execution.records.at(-1).status,'interrupted');assert.equal(disk().execution.records.at(-1).reviewed,false);await js(`window.dispatchEvent(new CustomEvent('saturday-open-execution'))`);await pause(220);assert.ok(await js(`return document.querySelector('[aria-label="执行与工作习惯"]').textContent.includes('合成计时')`));return ['records-and-preferences-restore-after-process-restart']}
 await api('projectAdd',{project:{id:'p',name:'H2合成项目',description:''}});await api('add',{tasks:[{id:'t',title:'合成计时',projectId:'p',isCompleted:false}]})
 await js(`window.dispatchEvent(new CustomEvent('saturday-open-execution',{detail:{taskId:'t'}}))`);await pause(250);await click('开始计时');assert.equal(disk().execution.records.length,1);await click('开始计时');assert.equal(disk().execution.records.length,1);await click('暂停');const ms=disk().execution.records[0].ms;assert.ok(ms>=0);await click('继续');
 fs.writeFileSync(path.join(data,'fault.json'),'{"kind":"rename"}');await click('完成任务并结束计时');assert.equal(disk().tasks[0].isCompleted,false);assert.ok(await js(`return document.querySelector('[aria-label="执行与工作习惯"]').textContent.includes('未保存')`))
 fs.writeFileSync(path.join(data,'fault.json'),'{"kind":"ack"}');await click('完成任务并结束计时');assert.equal(disk().tasks[0].isCompleted,true);fs.writeFileSync(path.join(data,'fault.json'),'{"kind":""}');const r=disk().execution.records[0];await api('executionComplete',{id:r.id});assert.equal(disk().execution.records.length,1)
 await api('executionPreferences',{text:'合成偏好',enabled:true});assert.equal(disk().execution.preferences.text,'合成偏好')
 return ['real-renderer-start-repeat-pause-resume','atomic-completion-failure-no-half-write','lost-ack-retry-no-duplicate','explicit-preferences-persist']
}
module.exports={run}
