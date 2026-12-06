const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(`(async()=>{${code}})()`)
 const click=async sel=>{await js(`document.querySelector(${JSON.stringify(sel)}).click()`);await pause(100)}
 const input=async(sel,value)=>{await js(`const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))`);await pause(100)}
 await js(`document.documentElement.classList.add('reduce-app-motion')`)
 await click('.floating-controls');await click('[aria-label="主要功能"]');await js(`Array.from(document.querySelectorAll('.task-option')).find(e=>e.textContent==='项目').click()`);await pause(100)
 await click('[aria-label="新建项目"]');await input('[aria-label="项目名称"]','未保存项目草稿')
 await js(`Array.from(document.querySelectorAll('[aria-label="项目编辑"] button')).find(e=>e.textContent.includes('返回来源')).click()`);await pause(80)
 assert.equal(await js(`return document.querySelector('[aria-label="项目编辑"]').hidden`),true)
 await js(`Array.from(document.querySelectorAll('.projects-panel button')).find(e=>e.textContent==='继续编辑项目草稿').click()`);assert.equal(await js(`return document.querySelector('[aria-label="项目名称"]').value`),'未保存项目草稿')
 await click('[aria-label="主要功能"]');await click('[aria-label="添加"]')
 assert.ok(await js(`return document.querySelector('.add-todo-dialog-layer').textContent.includes('预计用时（分钟）')`))
 assert.equal(await js(`return document.querySelector('.add-todo-dialog-layer .deadline-value').textContent`),'未设置')
 await click('.add-todo-dialog-layer .deadline-day');await input('[aria-label="截止日期"]','2028-07-23');await input('[aria-label="截止时刻"]','14:45')
 await js(`Array.from(document.querySelectorAll('.safe-deadline button')).find(e=>e.textContent==='取消选择').click()`);await pause(60);assert.equal(await js(`return document.querySelector('.add-todo-dialog-layer .deadline-value').textContent`),'未设置')
 await click('.add-todo-dialog-layer .deadline-day');await input('[aria-label="截止日期"]','2028-07-23');await input('[aria-label="截止时刻"]','14:45');await js(`Array.from(document.querySelectorAll('.safe-deadline button')).find(e=>e.textContent==='确定时间').click()`);await pause(70)
 assert.equal((await js(`return document.querySelector('.add-todo-dialog-layer .deadline-value').textContent`)).startsWith('2028-07-23'),true)
 assert.ok(await js(`return document.querySelector('input[type="range"]').getAttribute('aria-valuetext').includes('模式')`))
 const phase=process.env.SATURDAY_TASK_TEST_PHASE,title='合成截止编辑'+phase,id='g-ui-'+phase,start=Date.now()-60000
 const reply=await js(`return window.saturdayTasks.request(${JSON.stringify({action:'add',requestId:crypto.randomUUID(),tasks:[{id,title,plannedAt:start,time:'计划时间',isCompleted:false}]})})`);assert.equal(reply.ok,true)
 await click('[aria-label="主要功能"]');await click('.todo-option');await click(`[aria-label="编辑待办：${title}"]`)
 assert.equal(await js(`return document.querySelector('.todo-detail-card .deadline-value').textContent`),'未设置')
 await click('.todo-detail-card .deadline-day');await input('[aria-label="截止日期"]','2028-08-22');await input('[aria-label="截止时刻"]','15:00');await js(`Array.from(document.querySelectorAll('.safe-deadline button')).find(e=>e.textContent==='确定时间').click()`);await pause(70)
 const disk=()=>JSON.parse(fs.readFileSync(path.join(process.env.SATURDAY_DATA_DIR,'tasks.json'),'utf8')).tasks.find(t=>t.id===id)
 assert.equal(disk().dueAt,undefined);assert.equal(disk().plannedAt,start)
 await input('.todo-detail-card .duration-value','120');assert.ok(await js(`return document.querySelector('.todo-detail-card').textContent.includes('预计用时（分钟）')`))
 await click('.todo-detail-card .add-todo-confirm');assert.equal(disk().plannedAt,start);assert.equal(disk().duration,120);assert.equal(disk().dueAt,new Date(2028,7,22,15).getTime())
 return ['deadline-edit-does-not-invent-date-or-shift-planned-start','minutes-saved-as-120-not-hours','project-back-preserves-unsaved-draft','minutes-visible-while-editing','full-date-confirm-cancel-and-unset','mode-label-is-business-meaningful']
}
module.exports={run}
