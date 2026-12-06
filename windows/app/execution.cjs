const crypto=require('node:crypto'),planning=require('./planning.cjs')
const empty=()=>({records:[],preferences:{enabled:false,text:''},legacy:[],migrated:false,adjustments:[]})
const check=(ok,m)=>{if(!ok)throw Error(m)}
function decode(v){check(v&&Array.isArray(v.records)&&Array.isArray(v.legacy)&&Array.isArray(v.adjustments)&&typeof v.migrated==='boolean'&&typeof v.preferences?.enabled==='boolean'&&typeof v.preferences.text==='string','执行存档损坏，停止写入。');const ids=new Set();for(const r of v.records){check(r&&typeof r.id==='string'&&r.id.trim()&&r.id.length<=200&&typeof r.taskId==='string'&&typeof r.title==='string'&&!ids.has(r.id)&&Number.isFinite(r.ms)&&r.ms>=0&&Array.isArray(r.audit)&&['running','paused','ended','completed','interrupted'].includes(r.status),'执行记录格式无效。');ids.add(r.id)}check(v.records.filter(r=>['running','paused'].includes(r.status)).length<=1,'存在多份活动计时。');return structuredClone(v)}
function migrate(raw){const e=empty();for(const [key,text] of Object.entries(raw||{})){if(text==null)continue;let value;if(key==='saturday-ai-user-habits'){check(typeof text==='string','旧习惯格式无效');value=text}else{try{value=JSON.parse(text)}catch{throw Error('旧计时/历史缓存损坏，已停止迁移：'+key)}}if(value!=null){check(key!=='saturday-history-v1'||Array.isArray(value),'旧历史不是列表');e.legacy.push({id:'legacy:'+key,source:key,value,reviewed:false})}}e.migrated=true;return e}
function operate(state,q,clock,anchor){
 check(state.execution.migrated,'旧执行缓存尚未完成迁移，请重新读取后操作。')
 const e=decode(state.execution),tasks=structuredClone(state.tasks),now=clock.wall(),mono=clock.mono();let nextAnchor=anchor
 const active=e.records.find(r=>['running','paused'].includes(r.status));const audit=(r,action)=>r.audit.push({action,at:now})
 const settle=(r)=>{if(r.status==='running'&&anchor?.id===r.id){const delta=mono-anchor.mono;if(delta>=0&&delta<=15000)r.ms+=delta;else{r.status='interrupted';r.reviewed=false;audit(r,'unverified-gap')}}nextAnchor=null}
 if(q.action==='executionStart'){
  const t=tasks.find(t=>t.id===q.taskId);check(t&&!t.isCompleted&&typeof t.title==='string'&&t.title.trim(),'任务不存在、未命名或已完成，请先核对任务。')
  if(active){check(active.taskId===t.id,'请先结束当前计时，再切换任务。');return {execution:e,tasks,anchor}}
  check(typeof q.id==='string'&&q.id.length>0&&q.id.length<=200,'执行记录ID无效');if(e.records.some(r=>r.id===q.id))return {execution:e,tasks,anchor}
  const r={id:q.id,taskId:t.id,projectId:t.projectId??null,title:t.title,startedAt:now,ms:0,status:'running',reviewed:true,excluded:false,source:'automatic',audit:[{action:'start',at:now}]};e.records.push(r);nextAnchor={id:r.id,mono}
 }else if(['executionPause','executionResume','executionEnd','executionComplete','executionTick','executionSuspend','executionQuit'].includes(q.action)){
  const r=q.id?e.records.find(r=>r.id===q.id):active
  if(!r)return {execution:e,tasks,anchor}
  if(['ended','completed','interrupted'].includes(r.status))return {execution:e,tasks,anchor}
  if(q.action==='executionResume'&&r.status==='running'||q.action==='executionPause'&&r.status==='paused')return {execution:e,tasks,anchor}
  settle(r)
  if(q.action==='executionResume'){check(r.status==='paused','请先核对中断记录，再开始新的计时。');r.status='running';nextAnchor={id:r.id,mono};audit(r,'resume')}
  else if(q.action==='executionTick'){if(r.status==='running')nextAnchor={id:r.id,mono}}
  else if(q.action==='executionComplete'||q.action==='executionEnd'){r.status=q.action==='executionComplete'?'completed':'ended';r.endedAt=now;audit(r,r.status);if(q.action==='executionComplete'){const t=tasks.find(t=>t.id===r.taskId);check(t,'任务已删除，记录仍保留。');t.isCompleted=true}}
  else if(r.status!=='interrupted'){r.status='paused';audit(r,q.action)}
 }else if(q.action==='executionManual'||q.action==='executionRevise'){
  check(typeof q.reason==='string'&&q.reason.trim()&&q.reason.length<=2000,'请填写补录或修订依据。');check(Number.isFinite(q.ms)&&q.ms>=0&&q.ms<=86400000*366,'投入时长无效。')
  let r=e.records.find(r=>r.id===q.id)
  if(q.action==='executionManual'){if(r){check(r.taskId===q.taskId&&r.ms===q.ms&&r.audit[0]?.reason===q.reason,'这份补录已保存但内容不同，请从记录中修订，不会覆盖原值。');return {execution:e,tasks,anchor}}const t=tasks.find(t=>t.id===q.taskId);check(t&&typeof t.title==='string'&&typeof q.id==='string'&&q.id.trim()&&q.id.length<=200,'请选择有效任务和记录ID。');r={id:q.id,taskId:t.id,projectId:t.projectId??null,title:t.title,startedAt:null,endedAt:null,recordedAt:now,ms:0,status:'ended',source:'manual',reviewed:true,excluded:false,audit:[]};e.records.push(r)}
  check(r&&!['running','paused'].includes(r.status),'活动记录请先结束。');audit(r,'revision');r.audit[r.audit.length-1]={action:'revision',at:now,previousMs:r.ms,ms:q.ms,reason:q.reason};r.ms=q.ms;r.reviewed=true;r.source='manual';
 }else if(q.action==='executionExclude'){const r=e.records.find(r=>r.id===q.id);check(r&&typeof q.excluded==='boolean','样本不存在');r.excluded=q.excluded;audit(r,'exclude:'+q.excluded)}
 else if(q.action==='executionPreferences'){check(typeof q.text==='string'&&q.text.length<=3000&&typeof q.enabled==='boolean','偏好格式无效');e.preferences={text:q.text,enabled:q.enabled,confirmedAt:now}}
 else if(q.action==='executionAdjustDraft'){
  const t=tasks.find(t=>t.id===q.taskId);check(t&&!t.isCompleted&&t.plannedAt!=null,'请选择已安排的未完成任务。');check(typeof q.id==='string'&&!e.adjustments.some(a=>a.id===q.id),'调整ID无效或已使用。')
  const shadow={...state,tasks:tasks.map(x=>x.id===t.id?{...x,plannedAt:null,plannedEndAt:null}:x)}
  if(!q.cancel){check(q.slots?.length===1&&q.slots[0].taskId===t.id,'只可调整所选任务');planning.validate(shadow,q.input,q.slots)}
  check(typeof q.reason==='string'&&q.reason.trim(),'请填写调整依据');e.adjustments.push({id:q.id,taskId:t.id,cancel:q.cancel===true,input:q.input,slots:q.slots??[],base:planning.fingerprint(state),reason:q.reason,status:'draft',at:now})
 }else if(q.action==='executionAdjustConfirm'){
  const a=e.adjustments.find(a=>a.id===q.id);check(a,'调整草稿不存在');if(a.status==='confirmed')return {execution:e,tasks,anchor}
  check(a.base===planning.fingerprint(state),'资料已变化，请重新核对调整。');const t=tasks.find(t=>t.id===a.taskId);check(t&&!t.isCompleted,'任务状态已变化');
  if(a.cancel){delete t.plannedAt;delete t.plannedEndAt;delete t.plannedTime}else{planning.validate({...state,tasks:tasks.map(x=>x.id===t.id?{...x,plannedAt:null,plannedEndAt:null}:x)},a.input,a.slots);const s=a.slots[0];t.plannedAt=s.startAt;t.plannedEndAt=s.endAt;t.plannedTime=new Date(s.startAt).toLocaleString('zh-CN')+' – '+new Date(s.endAt).toLocaleString('zh-CN')}
  a.status='confirmed';a.confirmedAt=now
 }
 return {execution:e,tasks,anchor:nextAnchor}
}
function summary(e){if(!e.preferences.enabled)return {enabled:false,text:'',samples:0,averageMinutes:null};const samples=[];const pending=new Map();for(const r of e.records){const list=pending.get(r.taskId)||[];list.push(r);pending.set(r.taskId,list);if(r.status==='completed'){if(list.every(x=>x.reviewed&&!x.excluded&&['ended','completed'].includes(x.status)))samples.push(list.reduce((s,x)=>s+x.ms,0));pending.set(r.taskId,[])}}return {enabled:true,text:e.preferences.text,samples:samples.length,averageMinutes:samples.length>=3?samples.reduce((a,b)=>a+b,0)/samples.length/60000:null}}
module.exports={empty,decode,migrate,operate,summary}
