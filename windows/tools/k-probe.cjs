const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(`(async()=>{${code}})()`)
 const api=async(action,body={})=>{
  const reply=await js(`return window.saturdayTasks.request(${JSON.stringify({action,requestId:crypto.randomUUID(),...body})})`)
  assert.ok(reply.ok,reply.error?.message);return reply
 }
 const click=async label=>{
  await js(`const e=[...document.querySelectorAll('button')].find(e=>e.getClientRects().length&&e.textContent===${JSON.stringify(label)});if(!e||e.disabled)throw Error('Unavailable: '+${JSON.stringify(label)});e.click()`)
  await pause(180)
 }
 const disk=()=>JSON.parse(fs.readFileSync(path.join(process.env.SATURDAY_DATA_DIR,'tasks.json'),'utf8'))
 const poll=async(fn,timeout=4000)=>{
  const deadline=Date.now()+timeout
  while(Date.now()<deadline){const result=await fn();if(result)return result;await pause(100)}
  throw Error('Expected desktop state was not reached')
 }
 const projectId='k-project'
 await api('projectAdd',{project:{id:projectId,name:'合成档案项目',description:'档案简介'}})
 await api('add',{tasks:[{id:'k-task',projectId,title:'验证报告内容',duration:20,isCompleted:true}]})
 await js("document.querySelector('.floating-controls').click()");await pause(150)
 await js("document.querySelector('[aria-label=\"主要功能\"]').click()");await pause(150)
 await js("Array.from(document.querySelectorAll('.task-option')).find(e=>e.textContent.includes('项目')).click()");await pause(200)
 await js("document.querySelector('[data-project-id=\"k-project\"]').click()");await pause(100);await click('项目档案')
 const text=()=>js("return document.querySelector('[aria-label=\"项目档案\"]').textContent")
 assert.match(await text(),/PPT.*待交付/);assert.match(await text(),/验证报告内容/)
 if(process.env.SATURDAY_TASK_TEST_PHASE==='restart'){
  assert.equal(disk().attachments.length,1);assert.match(await text(),/合成果.txt/)
  await click('返回编辑简介');assert.equal(await js("return document.querySelector('[aria-label=\"项目简介\"]').value"),'档案简介')
  return ['archive-restart-and-edit']
 }
 await click('添加成果文件')
 const fault=kind=>fs.writeFileSync(path.join(process.env.SATURDAY_DATA_DIR,'fault.json'),JSON.stringify({kind}))
 fault('rename')
 await click('选择文件并复制');await poll(async()=>/未保存/.test(await text()))
 assert.equal(disk().attachments.length,0)
 assert.equal(fs.readdirSync(path.join(process.env.SATURDAY_DATA_DIR,'project-attachments')).length,0)
 fault('')
 await click('选择文件并复制')
 const attachment=await poll(()=>disk().attachments[0])
 assert.equal(attachment.name,'合成果.txt')
 assert.match(await text(),/副本已核验/)
 await js("const input=[...document.querySelectorAll('[aria-label=\"项目档案\"] input[type=checkbox]')].at(-1);input.click()")
 await click('核对导出范围')
 assert.match(await text(),/包含 合成果.txt/)
 fault('dialog-cancel')
 await click('确认范围并选择导出位置');assert.match(await text(),/已取消/)
 fault('')
 await click('确认范围并选择导出位置');await poll(async()=>/项目包已生成/.test(await text()))
 const root=process.env.SATURDAY_DATA_DIR+'-files'
 const packages=fs.readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory())
 assert.equal(packages.length,1)
 const bundle=JSON.parse(fs.readFileSync(path.join(root,packages[0].name,'project.json'),'utf8'))
 assert.equal(bundle.tasks[0].id,'k-task');assert.ok(bundle.attachments[0].file)
 return ['archive-desktop-project-scope','copy-save-failure-cleanup','synthetic-dialog-cancel','export-files']
}
module.exports={run}
