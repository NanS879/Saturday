import DeadlineField from './DeadlineField'
import {ProjectSelect} from './ProjectsPanel'
import {useEffect,useRef,useState} from 'react'
import Dropdown from './Dropdown'
import type {Task} from './taskLogic'
import './todo-detail.css'
import {useNativePopoverDismiss,visibleElements} from './panelLifecycle'

const clock=(value:number)=>{const date=new Date(value);return `${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`}
const displayDate=(value:number)=>new Date(value).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
const dayLabel=(value:number)=>`${new Date(value).getMonth()+1}月${new Date(value).getDate()}日`
const rhythmOptions=[{label:'缓和',color:'green'},{label:'平稳',color:'yellow'},{label:'快速',color:'red'}] as const

function reviewTask(task:Task):Task{return {...task}}

export default function TodoDetailCard({task,onClose,onSave,onStart:_onStart}:{task:Task;onClose:()=>void;onSave:(task:Task,originalTitle:string)=>Promise<void>;onStart:(task:Task,originalTitle:string)=>Promise<void>}){
  const [draft,setDraft]=useState(()=>reviewTask(task))
  const [error,setError]=useState(''),[deadlineEditing,setDeadlineEditing]=useState(false)
  const [saving,setSaving]=useState(false),savingRef=useRef(false)
  const [deadlineOpen,setDeadlineOpen]=useState(false)
  useNativePopoverDismiss(deadlineOpen,()=>setDeadlineOpen(false))
  const [durationEditing,setDurationEditing]=useState(false)
  const timePickerRef=useRef<HTMLDivElement>(null)
  useEffect(()=>{setDraft(reviewTask(task));setError('');setDeadlineOpen(false)},[task.id])
  useEffect(()=>{const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&visibleElements('.todo-detail-card').length){event.stopPropagation();if(deadlineOpen)setDeadlineOpen(false);else onClose()}};window.addEventListener('keydown',escape);return()=>window.removeEventListener('keydown',escape)},[deadlineOpen,onClose])
  useEffect(()=>{
    if(!deadlineOpen)return
    const outside=(event:PointerEvent)=>{if(!(event.target as Element).closest('.todo-detail-card .deadline-editor,.todo-detail-card .deadline-day,.todo-detail-card .deadline-time'))setDeadlineOpen(false)}
    document.addEventListener('pointerdown',outside)
    return()=>document.removeEventListener('pointerdown',outside)
  },[deadlineOpen])

  const change=(patch:Partial<Task>)=>{setDraft(old=>({...old,...patch}));setError('')}
  const changeDue=(dueAt:number)=>{setDraft(old=>({...old,dueAt,plannedAt:old.plannedAt&&old.dueAt?old.plannedAt+dueAt-old.dueAt:old.plannedAt}));setError('')}
  const selectedDay=draft.dueAt?dayLabel(draft.dueAt):'选择日期'
  const selectedTime=draft.dueAt?clock(draft.dueAt):'选择时间'
  const deadlineDates=Array.from({length:3},(_,offset)=>{const date=new Date();date.setHours(0,0,0,0);date.setDate(date.getDate()+offset);return date.getTime()})
  if(draft.dueAt&&!deadlineDates.some(date=>dayLabel(date)===selectedDay)){const date=new Date(draft.dueAt);date.setHours(0,0,0,0);deadlineDates.push(date.getTime())}
  const deadlineTimes=Array.from({length:96},(_,index)=>`${String(Math.floor(index/4)).padStart(2,'0')}:${String(index%4*15).padStart(2,'0')}`)
  if(draft.dueAt&&!deadlineTimes.includes(selectedTime))deadlineTimes.push(selectedTime)
  const duration=Number(draft.duration)||30
  const formattedDuration=duration>=60?`${Number((duration/60).toFixed(1))}小时`:`${duration}分钟`
  useEffect(()=>{if(deadlineOpen)timePickerRef.current?.scrollTo({top:Math.max(0,deadlineTimes.indexOf(selectedTime))*70})},[deadlineOpen])

  const save=async()=>{
    if(savingRef.current)return
    if(deadlineEditing){setError('请先确定截止时间，或取消这次选择。');return}
    const title=draft.title.trim()
    if(!title){setError('先填写待办名称。');return}

    const minutes=Math.max(1,Math.min(1440,Math.round(duration)))
    const end=draft.plannedEndAt??(draft.plannedAt?draft.plannedAt+minutes*60000:undefined)
    const schedule=draft.plannedAt&&end?`${displayDate(draft.plannedAt)} - ${displayDate(end)}`:undefined
    savingRef.current=true;setSaving(true);setError('')
    try{await onSave({...draft,title,duration:minutes,time:schedule??(draft.dueAt?displayDate(draft.dueAt):'时间待安排'),plannedTime:schedule??(draft.plannedAt?displayDate(draft.plannedAt):undefined)},task.title)}catch(error){setError(error instanceof Error?error.message:'任务未保存，输入已保留。')}finally{savingRef.current=false;setSaving(false)}
  }

  return <section className="add-todo-panel todo-detail-card" data-panel-protected="true" aria-label="核对待办详情">
    <h1>待办详情</h1>
    <p className="add-todo-intro">核对识别结果，有误再修改</p><div className="task-project-select"><ProjectSelect value={draft.projectId} onChange={projectId=>change({projectId})}/></div>
    <button className="todo-detail-close" type="button" onClick={onClose} aria-label="关闭待办详情">×</button>
    <section className="add-todo-card task-name-card">
      <input aria-label="待办事项" placeholder="添加一件要做的事..." value={draft.title} maxLength={160} onChange={event=>change({title:event.target.value})}/>
      <div className="task-category-dropdown"><Dropdown label="待办类别" value={draft.category} options={['工作','日常','其他']} onChange={category=>change({category})}/></div>
    </section>
    <section className="add-todo-card focus-rhythm-card">
      <h2>专注节奏</h2><p>{rhythmOptions.find(option=>option.color===(draft.rhythm??'yellow'))?.label}</p>
      <span className="add-todo-dots" aria-label="专注节奏">{rhythmOptions.map(option=><button className={['add-focus-dot',`add-focus-dot-${option.color}`,draft.rhythm===option.color?'is-selected':''].filter(Boolean).join(' ')} type="button" aria-label={option.label} aria-pressed={draft.rhythm===option.color} key={option.color} onClick={()=>change({rhythm:option.color})}/>)}</span>
    </section>
    <section className="add-todo-card deadline-card">
      <h2>截止时间</h2>
      <DeadlineField onEditingChange={setDeadlineEditing} value={draft.dueAt} onChange={dueAt=>change({dueAt})}/>
    </section>
    <section className="add-todo-card duration-card">
      <h2>预计用时（分钟）</h2><p>预估任务所需时间</p>
      <input className="duration-value" aria-label="预计用时" inputMode="numeric" pattern="[0-9]*" value={String(draft.duration??'')} onFocus={()=>setDurationEditing(true)} onBlur={()=>setDurationEditing(false)} onChange={event=>change({duration:Number(event.target.value.replace(/\D/g,'').slice(0,4))})}/>
    </section>
    {error&&<p className="todo-detail-error" role="alert">{error}</p>}
    <button className="add-todo-confirm" type="button" disabled={saving} onClick={save}>{saving?'正在保存…':'确认'}</button>
  </section>
}
