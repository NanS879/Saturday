// Local scheduling constraints apply equally to model output and edited drafts.
const crypto=require('node:crypto')
const minute=60000
function assert(ok,message){if(!ok){const e=Error(message);e.code='INVALID_PLAN';throw e}}
const stamp=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=8640000000000000
const overlap=(a,b)=>a.startAt<b.endAt&&b.startAt<a.endAt
function event(value){
 assert(value&&typeof value.id==='string'&&value.id.trim()&&value.id.length<=200,'日程缺少稳定身份。')
 assert(typeof value.title==='string'&&value.title.trim()&&value.title.length<=2000,'日程名称无效。')
 assert(stamp(value.startAt)&&stamp(value.endAt)&&value.endAt>value.startAt&&value.endAt-value.startAt<=366*86400000,'日程时间无效。')
 return {id:value.id,title:value.title,category:typeof value.category==='string'?value.category:'其他',startAt:value.startAt,endAt:value.endAt}
}
function events(values){assert(Array.isArray(values),'日程列表无效。');const ids=new Set();return values.map(v=>{const e=event(v);assert(!ids.has(e.id),'日程身份重复。');ids.add(e.id);return e})}
function migrate(raw){
 if(raw==null)return []
 let values;try{values=JSON.parse(raw)}catch{assert(false,'旧日程无法读取，已停止迁移；请保留旧缓存。')}
 assert(Array.isArray(values),'旧日程格式无效。')
 return events(values.map(v=>{
  assert(v&&['string','number'].includes(typeof v.id)&&String(v.id).length>0,'旧日程缺少身份，不能猜测合并。')
  assert(Number.isInteger(v.year)&&Number.isInteger(v.month)&&v.month>=0&&v.month<12&&Number.isInteger(v.date)&&v.date>=1&&v.date<=31,'旧日程日期无效。')
  assert(/^\d{2}:\d{2}$/.test(v.startTime)&&/^\d{2}:\d{2}$/.test(v.endTime),'旧日程时间无效。')
  const [h,m]=v.startTime.split(':').map(Number),[eh,em]=v.endTime.split(':').map(Number)
  assert(h<24&&eh<24&&m<60&&em<60,'旧日程时间越界。')
  const start=new Date(v.year,v.month,v.date,h,m),end=new Date(v.year,v.month,v.date,eh,em)
  assert(start.getFullYear()===v.year&&start.getMonth()===v.month&&start.getDate()===v.date,'旧日程日期不存在。')
  assert(end>start,'旧日程结束时间不晚于开始，请先人工核对；没有自动推测跨日。')
  return {id:`legacy-event:${v.id}`,title:v.title,category:v.category,startAt:+start,endAt:+end}
 }))
}
function input(value){
 assert(value&&typeof value.projectId==='string'&&value.projectId,'请明确选择项目。')
 assert(typeof value.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value.date),'请选择规划日期。')
 const day=new Date(value.date+'T00:00:00');assert(!isNaN(+day)&&day.getFullYear()===+value.date.slice(0,4)&&day.getMonth()+1===+value.date.slice(5,7)&&day.getDate()===+value.date.slice(8,10),'规划日期无效。')
 assert(Number.isInteger(value.totalMinutes)&&value.totalMinutes>0&&value.totalMinutes<=1440,'总可用分钟数应为 1～1440。')
 assert(['low','medium','high'].includes(value.energy)&&['deadline','short'].includes(value.preference),'精力或排序偏好无效。')
 assert(Array.isArray(value.windows)&&value.windows.length>0&&value.windows.length<=20,'请填写具体可用时段；仅有总时长不能推测开始时间。')
 const tomorrow=new Date(day),afterTomorrow=new Date(day);tomorrow.setDate(day.getDate()+1);afterTomorrow.setDate(day.getDate()+2)
 const windows=value.windows.map(w=>{assert(w&&stamp(w.startAt)&&stamp(w.endAt)&&w.endAt>w.startAt&&w.startAt>=+day&&w.startAt<+tomorrow&&w.endAt<=+afterTomorrow,'可用时段应从所选日期开始，结束不晚于次日。');return {startAt:w.startAt,endAt:w.endAt}}).sort((a,b)=>a.startAt-b.startAt)
 for(let n=1;n<windows.length;n++)assert(!overlap(windows[n-1],windows[n]),'可用时段不能重叠。')
 const estimates={};assert(value.estimates==null||typeof value.estimates==='object'&&!Array.isArray(value.estimates),'估时格式无效。')
 for(const [id,v] of Object.entries(value.estimates||{})){assert(Number.isInteger(v)&&v>0&&v<=1440,'任务估时应为 1～1440 分钟。');estimates[id]=v}
 assert(value.note==null||typeof value.note==='string'&&value.note.length<=2000,'规划要求过长或格式无效。')
 return {note:value.note??'',projectId:value.projectId,date:value.date,totalMinutes:value.totalMinutes,energy:value.energy,preference:value.preference,windows,estimates}
}
function fingerprint(state){return crypto.createHash('sha256').update(JSON.stringify({tasks:state.tasks.map(({id,title,projectId,isCompleted,duration,dueAt,plannedAt,plannedEndAt,priority})=>({id,title,projectId,isCompleted,duration,dueAt,plannedAt,plannedEndAt,priority})),projects:state.projects.map(({id,name,description,details})=>({id,name,description,status:details?.status})),events:state.events,calendarMigrated:state.calendarMigrated})).digest('hex')}
function context(state,raw){
 const i=input(raw);assert(state.calendarMigrated,'独立日程尚未完成读取，请重新读取后再规划。')
 assert(state.projects.some(p=>p.id===i.projectId),'所选项目已不存在。')
 const tasks=state.tasks.filter(t=>t.projectId===i.projectId&&!t.isCompleted)
 assert(Object.keys(i.estimates).every(id=>tasks.some(t=>t.id===id)),'估时引用了项目外或已完成的任务。')
 const occupied=[...state.events.map(e=>({startAt:e.startAt,endAt:e.endAt})),...state.tasks.filter(t=>!t.isCompleted&&t.plannedAt!=null).map(t=>{
  assert(stamp(t.plannedAt),'已有任务安排时间无效，请先核对。')
  const endAt=t.plannedEndAt??(t.duration>0?t.plannedAt+t.duration*minute:null)
  // Unknown end is conservatively busy until end of that day, never assumed free.
  return {startAt:t.plannedAt,endAt:endAt>t.plannedAt?endAt:+new Date(new Date(t.plannedAt).setHours(24,0,0,0))}
 })].filter(o=>i.windows.some(w=>overlap(o,w)))
 return {input:i,tasks,occupied,base:fingerprint(state),habitReference:state.execution?require('./execution.cjs').summary(state.execution):undefined}
}
function estimate(t,i){return i.estimates[t.id]??(t.duration>0?t.duration:30)}
function freeWindows(windows,occupied){return windows.flatMap(w=>{let pieces=[{...w}];for(const o of occupied)pieces=pieces.flatMap(p=>!overlap(p,o)?[p]:[{startAt:p.startAt,endAt:Math.min(o.startAt,p.endAt)},{startAt:Math.max(o.endAt,p.startAt),endAt:p.endAt}].filter(p=>p.endAt>p.startAt));return pieces})}
function validate(state,raw,slots){
 const c=context(state,raw),{input:i,tasks,occupied}=c
 assert(Array.isArray(slots)&&slots.length<=1000,'规划结果格式无效。')
 let total=0;const seen=new Set(),warnings=[]
 const windowMinutes=i.windows.reduce((sum,w)=>sum+(w.endAt-w.startAt)/minute,0)
 if(i.totalMinutes>windowMinutes)warnings.push(`填写的时段合计 ${windowMinutes} 分钟，少于总预算 ${i.totalMinutes} 分钟；实际只能在这些时段内安排。`)
 const result=slots.map(s=>{
  assert(s&&typeof s.taskId==='string'&&!seen.has(s.taskId),'规划包含未知或重复任务。');seen.add(s.taskId)
  const t=tasks.find(t=>t.id===s.taskId);assert(t,'任务不存在、已完成或不属于所选项目。')
  assert(t.plannedAt==null,'任务已有安排，请先核对原安排；本批不会覆盖。')
  assert(stamp(s.startAt)&&stamp(s.endAt)&&s.endAt>s.startAt,'安排时间无效。')
  const duration=(s.endAt-s.startAt)/minute
  assert(Number.isInteger(duration)&&duration===estimate(t,i),'安排时长必须等于显示的任务估时，不能为塞入时段而缩短。')
  assert(i.windows.some(w=>s.startAt>=w.startAt&&s.endAt<=w.endAt),'安排超出用户可用时段。')
  assert(!occupied.some(o=>overlap(s,o)),'安排与已有日程或任务冲突。')
  assert(typeof s.reason==='string'&&s.reason.trim()&&s.reason.length<=1000,'每项安排需要简短依据。')
  total+=duration
  if(s.startAt<Date.now())warnings.push(`${t.title}：安排开始时间已过去，请核对规划日期。`)
  if(t.dueAt!=null&&s.endAt>t.dueAt)warnings.push(`${t.title}：${t.dueAt<Date.now()?'已逾期':'安排结束晚于截止'}，不能宣称按时完成。`)
  if(t.dueAt==null)warnings.push(`${t.title}：截止未设置。`)
  if(!(t.duration>0)&&!Object.hasOwn(i.estimates,t.id))warnings.push(`${t.title}：使用建议估时 30 分钟，确认排期表示接受本次估时。`)
  return {taskId:t.id,startAt:s.startAt,endAt:s.endAt,reason:s.reason}
 }).sort((a,b)=>a.startAt-b.startAt)
 assert(total<=i.totalMinutes,'安排超过总可用分钟数。')
 for(let n=1;n<result.length;n++)assert(!overlap(result[n-1],result[n]),'方案内部时间冲突。')
 const free=freeWindows(i.windows,[...occupied,...result])
 const omitted=tasks.filter(t=>!seen.has(t.id)).map(t=>{
  const duration=estimate(t,i)
  if(t.dueAt!=null&&t.dueAt<Date.now())warnings.push(`${t.title}：未排入且已逾期，需要人工核对截止。`)
  return {taskId:t.id,reason:t.plannedAt!=null?'保留已有安排，不覆盖。':duration>i.totalMinutes-total?`剩余总时长不足 ${duration} 分钟。`:!free.some(w=>w.endAt-w.startAt>=duration*minute)?`扣除占用后没有连续 ${duration} 分钟的空闲时段。`:'本次方案未选择此项；可以重新生成或调整安排。'}
 })
 if(omitted.length)warnings.push('有任务未排入；这份方案不代表项目已全部安排。')
 if(!result.length)warnings.push('没有可确认的安排，请调整可用时段或估时。')
 return {...c,slots:result,omitted,warnings,totalMinutes:total}
}
function generate(state,raw){
 const c=context(state,raw),{input:i,occupied}=c
 const tasks=c.tasks.filter(t=>t.plannedAt==null).sort((a,b)=>i.preference==='short'?estimate(a,i)-estimate(b,i):((a.dueAt??Infinity)-(b.dueAt??Infinity))||(i.energy==='low'?estimate(a,i)-estimate(b,i):0))
 const free=freeWindows(i.windows,occupied)
 const slots=[];let remaining=i.totalMinutes
 for(const t of tasks){const duration=estimate(t,i);if(duration>remaining)continue;const w=free.find(w=>w.endAt-w.startAt>=duration*minute);if(!w)continue;const startAt=w.startAt,endAt=startAt+duration*minute;w.startAt=endAt;remaining-=duration;slots.push({taskId:t.id,startAt,endAt,reason:`${i.preference==='short'?'较短任务优先':'临近截止优先'}；精力${{low:'较低',medium:'一般',high:'充足'}[i.energy]}，保留完整估时，不自动压缩。`})}
 return validate(state,i,slots)
}
function plans(values){assert(Array.isArray(values),'规划记录无效。');const ids=new Set();for(const p of values){assert(p&&typeof p.id==='string'&&p.id.length<=200&&!ids.has(p.id)&&['draft','confirmed','cancelled'].includes(p.status),'规划记录身份或状态无效。');ids.add(p.id);input(p.input);assert(Array.isArray(p.slots)&&p.slots.every(s=>s&&typeof s.taskId==='string'&&stamp(s.startAt)&&stamp(s.endAt)&&s.endAt>s.startAt&&typeof s.reason==='string')&&Array.isArray(p.omitted)&&Array.isArray(p.warnings)&&p.warnings.every(w=>typeof w==='string')&&Array.isArray(p.audit)&&typeof p.base==='string','规划记录结构无效。')}return structuredClone(values)}
function operate(state,request){
 const next={...state,tasks:structuredClone(state.tasks),events:structuredClone(state.events),plans:structuredClone(state.plans)}
 if(request.action.startsWith('event'))assert(state.calendarMigrated,'日程尚未迁移，请先重新读取。')
 if(request.action==='eventAdd'){const e=event(request.event);const old=next.events.find(v=>v.id===e.id);assert(!old||JSON.stringify(old)===JSON.stringify(e),'日程 ID 已被另一内容使用。');if(!old)next.events.push(e);return next}
 if(request.action==='eventDelete'){assert(typeof request.id==='string','日程身份无效。');next.events=next.events.filter(v=>v.id!==request.id);return next}
 assert(typeof request.id==='string'&&request.id.trim()&&request.id.length<=200,'规划缺少稳定身份。')
 const index=next.plans.findIndex(p=>p.id===request.id),old=next.plans[index]
 if(request.action==='planConfirm'&&old?.status==='confirmed')return next
 if(request.action==='planCancel'&&old?.status==='cancelled')return next
 if(request.action==='planCancel'){assert(old&&old.status==='draft','没有可取消的草稿。');next.plans[index]={...old,status:'cancelled',audit:[...old.audit,{action:'cancelled',at:Date.now()}]};return next}
 assert(!old||old.status==='draft','已确认或取消的方案不能再次修改。')
 let p
 if(request.action==='planConfirm'){
  assert(old,'请先保存规划草稿。');assert(old.base===fingerprint(state),'任务、项目或日程已变化，请重新生成并核对方案，未覆盖原安排。')
  const v=validate(state,old.input,old.slots);assert(v.slots.length,'空方案不能确认。')
  next.tasks=next.tasks.map(t=>{const s=v.slots.find(s=>s.taskId===t.id);return s?{...t,duration:(s.endAt-s.startAt)/minute,plannedAt:s.startAt,plannedEndAt:s.endAt,plannedTime:`${new Date(s.startAt).toLocaleString('zh-CN')} – ${new Date(s.endAt).toLocaleString('zh-CN')}`}:t})
  p={...old,status:'confirmed',warnings:v.warnings,audit:[...old.audit,{action:'confirmed',at:Date.now(),warnings:v.warnings}]}
 }else{
  const i=input(request.input);context(state,i)
  assert(request.action==='planGenerate','未知规划操作。')
  const v=request.slots===undefined?generate(state,i):validate(state,i,request.slots)
  if(request.base!=null)assert(request.base===fingerprint(state),'生成期间资料已变化，请重试。')
  p={id:request.id,status:'draft',habitReference:v.habitReference,input:i,base:v.base,slots:v.slots,omitted:v.omitted,warnings:v.warnings,engine:request.engine==='ai'?'ai':'local',audit:[...(old?.audit??[]),{action:request.action,at:Date.now(),input:i,slots:v.slots,base:v.base}]}
 }
 if(index<0)next.plans.push(p);else next.plans[index]=p
 return next
}
module.exports={event,events,migrate,input,fingerprint,context,generate,validate,plans,operate,overlap}
