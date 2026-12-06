const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const data=process.env.SATURDAY_DATA_DIR,file=path.join(data,'tasks.json'),checks=[]
 const js=async code=>{const result=await window.webContents.executeJavaScript(`(async()=>{try{${code}}catch(e){return {__error:e.stack}}})()`);if(result?.__error)throw Error(result.__error);return result}
 const api=(action,args={})=>js(`return window.saturdayTasks.request(${JSON.stringify({action,requestId:crypto.randomUUID(),...args})})`)
 const disk=()=>JSON.parse(fs.readFileSync(file,'utf8'))
 const wait=async(f,label)=>{for(let n=0;n<100;n++){if(await f())return;await pause(60)}throw Error('Timeout '+label)}
 const click=async text=>{await js(`const e=[...document.querySelectorAll('.planning-panel button')].find(e=>e.textContent===${JSON.stringify(text)});if(!e||e.disabled)throw Error('Missing/disabled '+${JSON.stringify(text)});e.click()`);await pause(140)}
 const input=async(sel,value)=>{await js(`const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw Error('Missing input '+${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}))`);await pause(100)}
 const open=async projectId=>{await js(`window.dispatchEvent(new CustomEvent('saturday-open-planner',{detail:${JSON.stringify({projectId})}}))`);await pause(220)}
 const fault=kind=>fs.writeFileSync(path.join(data,'fault.json'),JSON.stringify({kind}))
 await js(`document.documentElement.classList.add('reduce-app-motion')`)
 if(process.env.SATURDAY_TASK_TEST_PHASE==='restart'){
  await js(`document.querySelector('[aria-label="帮我安排"]').click()`);await pause(300)
  assert.equal(disk().tasks.filter(t=>t.plannedAt).length,1);assert.ok(disk().plans.some(p=>p.status==='draft'))
  await wait(()=>js(`return document.querySelectorAll('.planning-panel [data-plan-task-id]').length===1`),'restored unconfirmed draft')
  assert.ok(await js(`return document.querySelector('.planning-panel').textContent.includes('待确认')`));return ['restart-restores-unconfirmed-draft-no-auto-apply','pet-opens-shared-project-planner']
 }
 for(const id of ['p','q'])assert.equal((await api('projectAdd',{project:{id,name:'合成项目 '+id,description:''}})).ok,true)
 const day=new Date();day.setHours(0,0,0,0);const start=+day+9*3600000,date=[day.getFullYear(),String(day.getMonth()+1).padStart(2,'0'),String(day.getDate()).padStart(2,'0')].join('-'),due=+day+3*86400000+18*3600000
 const tasks=[{id:'a',projectId:'p',title:'合成报告',duration:60,dueAt:due,category:'工作',time:'待安排',priority:'normal',isCompleted:false},{id:'b',projectId:'p',title:'合成报告',duration:60,category:'其他',time:'待安排',priority:'normal',isCompleted:false},{id:'c',projectId:'q',title:'合成报告',duration:30,category:'其他',time:'待安排',priority:'normal',isCompleted:false}]
 assert.equal((await api('add',{tasks})).ok,true)
 // Reach the project-specific entry through the real navigation.
 await js(`document.querySelector('.floating-controls').click()`);await pause(120);await js(`document.querySelector('[aria-label="主要功能"]').click()`);await pause(150)
 await js(`Array.from(document.querySelectorAll('.task-option')).find(e=>e.textContent.includes('项目')).click()`);await pause(180)
 await js(`document.querySelector('[data-project-id="p"]').click()`);await pause(150);await js(`Array.from(document.querySelectorAll('[aria-label="项目详情"] button')).find(e=>e.textContent==='规划这个项目').click()`);await pause(200)
 assert.equal(await js(`return document.querySelector('[aria-label="规划项目"]').value`),'p')
 await input('[aria-label="规划日期"]',date);await input('[aria-label="时段1开始"]',date+'T09:00');await input('[aria-label="时段1结束"]',date+'T11:00')
 await click('生成本地建议');await wait(()=>disk().plans.length===1,'draft generated');assert.ok(disk().tasks.every(t=>!t.plannedAt));assert.equal(disk().plans[0].slots.length,2)
 await wait(()=>js(`return document.querySelectorAll('.planning-panel [data-plan-task-id]').length===2`),'proposal displayed')
 const bounds=await js(`const e=document.querySelector('.planning-panel'),r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:innerWidth,h:innerHeight}`);assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.right<=bounds.w+2&&bounds.bottom<=bounds.h+2,JSON.stringify(bounds))
 fs.writeFileSync(path.join(data,'proposal.png'),(await window.webContents.capturePage()).toPNG())
 await click('暂时关闭（保留草稿）');await open('p');assert.equal(await js(`return document.querySelector('[aria-label="时段1开始"]').value`),date+'T09:00');assert.ok(disk().tasks.every(t=>!t.plannedAt));checks.push('project-entry-explicit-time-draft-close-no-apply-inward-bounds')
 await js(`document.querySelectorAll('.planning-panel [data-plan-task-id] button')[1].click()`);await pause(100)
 await input('[aria-label="安排1开始"]',date+'T09:10');await click('重新核对调整');await wait(()=>disk().plans[0].slots.length===1,'edited plan');assert.equal(disk().plans[0].slots[0].startAt,start+10*60000)
 await js(`Array.from(document.querySelectorAll('.planning-panel button')).find(e=>e.textContent==='确认应用排期').scrollIntoView({block:'center'})`);await pause(80)
 fault('rename');await click('确认应用排期');assert.ok(disk().tasks.every(t=>!t.plannedAt));assert.ok(await js(`return document.querySelector('.planning-panel').textContent.includes('未保存')`))
 fault('ack');await click('确认应用排期');await wait(()=>disk().tasks.filter(t=>t.plannedAt).length===1,'atomic commit lost ack');assert.ok(await js(`return document.querySelector('.planning-panel').textContent.includes('未收到')`))
 fault('');await click('确认应用排期');assert.equal(disk().tasks.filter(t=>t.plannedAt).length,1);assert.equal(disk().tasks[0].dueAt,due);assert.equal(disk().tasks[0].id,'a');checks.push('edit-remove-revalidate-save-failure-and-lost-ack-idempotent-confirm')
 // The actual calendar and today's view consume the same task and planned date, not its future deadline.
 await js(`document.querySelector('[aria-label="主要功能"]').click()`);await pause(100);await js(`document.querySelector('.todo-option').click()`);await pause(180)
 assert.ok(await js(`return !!document.querySelector('[data-task-id="a"]')`))
 await js(`document.querySelector('[aria-label="日历"]').click()`);await pause(150);await js(`document.querySelector('.calendar-day.is-selected').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);await pause(120)
 assert.ok(await js(`return document.querySelector('.existing-event-list').textContent.includes('执行安排')`))
 assert.ok(!(await js(`return document.querySelector('.existing-event-list').textContent.includes('截止提醒：合成报告')`)))
 fs.writeFileSync(path.join(data,'calendar.png'),(await window.webContents.capturePage()).toPNG())
 checks.push('today-and-calendar-share-task-id-and-execution-date-not-future-deadline')
 await open('p')
 // Synthetic model adapter never reads a key or calls fetch; production main cancellation is exercised.
 const i={projectId:'p',date,totalMinutes:60,energy:'medium',preference:'deadline',windows:[{startAt:start+70*60000,endAt:start+130*60000}],estimates:{}}
 for(const model of ['synthetic-invalid','synthetic-offline']){const r=await api('planAI',{id:model,model,input:i});assert.equal(r.ok,false);assert.ok(!disk().plans.some(p=>p.id===model))}
 await js(`window.__late=window.saturdayTasks.request(${JSON.stringify({action:'planAI',id:'late',requestId:'late-req',model:'synthetic-late',input:i})});return true`);await pause(50);await api('planAICancel',{id:'late'});const late=await js('return await window.__late');assert.equal(late.ok,false);assert.ok(!disk().plans.some(p=>p.id==='late'));checks.push('main-ai-invalid-offline-cancel-late-reply-never-saves')
 await js(`window.__stale=window.saturdayTasks.request(${JSON.stringify({action:'planAI',id:'stale',requestId:'stale-req',model:'synthetic-late',input:i})});return true`);await pause(50);assert.equal((await api('update',{id:'b',task:{id:'b',title:'合成报告改稿'}})).ok,true);const stale=await js('return await window.__stale');assert.equal(stale.ok,false);assert.match(stale.error.message,/已变化/);assert.ok(!disk().plans.some(p=>p.id==='stale'));checks.push('main-ai-response-rejected-after-concurrent-task-edit')
 await click('新方案');await input('[aria-label="规划项目"]','p');await input('[aria-label="规划日期"]',date);await input('[aria-label="时段1开始"]',date+'T11:00');await input('[aria-label="时段1结束"]',date+'T12:00');await click('生成本地建议');await wait(()=>disk().plans.some(p=>p.status==='draft'),'second draft saved');assert.equal(disk().tasks.filter(t=>t.plannedAt).length,1)
 fs.writeFileSync(path.join(data,'h1-expected.json'),JSON.stringify(disk()));checks.push('second-same-title-task-still-independent-unconfirmed')
 return checks
}
module.exports={run}
