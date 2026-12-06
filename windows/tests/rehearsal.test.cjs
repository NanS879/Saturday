const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events')
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto')
const R=require('../rehearsal.cjs'),{Dictation}=require('../dictation.cjs'),{TaskStore}=require('../task-store.cjs')
const refs={tasks:['task'],contributions:[],experiences:[]}
const feedback={clear:['背景清楚'],expressionGaps:['结构待补'],factGaps:['无法核实团队成果归属'],suggestions:['举一个自己的例子'],reference:''}
test('J saves revisions, skips, restarts, rejects stale sources and restores backups',async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-j-unit-'))
 let s=new TaskStore(dir);await s.open()
 t.after(async()=>{await s.close();await fs.rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:80})})
 const send=(action,body={})=>s.request({action,requestId:crypto.randomUUID(),...body})
 const yes=async(action,body)=>{const r=await send(action,body);assert.ok(r.ok,r.error?.message);return r.snapshot}
 await yes('initialize')
 const legacy=JSON.parse(await fs.readFile(s.file,'utf8'));legacy.version=6;delete legacy.rehearsals;await fs.writeFile(s.file,JSON.stringify(legacy));await yes('initialize');assert.equal(JSON.parse(await fs.readFile(s.file,'utf8')).version,9)
 await yes('projectAdd',{project:{id:'p',name:'课程项目',description:''}})
 await yes('add',{tasks:[{id:'task',title:'报告',projectId:'p'}]})
 await yes('rehearsalCreate',{id:'session',projectId:'p',goal:'课程汇报',refs})
 assert.match(s.rehearsals[0].evidence.warnings.join(),/背景不足/)
 assert.equal((await send('rehearsalCreate',{id:'invalid',projectId:'p',goal:'课程汇报',refs:{...refs,contributions:['draft']}})).ok,false)
 const q={id:'session',questionId:'q'}
 await yes('rehearsalQuestion',{...q,expectedRev:1,text:'你做了什么？'})
 await yes('rehearsalDraft',{...q,expectedRev:2,text:'我整理了项目要求'})
 await s.close();s=new TaskStore(dir);await s.open();await yes('initialize')
 assert.equal(s.rehearsals[0].questions[0].draft,'我整理了项目要求')
 const submit={...q,expectedRev:3,submissionId:'a',text:'我补齐了本组报告结构'}
 const rename=s.io.rename;s.io={...s.io,rename:async()=>{throw Error('synthetic rename')}}
 assert.equal((await send('rehearsalSubmit',submit)).ok,false);assert.equal(s.rehearsals[0].questions[0].submissions.length,0)
 s.io={...s.io,rename};await yes('rehearsalSubmit',submit);await yes('rehearsalSubmit',submit)
 const body={...q,expectedRev:4,submissionId:'a',model:'deepseek-flash',kind:'rehearsal_feedback'}
 let sent
 const result=await R.generate({state:s.snapshot(),body,secret:'fake',fetchImpl:async(_,o)=>{sent=JSON.parse(o.body);return{ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(feedback)}}]})}}})
 assert.match(sent.messages[1].content,/补齐了本组报告结构/);assert.doesNotMatch(sent.messages[1].content,/我整理了项目要求/)
 await yes('rehearsalFeedback',{...body,feedbackId:'f',content:result,answerBase:R.hash(submit.text)})
 await yes('rehearsalQuestion',{...q,questionId:'q2',expectedRev:5,text:'怎样改进？'})
 await yes('rehearsalSkip',{...q,questionId:'q2',expectedRev:6})
 await yes('delete',{id:'task'})
 const historical=s.snapshot();assert.equal(historical.rehearsals[0].basisChanged,true)
 await assert.rejects(R.generate({state:historical,body:{...body,expectedRev:7},secret:'fake'}),/依据已变化/)
 const backup=(await fs.readdir(s.backups)).filter(n=>n.startsWith('tasks-')).find(n=>true)
 await yes('rehearsalEnd',{id:'session',expectedRev:7})
 assert.equal(s.rehearsals[0].questions[0].submissions[0].feedback[0].content.factGaps[0],feedback.factGaps[0])
 assert.ok(backup)
})
test('J rejects unsent drafts, invalid feedback, late model response, and no-key requests',async()=>{
 const s={projects:[{id:'p',name:'课程项目',description:''}],tasks:[{id:'task',projectId:'p'}],portfolio:{contributions:[],experiences:[]},rehearsals:[]}
 s.rehearsals=R.operate(s,{action:'rehearsalCreate',id:'s',projectId:'p',goal:'答辩练习',refs})
 const body={id:'s',expectedRev:1,model:'deepseek-flash',kind:'rehearsal_question'}
 await assert.rejects(R.generate({state:s,body}),/密钥/)
 await assert.rejects(R.generate({state:s,body:{...body,kind:'rehearsal_feedback'},secret:'fake'}),/先核对提交/)
 const controller=new AbortController()
 await assert.rejects(R.generate({state:s,body,secret:'fake',signal:controller.signal,fetchImpl:async()=>{controller.abort('timeout');return{ok:true}}}),/超时|取消/)
 assert.throws(()=>R.parse('{"clear":[]}','rehearsal_feedback'),/字段/)
})
test('J dictation owns microphone until process exits and keeps partial UTF-8 text on failure',()=>{
 const events=[],children=[]
 const d=new Dictation({spawn:()=>{const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>{};children.push(child);return child},emit:e=>events.push(e),script:'synthetic'})
 const command=(action,owner,id)=>d.command({action,owner,id})
 command('startDictation','companion','a')
 command('startDictation','rehearsal:s:q','b');assert.equal(events.at(-1).state,'failed');assert.equal(children.length,1)
 const text=Buffer.from('TEXT:合成\r\n');children[0].stdout.emit('data',text.subarray(0,6));children[0].stdout.emit('data',text.subarray(6));assert.equal(events.at(-1).text,'合成')
 command('cancelDictation','rehearsal:s:q','b');assert.equal(d.current.id,'a')
 command('stopDictation','companion','a');command('startDictation','rehearsal:s:q','b');assert.equal(children.length,1)
 children[0].emit('close',0);command('startDictation','rehearsal:s:q','c')
 children[0].emit('close',1);children[0].stdout.emit('data',Buffer.from('TEXT:旧会话\n'));assert.equal(d.current.id,'c')
 children[1].stdout.emit('data',Buffer.from('TEXT:部分转写\n'));children[1].emit('close',1);assert.equal(events.at(-1).text,'部分转写');assert.equal(events.at(-1).state,'failed')
})
