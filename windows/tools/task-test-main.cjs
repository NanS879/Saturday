const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path')
if(!require('../app/runtime-config.cjs').allowTaskTest(process.env.SATURDAY_DATA_DIR))throw Error('Task tests require a marked temporary directory')
const storage=require('../app/task-store.cjs'),Original=storage.TaskStore
const faultFile=path.join(process.env.SATURDAY_DATA_DIR,'fault.json')
const fault=()=>{try{return JSON.parse(fs.readFileSync(faultFile,'utf8')).kind}catch{return''}}
const denied=()=>{const error=Error('Synthetic task test failure');error.code='EACCES';throw error}
storage.TaskStore=class extends Original{request(body){const kind=fault();if(kind==='ipc')throw Error('Synthetic IPC transport failure');const result=super.request(body);return kind==='ack'&&['add','candidateConfirm','planConfirm','executionComplete','executionEnd','executionStart'].includes(body.action)?result.then(reply=>{if(reply.ok)throw Error('Synthetic lost acknowledgement after commit');return reply}):result}constructor(directory,options){super(directory,{...options,io:{...fsp,
 readFile:(file,...args)=>fault()==='read'&&path.basename(file)==='tasks.json'?denied():fsp.readFile(file,...args),
 rename:(...args)=>fault()==='rename'?denied():fsp.rename(...args),
 open:async(file,...args)=>{if(fault()==='backup'&&file.includes('task-backups'))denied();const handle=await fsp.open(file,...args);if(fault()==='write'&&file.endsWith('.tmp'))return{writeFile:denied,sync:()=>handle.sync(),close:()=>handle.close()};return handle}
 }})}}
const monitor=require('../app/smoke-runtime.cjs'),original=monitor.monitor
monitor.monitor=(app,window)=>original(app,window,{probe:require(process.env.SATURDAY_K_CHECK==='1'?'./k-probe.cjs':process.env.SATURDAY_J_CHECK==='1'?'./j-probe.cjs':process.env.SATURDAY_I_CHECK==='1'?'./i-probe.cjs':process.env.SATURDAY_DEFECT_CHECK==='1'?'./defect-probe.cjs':process.env.SATURDAY_H2_CHECK==='1'?'./h2-probe.cjs':process.env.SATURDAY_H1_CHECK==='1'?'./h1-probe.cjs':process.env.SATURDAY_G_CHECK==='1'?'./g-probe.cjs':process.env.SATURDAY_G_UI_CHECK==='1'?'./g-ui-probe.cjs':process.env.SATURDAY_F_CHECK==='1'?'./f-probe.cjs':process.env.SATURDAY_PROJECT_CHECK==='1'?'./project-probe.cjs':'./task-probe.cjs').run})
// Synthetic AI delivery only; the original smoke guard still rejects every real AI action.
let fakeAI=0
require('electron').ipcMain.on('saturday-action',(event,body)=>{if(body?.action==='aiChat'&&typeof body.id==='string'){
 fakeAI++;fs.writeFileSync(path.join(process.env.SATURDAY_DATA_DIR,'fake-ai-count.txt'),String(fakeAI))
 setTimeout(()=>event.sender.send('saturday-event','saturday-ai-reply',{id:body.id,result:{reply:'合成AI回复，不联网。',intent:body.text.includes('计划建议')?'plan':body.text.includes('修改建议')?'revise_tasks':'add_tasks',tasks:[{title:'完整字段 A',duration:20,rhythm:'normal'}]}}),body.text.includes('迟到')?700:0)
}})
if(process.env.SATURDAY_H1_CHECK==='1'){
 require('../app/ai-service.cjs').plan=async({body,context,signal})=>{
  await new Promise(resolve=>setTimeout(resolve,body.model==='synthetic-late'?700:20));if(body.model==='synthetic-offline')throw Error('合成断网，输入保留。');if(body.model==='synthetic-invalid')return {slots:[{taskId:'unknown',startAt:1,endAt:2,reason:'合成坏ID'}]};return {slots:require('../app/planning.cjs').generate(context.testState??{tasks:context.tasks,projects:[{id:context.input.projectId}],events:context.occupied.map((o,n)=>({...o,id:String(n),title:'合成占用'})),calendarMigrated:true},context.input).slots}
 }
}
if(process.env.SATURDAY_G_CHECK==='1')require('./g-test-sources.cjs').install()
if(process.env.SATURDAY_I_CHECK==='1')require('../app/portfolio.cjs').draft=async()=>({background:'合成经历背景',role:'个人职责待核对',method:'合成测试',result:'',evidenceNote:'仅假模型',warnings:['团队成果不能直接认领']})
if(process.env.SATURDAY_J_CHECK==='1'){
 const generate=async({body})=>{if(body.model==='synthetic-late')await new Promise(r=>setTimeout(r,450));return body.kind==='rehearsal_question'?{question:'你的个人职责是什么？'}:{clear:['项目背景清楚'],expressionGaps:['结构待补'],factGaps:['团队成果归属无法核实'],suggestions:['补一个实际例子'],reference:'只陈述本人完成的工作'}}
 generate.synthetic=true
 require('../app/rehearsal.cjs').generate=generate
}
if(process.env.SATURDAY_K_CHECK==='1'){
 const directory=process.env.SATURDAY_DATA_DIR+'-files'
 fs.mkdirSync(directory,{recursive:true})
 const fixture=path.join(directory,'合成果.txt')
 fs.writeFileSync(fixture,'只含合成项目内容')
 const choose=async(_,opts)=>fault()==='dialog-cancel'?{canceled:true,filePaths:[]}:{canceled:false,filePaths:[opts.properties.includes('openFile')?fixture:directory]}
 choose.synthetic=true
 require('electron').dialog.showOpenDialog=choose
}
require('../app/main.cjs')

if(process.env.SATURDAY_DEFECT_CHECK==='1')require('electron').ipcMain.on('saturday-action',(event,body)=>{
 if(body?.action==='chatDiagnostic')event.sender.send('saturday-event','saturday-chat-diagnostic',{id:body.id,windowId:body.windowId,application:body.application,size:{width:1200,height:800},profile:require('../app/chat-regions.cjs').regions(body.application,body.layout,body.regions),image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='})
})
