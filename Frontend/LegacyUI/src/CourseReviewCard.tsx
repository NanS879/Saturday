import {memo,useCallback,useEffect,useRef,useState} from 'react'
import {motion} from 'motion/react'
import {gsap} from 'gsap'
import type {CourseReviewItem} from './courseImport'
import type {Task} from './taskLogic'
import './course-review.css'
import {useNativePopoverDismiss} from './panelLifecycle'

const pad=(value:number)=>String(value).padStart(2,'0')
const datePart=(value?:number)=>value?`${new Date(value).getFullYear()}-${pad(new Date(value).getMonth()+1)}-${pad(new Date(value).getDate())}`:''
const timePart=(value?:number)=>value?`${pad(new Date(value).getHours())}:${pad(new Date(value).getMinutes())}`:''
const dateLabel=(value:string)=>value?`${Number(value.slice(5,7))}月${Number(value.slice(8,10))}日`:'选择日期'
const dayKey=(value:Date)=>`${value.getFullYear()}-${pad(value.getMonth()+1)}-${pad(value.getDate())}`
const dateOptions=(selected:string)=>{const center=selected?new Date(`${selected}T12:00:00`):new Date();return Array.from({length:397},(_,index)=>{const day=new Date(center.getFullYear(),center.getMonth(),center.getDate()+index-31);return {key:dayKey(day),label:`${day.getMonth()+1}月${day.getDate()}日`}})}
const timeOptions=(selected:string)=>{const options=Array.from({length:96},(_,index)=>`${pad(Math.floor(index/4))}:${pad((index%4)*15)}`);if(selected&&!options.includes(selected))options.push(selected);return options.sort()}
const cardSpring={type:'spring' as const,stiffness:200,damping:28,mass:.8}
const exitTransition={default:cardSpring,opacity:{delay:.27,duration:.1,ease:'easeIn' as const}}
const frontPose={x:0,y:0,scale:1,rotate:0,opacity:1}
const sidePose={x:94,y:-4,scale:.94,rotate:-2,opacity:1}
const exitPose={x:115,y:-40,scale:.92,rotate:6,opacity:0}
const noop=()=>{}
const isChat=(item:CourseReviewItem)=>item.origin==='chat'
const sourceLabel=(item:CourseReviewItem)=>!isChat(item)?'课程名称':item.chatKind==='group'?'群聊名称':'聊天名称'

const NextCardPreview=memo(function NextCardPreview({item,remaining,onSelect,active,onMotionComplete}:{item:CourseReviewItem;remaining:number;onSelect:()=>void;active:boolean;onMotionComplete:()=>void}){
 return <motion.div className="course-review-back-card" role="button" tabIndex={0} aria-label={`查看下一项：${item.course} · ${item.title}`} initial={false} animate={active?frontPose:sidePose} transition={cardSpring} onAnimationComplete={onMotionComplete} onClick={onSelect} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();onSelect()}}}>
 <section className="course-review-panel course-review-preview" aria-hidden="true">
  <header className="course-review-heading"><div><h1>{isChat(item)?'核对聊天任务':'核对畅课作业'}</h1><p>还剩 {remaining} 项 · 确认后加入</p></div></header>
  <div className="course-review-body">
   <label className="course-review-field course-review-title"><span>{isChat(item)?'待办名称':item.kind==='homework'?'作业名称':'事项名称'}</span><input value={item.title} readOnly tabIndex={-1}/></label>
   <label className="course-review-field course-review-course"><span>{sourceLabel(item)}</span><input value={item.course} readOnly tabIndex={-1}/></label>
   {item.subitems&&<div className="course-review-subitems"><span>{item.kind==='video'?`包含 ${item.subitems.length} 个视频`:`包含 ${item.subitems.length} 个讨论`}</span><ul>{item.subitems.map((name,index)=><li key={`${index}-${name}`}>{name}</li>)}</ul></div>}
   <section className="course-review-state"><h2>{isChat(item)?'完成情况':item.kind==='homework'?'提交状态':'完成情况'}</h2><div>{(['未提交','已提交'] as const).map(option=><button key={option} type="button" tabIndex={-1} className={item.reviewStatus===option?'is-selected':''}>{isChat(item)||item.kind!=='homework'?option==='未提交'?'未完成':'已完成':option}</button>)}</div></section>
   <section className="course-review-date-row"><div className="course-review-date-copy"><h2>{isChat(item)||item.kind==='homework'?'截止时间':'计划完成时间'}</h2><p>核对任务日期与时间</p></div><div className="course-review-date-actions"><div className="course-review-picker-trigger">{dateLabel(item.dueDate||datePart(item.dueAt))}</div><div className="course-review-picker-trigger">{item.dueTime||timePart(item.dueAt)||'选择时间'}</div></div></section>
   <label className="course-review-field course-review-duration"><span>预计用时</span><input value={`${item.duration}分钟`} readOnly tabIndex={-1}/></label>
  </div>
  <footer className="course-review-actions"><button type="button" tabIndex={-1}>暂不加入</button><button type="button" tabIndex={-1}>确认</button></footer>
 </section>
 </motion.div>
})

export default function CourseReviewCard({item,nextItem,remaining,partial,onConfirm,onAccepted,onSkip,onClose,onSelectNext,onDraftChange}:{item:CourseReviewItem;nextItem?:CourseReviewItem;remaining:number;partial:boolean;onConfirm:(task?:Task)=>Promise<void>;onAccepted:()=>void;onSkip:()=>void;onClose:()=>void;onSelectNext:()=>void;onDraftChange:(draft:Partial<CourseReviewItem>)=>void}){
 const [title,setTitle]=useState(item.title)
 const [course,setCourse]=useState(item.course)
 const [status,setStatus]=useState<'未提交'|'已提交'|null>(item.reviewStatus==='待核对'?null:item.reviewStatus)
 const [date,setDate]=useState(item.dueDate||datePart(item.dueAt))
 const [time,setTime]=useState(item.dueTime||timePart(item.dueAt))
 useEffect(()=>{
  setDate(item.dueDate||datePart(item.dueAt))
  setTime(item.dueTime||timePart(item.dueAt))
 },[item.id,item.dueDate,item.dueTime,item.dueAt])
 const [duration,setDuration]=useState(String(item.duration))
 const [error,setError]=useState('')
 const taskId=useRef(crypto.randomUUID()),savingRef=useRef(false)
 const [saving,setSaving]=useState(false)
 const [statusPrompt,setStatusPrompt]=useState(false)
 const [pickerOpen,setPickerOpen]=useState(false)
 useNativePopoverDismiss(pickerOpen,()=>setPickerOpen(false))
 const dateAnchor=useRef(item.dueDate||datePart(item.dueAt)||dayKey(new Date()))
 const dateList=useRef<HTMLDivElement>(null)
 const timeList=useRef<HTMLDivElement>(null)
 const [leaving,setLeaving]=useState(false)
 const [selectingNext,setSelectingNext]=useState(false)
 const exitTimer=useRef<ReturnType<typeof setTimeout>|null>(null)
 const pendingAction=useRef<(()=>void)|null>(null)
 const hoverShell=useRef<HTMLDivElement>(null)
 const hoverTween=useRef<gsap.core.Tween|null>(null)
 useEffect(()=>{
  if(!pickerOpen)return
  const outside=(event:PointerEvent)=>{if(!(event.target as Element).closest('.course-review-deadline-editor,.course-review-picker-trigger'))setPickerOpen(false)}
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setPickerOpen(false)}
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape)
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}
 },[pickerOpen])
 useEffect(()=>{
  if(!pickerOpen)return
  requestAnimationFrame(()=>{const dates=dateOptions(dateAnchor.current);dateList.current?.scrollTo({top:Math.max(0,date?dates.findIndex(option=>option.key===date):31)*70});timeList.current?.scrollTo({top:Math.max(0,timeOptions(time).indexOf(time))*70})})
 },[pickerOpen])
 useEffect(()=>()=>{if(exitTimer.current)clearTimeout(exitTimer.current)},[])
 useEffect(()=>()=>{hoverTween.current?.kill();if(hoverShell.current)gsap.killTweensOf(hoverShell.current)},[])
 useEffect(()=>{
  if(!leaving&&!selectingNext||!hoverShell.current)return
  hoverTween.current?.kill()
  hoverTween.current=gsap.to(hoverShell.current,{y:0,scale:1,duration:.18,ease:'power2.out',overwrite:'auto'})
 },[leaving,selectingNext])
 const hoverCard=(active:boolean)=>{
  const shell=hoverShell.current
  if(!shell||leaving||selectingNext||window.matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('reduce-app-motion'))return
  hoverTween.current?.kill()
  hoverTween.current=gsap.to(shell,{y:active?-8:0,scale:active?1.008:1,duration:active?.28:.32,ease:'power3.out',overwrite:'auto'})
 }
 const finishAnimation=useCallback(()=>{
  const action=pendingAction.current
  if(!action)return
  pendingAction.current=null
  if(exitTimer.current){clearTimeout(exitTimer.current);exitTimer.current=null}
  action()
 },[])
 const advance=(action:()=>void)=>{
  if(leaving||selectingNext)return
  setPickerOpen(false)
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('reduce-app-motion')){action();return}
  pendingAction.current=action
  setLeaving(true)
  exitTimer.current=setTimeout(finishAnimation,950)
 }
 const selectNext=useCallback(()=>{
  if(leaving||selectingNext||savingRef.current||!nextItem)return
  setPickerOpen(false)
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('reduce-app-motion')){onSelectNext();return}
  pendingAction.current=onSelectNext
  setSelectingNext(true)
  exitTimer.current=setTimeout(finishAnimation,950)
 },[leaving,selectingNext,nextItem,onSelectNext,finishAnimation])
 const rememberDueAt=(nextDate:string,nextTime:string)=>{
  onDraftChange({dueDate:nextDate||undefined,dueTime:nextTime||undefined,dueAt:nextDate&&nextTime?new Date(`${nextDate}T${nextTime}:00`).getTime():undefined})
  if(!nextDate||!nextTime)return
  const value=new Date(`${nextDate}T${nextTime}:00`).getTime()
  if(!Number.isFinite(value))setError('截止时间无效，请重新选择。')
 }
 const persist=async(task?:Task)=>{if(savingRef.current)return;savingRef.current=true;setSaving(true);setError('');try{await onConfirm(task);taskId.current=crypto.randomUUID();advance(onAccepted)}catch(error){setError(error instanceof Error?error.message:'未保存，核对内容已保留。')}finally{savingRef.current=false;setSaving(false)}}
 const confirm=()=>{
  if(leaving||selectingNext||savingRef.current)return
  if(status===null){setStatusPrompt(true);return}
  if(status==='已提交'){void persist();return}
  const cleanTitle=title.trim(),cleanCourse=course.trim()
  if(!cleanCourse){setError(`请填写${sourceLabel(item)}。`);return}
  if(!cleanTitle){setError('请填写事项名称。');return}
  if(!isChat(item)&&(!date||!time)){setError(item.kind==='homework'?'请核对截止日期和时间后再加入。':'请设置计划完成日期和时间后再加入。');return}
  if(isChat(item)&&date&&!time){setError('已识别日期，请选择具体时间后确认。');return}
  const dueAt=date?new Date(`${date}T${time}:00`).getTime():undefined
  if(dueAt!==undefined&&!Number.isFinite(dueAt)){setError('截止时间无效，请重新选择。');return}
  const minutes=Number(duration)
  if(!Number.isFinite(minutes)||minutes<1||minutes>1440){setError('预计用时请填写 1–1440 分钟。');return}
  const task:Task={id:taskId.current,title:`${cleanCourse} · ${cleanTitle}`,category:isChat(item)?'工作':'学习',priority:'normal',isCompleted:false,time:dueAt?new Date(dueAt).toLocaleString('zh-CN'):'时间待安排',dueAt,duration:Math.round(minutes),source:isChat(item)?item.id:`changke:${item.id}`,rhythm:'yellow'}
  void persist(task)
 }
 const availableDates=dateOptions(dateAnchor.current)
 const availableTimes=timeOptions(time)
 return <div className={`course-review-deck${leaving?' is-turning':''}${selectingNext?' is-selecting-next':''}`}>
  <div ref={hoverShell} className="course-review-hover-shell" onPointerEnter={()=>hoverCard(true)} onPointerLeave={()=>hoverCard(false)} onFocus={()=>hoverCard(true)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))hoverCard(false)}}>
  {nextItem&&<NextCardPreview item={nextItem} remaining={remaining-1} onSelect={selectNext} active={leaving||selectingNext} onMotionComplete={selectingNext?finishAnimation:noop}/>}
  <motion.section className="course-review-panel course-review-front-card" aria-label={isChat(item)?'聊天任务核对':'畅课作业核对'} initial={false} animate={selectingNext?sidePose:leaving?exitPose:frontPose} transition={leaving?exitTransition:cardSpring} onAnimationComplete={()=>{if(leaving)finishAnimation()}}>
  <header className="course-review-heading"><div><h1>{isChat(item)?'核对聊天任务':'核对畅课作业'}</h1><p>{isChat(item)&&item.platform?`${item.platform} · `:''}还剩 {remaining} 项 · 确认后加入</p>{partial&&<p className="course-review-partial">部分课程信息未能读取，请核对名称</p>}</div><button className="course-review-close" type="button" onClick={onClose} aria-label="暂时关闭核对卡片"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5 19 19M19 5 5 19"/></svg></button></header>
  <div className="course-review-body">
   <label className="course-review-field course-review-title"><span>{isChat(item)?'待办名称':item.kind==='homework'?'作业名称':'事项名称'}</span><input value={title} onChange={event=>{setTitle(event.target.value);onDraftChange({title:event.target.value});setError('')}} maxLength={160}/></label>
   <label className="course-review-field course-review-course"><span>{sourceLabel(item)}</span><input value={course} onChange={event=>{setCourse(event.target.value);onDraftChange({course:event.target.value});setError('')}} placeholder={isChat(item)?`填写${sourceLabel(item)}`:'待填写'} maxLength={100}/></label>
   {item.subitems&&<div className="course-review-subitems"><span>{item.kind==='video'?`包含 ${item.subitems.length} 个视频`:`包含 ${item.subitems.length} 个讨论`}</span><ul>{item.subitems.map((name,index)=><li key={`${index}-${name}`}>{name}</li>)}</ul></div>}
   <section className="course-review-state" aria-label={isChat(item)?'完成情况':item.kind==='homework'?'提交状态':'完成情况'}><h2>{isChat(item)?'完成情况':item.kind==='homework'?'提交状态':'完成情况'}</h2>{statusPrompt&&<span className="course-review-state-hint" role="alert">请选择</span>}<div>{(['未提交','已提交'] as const).map(option=><button key={option} type="button" className={status===option?'is-selected':''} aria-pressed={status===option} onClick={()=>{setStatus(option);onDraftChange({reviewStatus:option});setStatusPrompt(false);setError('')}}>{isChat(item)||item.kind!=='homework'?option==='未提交'?'未完成':'已完成':option}</button>)}</div></section>
   <section className="course-review-date-row"><div className="course-review-date-copy"><h2>{isChat(item)||item.kind==='homework'?'截止时间':'计划完成时间'}</h2><p>核对任务日期与时间</p></div><div className="course-review-date-actions"><button type="button" className="course-review-picker-trigger" aria-label="选择日期" aria-expanded={pickerOpen} onClick={()=>setPickerOpen(open=>!open)}>{dateLabel(date)}</button><button type="button" className="course-review-picker-trigger" aria-label="选择时间" aria-expanded={pickerOpen} onClick={()=>setPickerOpen(open=>!open)}>{time||'选择时间'}</button></div></section>
   <label className="course-review-field course-review-duration"><span>预计用时</span><div><input type="text" inputMode="numeric" pattern="[0-9]*" aria-label="预计用时（分钟）" value={duration} onChange={event=>{const value=event.target.value.replace(/\D/g,'').slice(0,4);setDuration(value);onDraftChange({duration:Number(value)});setError('')}}/><span>分钟</span></div></label>
   {error&&<p className="course-review-error" role="alert">{error}</p>}
  </div>
  <footer className="course-review-actions"><button type="button" disabled={leaving||selectingNext||saving} onClick={()=>advance(onSkip)}>暂不加入</button><button type="button" disabled={leaving||selectingNext||saving} onClick={confirm}>{saving?'正在保存…':'确认'}</button></footer>
  </motion.section>
  </div>
  {pickerOpen&&<section className="deadline-editor course-review-deadline-editor" aria-label="选择截止时间">
   <div className="deadline-editor-date"><span>选择日期</span><div className="course-review-date-viewport"><div className="deadline-days" ref={dateList}>{availableDates.map(option=><button key={option.key} type="button" className={date===option.key?'is-selected':''} onClick={()=>{setDate(option.key);rememberDueAt(option.key,time);setError('')}}>{option.label}</button>)}</div></div></div>
   <div className="deadline-editor-time"><span>选择时间</span><div className="deadline-time-viewport"><div className="deadline-time-picker" ref={timeList}>{availableTimes.map(option=><button key={option} type="button" className={time===option?'is-selected':''} onClick={()=>{setTime(option);rememberDueAt(date,option);setPickerOpen(false);setError('')}}>{option}</button>)}</div></div></div>
  </section>}
 </div>
}
