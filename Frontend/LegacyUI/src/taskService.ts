import type {Attachment,ArchiveScope} from './ProjectArchivePanel'
import type {Rehearsal} from './RehearsalPanel'
import {useEffect,useSyncExternalStore} from 'react'
import type {Task,Project} from './taskLogic'
export type Candidate={id:string;taskId:string;source:string;original:string;status:'pending'|'confirmed'|'ignored';draft:{title:string;dueAt?:number|null;duration?:number|null;projectId?:string|null};audit:unknown[]}
export type CalendarEvent={id:string;title:string;category:string;startAt:number;endAt:number}
export type PlanInput={note?:string;projectId:string;date:string;totalMinutes:number;energy:'low'|'medium'|'high';preference:'deadline'|'short';windows:{startAt:number;endAt:number}[];estimates:Record<string,number>}
export type PlanSlot={taskId:string;startAt:number;endAt:number;reason:string}
export type Plan={id:string;status:'draft'|'confirmed'|'cancelled';input:PlanInput;slots:PlanSlot[];omitted:{taskId:string;reason:string}[];warnings:string[];base:string;engine:'local'|'ai';audit:unknown[]}
export type ExecutionRecord={id:string;taskId:string;projectId:string|null;title:string;ms:number;status:string;reviewed:boolean;excluded:boolean;source:string;audit:any[]}
export type Execution={records:ExecutionRecord[];preferences:{enabled:boolean;text:string};legacy:any[];migrated:boolean;adjustments:any[]}
const emptyExecution=():Execution=>({records:[],preferences:{enabled:false,text:''},legacy:[],migrated:false,adjustments:[]})
type Snapshot={attachments?:Attachment[];rehearsals?:Rehearsal[];portfolio?:any;executionReference?:any;execution:Execution;revision:number;tasks:Task[];projects:Project[];candidates:Candidate[];events:CalendarEvent[];plans:Plan[];calendarMigrated:boolean}
type Reply={scope?:ArchiveScope;directory?:string;cancelled?:boolean;status?:string;requestId:string;ok:boolean;snapshot?:Snapshot;warning?:string;error?:{code:string;message:string}}
type Bridge={request:(request:Record<string,unknown>)=>Promise<Reply>}
let state:{attachments?:Attachment[];rehearsals?:Rehearsal[];portfolio?:any;executionReference?:any;execution:Execution;tasks:Task[];projects:Project[];candidates:Candidate[];events:CalendarEvent[];plans:Plan[];calendarMigrated:boolean;ready:boolean;message:string}={execution:emptyExecution(),tasks:[],projects:[],candidates:[],events:[],plans:[],calendarMigrated:false,ready:false,message:''}
let revision=-1,loading:Promise<void>|null=null,listening=false
const awaitingPlans=new Map<string,Plan>()
const awaitingConfirmation=new Map<string,Candidate>()
const listeners=new Set<()=>void>()
const publish=()=>listeners.forEach(listener=>listener())
const bridge=()=>((window as any).saturdayTasks as Bridge|undefined)
const taskPayload=(task:Task)=>Object.fromEntries(['id','title','category','time','priority','isCompleted','duration','dueAt','source','plannedTime','plannedAt','plannedEndAt','rhythm','projectId'].filter(key=>Object.prototype.hasOwnProperty.call(task,key)).map(key=>[key,(task as any)[key]]))
function apply(snapshot:Snapshot){
 if(!snapshot||!Array.isArray(snapshot.tasks)||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<revision)return
 revision=snapshot.revision
 state={attachments:snapshot.attachments??[],rehearsals:snapshot.rehearsals??[],portfolio:snapshot.portfolio,executionReference:snapshot.executionReference,execution:snapshot.execution??emptyExecution(),events:snapshot.events??[],plans:(snapshot.plans??[]).map(p=>awaitingPlans.get(p.id)??p),calendarMigrated:snapshot.calendarMigrated===true,candidates:(snapshot.candidates??[]).map(c=>awaitingConfirmation.get(c.id)??c),projects:snapshot.projects??[],tasks:snapshot.tasks.map(task=>({...task,title:task.title??'',category:task.category??'其他',time:task.time??'时间待安排',priority:task.priority??'normal',isCompleted:task.isCompleted??false,rhythm:task.rhythm??'yellow'})),ready:true,message:''};publish()
}
async function request(action:string,data:Record<string,unknown>={}){
 const api=bridge();if(!api)throw new Error('网页预览不能保存正式任务，请使用 Windows 桌面程序。')
 if(action==='planConfirm'){const p=state.plans.find(p=>p.id===data.id);if(p)awaitingPlans.set(p.id,p)}
 if(action==='candidateConfirm'){const item=state.candidates.find(c=>c.id===data.id);if(item)awaitingConfirmation.set(item.id,item)}
 const requestId=crypto.randomUUID();let reply:Reply
 try{reply=await api.request({action,requestId,...data})}catch{throw new Error('未收到任务保存回执，暂不能确认结果。输入已保留，请重新读取任务后再重试。')}
 if(reply?.requestId!==requestId)throw new Error('任务回执未能对应原请求，请重试读取后检查结果。')
 if(!reply.ok)throw new Error(reply.error?.message||'任务保存失败，请重试。')
 if(action==='candidateConfirm'||action==='candidateIgnore')awaitingConfirmation.delete(String(data.id))
 if(action==='planConfirm')awaitingPlans.delete(String(data.id))
 if(reply.snapshot)apply(reply.snapshot)
 if(reply.warning){state={...state,message:reply.warning};publish()}
 return reply
}
export function loadTasks(){
 if(loading)return loading
 if(!listening){listening=true;window.addEventListener('saturday-tasks',event=>{
  const detail=(event as CustomEvent).detail
  // Explicit read-only checks may inject synthetic view data, never persist it.
  if(Array.isArray(detail)&&(window as any).saturdayTaskCheck){state={...state,tasks:detail};publish();return}
  apply(detail)
 })}
 let legacyRaw:string|null=null,legacyError=false,calendarRaw:string|null=null,calendarError=false
 try{legacyRaw=localStorage.getItem('saturday-tasks-v2')}catch{legacyError=true}
 try{calendarRaw=localStorage.getItem('saturday-calendar-events')}catch{calendarError=true}
 const executionRaw:Record<string,string|null>={};let executionError=false;try{for(const k of ['saturday-focus-v2','saturday-history-v1','saturday-ai-user-habits'])executionRaw[k]=localStorage.getItem(k)}catch{executionError=true}
 loading=request('initialize',{legacyRaw,legacyError,calendarRaw,calendarError,executionRaw,executionError}).then(reply=>{state={...state,message:reply.warning||''};publish()}).catch(error=>{state={...state,message:error.message};publish()}).finally(()=>{loading=null})
 return loading
}
async function mutate(action:string,data:Record<string,unknown>){
 if(!state.ready)await loadTasks()
 try{if(!state.ready)throw new Error(state.message||'任务尚未读取完成。');const result=await request(action,data);state={...state,message:result.warning||''};publish();return result}
 catch(error){state={...state,message:error instanceof Error?error.message:'任务保存失败，输入已保留。'};publish();throw error}
}
const write=(action:string,data:Record<string,unknown>)=>mutate(action,data).then(()=>{})
export const taskService={planning:(action:string,data:Record<string,unknown>)=>mutate(action,data),eventAdd:(event:CalendarEvent)=>write('eventAdd',{event}),eventDelete:(id:string)=>write('eventDelete',{id}),enqueue:(candidates:Candidate[])=>write('candidateEnqueue',{candidates}),candidateUpdate:(id:string,draft:Candidate['draft'])=>write('candidateUpdate',{id,draft}),candidateConfirm:(id:string)=>write('candidateConfirm',{id}),candidateIgnore:(id:string)=>write('candidateIgnore',{id}),projectAdd:(project:Project)=>write('projectAdd',{project}),projectUpdate:(project:Project)=>write('projectUpdate',{project}),add:(tasks:Task[])=>write('add',{tasks:tasks.map(taskPayload)}),update:(task:Task)=>write('update',{id:task.id,task:taskPayload(task)}),delete:(id:string)=>write('delete',{id}),complete:(id:string)=>write('complete',{id}),
 patch:(id:string,patch:Partial<Task>)=>write('update',{id,task:taskPayload({...patch,id} as Task)}),
 recover:async(backupName:string)=>{try{await request('recover',{backupName});state={...state,message:''};publish()}catch(error){state={...state,message:error instanceof Error?error.message:'备份恢复失败。'};publish();throw error}},reload:loadTasks}
export function useTasks(){
 useEffect(()=>{if(!state.ready)void loadTasks()},[])
 return useSyncExternalStore(listener=>{listeners.add(listener);return()=>{listeners.delete(listener)}},()=>state)
}
