const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(`(async()=>{${code}})()`),data=process.env.SATURDAY_DATA_DIR,file=path.join(data,'tasks.json')
 const api=(action,args={})=>js(`return window.saturdayTasks.request(${JSON.stringify({action,requestId:crypto.randomUUID(),...args})})`)
 const disk=()=>JSON.parse(fs.readFileSync(file,'utf8'))
 const wait=async(f,label)=>{for(let i=0;i<80;i++){if(await f())return;await pause(60)}throw Error('Timeout '+label)}
 const click=async sel=>{await js(`const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw Error('Missing '+${JSON.stringify(sel)});e.click()`);await pause(150)}
 const input=async(sel,value)=>{await js(`const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))`);await pause(140)}
 const fault=kind=>fs.writeFileSync(path.join(data,'fault.json'),JSON.stringify({kind}))
 const open=async()=>{await js(`window.dispatchEvent(new Event('saturday-open-review'))`);await pause(180)}
 await js(`document.documentElement.classList.add('reduce-app-motion')`)
 if(process.env.SATURDAY_TASK_TEST_PHASE==='restart'){
  await wait(()=>disk().candidates.some(c=>c.source==='旧AI候选'),'legacy staged')
  assert.equal(disk().tasks.length,1);assert.ok(disk().candidates.some(c=>c.status==='pending'&&c.draft.title==='重启草稿'));await open();assert.ok(await js(`return !!document.querySelector('[aria-label="统一候选核对"]')`));return ['restart-restores-drafts-and-legacy-queue-without-auto-saving']
 }
 await api('projectAdd',{project:{id:'p',name:'合成课程',description:''}})
 await js(`window.dispatchEvent(new CustomEvent('saturday-chat-review',{detail:{platform:'合成微信',sourceName:'合成课程群',suggestions:['明天交报告','明天交报告']}}))`)
 await wait(()=>disk().candidates.length===2,'two chat candidates');assert.equal(disk().tasks.length,0);await open()
 assert.equal(await js(`return document.querySelector('.course-review-actions button:last-child').disabled`),true)
 const select=async()=>{await js(`const e=document.querySelector('[aria-label="统一候选核对"] select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'p');e.dispatchEvent(new Event('change',{bubbles:true}))`);await pause(200)}
 await select();await input('[aria-label="候选名称"]','核对改稿');await click('[aria-label="暂时关闭核对卡片"]');await open();assert.equal(await js(`return document.querySelector('[aria-label="候选名称"]').value`),'核对改稿')
 fault('rename');await click('.course-review-actions button:last-child');assert.equal(disk().tasks.length,0);assert.equal(await js(`return document.querySelector('[aria-label="候选名称"]').value`),'核对改稿')
 fault('ack');await click('.course-review-actions button:last-child');await wait(()=>disk().tasks.length===1,'confirmed atomic commit with lost receipt');assert.ok(await js(`return document.querySelector('[aria-label="统一候选核对"]').textContent.includes('未收到')`))
 fault('');await click('.course-review-actions button:last-child');assert.equal(disk().tasks.length,1)
 await click('.course-review-actions button:first-child');assert.equal(disk().tasks.length,1)
 // Synthetic model goes through the real renderer consent/request/reply flow.
 const send=async text=>{await click('[aria-label="编辑消息"]');await input('.companion-composer textarea',text);await click('[aria-label="发送"]');await js(`Array.from(document.querySelectorAll('.chat-request-actions button')).find(e=>e.textContent==='同意并发送')?.click()`)}
 await send('明天交报告');await wait(()=>disk().candidates.filter(c=>c.status==='pending').length===1,'AI pending only');assert.equal(disk().tasks.length,1)
 const pending=disk().candidates.find(c=>c.status==='pending');await api('candidateUpdate',{id:pending.id,draft:{title:'重启草稿'}})
 await send('修改建议');await pause(300);assert.ok(disk().candidates.some(c=>c.draft.title==='重启草稿'));assert.ok(disk().candidates.some(c=>c.original.includes('这是修改建议')));let count=disk().candidates.length;await send('假设明天交报告？');await pause(300);assert.equal(disk().candidates.length,count)
 await send('计划建议');await pause(300);assert.equal(disk().candidates.length,count);assert.equal(disk().tasks.length,1)
 await send('明天交迟到报告');await click('.chat-inline-action');await pause(1000);assert.equal(disk().candidates.length,count);assert.equal(await js(`return document.querySelector('.companion-composer textarea').value`),'明天交迟到报告')
 await js(`localStorage.setItem('saturday-review-queue-v1',JSON.stringify([{id:'legacy-pending',title:'旧候选',duration:30,dueAt:null,startAt:null,rhythm:'normal'}]))`);window.webContents.session.flushStorageData()
 await open();const out=path.join(__dirname,'../../outputs/f-validation');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'review.png'),(await window.webContents.capturePage()).toPNG())
 return ['chat-identical-candidates-require-project','close-reopen-preserves-edits','save-failure-and-lost-receipt-retain-draft-idempotent-retry','ignore-does-not-add','AI-add-only-candidate','question-plan-and-cancelled-late-reply-do-not-change-tasks']
}
module.exports={run}
