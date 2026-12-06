import {useEffect,useRef,useState} from 'react'
import {taskService,useTasks,type Plan,type PlanInput,type PlanSlot} from './taskService'
import {localInput} from './calendarLogic'
import './planning.css'
import {planningHints} from './planningInput'
type Form={summary?:string;id:string;projectId:string;date:string;totalMinutes:number;energy:PlanInput['energy'];preference:PlanInput['preference'];windows:{start:string;end:string}[];estimates:Record<string,number>;slots:PlanSlot[];base?:string;dirty:boolean}
const cache='saturday-planning-input-v1'
const validForm=(f:any):f is Form=>!!f&&typeof f.id==='string'&&typeof f.projectId==='string'&&typeof f.date==='string'&&typeof f.dirty==='boolean'&&typeof f.totalMinutes==='number'&&['low','medium','high'].includes(f.energy)&&['deadline','short'].includes(f.preference)&&f.estimates&&typeof f.estimates==='object'&&Array.isArray(f.windows)&&f.windows.length<=20&&f.windows.every((w:any)=>w&&typeof w.start==='string'&&typeof w.end==='string')&&Array.isArray(f.slots)&&f.slots.every((s:any)=>s&&typeof s.taskId==='string'&&Number.isFinite(s.startAt)&&Number.isFinite(s.endAt)&&typeof s.reason==='string')
const savedInputs=():Form[]=>{try{const value=JSON.parse(localStorage.getItem(cache+'-drafts')||'[]');return Array.isArray(value)?value.filter(validForm):[]}catch{return []}}
const fresh=():Form=>({id:crypto.randomUUID(),projectId:'',date:localInput(Date.now()).slice(0,10),totalMinutes:120,energy:'medium',preference:'deadline',windows:[{start:'',end:''}],estimates:{},slots:[],dirty:true})
const fromPlan=(p:Plan):Form=>({...fresh(),...p.input,summary:p.input.note,id:p.id,windows:p.input.windows.map(w=>({start:localInput(w.startAt),end:localInput(w.endAt)})),slots:p.slots,base:p.base,dirty:false})
export default function PlanningPanel({target,onClose,visible}:{target:{projectId?:string;text?:string;token:number}|null;onClose:()=>void;visible:boolean}){
 const data=useTasks(),[form,setForm]=useState<Form>(()=>{try{const raw=JSON.parse(localStorage.getItem(cache)||'null');return validForm(raw)?raw:fresh()}catch{return fresh()}})
 const [inputDrafts,setInputDrafts]=useState<Form[]>(savedInputs)
 const [projectConfirmed,setProjectConfirmed]=useState(false)
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),saving=useRef(false),generation=useRef(0),activeAI=useRef<string|null>(null),restored=useRef(false)
 const plan=data.plans.find(p=>p.id===form.id),project=data.projects.find(p=>p.id===form.projectId),tasks=data.tasks.filter(t=>t.projectId===form.projectId&&!t.isCompleted)
 const change=(patch:Partial<Form>)=>{setForm(f=>({...f,...patch,dirty:true}));setError('');setNotice('修改尚未应用；请重新核对方案后确认。')}
 useEffect(()=>{try{localStorage.setItem(cache,JSON.stringify(form));const saved=[...savedInputs().filter(f=>f.id!==form.id),form];localStorage.setItem(cache+'-drafts',JSON.stringify(saved));setInputDrafts(saved)}catch{setError('规划输入缓存保存失败，请保留当前窗口；已保存方案仍可从记录恢复。')}},[form])
 useEffect(()=>{if(!data.ready||restored.current)return;restored.current=true;const p=data.plans.find(p=>p.id===form.id);if(p&&!form.dirty)setForm(fromPlan(p));else if(!p&&!form.projectId){const recent=[...data.plans].reverse().find(p=>p.status==='draft');if(recent)setForm(fromPlan(recent))}},[data.ready,data.plans])
 useEffect(()=>{if(!target)return;setProjectConfirmed(!!target.projectId);setError('');if(target.projectId&&target.projectId!==form.projectId){const saved=[...data.plans].reverse().find(p=>p.status==='draft'&&p.input.projectId===target.projectId);setForm(saved?fromPlan(saved):{...fresh(),projectId:target.projectId})}if(target.text){change({summary:target.text,...planningHints(target.text)});setNotice(`原要求：${target.text}。请确认项目、日期和具体时段，不会自动假定从现在开始。`)}},[target?.token])
 const cancelAI=()=>{generation.current++;if(activeAI.current)void taskService.planning('planAICancel',{id:activeAI.current}).catch(()=>{});activeAI.current=null;setBusy(false);saving.current=false}
 useEffect(()=>{if(!visible)cancelAI()},[visible])
 const input=():PlanInput=>({projectId:form.projectId,date:form.date,totalMinutes:form.totalMinutes,note:form.summary||'',energy:form.energy,preference:form.preference,windows:form.windows.map(w=>({startAt:+new Date(w.start),endAt:+new Date(w.end)})),estimates:form.estimates})
 const act=async(action:string)=>{
  if(saving.current)return
  saving.current=true;setBusy(true);setError('');const token=++generation.current
  if(action==='planAI')activeAI.current=form.id
  try{
   const reply=await taskService.planning(action,{id:form.id,input:input(),...(action==='planGenerate'&&!form.dirty?{slots:form.slots,base:form.base}:{}),...(action==='planCheck'?{slots:form.slots,base:form.base}:{}),model:localStorage.getItem('saturday-ai-model')||'deepseek-flash'})
   if(token!==generation.current)return
   setNotice(action==='planConfirm'?'排期已确认；同一批任务已同步到今日待办与日历。':action==='planCancel'?'方案已取消，没有应用安排。':'已保存规划草稿，请逐项核对后确认。')
   // Only an acknowledged snapshot replaces the editable proposal.
   const saved=reply.snapshot?.plans.find(p=>p.id===form.id);if(saved)setForm(fromPlan(saved))
  }catch(e){if(token===generation.current)setError(e instanceof Error?e.message:'操作失败，输入已保留。')}
  finally{if(token===generation.current){saving.current=false;activeAI.current=null;setBusy(false)}}
 }
 // Acknowledged plan refreshes the proposal. Failed requests never replace edited input.
 const validateEdited=async()=>{if(saving.current)return;saving.current=true;setBusy(true);setError('');try{const reply=await taskService.planning('planGenerate',{id:form.id,input:input(),slots:form.slots,base:form.base});const saved=reply.snapshot?.plans.find(p=>p.id===form.id);if(saved)setForm(fromPlan(saved));setNotice('调整已重新核对，点击确认才会应用。')}catch(e){setError(e instanceof Error?e.message:'核对失败。')}finally{saving.current=false;setBusy(false)}}
 const locked=busy||plan?.status==='confirmed'||plan?.status==='cancelled'
 return <section className="planning-panel projects-panel" data-panel-protected="true" aria-label="项目时间规划">
  <header><h1>项目时间规划</h1><button onClick={onClose}>暂时关闭（保留草稿）</button></header>
  <p>仅规划所选项目的未完成任务；确认前不改今日待办或日历。截止与执行安排分别保存。</p>
  {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  {!data.calendarMigrated&&<p role="alert">日程尚未可靠读取，暂不能确认规划。请重新读取或检查旧日程缓存。<button onClick={()=>void taskService.reload()}>重新读取任务和日程</button></p>}
  <fieldset disabled={locked}><label>规划项目<select aria-label="规划项目" value={form.projectId} onChange={e=>{setForm({...fresh(),projectId:e.target.value});setProjectConfirmed(!!e.target.value)}}><option value="">请选择项目</option>{data.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>{!projectConfirmed&&project&&<p>请明确确认本次规划的项目：<button onClick={()=>setProjectConfirmed(true)}>使用当前所选项目：{project.name}</button></p>}
  <label>要求摘要<input aria-label="规划要求" maxLength={2000} value={form.summary??''} onChange={e=>change({summary:e.target.value})} placeholder="例如：今天有两小时、精力一般" onBlur={e=>{change(planningHints(e.target.value));setNotice('请核对下面的日期、分钟数和具体时段；摘要不会自动推测开始时间。')}}/></label>
  <div className="planning-inputs"><label>规划日期<input aria-label="规划日期" type="date" value={form.date} onChange={e=>change({date:e.target.value})}/></label><label>总可用分钟数<input type="number" aria-label="总可用分钟数" min="1" max="1440" value={form.totalMinutes} onChange={e=>change({totalMinutes:Number(e.target.value)})}/></label>
  <label>精力状态<select aria-label="精力状态" value={form.energy} onChange={e=>change({energy:e.target.value as PlanInput['energy']})}><option value="low">较低</option><option value="medium">一般</option><option value="high">充足</option></select></label><label>本次偏好<select value={form.preference} onChange={e=>change({preference:e.target.value as PlanInput['preference']})}><option value="deadline">优先临近截止</option><option value="short">先做较短任务</option></select></label></div>
  <p>习惯参考：{data.executionReference?.enabled?`${data.executionReference.samples}个可靠样本；平均${data.executionReference.averageMinutes??'样本不足'}分钟。仅参考，不自动修改估时。${data.executionReference.text}`:'已关闭，可在执行／习惯页面设置'}</p><h2>具体可用时段</h2><p>总时长是上限；请另外填写实际空闲时间。可跨到次日，时段之间不能重叠。</p>
  {form.windows.map((w,n)=><div className="planning-period" key={n}><label>开始<input aria-label={`时段${n+1}开始`} type="datetime-local" value={w.start} onChange={e=>change({windows:form.windows.map((x,k)=>k===n?{...x,start:e.target.value}:x)})}/></label><label>结束<input aria-label={`时段${n+1}结束`} type="datetime-local" value={w.end} onChange={e=>change({windows:form.windows.map((x,k)=>k===n?{...x,end:e.target.value}:x)})}/></label><button onClick={()=>change({windows:form.windows.filter((_,k)=>k!==n)})}>移除时段</button></div>)}<button onClick={()=>change({windows:[...form.windows,{start:'',end:''}]})}>增加可用时段</button>
  <h2>{project?.name??'请选择项目'} · 未完成任务</h2>{!tasks.length&&<p>没有未完成任务。</p>}
  {tasks.map(t=><article key={t.id}><strong>{t.title}</strong><p>截止：{t.dueAt!=null?new Date(t.dueAt).toLocaleString('zh-CN'):'未设置'}{t.plannedAt!=null?' · 已有安排，本次保留':''}</p><label>预计用时（分钟）<input type="number" min="1" max="1440" aria-label={`${t.title}规划估时`} value={form.estimates[t.id]??t.duration??30} onChange={e=>change({estimates:{...form.estimates,[t.id]:Number(e.target.value)}})}/></label>{!(t.duration!>0)&&!form.estimates[t.id]&&<small>缺少估时，30 分钟仅为建议，可修改；确认时采用本次估时。</small>}</article>)}
  </fieldset>
  <div className="planning-actions"><button disabled={!!locked||!data.ready||!data.calendarMigrated||!projectConfirmed} onClick={()=>void act('planGenerate')}>生成本地建议</button><button disabled={!!locked||!data.ready||!data.calendarMigrated||!projectConfirmed} onClick={()=>void act('planAI')}>请求 AI 规划（发送必要项目资料）</button>{busy&&<button onClick={cancelAI}>停止生成</button>}<button onClick={()=>{cancelAI();setForm(fresh());setProjectConfirmed(false);setNotice('已开始新方案；旧草稿仍保留在下方记录中。')}}>新方案</button></div>
  <h2>核对方案{plan?` · ${{draft:'待确认',confirmed:'已确认',cancelled:'已取消'}[plan.status]}`:''}</h2>
  {(form.dirty?form.slots:plan?.slots??form.slots).map((s,n)=><article key={s.taskId} data-plan-task-id={s.taskId}><strong>{n+1}. {data.tasks.find(t=>t.id===s.taskId)?.title??'任务已变化'} · {project?.name}</strong><p>预计 {(s.endAt-s.startAt)/60000} 分钟 · {s.reason}</p><label>安排开始<input disabled={!!locked} aria-label={`安排${n+1}开始`} type="datetime-local" value={localInput(s.startAt)} onChange={e=>{const startAt=+new Date(e.target.value);if(Number.isFinite(startAt))change({slots:(form.slots.length?form.slots:plan?.slots??[]).map(x=>x.taskId===s.taskId?{...x,startAt,endAt:startAt+s.endAt-s.startAt}:x)})}}/></label><label>安排结束<input disabled={!!locked} aria-label={`安排${n+1}结束`} type="datetime-local" value={localInput(s.endAt)} onChange={e=>{const endAt=+new Date(e.target.value);if(Number.isFinite(endAt))change({slots:(form.slots.length?form.slots:plan?.slots??[]).map(x=>x.taskId===s.taskId?{...x,endAt}:x)})}}/></label><button disabled={!!locked} onClick={()=>change({slots:(form.slots.length?form.slots:plan?.slots??[]).filter(x=>x.taskId!==s.taskId)})}>移除这项安排</button></article>)}
  {plan?.warnings.map((w,n)=><p key={n} className="planning-warning">{w}</p>)}{plan?.omitted.map(o=><p key={o.taskId}>未排入：{data.tasks.find(t=>t.id===o.taskId)?.title??o.taskId} · {o.reason}</p>)}
  <div className="planning-actions"><button disabled={!!locked||!form.slots.length} onClick={()=>void validateEdited()}>重新核对调整</button><button disabled={!!locked||!projectConfirmed||form.dirty||!plan?.slots.length} onClick={()=>void act('planConfirm')}>确认应用排期</button><button disabled={!!locked||!plan} onClick={()=>void act('planCancel')}>取消方案（不应用）</button></div>
  <details><summary>已保存方案／确认记录</summary><p>尚未提交核对的本机输入：</p>{inputDrafts.filter(f=>f.dirty).map(f=><button key={f.id} disabled={busy} onClick={()=>{setForm(f);setProjectConfirmed(false);setNotice('已恢复本机输入，请重新核对。')}}>{data.projects.find(p=>p.id===f.projectId)?.name??'未选择项目'} · {f.date} · 输入草稿</button>)}{[...data.plans].reverse().map(p=><button key={p.id} disabled={busy} onClick={()=>{setForm(fromPlan(p));setProjectConfirmed(false);setError('');setNotice('已恢复方案；待确认方案仍须明确确认。')}}>{data.projects.find(x=>x.id===p.input.projectId)?.name} · {p.input.date} · {p.status} · {p.slots.length} 项</button>)}</details>
 </section>
}
