const assert=require('node:assert/strict'),crypto=require('node:crypto')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(`(async()=>{${code}})()`)
 const ipc=(action,data={})=>js(`return window.saturdayTasks.request(${JSON.stringify({action,requestId:crypto.randomUUID(),...data})})`)
 const api=async(action,data)=>{const r=await ipc(action,data);assert.ok(r.ok,r.error?.message);return r.snapshot}
 const click=async label=>{await js(`const e=[...document.querySelectorAll('button')].find(e=>e.getClientRects().length&&e.textContent===${JSON.stringify(label)});if(!e||e.disabled)throw Error('Unavailable: '+${JSON.stringify(label)});e.click()`);await pause(140)}
 const input=async(label,value)=>{await js(`const e=document.querySelector('[aria-label="'+${JSON.stringify(label)}+'"]');Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))`);await pause(60)}
 await api('projectAdd',{project:{id:'j-project',name:'合成彩排项目',description:'练习结构'}})
 await js("document.querySelector('.floating-controls').click()");await pause(150)
 await js("document.querySelector('[aria-label=\"主要功能\"]').click()");await pause(150)
 await js("Array.from(document.querySelectorAll('.task-option')).find(e=>e.textContent.includes('项目')).click()");await pause(200)
 await js("document.querySelector('[data-project-id=\"j-project\"]').click()");await pause(100);await click('展示彩排')
 if(process.env.SATURDAY_TASK_TEST_PHASE==='restart'){
  const s=(await api('initialize')).rehearsals[0]
  assert.equal(s.questions[0].submissions[0].feedback.length,1)
  assert.equal(s.questions[0].draft,'我负责整理需求')
  assert.ok(await js("return document.querySelector('[aria-label=\"彩排记录\"]').options.length===2"))
  return ['desktop-restart-history']
 }
 await click('创建彩排')
 await input('手动问题','你负责哪一部分？');await click('保存问题')
 await input('回答草稿','我负责整理需求');await click('保存回答草稿')
 await click('核对并提交回答')
 let s
 for(let n=0;n<10;n++){s=(await api('initialize')).rehearsals[0];if(s.questions[0].submissions.length)break;await pause(100)}
 const q=s.questions[0],a=q.submissions[0]
 assert.equal(a.text,'我负责整理需求')
 const base={id:s.id,expectedRev:s.rev,questionId:q.id,submissionId:a.id,kind:'rehearsal_feedback',model:'synthetic-late',operationId:'late',feedbackId:'late'}
 const pending=ipc('rehearsalAI',base);await pause(100)
 await api('rehearsalAICancel',{id:s.id,operationId:'late'})
 assert.equal((await pending).ok,false)
 const reply=await api('rehearsalAI',{...base,model:'deepseek-flash',operationId:'ok',feedbackId:'ok'})
 assert.equal(reply.rehearsals[0].questions[0].submissions[0].feedback.length,1)
 return ['desktop-j-ui-draft-submit','synthetic-model-cancel-late','feedback-linked-to-submission']
}
module.exports={run}
