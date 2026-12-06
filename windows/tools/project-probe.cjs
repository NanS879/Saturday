const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(`(async()=>{${code}})()`),data=process.env.SATURDAY_DATA_DIR,file=path.join(data,'tasks.json')
 const api=(action,args={})=>js(`return window.saturdayTasks.request(${JSON.stringify({action,requestId:crypto.randomUUID(),...args})})`)
 const click=async sel=>{await js(`const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw Error('Missing '+${JSON.stringify(sel)});e.click()`);await pause(120)}
 const input=async(sel,value)=>{await js(`const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))`);await pause(80)}
 const text=()=>js(`return document.querySelector('.projects-panel').textContent`)
 const submit=async sel=>{await js(`document.querySelector(${JSON.stringify(sel)}).requestSubmit()`);await pause(200)}
 const fault=kind=>fs.writeFileSync(path.join(data,'fault.json'),JSON.stringify({kind}))
 await js(`document.documentElement.classList.add('reduce-app-motion')`)
 await click('.floating-controls');await click('[aria-label="主要功能"]');await js(`Array.from(document.querySelectorAll('.task-option')).find(e=>e.textContent.includes('项目')).click()`);await pause(200)
 if(process.env.SATURDAY_TASK_TEST_PHASE==='restart'){
  assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),JSON.parse(fs.readFileSync(path.join(data,'project-expected.json'),'utf8')))
  assert.ok((await text()).includes('课程甲'));await click('[data-project-id="p"]');assert.ok((await text()).includes('0 / 1'))
  return ['real-process-restart-restores-projects-and-task-links']
 }
 assert.ok((await text()).includes('还没有项目'))
 await click('[aria-label="新建项目"]');await input('[aria-label="项目名称"]','课程甲');await input('[aria-label="项目简介"]','合成简介')
 const before=fs.existsSync(file)?fs.readFileSync(file,'utf8'):null;fault('rename');await submit('[aria-label="项目编辑"]');assert.ok((await text()).includes('未保存'));assert.equal(await js(`return document.querySelector('[aria-label="项目名称"]').value`),'课程甲');assert.equal(fs.existsSync(file)?fs.readFileSync(file,'utf8'):null,before)
 fault('');await submit('[aria-label="项目编辑"]');let disk=JSON.parse(fs.readFileSync(file,'utf8')),p=disk.projects[0].id
 await js(`Array.from(document.querySelectorAll('.projects-panel button')).find(e=>e.textContent==='添加项目任务').click()`);await input('[aria-label="项目任务名称"]','界面内新任务');await submit('[aria-label="项目任务编辑"]')
 const created=JSON.parse(fs.readFileSync(file,'utf8')).tasks.find(t=>t.title==='界面内新任务');assert.equal(created.projectId,p);await api('delete',{id:created.id})
 await js(`Array.from(document.querySelectorAll('.projects-panel button')).find(e=>e.textContent==='编辑项目').click()`);await input('[aria-label="项目简介"]','修改后的合成简介')
 await js(`window.dispatchEvent(new Event('saturday-outside-click'))`);assert.equal(await js(`return document.querySelector('[aria-label="项目简介"]').value`),'修改后的合成简介');await submit('[aria-label="项目编辑"]')
 assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).projects[0].description,'修改后的合成简介')
 // Fixed IDs for deterministic multi-process checks; no real data involved.
 await api('projectAdd',{project:{id:'p',name:'课程乙',description:''}})
 await api('add',{tasks:[{id:'a',title:'同名任务',projectId:p,isCompleted:false,dueAt:1900000000000},{id:'b',title:'同名任务',projectId:'p',isCompleted:false},{id:'old',title:'旧任务',isCompleted:false}]})
 await pause(100);await click(`[data-project-id="${p}"]`);assert.ok((await text()).includes('0 / 1'));assert.ok((await text()).includes('同名任务'))
 await click('[data-project-task-id="a"] input');assert.ok((await text()).includes('1 / 1'));assert.ok((await text()).includes('全部完成'))
 await js(`Array.from(document.querySelectorAll('[data-project-task-id="a"] button')).find(e=>e.textContent==='编辑归属与名称').click()`);await pause(120);await input('[aria-label="项目任务名称"]','改名保留草稿');fault('rename');await submit('[aria-label="项目任务编辑"]');assert.equal(await js(`return document.querySelector('[aria-label="项目任务名称"]').value`),'改名保留草稿');assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).tasks.find(t=>t.id==='a').title,'同名任务');fault('');await submit('[aria-label="项目任务编辑"]')
 await api('update',{id:'old',task:{id:'old',projectId:p}});await pause(100);assert.ok((await text()).includes('1 / 2'))
 await api('update',{id:'old',task:{id:'old',projectId:'p'}});await api('delete',{id:'old'})
 await click('[data-project-id="p"]');assert.ok((await text()).includes('0 / 1'));assert.ok((await text()).includes('同名任务'))
 await api('projectAdd',{project:{id:'empty',name:'空项目',description:''}});await click('[data-project-id="empty"]');assert.ok((await text()).includes('暂无任务'));assert.ok((await text()).includes('添加第一条任务'))
 await click('[data-project-id="p"]')
 await click('[aria-label="主要功能"]');await click('[aria-label="添加"]');await input('.add-todo-dialog-layer input[aria-label="待办事项"]','全局选择项目任务')
 await js(`const e=document.querySelector('.add-todo-dialog-layer select[aria-label="所属项目"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'p');e.dispatchEvent(new Event('change',{bubbles:true}))`);await pause(80);await click('.add-todo-dialog-layer .add-todo-confirm')
 const globalTask=JSON.parse(fs.readFileSync(file,'utf8')).tasks.find(t=>t.title==='全局选择项目任务');assert.equal(globalTask.projectId,'p');await api('delete',{id:globalTask.id})
 await click('[aria-label="主要功能"]');await js(`Array.from(document.querySelectorAll('.task-option')).find(e=>e.textContent.includes('项目')).click()`);await pause(120)
 fs.writeFileSync(path.join(data,'project-expected.json'),fs.readFileSync(file))
 const out=path.join(__dirname,'../../outputs/project-validation');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'projects.png'),(await window.webContents.capturePage()).toPNG())
 return ['project-create-and-task-edit-errors-retain-input-and-original-file','same-title-tasks-separate-statistics-and-completion','reassign-by-id-without-copy','empty-completed-unknown-deadline-states']
}
module.exports={run}
