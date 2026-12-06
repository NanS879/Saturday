import type {Task} from './taskLogic'
export function projectSummary(tasks:Task[]){
 const pending=tasks.filter(t=>!t.isCompleted),dated=pending.filter(t=>typeof t.dueAt==='number').sort((a,b)=>a.dueAt!-b.dueAt!)
 return {done:tasks.filter(t=>t.isCompleted).length,total:tasks.length,due:dated[0]?.dueAt,next:dated[0]??pending[0]}
}
