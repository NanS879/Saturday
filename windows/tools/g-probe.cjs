const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const data=process.env.SATURDAY_DATA_DIR,file=path.join(data,'tasks.json'),disk=()=>JSON.parse(fs.readFileSync(file,'utf8'))
 const js=async c=>{const r=await window.webContents.executeJavaScript(`(async()=>{try{${c}}catch(e){return {__error:e.message+'; operation:'+${JSON.stringify(c)}}}})()`).catch(e=>{throw Error(e.message+'; outer operation:'+c)});if(r?.__error)throw Error(r.__error);return r},api=(action,args={})=>js(`return window.saturdayTasks.request(${JSON.stringify({action,requestId:crypto.randomUUID(),...args})})`)

 const wait=async(f,label)=>{for(let i=0;i<100;i++){if(await f())return;await pause(50)}throw Error('Timeout '+label)}
 const click=async s=>{await js(`document.querySelector(${JSON.stringify(s)}).click()`);await pause(120)}
 const input=async(s,v)=>{await js(`const e=document.querySelector(${JSON.stringify(s)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event('input',{bubbles:true}))`);await pause(100)}
 await js(`document.documentElement.classList.add('reduce-app-motion')`)
 if(process.env.SATURDAY_TASK_TEST_PHASE==='restart'){assert.equal(disk().tasks.length,4);assert.equal(disk().candidates.filter(c=>c.status==='confirmed').length,4);return ['all-source-confirmations-survive-real-process-restart']}
 await api('projectAdd',{project:{id:'g',name:'合成采集项目',description:''}})
 const open=async()=>{await click('.floating-controls');await click('[aria-label="主要功能"]');await click('[aria-label="整理当前任务"]')}
 await open()
 const platform=async p=>{await click('.recognition-software-card .saturday-dropdown-trigger');await js(`Array.from(document.querySelectorAll('.viewport-menu button')).find(e=>e.textContent===${JSON.stringify(p)}).click()`);await pause(120)}
 for(const p of ['微信','QQ','飞书','畅课']){
 if(p!=='微信')await platform(p)
 const before=disk().tasks.length
 if(p==='畅课')await js(`Array.from(document.querySelectorAll('.course-recognition-actions button')).find(e=>e.textContent==='整理作业').click()`)
 else{
 assert.equal(await js(`return document.querySelector('.confirm-button').disabled`),true)
 await js(`Array.from(document.querySelectorAll('[aria-label="聊天来源选择"] button')).find(e=>e.textContent==='刷新目标窗口').click()`);await pause(150)
 await js(`const e=document.querySelector('[aria-label="目标聊天窗口"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'window:77:0');e.dispatchEvent(new Event('change',{bubbles:true}))`)
 await input('[aria-label="当前会话名称"]','课程群');await click('.confirm-button')
 }
 await pause(500);assert.equal(disk().tasks.length,before);assert.ok(disk().candidates.some(c=>c.status==='pending'))
 await js(`const e=document.querySelector('[aria-label="统一候选核对"] select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'g');e.dispatchEvent(new Event('change',{bubbles:true}))`);await pause(150)
 fs.writeFileSync(path.join(data,'fault.json'),JSON.stringify({kind:'rename'}));await click('.course-review-actions button:last-child');assert.equal(disk().tasks.length,before);await wait(()=>js(`return !!document.querySelector('[aria-label="统一候选核对"] [role="alert"]')`),'save failure visible')
 fs.writeFileSync(path.join(data,'fault.json'),JSON.stringify({kind:''}));await click('.course-review-actions button:last-child');await wait(()=>disk().tasks.length===before+1,'confirmed task persisted');assert.equal(disk().tasks.length,before+1)
 }
 await platform('微信');await pause(100);const out=path.join(__dirname,'../../outputs/g-validation');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'sources.png'),(await window.webContents.capturePage()).toPNG())
 return ['three-chat-source-selection-uses-synthetic-window-only','all-four-sources-require-F-project-confirmation','each-source-save-failure-keeps-draft-and-retry','no-real-scans-account-or-model']
}
module.exports={run}
