import type {Task} from './taskLogic'

export type CourseItem={id:string;title:string;course:string;type:string;status:string;dueRaw:string;description:string}
export type CourseReviewItem=CourseItem&{reviewStatus:'未提交'|'已提交'|'待核对';dueAt?:number;dueDate?:string;dueTime?:string;duration:number;kind:'homework'|'video'|'discussion';subitems?:string[];origin?:'chat';platform?:string;chatKind?:'single'|'group';scanId?:string}

const completed=/已提交|已交|已完成|已批改|已评分|submitted|completed|graded|finished|\bdone\b/i
const pending=/未提交|未交|未完成|待提交|待交|打回重做|需重交|退回|pending|incomplete|not[_ -]?(?:completed|submitted)|returned/i
const nonHomework=/测验|考试|问卷|签到|quiz|exam|test|survey|attendance/i
const homework=/作业|homework|assignment/i
const video=/视频|音视频|video|media/i
const discussion=/讨论|discussion|forum/i

export function currentAcademicTermLabel(now=new Date()):string{
 const month=now.getMonth()
 return month>=8||month<2?`${month>=8?now.getFullYear():now.getFullYear()-1} 秋季学期（9月—次年2月）`:`${now.getFullYear()} 春季学期（3月—8月）`
}

export function courseHomeworkForReview(value:unknown):CourseReviewItem[]{
 if(!Array.isArray(value))return[]
 const byKey=new Map<string,CourseReviewItem>()
 for(const raw of value){
  if(!raw||typeof raw!=='object')continue
  const item=raw as Record<string,unknown>
  const candidate:CourseItem={id:String(item.id??'').trim(),title:String(item.title??'').trim(),course:String(item.course??'').trim(),type:String(item.type??'').trim(),status:String(item.status??'').trim(),dueRaw:String(item.dueRaw??'').trim(),description:String(item.description??'').trim()}
  if(!candidate.id||!candidate.title||nonHomework.test(candidate.type))continue
  const kind=discussion.test(candidate.type)?'discussion':video.test(candidate.type)?'video':homework.test(candidate.type)||homework.test(candidate.title)?'homework':null
  if(!kind)continue
  const reviewStatus=completed.test(candidate.status)&&!pending.test(candidate.status)?'已提交':pending.test(candidate.status)?'未提交':'待核对'
  const key=`${candidate.course.trim().toLowerCase()}|${kind}|${candidate.title.trim().toLowerCase()}`
  const current=byKey.get(key)
  const result:CourseReviewItem={...candidate,reviewStatus,dueAt:parseCourseDeadline(candidate.dueRaw),duration:kind==='video'?15:kind==='discussion'?20:45,kind}
  if(!current){byKey.set(key,result);continue}
  const preferResult=candidate.id.startsWith('hw:')&&!current.id.startsWith('hw:')
  const preferred=preferResult?result:current
  const other=preferResult?current:result
  byKey.set(key,{...preferred,reviewStatus:preferred.reviewStatus==='待核对'?other.reviewStatus:preferred.reviewStatus,dueAt:preferred.dueAt??other.dueAt,dueRaw:preferred.dueRaw||other.dueRaw})
 }
 const grouped=new Map<string,CourseReviewItem[]>()
 const singles:CourseReviewItem[]=[]
 for(const item of byKey.values()){
  if(item.kind==='homework'){singles.push(item);continue}
  const key=`${item.course.trim().toLowerCase()}|${item.kind}`
  grouped.set(key,[...(grouped.get(key)??[]),item])
 }
 for(const group of grouped.values()){
  const first=group[0]
  const dueDates=group.map(item=>item.dueAt).filter((value):value is number=>value!==undefined)
  const dueAt=dueDates.length?Math.min(...dueDates):undefined
  const reviewStatus=group.every(item=>item.reviewStatus==='已提交')?'已提交':group.some(item=>item.reviewStatus==='未提交')?'未提交':'待核对'
  const label=first.kind==='video'?'视频观看':'讨论'
  singles.push({...first,id:`group:${first.kind}:${first.course}`,title:`${label}${group.length>1?` ×${group.length}`:''}`,reviewStatus,dueAt,dueRaw:dueAt?new Date(dueAt).toISOString():'',duration:Math.min(480,group.reduce((sum,item)=>sum+item.duration,0)),subitems:group.map(item=>item.title)})
 }
 return singles.sort((a,b)=>(a.reviewStatus==='未提交'?0:a.reviewStatus==='待核对'?1:2)-(b.reviewStatus==='未提交'?0:b.reviewStatus==='待核对'?1:2)||((a.dueAt??Infinity)-(b.dueAt??Infinity)))
}

export function pendingCourseHomework(value:unknown):CourseItem[]{
 if(!Array.isArray(value))return[]
 const seen=new Set<string>()
 return value.flatMap(raw=>{
  if(!raw||typeof raw!=='object')return[]
  const item=raw as Record<string,unknown>
  const candidate:CourseItem={id:String(item.id??'').trim(),title:String(item.title??'').trim(),course:String(item.course??'').trim(),type:String(item.type??'').trim(),status:String(item.status??'').trim(),dueRaw:String(item.dueRaw??'').trim(),description:String(item.description??'').trim()}
  if(!candidate.id||!candidate.title||seen.has(candidate.id)||(completed.test(candidate.status)&&!pending.test(candidate.status))||nonHomework.test(candidate.type))return[]
  if(!homework.test(candidate.type)&&!homework.test(candidate.title))return[]
  seen.add(candidate.id)
  return[candidate]
 })
}

export function parseCourseDeadline(raw:string,now=Date.now()):number|undefined{
 const value=raw.trim()
 if(!value)return undefined
 if(/^\d{10,13}$/.test(value)){const numeric=Number(value);const at=value.length===10?numeric*1000:numeric;return Number.isFinite(at)?at:undefined}
 if(/^\d{4}-\d{1,2}-\d{1,2}T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)){const at=Date.parse(value);return Number.isFinite(at)?at:undefined}
 const normalized=value.replace(/[年月]/g,'-').replace(/日/g,'').replace(/[/.]/g,'-').replace(/\s+/g,' ').trim()
 const match=normalized.match(/^(?:(\d{4})-)?(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/)
 if(match){const base=new Date(now);const year=match[1]?Number(match[1]):base.getFullYear();const month=Number(match[2])-1,day=Number(match[3]),hour=match[4]?Number(match[4]):23,minute=match[5]?Number(match[5]):59;const date=new Date(year,month,day,hour,minute);if(date.getMonth()!==month||date.getDate()!==day||hour>23||minute>59)return undefined;if(!match[1]&&date.getTime()<now-86400000)date.setFullYear(year+1);return date.getTime()}
 const parsed=Date.parse(value)
 return Number.isFinite(parsed)?parsed:undefined
}

export function courseTasks(items:CourseItem[],aiTasks:unknown,existing:Task[]):{tasks:Task[];missingDeadline:number}{
 const suggestions=Array.isArray(aiTasks)?aiTasks:[]
 const byId=new Map(suggestions.filter(item=>item&&typeof item==='object').map(item=>[String(item.sourceId??''),item as Record<string,unknown>]))
 const existingSources=new Set(existing.map(task=>task.source).filter(Boolean))
 const existingTitles=new Set(existing.filter(task=>!task.isCompleted).map(task=>task.title))
 const importedTitles=new Set<string>()
 const tasks:Task[]=[]
 let missingDeadline=0
 for(const item of items){
  const source=`changke:${item.id}`
  const title=[item.course,item.title].filter(Boolean).join(' · ')
  if(existingSources.has(source)||existingTitles.has(title)||importedTitles.has(title))continue
  const suggestion=byId.get(item.id)
  const fromPage=parseCourseDeadline(item.dueRaw)
  const aiValue=suggestion?.dueAt
  const aiNumber=typeof aiValue==='number'?aiValue:typeof aiValue==='string'&&/^\d{10,13}$/.test(aiValue)?Number(aiValue):undefined
  const fromAI=aiNumber&&Number.isFinite(aiNumber)?aiNumber<1e11?aiNumber*1000:aiNumber:undefined
  const hasDateEvidence=/(?:20\d{2}[-/年])?\d{1,2}[-/月]\d{1,2}|今天|明天|后天|周[一二三四五六日天]/.test(`${item.dueRaw} ${item.description} ${item.title}`)
  const dueAt=fromPage??(hasDateEvidence?fromAI:undefined)
  if(!dueAt||dueAt<Date.now()-366*86400000||dueAt>Date.now()+732*86400000){missingDeadline++;continue}
  const duration=typeof suggestion?.duration==='number'&&suggestion.duration>=10&&suggestion.duration<=480?Math.round(suggestion.duration):45
  importedTitles.add(title)
  tasks.push({id:crypto.randomUUID(),title,category:'工作',priority:'normal',isCompleted:false,time:new Date(dueAt).toLocaleString('zh-CN'),dueAt,duration,source,rhythm:'yellow'})
 }
 return {tasks,missingDeadline}
}
