import type {Task} from './taskLogic'
import type {CalendarEvent} from './taskService'
export const localInput=(at:number)=>{const d=new Date(at);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`}
export const taskDate=(task:Task)=>task.plannedAt??task.dueAt
export function isFutureTask(task:Task,now=Date.now()){
 const end=new Date(now);end.setHours(23,59,59,999)
 return (taskDate(task)??0)>+end
}
export function calendarRows(tasks:Task[],events:CalendarEvent[]){
 const rows:{id:string;year:number;month:number;date:number;title:string;category:string;startTime:string;endTime:string;kind:'task'|'deadline'|'event'}[]=[]
 const hhmm=(at:number)=>localInput(at).slice(11)
 const add=(id:string,title:string,category:string,startAt:number,endAt:number,kind:'task'|'deadline'|'event')=>{
  let day=new Date(startAt);day.setHours(0,0,0,0)
  // Split across local days; never move a task onto its deadline date.
  for(let count=0;count<367&&+day<=endAt;count++){
   const next=new Date(day);next.setDate(next.getDate()+1)
   if(startAt<+next&&(endAt>+day||startAt===endAt&&startAt>=+day))rows.push({id,year:day.getFullYear(),month:day.getMonth(),date:day.getDate(),title,category,startTime:hhmm(Math.max(startAt,+day)),endTime:endAt>=+next?'24:00':hhmm(endAt),kind})
   day=next
  }
 }
 for(const e of events)add(e.id,e.title,e.category,e.startAt,e.endAt,'event')
 for(const t of tasks){
  if(t.isCompleted)continue
  if(t.plannedAt!=null)add(t.id,t.title,'执行安排 · '+t.category,t.plannedAt,t.plannedEndAt??t.plannedAt+(t.duration??0)*60000,'task')
  if(t.dueAt!=null)add(t.id,'截止提醒：'+t.title,'截止（不是占用）',t.dueAt,t.dueAt,'deadline')
 }
 return rows
}
