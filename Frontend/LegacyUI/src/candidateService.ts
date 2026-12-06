import {taskService,type Candidate} from './taskService'
export async function makeCandidate(key:string,source:string,original:string,draft:Candidate['draft']):Promise<Candidate>{
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source+':'+key)))).map(n=>n.toString(16).padStart(2,'0')).join('')
 return {id:hash,taskId:'candidate:'+hash,source,original,status:'pending',audit:[],draft:{title:draft.title,dueAt:draft.dueAt??null,duration:draft.duration??null,projectId:null}}
}
export async function stage(items:Array<{id:string;title:string;dueAt?:number|null;duration?:number|null;description?:string;source?:string;course?:string}>,source:string){
 await taskService.enqueue(await Promise.all(items.map(item=>makeCandidate(item.id,source,item.description||item.source||item.title,{title:item.course?item.course+' · '+item.title:item.title,dueAt:item.dueAt,duration:item.duration}))))
}
