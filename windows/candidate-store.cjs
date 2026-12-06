const crypto=require('node:crypto')
function check(c){
 if(!c||typeof c.id!=='string'||!c.id||c.id.length>200||typeof c.taskId!=='string'||!c.taskId||c.taskId.length>200||typeof c.source!=='string'||typeof c.original!=='string'||!['pending','confirmed','ignored'].includes(c.status)||!Array.isArray(c.audit)||!c.draft||typeof c.draft.title!=='string')throw Error('候选格式无效，原内容保留。')
 if(c.draft.title.length>2000||Object.keys(c.draft).some(k=>!['title','dueAt','duration','projectId'].includes(k)))throw Error('候选包含不支持的业务字段。')
 if(c.draft.dueAt!=null&&!Number.isFinite(new Date(c.draft.dueAt).getTime()))throw Error('候选日期超出范围。')
 if(JSON.stringify(c).length>60000)throw Error('候选内容过长。')
 for(const key of ['dueAt','duration'])if(c.draft[key]!=null&&(!Number.isFinite(c.draft[key])||c.draft[key]<0||(key==='duration'&&c.draft[key]>1440)))throw Error('候选日期或估时格式错误。')
 if(c.draft.projectId!=null&&typeof c.draft.projectId!=='string')throw Error('项目引用格式错误。')
 return c
}
function decode(value){if(!Array.isArray(value))throw Error('候选集合损坏。');const ids=new Set(),tasks=new Set();return value.map(c=>{check(c);if(ids.has(c.id)||tasks.has(c.taskId))throw Error('候选身份重复。');ids.add(c.id);tasks.add(c.taskId);return c})}
function operate(items,request,tasks,projects,record){
 const next=structuredClone(items),at=Date.now(),audit=(c,event)=>c.audit.push({at,event,draft:structuredClone(c.draft)})
 if(request.action==='candidateEnqueue'){
  if(!Array.isArray(request.candidates)||request.candidates.length>100)throw Error('候选列表无效。')
  for(const raw of request.candidates){const c=check({...raw,status:'pending',audit:[]});if(next.some(n=>n.id===c.id))continue;if(next.some(n=>n.taskId===c.taskId)||tasks.some(t=>t.id===c.taskId))throw Error('候选任务身份冲突。');audit(c,'received');next.push(c)}
 }else{
  const c=next.find(c=>c.id===request.id);if(!c)throw Error('候选不存在，请重新读取。')
  if(c.status!=='pending')return {candidates:next,tasks}
  if(request.action==='candidateUpdate'){
   if(!request.draft||Object.keys(request.draft).some(k=>!['title','dueAt','duration','projectId'].includes(k)))throw Error('候选修改字段无效。')
   c.draft={...c.draft,...request.draft};check(c);audit(c,'edited')
  }else if(request.action==='candidateIgnore'){c.status='ignored';audit(c,'ignored')}
  else if(request.action==='candidateConfirm'){
   if(c.draft.duration!=null&&c.draft.duration<1)throw Error('预计用时应为1至1440分钟，或留空。')
   if(!projects.some(p=>p.id===c.draft.projectId))throw Error('请明确选择一个存在的项目后再确认。')
   if(tasks.some(t=>t.id===c.taskId))throw Error('任务身份已被使用，请重新核对。')
   const task=record({id:c.taskId,...c.draft,category:'其他',time:'用户确认',priority:'normal',isCompleted:false,source:c.source},true)
   tasks=[...tasks,task];c.status='confirmed';audit(c,'confirmed')
  }
 }
 return {candidates:next,tasks}
}
module.exports={decode,operate}
