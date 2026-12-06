import {enqueueIncoming,getWorkspace,updateNativeTasks} from './services/workspace'
// 悬浮窗扫描结果 → 项目面板「待确认事项」，以及确认后回到悬浮窗待办的桥。
// 用事件 + localStorage 暂存，项目面板没挂载时也不会丢。

export type IncomingItem = {
  id: string
  title: string
  due: string // YYYY-MM-DD，可为空
  dueTime?: string // HH:mm
  estimate: number
  source: '聊天识别' | '畅课识别'
  origin: string // 来源说明：平台 · 群名 / 课程
  sourceName: string // 群聊、聊天或课程名称，用来匹配项目
}

export type AcceptedItem = { id: string; title: string; due: string; dueTime?: string; estimate: number; source: string; projectName?: string }

export const INBOX_ADD = 'saturday-inbox-add'
export const INBOX_ACCEPT = 'saturday-inbox-accept'
export const INBOX_OPEN = 'saturday-inbox-open'
export const PROJECT_ADD = 'saturday-project-add'
export type ManualItem = {projectId:string;title:string;due:string;estimate:number}
export function pushPending(items:IncomingItem[]){void enqueueIncoming(items).catch(()=>{})}
export function takePending():IncomingItem[]{return []}
export function acceptToTodo(_item:AcceptedItem){}
export function addToProject(item:ManualItem){
 updateNativeTasks(tasks=>[...tasks,{id:crypto.randomUUID(),projectId:item.projectId,title:item.title,dueAt:item.due?new Date(`${item.due}T23:59:00`).getTime():undefined,duration:item.estimate,category:'学习',priority:'normal',isCompleted:false,time:'待安排'}])
}
export function takeProjectAdds():ManualItem[]{return []}
export function projectChoices(){return getWorkspace().projects.filter(p=>p.status!=='已完成').map(p=>({id:p.id,name:p.name.split(' · ')[0]}))}
export function openInbox(){window.dispatchEvent(new CustomEvent(INBOX_OPEN))}
