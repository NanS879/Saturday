const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(`(async()=>{${code}})()`)
 const click=async selector=>{await js(`document.querySelector(${JSON.stringify(selector)}).click()`);await pause(120)}
 const saved=JSON.parse(fs.readFileSync(path.join(process.env.SATURDAY_DATA_DIR,'tasks.json'),'utf8')),task=saved.tasks.find(t=>!t.isCompleted)
 await js(`return window.saturdayTasks.request(${JSON.stringify({action:'executionStart',requestId:crypto.randomUUID(),id:'quit-session',taskId:task.id})})`)
 await click('.floating-controls');await click('[aria-label="项目"]');await click('.pp-pcard:not(.is-add)');await click('[aria-label="添加任务"]')
 await js(`const input=document.querySelector('form[aria-label="添加任务"] input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'退出时草稿');input.dispatchEvent(new Event('input',{bubbles:true}))`)
 await click('.round-action');await click('[aria-label="退出软件"]')
 // The real app.quit path must end this process. Returning would let the smoke
 // monitor exit it, concealing a broken quit button; keep the probe pending.
 await new Promise(()=>{})
}
module.exports={run}
