import ChatDiagnostic,{type ChatRegions} from './ChatDiagnostic'
import ExecutionPanel from './ExecutionPanel'
import PlanningPanel from './PlanningPanel'
import {taskDate,isFutureTask,calendarRows} from './calendarLogic'
import DeadlineField from './DeadlineField'
import CandidatePanel from './CandidatePanel'
import {stage} from './candidateService'
import ProjectsPanel,{ProjectSelect} from './ProjectsPanel'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import Companion from './CompactCompanion'
import {courseHomeworkForReview,currentAcademicTermLabel,type CourseReviewItem} from './courseImport'
import CourseReviewCard from './CourseReviewCard'
import {parseChatDeadline} from './chatDeadline'
import Dropdown from './Dropdown'
import SourceSettings from './SourceSettings'
import AISettings from './AISettings'
import TodoDetailCard from './TodoDetailCard'
import { useFloatingDrag } from './useFloatingDrag'
import { usePanelTransition } from './usePanelTransition'
import { extractTasks, type Task } from './taskLogic'
import { installScreenBridge } from './screenBridge'
import {installPopoverBounds} from './popoverBounds'
import {installDesktopLayout} from './desktopLayout'
import {useTasks,taskService} from './taskService'
import {installOutsideClicks, useNativePopoverDismiss, visibleElements} from './panelLifecycle'
import {readPreferences,savePreference,usePreferences} from './preferences'

const assetPathPrefix = './assets'

type NativeTask = Task
type CalendarTarget = {at:number;token:number}|null

function nativePost(action: string, payload: Record<string, unknown> = {}) {
  const bridge = (window as Window & { webkit?: { messageHandlers?: { saturday?: { postMessage: (body: unknown) => void } } } }).webkit?.messageHandlers?.saturday
  bridge?.postMessage({ action, ...payload })
}

const calendarDays = [
  { day: '1', row: 0, column: 1 },
  { day: '2', row: 0, column: 2 },
  { day: '3', row: 0, column: 3 },
  { day: '4', row: 0, column: 4 },
  { day: '5', row: 0, column: 5 },
  { day: '6', row: 0, column: 6 },
  { day: '7', row: 1, column: 0 },
  { day: '8', row: 1, column: 1 },
  { day: '9', row: 1, column: 2 },
  { day: '10', row: 1, column: 3 },
  { day: '11', row: 1, column: 4 },
  { day: '12', row: 1, column: 5 },
  { day: '13', row: 1, column: 6 },
  { day: '14', row: 2, column: 0 },
  { day: '15', row: 2, column: 1 },
  { day: '16', row: 2, column: 2 },
  { day: '17', row: 2, column: 3, event: '结课pre', red: true },
  { day: '18', row: 2, column: 4 },
  { day: '19', row: 2, column: 5 },
  { day: '20', row: 2, column: 6 },
  { day: '21', row: 3, column: 0 },
  { day: '22', row: 3, column: 1 },
  { day: '23', row: 3, column: 2 },
  { day: '24', row: 3, column: 3 },
  { day: '25', row: 3, column: 4, selected: true },
  { day: '26', row: 3, column: 5, event: '参加生日…', red: true },
  { day: '27', row: 3, column: 6 },
  { day: '28', row: 4, column: 0 },
  { day: '29', row: 4, column: 1 },
  { day: '30', row: 4, column: 2 },
  { day: '1', row: 4, column: 3, nextMonth: true },
  { day: '2', row: 4, column: 4, nextMonth: true },
  { day: '3', row: 4, column: 5, nextMonth: true },
  { day: '4', row: 4, column: 6, nextMonth: true },
]

function CalendarPanel({tasks,target,onDeleteTask}:{tasks:NativeTask[];target:CalendarTarget;onDeleteTask:(id:string)=>void}) {
  const [visibleMonthOffset, setVisibleMonthOffset] = useState(()=>{const now=new Date();return (now.getFullYear()-2026)*12+now.getMonth()-5})
  const [selectedDay, setSelectedDay] = useState(()=>new Date().getDate())
  const [composerDate, setComposerDate] = useState<number | null>(null)
  const [composerView, setComposerView] = useState<'existing' | 'new'>('new')
  const [isComposerClosing, setIsComposerClosing] = useState(false)
  const [composerDragStart, setComposerDragStart] = useState<number | null>(
    null,
  )
  const [eventTitle, setEventTitle] = useState('')
  const [eventCategory, setEventCategory] = useState('工作')
  const [eventTime, setEventTime] = useState('10:00')
  const [eventEndTime, setEventEndTime] = useState('11:00')
  const [activeTimeField, setActiveTimeField] = useState<'start' | 'end'>('start')
  const [isTimePickerOpen, setIsTimePickerOpen] = useState(false)
  useNativePopoverDismiss(isTimePickerOpen,()=>setIsTimePickerOpen(false))
  useEffect(()=>{
    if(!isTimePickerOpen)return
    const outside=(event:PointerEvent)=>{if(!(event.target as Element).closest('.event-time-control,.event-time-picker'))setIsTimePickerOpen(false)}
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setIsTimePickerOpen(false)}
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape)
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}
  },[isTimePickerOpen])
  const calendarState=useTasks()
  const eventSaving=useRef(false),eventId=useRef(crypto.randomUUID())
  const [eventBusy,setEventBusy]=useState(false)
  const [deletedStaticDates,setDeletedStaticDates]=useState<string[]>([])
  useEffect(()=>{
    if(!target)return
    const date=new Date(target.at)
    setVisibleMonthOffset((date.getFullYear()-2026)*12+date.getMonth()-5)
    setSelectedDay(date.getDate())
    setComposerDate(date.getDate())
    setComposerView('existing')
    setIsComposerClosing(false)
    setIsTimePickerOpen(false)
  },[target?.token])
  const [eventError,setEventError]=useState('')
  const allEvents=calendarRows(tasks,calendarState.events)
  const taskEvents=allEvents.filter(e=>e.kind!=='event')
  const visibleDate = new Date(2026, 5 + visibleMonthOffset, 1)
  const visibleYear = visibleDate.getFullYear()
  const visibleMonth = visibleDate.getMonth()
  const visibleMonthName = `${visibleMonth + 1}月`
  const daysInMonth = new Date(visibleYear, visibleMonth + 1, 0).getDate()
  const firstWeekday = new Date(visibleYear, visibleMonth, 1).getDay()
  const previousMonthDays = new Date(visibleYear, visibleMonth, 0).getDate()
  const totalCells = firstWeekday + daysInMonth > 35 ? 42 : 35
  const displayDays = Array.from({ length: totalCells }, (_, index) => {
    const rawDay = index - firstWeekday + 1
    const isPreviousMonth = rawDay < 1
    const isNextMonth = rawDay > daysInMonth
    const day = isPreviousMonth
      ? previousMonthDays + rawDay
      : isNextMonth
        ? rawDay - daysInMonth
        : rawDay
    return {
      day,
      row: Math.floor(index / 7),
      column: index % 7,
      isOutsideMonth: isPreviousMonth || isNextMonth,
    }
  })
  const staticEvents: Record<string,string> = {}
  const selectedDateKey =
    composerDate === null ? '' : `${visibleYear}-${visibleMonth}-${composerDate}`

  const closeComposer = () => {
    if (isComposerClosing||eventSaving.current) return
    eventId.current=crypto.randomUUID()
    setEventError('')
    setIsComposerClosing(true)
    window.setTimeout(() => {
      setComposerDate(null)
      setEventTitle('')
      setIsTimePickerOpen(false)
      setIsComposerClosing(false)
    }, 360)
  }
  const composerWeekday =
    composerDate === null
      ? ''
      : new Intl.DateTimeFormat('zh-CN', { weekday: 'long' }).format(
          new Date(visibleYear, visibleMonth, composerDate),
        )
  const selectedStaticEvent = staticEvents[selectedDateKey]
  const selectedCreatedEvents = allEvents.filter(
    (item) =>
      item.date === composerDate &&
      item.year === visibleYear &&
      item.month === visibleMonth,
  )
  const selectedEvents = [
    ...(selectedStaticEvent &&
    composerDate !== null &&
    !deletedStaticDates.includes(selectedDateKey)
      ? [
          {
            id: `static-${selectedDateKey}`,
            title: selectedStaticEvent,
            detail: '',
            isPast:
              new Date(visibleYear, visibleMonth, composerDate, 23, 59, 59).getTime() <
              Date.now(),
            onDelete: () =>
              setDeletedStaticDates((current) => [...current, selectedDateKey]),
          },
        ]
      : []),
    ...selectedCreatedEvents.map((item) => ({
      id: item.id,
      title: item.title,
      detail: `${item.category} · ${item.startTime}–${item.endTime}`,
      isPast:
        new Date(
          item.year,
          item.month,
          item.date,
          Number(item.endTime.split(':')[0]),
          Number(item.endTime.split(':')[1]),
        ).getTime() < Date.now(),
      onDelete: () => taskEvents.some(task=>task.id===item.id)
        ? onDeleteTask(String(item.id))
        : taskService.eventDelete(String(item.id)),
    })),
  ]
  const selectedTime = activeTimeField === 'end' ? eventEndTime : eventTime
  const [selectedHour = '00', selectedMinute = '00'] = selectedTime.split(':')
  const updateSelectedTime = (value: string) => {
    if (activeTimeField === 'end') setEventEndTime(value)
    else setEventTime(value)
  }

  return (
    <section className="calendar-panel" data-panel-protected={composerDate!==null&&composerView==='new'?'true':undefined} aria-label="日历面板">
      <div className="calendar-content">
        <div className="calendar-month-switcher">
          <button
            type="button"
            aria-label="上个月"
            disabled={visibleMonthOffset === 0}
            onClick={() => {
              setVisibleMonthOffset((current) => Math.max(0, current - 1))
              setSelectedDay(1)
              closeComposer()
            }}
          >‹</button>
          <h1 className="calendar-title">{visibleMonthName}</h1>
          <button
            type="button"
            aria-label="下个月"
            onClick={() => {
              setVisibleMonthOffset((current) => current + 1)
              setSelectedDay(1)
              closeComposer()
            }}
          >›</button>
        </div>

        <div className="weekday-row" aria-label="星期">
          {['周日', '周一', '周二', '周三', '周四', '周五', '周六'].map(
            (day) => (
              <button className="weekday-chip" type="button" key={day}>
                {day}
              </button>
            ),
          )}
        </div>

        <div className="calendar-grid">
          {displayDays.map((item) => {
            const dateKey = `${visibleYear}-${visibleMonth}-${item.day}`
            const createdEvent = !item.isOutsideMonth
              ? allEvents.find(
                  (event) =>
                    event.date === item.day &&
                    event.year === visibleYear &&
                    event.month === visibleMonth,
                )
              : undefined
            const staticEvent =
              !item.isOutsideMonth && !deletedStaticDates.includes(dateKey)
                ? staticEvents[dateKey]
                : undefined
            const eventLabel = staticEvent ?? createdEvent?.title
            const hasScheduledItem=Boolean(eventLabel)
            const today=new Date()
            const isCurrentDate =
              visibleYear===today.getFullYear()&&visibleMonth===today.getMonth()&&item.day===today.getDate()&&!item.isOutsideMonth
            const isGraySelected =
              selectedDay === item.day && !item.isOutsideMonth && !isCurrentDate

            return (
              <button
                className={[
                  'calendar-day',
                  `calendar-row-${item.row}`,
                  `calendar-column-${item.column}`,
                  isCurrentDate ? 'is-selected' : '',
                  isGraySelected ? 'is-date-selected' : '',
                  hasScheduledItem ? 'has-schedule' : '',
                  item.isOutsideMonth ? 'is-next-month' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                type="button"
                key={`${visibleYear}-${visibleMonth}-${item.row}-${item.column}`}
                aria-label={`${item.day}日${hasScheduledItem?'，有事项':''}`}
                onClick={() => {
                  if (!item.isOutsideMonth) setSelectedDay(item.day)
                }}
                onDoubleClick={(event) => {
                  if (item.isOutsideMonth) return
                  event.preventDefault()
                  event.stopPropagation()
                  setSelectedDay(item.day)
                  setIsComposerClosing(false)
                  setComposerDate(item.day)
                  setComposerView(eventLabel ? 'existing' : 'new')
                  setEventTitle('')
                  setIsTimePickerOpen(false)
                }}
              >
                <span>{item.day}</span>
                {eventLabel && (
                    <i className="calendar-event-marker" aria-hidden="true" />
              )}
              </button>
            )
          })}
        </div>

      </div>

      {composerDate !== null && (
        <section
          className={`event-composer ${
            composerView === 'existing' ? 'is-existing-view' : ''
          } ${isComposerClosing ? 'is-closing' : ''}`}
          aria-label={composerView === 'existing' ? '已有日程' : '新建日程'}
        >
          <button
            className="event-composer-handle"
            type="button"
            aria-label="向下滑动关闭新建日程"
            onClick={closeComposer}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              setComposerDragStart(event.clientY)
            }}
            onPointerUp={(event) => {
              if (
                composerDragStart !== null &&
                event.clientY - composerDragStart > 48
              ) {
                closeComposer()
              }
              setComposerDragStart(null)
            }}
            onPointerCancel={() => setComposerDragStart(null)}
          />
          {composerView === 'existing' ? (
            <>
              <header className="event-composer-header">
                <div>
                  <p className="event-composer-date">
                    {visibleMonth + 1}月{composerDate}日 · {composerWeekday}
                  </p>
                </div>
              </header>

              {eventError&&<p role="alert">{eventError}</p>}
              <div className="existing-event-list">
                {selectedEvents.map((item) => (
                  <article
                    className={`existing-event-card ${item.isPast ? 'is-past' : ''}`}
                    key={`${item.id}-${item.title}-${item.detail}`}
                  >
                    <span className="existing-event-dot" aria-hidden="true" />
                    <div className="existing-event-copy">
                      <h3>{item.title}</h3>
                      {item.detail && <p>{item.detail}</p>}
                    </div>
                    <button
                      className="existing-event-delete"
                      type="button"
                      aria-label={`删除日程：${item.title}`}
                      onClick={async () => {
                        try{await item.onDelete();if(selectedEvents.length===1)closeComposer()}
                        catch(e){setEventError(e instanceof Error?e.message:'删除未保存，请重试。')}
                      }}
                    >
                      ×
                    </button>
                  </article>
                ))}
              </div>

              <button
                className="event-add-entry"
                type="button"
                onClick={() => setComposerView('new')}
              >
                新增日程
              </button>
            </>
          ) : (
            <>
              <header className="event-composer-header">
                <div>
                  <h2>新建日程</h2>
                  <p>
                    {visibleMonth + 1}月{composerDate}日 · {composerWeekday}
                  </p>
                </div>
              </header>

              <div className="event-title-field">
                <input
                  className="event-title-input"
                  aria-label="日程标题"
                  placeholder="输入待办或日程标题"
                  value={eventTitle}
                  onChange={(event) => setEventTitle(event.target.value)}
                />
                <div className="calendar-category-dropdown"><Dropdown label="日程类别" value={eventCategory} options={['工作','日常','学习']} onChange={setEventCategory}/></div>
              </div>

              <div className="event-composer-row">
                <span>起始时间</span>
                <div className="event-time-control">
                  <input
                    className="event-time-input"
                    aria-label="起始时间"
                    inputMode="numeric"
                    maxLength={5}
                    value={eventTime}
                    onFocus={() => {
                      setActiveTimeField('start')
                      setIsTimePickerOpen(true)
                    }}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, '').slice(0, 4)
                      const nextValue =
                        digits.length > 2
                          ? `${digits.slice(0, 2)}:${digits.slice(2)}`
                          : digits
                      setEventTime(nextValue)
                    }}
                    onBlur={() => {
                      const [hour = '0', minute = '0'] = eventTime.split(':')
                      setEventTime(
                        `${String(Math.min(23, Number(hour) || 0)).padStart(2, '0')}:${String(
                          Math.min(59, Number(minute) || 0),
                        ).padStart(2, '0')}`,
                      )
                    }}
                  />
                  <button
                    className="event-time-trigger"
                    type="button"
                    aria-label="展开起始时间选择"
                    aria-expanded={isTimePickerOpen && activeTimeField === 'start'}
                    onClick={() => {
                      setIsTimePickerOpen(current => activeTimeField === 'start' ? !current : true)
                      setActiveTimeField('start')
                    }}
                  >
                    <img src={`${assetPathPrefix}/00f05.svg`} alt="" />
                  </button>
                </div>
              </div>

              <div className="event-composer-row">
                <span>截止时间</span>
                <div className="event-time-control">
                  <input
                    className="event-time-input"
                    aria-label="截止时间"
                    inputMode="numeric"
                    maxLength={5}
                    value={eventEndTime}
                    onFocus={() => {
                      setActiveTimeField('end')
                      setIsTimePickerOpen(true)
                    }}
                    onChange={(event) => {
                      const digits = event.target.value.replace(/\D/g, '').slice(0, 4)
                      setEventEndTime(
                        digits.length > 2
                          ? `${digits.slice(0, 2)}:${digits.slice(2)}`
                          : digits,
                      )
                    }}
                    onBlur={() => {
                      const [hour = '0', minute = '0'] = eventEndTime.split(':')
                      setEventEndTime(
                        `${String(Math.min(23, Number(hour) || 0)).padStart(2, '0')}:${String(
                          Math.min(59, Number(minute) || 0),
                        ).padStart(2, '0')}`,
                      )
                    }}
                  />
                  <button
                    className="event-time-trigger"
                    type="button"
                    aria-label="展开截止时间选择"
                    aria-expanded={isTimePickerOpen && activeTimeField === 'end'}
                    onClick={() => {
                      setIsTimePickerOpen(current => activeTimeField === 'end' ? !current : true)
                      setActiveTimeField('end')
                    }}
                  >
                    <img src={`${assetPathPrefix}/00f05.svg`} alt="" />
                  </button>
                </div>
              </div>

              {isTimePickerOpen && (
                <section
                  className={`event-time-picker ${activeTimeField === 'end' ? 'is-end-time' : ''}`}
                  aria-label={activeTimeField === 'end' ? '选择截止时间' : '选择起始时间'}
                >
                  <div className="event-time-column" aria-label="小时">
                    {Array.from({ length: 24 }, (_, index) =>
                      String(index).padStart(2, '0'),
                    ).map((hour) => (
                      <button
                        className={selectedHour === hour ? 'is-selected' : ''}
                        type="button"
                        key={hour}
                        onClick={() => updateSelectedTime(`${hour}:${selectedMinute}`)}
                      >
                        {hour}
                      </button>
                    ))}
                  </div>
                  <span className="event-time-separator">:</span>
                  <div className="event-time-column" aria-label="分钟">
                    {Array.from({ length: 12 }, (_, index) =>
                      String(index * 5).padStart(2, '0'),
                    ).map((minute) => (
                      <button
                        className={selectedMinute === minute ? 'is-selected' : ''}
                        type="button"
                        key={minute}
                        onClick={() => updateSelectedTime(`${selectedHour}:${minute}`)}
                      >
                        {minute}
                      </button>
                    ))}
                  </div>
                  <button
                    className="event-time-confirm"
                    type="button"
                    onClick={() => setIsTimePickerOpen(false)}
                  >
                    确定
                  </button>
                </section>
              )}

              <div className="event-composer-footer">
                {eventError&&<span className="event-error" role="alert">{eventError}</span>}
                <button
                  className="event-create-button"
                  type="button"
                  disabled={!eventTitle.trim()||eventBusy||!calendarState.ready}
                  onClick={async () => {
                    if(composerDate===null||!eventTitle.trim()||eventSaving.current)return
                    if(eventEndTime<=eventTime){setEventError('结束时间需要晚于开始时间。');return}
                    eventSaving.current=true;setEventBusy(true);setEventError('')
                    const [h,m]=eventTime.split(':').map(Number),[eh,em]=eventEndTime.split(':').map(Number)
                    try{await taskService.eventAdd({id:eventId.current,title:eventTitle.trim(),category:eventCategory,startAt:+new Date(visibleYear,visibleMonth,composerDate,h,m),endAt:+new Date(visibleYear,visibleMonth,composerDate,eh,em)});eventSaving.current=false;closeComposer()}
                    catch(e){setEventError(e instanceof Error?e.message:'日程未保存，输入已保留。')}
                    finally{eventSaving.current=false;setEventBusy(false)}
                  }}
                >
                  添加
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </section>
  )
}

const todoItems = [
  {
    category: '日常',
    categoryClass: 'daily',
    title: '帮同学带一杯奶茶',
    time: '17:00-17:15',
    dots: ['0b693', '46204', '04568'],
  },
  {
    category: '工作',
    title: '完成产品设计结课PPT',
    time: '18:00 - 20:30',
    dots: ['0b693', 'c4e6d', '46204'],
  },
  {
    category: '工作',
    title: '完成web前端课程作业',
    time: '21:00 - 21:30',
    dots: ['0b693', 'c4e6d', '46204'],
  },
  {
    category: '工作',
    title: '产品设计简短组会',
    time: '21:00 - 21:30',
    dots: ['0b693', 'c4e6d', '46204'],
  },
]

function TodoPanel({ tasks,onSave }: { tasks: NativeTask[];onSave:(task:NativeTask,originalTitle:string)=>Promise<void> }) {
  const [startedTask, setStartedTask] = useState<string | null>(null)
  const [editingId,setEditingId]=useState<string|null>(null)
  const editingTask=tasks.find(task=>task.id===editingId)
  const begin=(task:NativeTask)=>{
    void taskService.planning('executionStart',{taskId:task.id,id:crypto.randomUUID()}).then(()=>{setStartedTask(task.id);window.dispatchEvent(new CustomEvent('saturday-open-execution',{detail:{taskId:task.id}}))}).catch(()=>{})
  }
  const visibleItems = tasks.filter((task) => !task.isCompleted&&!isFutureTask(task)).sort((a,b)=>{
    const planned=(task:NativeTask)=>{if(task.plannedAt)return task.plannedAt;const match=task.plannedTime?.match(/(\d{1,2}):(\d{2})/);if(!match)return Infinity;const day=new Date();day.setHours(Number(match[1]),Number(match[2]),0,0);return day.getTime()}
    return planned(a)-planned(b)||(a.dueAt??Infinity)-(b.dueAt??Infinity)
  })

  return <>
    <section className="todo-panel" aria-label="今日待办">
      <header className="todo-heading">
        <span className="todo-date">{new Date().getDate()}</span>
        <span className="todo-weekday">{new Intl.DateTimeFormat('zh-CN',{weekday:'long'}).format(new Date())}</span>
        <span className="todo-month">{new Date().getMonth()+1}月</span>
      </header>

      <div className="todo-list">
        {!visibleItems.length && <p style={{padding:24,color:'#747c76'}}>暂无待办，从“添加”或桌宠对话开始。</p>}
        {visibleItems.map((item, index) => (
          <article
            className={`todo-item todo-item-${index + 1}`}
            key={item.id}
            data-task-id={item.id}
            tabIndex={0}
            role="button"
            aria-label={`编辑待办：${item.title}`}
            onClick={()=>setEditingId(item.id)}
            onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();setEditingId(item.id)}}}
          >
            <img
              className="todo-line todo-line-dark"
              src={`${assetPathPrefix}/4fc20.svg`}
              alt=""
            />
            <span className={`todo-category ${item.category==='日常'?'daily':''}`}>
              {item.category}
            </span>
            <h2>{item.title}</h2>
            <time>{item.plannedTime??(/\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}/.test(item.time)?item.time:'时间待安排')}</time>
            <span className="todo-dots" aria-label="选择专注节奏">
              {(['green','yellow','red'] as const).map(rhythm => (
                <button type="button" className={`todo-focus-dot todo-focus-dot-${rhythm} ${(item.rhythm??'yellow')===rhythm?'is-selected':''}`}
                  aria-label={`${item.title}：${rhythm==='green'?'缓和':rhythm==='yellow'?'适中':'紧急'}节奏`}
                  aria-pressed={(item.rhythm??'yellow')===rhythm}
                  key={`${item.id}-${rhythm}`} onClick={event=>{event.stopPropagation();void taskService.patch(item.id,{rhythm}).catch(()=>{})}}/>
              ))}
            </span>
            <button
              className="todo-start"
              type="button"
              onClick={event => {event.stopPropagation();begin(item)}}
            >
              {startedTask === item.id ? '已开始' : '开始'}
            </button>
          </article>
        ))}
      </div>
    </section>
    {editingTask&&<TodoDetailCard key={editingTask.id} task={editingTask} onClose={()=>setEditingId(null)} onSave={async(task,originalTitle)=>{await onSave(task,originalTitle);setEditingId(current=>current===task.id?null:current)}} onStart={async(task,originalTitle)=>{await onSave(task,originalTitle);setEditingId(current=>current===task.id?null:current);begin(task)}}/>}
  </>
}

function RecognitionPanel({onCourseReview,initialStatus='',initialPlatform='微信'}:{onCourseReview:(items:CourseReviewItem[],partial:boolean)=>void;initialStatus?:string;initialPlatform?:string}) {
  const [chatLayout,setChatLayout]=useState('main'),[chatRegions,setChatRegions]=useState<ChatRegions|undefined>(undefined)
  const [application,setApplication]=useState(initialPlatform)
  const [status,setStatus]=useState(initialStatus)
  const [windows,setWindows]=useState<Array<{id:string;name:string}>>([]),[windowId,setWindowId]=useState(''),[conversation,setConversation]=useState('')
  useEffect(()=>{const receive=(e:Event)=>{const d=(e as CustomEvent).detail;if(d.platform===application){setWindows(d.windows);setWindowId('');setStatus(d.message)}};window.addEventListener('saturday-chat-windows',receive);return()=>window.removeEventListener('saturday-chat-windows',receive)},[application])
  useEffect(()=>{if(initialStatus){setApplication(initialPlatform);setStatus(initialStatus)}},[initialStatus,initialPlatform])
  const [courseBusy,setCourseBusy]=useState(false)
  const coursePending=useRef<CourseReviewItem[]>([])
  const coursePartial=useRef(false)
  const courseRequest=useRef<string|null>(null)
  const [selectedDate,setSelectedDate]=useState(()=>{const date=new Date();date.setDate(date.getDate()-3);return date})
  const [scanMonth,setScanMonth]=useState(()=>{const date=new Date();date.setDate(date.getDate()-3);return new Date(date.getFullYear(),date.getMonth(),1)})
  const [selectedTime,setSelectedTime]=useState('10:00')
  const [focusRhythm,setFocusRhythm]=useState<number|null>(null)
  const timePickerRef=useRef<HTMLDivElement>(null)
  const scanMonthDays=new Date(scanMonth.getFullYear(),scanMonth.getMonth()+1,0).getDate()
  const scanMonthOffset=new Date(scanMonth.getFullYear(),scanMonth.getMonth(),1).getDay()
  const dates=Array.from({length:scanMonthOffset+scanMonthDays},(_,i)=>i-scanMonthOffset+1)
  const times=Array.from({length:24},(_,i)=>i===23?'00:00':String(i+1).padStart(2,'0')+':00')
  const rhythmOptions=[{label:'缓和',color:'green'},{label:'平稳',color:'yellow'},{label:'快速',color:'red'}]
  useEffect(()=>{timePickerRef.current?.scrollTo({top:9*32})},[])
  useEffect(()=>{
    const statusHandler=(event:Event)=>{const message=(event as CustomEvent<{message:string}>).detail?.message;if(message){setStatus(message);if(/已打开|失败|失效|无法|重试/.test(message))setCourseBusy(false)}}
    const dataHandler=(event:Event)=>{
      const payload=(event as CustomEvent<{items:unknown[];total:number;partial?:boolean}>).detail
      const homework=courseHomeworkForReview(payload?.items)
      coursePending.current=homework
      coursePartial.current=Boolean(payload?.partial)
      if(!homework.length){setCourseBusy(false);onCourseReview([],coursePartial.current);setStatus(coursePartial.current?'暂未找到本学期待办作业；部分课程名称未能读取，可稍后重试。':'首页待办中没有本学期的作业。');return}
      setCourseBusy(false);onCourseReview(homework,coursePartial.current);setStatus(`${homework.length}项待核对；不会自动上传AI。`)
    }
    const aiHandler=(event:Event)=>{
      const payload=(event as CustomEvent<{id:string;error?:string;result?:{tasks?:unknown}}>).detail
      if(!payload||payload.id!==courseRequest.current)return
      courseRequest.current=null;setCourseBusy(false)
      const suggestions=Array.isArray(payload.result?.tasks)?payload.result.tasks:[]
      const byId=new Map(suggestions.filter((value:unknown)=>value&&typeof value==='object').map((value:any)=>[String(value.sourceId??''),value]))
      const review=coursePending.current.map(item=>{
        const suggested=byId.get(item.id) as {duration?:number}|undefined
        return {...item,duration:typeof suggested?.duration==='number'&&suggested.duration>=10&&suggested.duration<=480?Math.round(suggested.duration):item.duration}
      })
      onCourseReview(review,coursePartial.current)
      setStatus(`${review.length} 项待办作业待你确认。${coursePartial.current?'有课程名称未能读取，请在核对卡中填写。':''}`)
    }
    const chatStatusHandler=(event:Event)=>{const message=(event as CustomEvent<string>).detail;if(message)setStatus(message)}
    window.addEventListener('saturday-chat-scan-status',chatStatusHandler)
    window.addEventListener('saturday-course-status',statusHandler)
    window.addEventListener('saturday-course-data',dataHandler)
    window.addEventListener('saturday-course-ai',aiHandler)
    return()=>{window.removeEventListener('saturday-chat-scan-status',chatStatusHandler);window.removeEventListener('saturday-course-status',statusHandler);window.removeEventListener('saturday-course-data',dataHandler);window.removeEventListener('saturday-course-ai',aiHandler)}
  },[onCourseReview])
  return <section className="recognition-panel recognition-with-software" aria-label="识别设置">
    <h1>识别设置</h1>
    <section className="recognition-software-card"><h2>选择平台</h2><Dropdown label="选择识别平台" value={application} options={['微信','QQ','飞书','畅课']} onChange={value=>{setApplication(value);setWindowId('');setWindows([]);setConversation('');setStatus('')}}/></section>
    {application==='畅课'?<section className="course-recognition-card">
      <h2>畅课作业</h2>
      <p>只读首页「待办事项」中{currentAcademicTermLabel()}的作业；核对后再加入。</p>
      <div className="course-recognition-actions"><button type="button" onClick={()=>{setStatus('正在打开畅课…');setCourseBusy(true);nativePost('courseOpen')}}>打开畅课并登录</button><button type="button" disabled={courseBusy} onClick={()=>{setStatus('正在读取首页待办作业…');setCourseBusy(true);nativePost('courseScan')}}>整理作业</button></div>
      <p className="course-recognition-status" role="status">{status||'仅本地准备候选，原文和提交状态由你核对；不自动发送AI或提交作业。'}</p>
    </section>:<>
    <section style={{position:'relative',padding:20,background:'#fff'}} aria-label="聊天来源选择"><button onClick={()=>nativePost('chatWindows',{application})}>刷新目标窗口</button><label>目标聊天窗口<select aria-label="目标聊天窗口" value={windowId} onChange={e=>setWindowId(e.target.value)}><option value="">请选择窗口</option>{windows.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label><label>当前会话名称<input aria-label="当前会话名称" value={conversation} onChange={e=>setConversation(e.target.value)}/></label><p>会话标题无法可靠核对时会停止；仅处理已加载可见内容。</p><button onClick={()=>nativePost('stopChatScan')}>停止采集</button></section><ChatDiagnostic application={application} windowId={windowId} layout={chatLayout} onLayout={setChatLayout} regions={chatRegions} onRegions={setChatRegions}/><section className="focus-card"><h2>专注节奏</h2><p>{focusRhythm===null?'今天想按什么节奏来？':rhythmOptions[focusRhythm].label}</p><span className="focus-dots" aria-label="专注节奏">{rhythmOptions.map((option,index)=><button className={['focus-dot','focus-dot-'+option.color,focusRhythm===index?'is-selected':''].filter(Boolean).join(' ')} type="button" aria-label={option.label} aria-pressed={focusRhythm===index} key={option.color} onClick={()=>setFocusRhythm(index)}/>)}</span></section>
    <section className="range-card"><h2>识别时间范围</h2><p>只整理当前打开的聊天，选择起始时间</p>
      <div className="date-time-picker"><div className="date-picker">
        <div className="month-navigation"><button type="button" aria-label="上个月" onClick={()=>{const month=new Date(scanMonth.getFullYear(),scanMonth.getMonth()-1,1);setScanMonth(month);setSelectedDate(month)}}><img src={assetPathPrefix+'/500ff.svg'} alt=""/></button><strong>{scanMonth.getFullYear()}年{scanMonth.getMonth()+1}月</strong><button type="button" aria-label="下个月" onClick={()=>{const month=new Date(scanMonth.getFullYear(),scanMonth.getMonth()+1,1);setScanMonth(month);setSelectedDate(month)}}><img src={assetPathPrefix+'/0bf9e.svg'} alt=""/></button></div>
        <div className="date-grid">{['周日','周一','周二','周三','周四','周五','周六'].map(day=><span className="date-weekday" key={day}>{day}</span>)}{dates.map((date,index)=>date<1?<span key={`gap-${index}`}/>:<button className={['date-choice',date===selectedDate.getDate()&&scanMonth.getMonth()===selectedDate.getMonth()&&scanMonth.getFullYear()===selectedDate.getFullYear()?'is-selected':''].filter(Boolean).join(' ')} type="button" key={date} aria-label={date+'日'} onClick={()=>{setSelectedDate(new Date(scanMonth.getFullYear(),scanMonth.getMonth(),date));setStatus('')}}>{date}</button>)}</div>
      </div><div className="time-picker-viewport"><div className="time-picker" aria-label="时间选择" ref={timePickerRef}>{times.map(time=><button className={time===selectedTime?'is-selected':''} type="button" key={time} onClick={()=>setSelectedTime(time)}>{time}</button>)}</div></div></div>
      <button className="confirm-button" type="button" disabled={!windowId||conversation.trim().length<2} onClick={()=>{const bridge=(window as any).webkit?.messageHandlers?.saturday;if(!bridge){setStatus('请在桌面应用中扫描。');return}const [hour,minute]=selectedTime.split(':').map(Number);const since=new Date(selectedDate.getFullYear(),selectedDate.getMonth(),selectedDate.getDate(),hour,minute).getTime();if(since>Date.now()){setStatus('起始时间不能晚于现在。');return}setStatus('正在识别当前打开的聊天…');nativePost('scanApplication',{application,windowId,conversation,since,focusRhythm,layout:chatLayout,regions:chatRegions})}}>确认</button>
    </section>
    <p className="recognition-scan-status" role="status">{status}</p>
    </>}
  </section>
}
function AddTodoPanel({ onAdd }: { onAdd: (task: Record<string, unknown>) => Promise<void> }) {
  const draftId=useRef(crypto.randomUUID()),savingRef=useRef(false)
  const [saving,setSaving]=useState(false),[saveError,setSaveError]=useState(''),[deadlineEditing,setDeadlineEditing]=useState(false)
  const deadlineTimePickerRef = useRef<HTMLDivElement>(null)
  const deadlineDates = Array.from({ length: 3 }, (_, offset) => {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    return `${date.getMonth() + 1}月${date.getDate()}日`
  })
  const deadlineTimes = Array.from({ length: 24 }, (_, index) => {
    const hour = index + 1
    return hour === 24 ? '00:00' : `${String(hour).padStart(2, '0')}:00`
  })
  const [taskName, setTaskName] = useState('')
  const [projectId,setProjectId]=useState<string|null>(null)
  const [taskCategory, setTaskCategory] = useState('工作')
  const [focusRhythm, setFocusRhythm] = useState(0)
  const [isDeadlineOpen, setDeadlineOpen] = useState(false)
  const [dueAt,setDueAt]=useState<number|null>(null)
  const [deadlineDay, setDeadlineDay] = useState('')
  const [deadlineTime, setDeadlineTime] = useState('10:00')
  const [duration, setDuration] = useState('50')
  useNativePopoverDismiss(isDeadlineOpen,()=>setDeadlineOpen(false))
  const [isDurationEditing, setDurationEditing] = useState(false)
  useEffect(()=>{
    if(!isDeadlineOpen)return
    const outside=(e:PointerEvent)=>{if(!(e.target as Element).closest('.deadline-editor,.deadline-day,.deadline-time'))setDeadlineOpen(false)}
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')setDeadlineOpen(false)}
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape)
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}
  },[isDeadlineOpen])
  const formattedDuration = (() => {
    const minutes = Number(duration)
    if (!duration || !Number.isFinite(minutes)) return ''
    if (minutes >= 60) return `${Number((minutes / 60).toFixed(1))}小时`
    return `${minutes}分钟`
  })()
  const rhythmOptions = [
    { label: '缓和', color: 'green' },
    { label: '平稳', color: 'yellow' },
    { label: '快速', color: 'red' },
  ]
  useEffect(() => {
    if (!isDeadlineOpen) return
    const selectedIndex = deadlineTimes.indexOf(deadlineTime)
    deadlineTimePickerRef.current?.scrollTo({top: Math.max(0, selectedIndex) * 70})
  }, [isDeadlineOpen])
  return <section className="add-todo-panel" aria-label="添加待办">
    <h1>添加待办</h1>
    <p className="add-todo-intro">手动添加待办事项</p><div className="task-project-select"><ProjectSelect value={projectId} onChange={setProjectId}/></div>
    <section className="add-todo-card task-name-card">
      <input aria-label="待办事项" placeholder="添加一件要做的事..." value={taskName} onChange={event=>setTaskName(event.target.value)}/>
      <div className="task-category-dropdown"><Dropdown label="待办类别" value={taskCategory} options={['工作','日常','其他']} onChange={setTaskCategory}/></div>
    </section>
    <section className="add-todo-card focus-rhythm-card">
      <h2>专注节奏</h2><p>{rhythmOptions[focusRhythm].label}</p>
      <span className="add-todo-dots" aria-label="专注节奏">{rhythmOptions.map((option,index)=><button className={['add-focus-dot',`add-focus-dot-${option.color}`,focusRhythm===index?'is-selected':''].filter(Boolean).join(' ')} type="button" aria-label={option.label} aria-pressed={focusRhythm===index} key={option.color} onClick={()=>setFocusRhythm(index)}/>)}</span>
    </section>
    <section className="add-todo-card deadline-card">
      <h2>截止时间</h2>
      <DeadlineField value={dueAt} onEditingChange={setDeadlineEditing} onChange={at=>{setDueAt(at);setSaveError('')}}/>
    </section>
    <section className="add-todo-card duration-card">
      <h2>预计用时（分钟）</h2><p>预估任务所需时间</p>
      <input className="duration-value" aria-label="预计用时" inputMode="numeric" pattern="[0-9]*" value={duration} onFocus={()=>setDurationEditing(true)} onBlur={()=>setDurationEditing(false)} onChange={event=>setDuration(event.target.value.replace(/\D/g,'').slice(0,3))}/>
    </section>
    {saveError&&<p role="alert">{saveError}</p>}
    <button className="add-todo-confirm" type="button" disabled={!taskName.trim()||saving} onClick={async()=>{if(savingRef.current)return;if(deadlineEditing){setSaveError('请先确定截止时间，或取消这次选择。');return}savingRef.current=true;setSaving(true);setSaveError('');const title=taskName;try{await onAdd({id:draftId.current,projectId,title:title.trim(),category:taskCategory,dueAt,deadlineDay,deadlineTime,duration:Number(duration||0),rhythm:focusRhythm});setTaskName(current=>current===title?'':current);draftId.current=crypto.randomUUID()}catch(error){setSaveError(error instanceof Error?error.message:'未保存，输入已保留。')}finally{savingRef.current=false;setSaving(false)}}}>{saving?'正在保存…':'确认'}</button>
  </section>
}
const settingCategories: Array<{name:string;description:string;rows:Array<{label:string;detail:string;type:string;options?:string[];value?:string|boolean;action?:string}>}> = [
  {
    name: '个人偏好',
    description: '调整星期六称呼你和安排任务的方式。',
    rows: [
      { label: '用户称呼', detail: '星期六该怎么称呼你？', type: 'input' },
      {
        label: '做事风格',
        detail: '影响建议的节奏和表达方式。',
        type: 'choice',
        options: ['尽快推进', '稳步安排', '弹性一点'],
        value: '弹性一点',
      },
      {
        label: '每日整理偏好',
        detail: '需要时再提醒',
        type: 'choice',
        options: ['上线后询问', '固定时间提醒', '需要时再提醒', '不提醒'],
        value: '需要时再提醒',
      },
    ],
  },
  {
    name: '桌宠与外观',
    description: '调整桌宠和悬浮栏的显示方式。',
    rows: [
      { label: '显示桌宠', detail: '关闭后保留悬浮栏入口。', type: 'switch', value: true },
      {
        label: '桌宠大小',
        detail: '调整后即时预览。',
        type: 'choice',
        options: ['小', '中', '大'],
        value: '中',
      },
      { label: '桌宠置顶', detail: '浮在普通窗口上方。', type: 'switch', value: true },
      { label: '动效', detail: '关闭后减少装饰性动画。', type: 'switch', value: true },
    ],
  },
  {
    name: '工作与陪伴',
    description: '管理桌宠两种模式的默认状态与行为重点。',
    rows: [
      {
        label: '默认模式',
        detail: '模式只影响交互优先级。',
        type: 'choice',
        options: ['工作模式', '陪伴模式', '每次询问'],
        value: '工作模式',
      },
      {
        label: '工作模式',
        detail: '优先展示待办整理、优先级和下一步建议。',
        type: 'info',
      },
      {
        label: '退出工作模式提示',
        detail: '切换至陪伴模式时询问是否收起任务提醒。',
        type: 'switch',
        value: false,
      },
    ],
  },
  {
    name: '聊天记录识别',
    description: '仅在你主动发起后整理你提供的聊天内容。',
    rows: [
      { label: '聊天记录整理', detail: '开启后显示识别选项。', type: 'switch', value: false },
      {
        label: '聊天类型',
        detail: '只对当前识别任务生效。',
        type: 'choice',
        options: ['群聊', '单聊', '群聊和单聊'],
        value: '群聊',
      },
      { label: '清除识别记录', detail: '将清除已保存的识别结果。', type: 'danger' },
    ],
  },
  {
    name: '任务与建议',
    description: '控制待办的展示范围和建议方式。',
    rows: [
      { label: '显示优先级', detail: '控制待办卡片上的节奏提示显示，不代表 AI 已计算优先级。', type: 'switch', value: true },
      { label: '显示预计用时', detail: '以估算形式显示。', type: 'switch', value: true },
      { label: '展示下一步建议', detail: '任务较多时给出可选方案。', type: 'switch', value: true },
    ],
  },
  {
    name: '提醒',
    description: '控制提醒时机与打扰程度。',
    rows: [
      { label: '系统通知', detail: '允许星期六发送任务提醒。', type: 'switch', value: true },
      {
        label: '提醒时机',
        detail: '到期时',
        type: 'choice',
        options: ['到期时', '提前 10 分钟', '提前 30 分钟'],
        value: '到期时',
      },
      { label: '每日整理提醒', detail: '在设定时间打开当天整理入口。', type: 'switch', value: false },
    ],
  },
  {
    name: 'AI 与数据',
    description: '了解 AI 如何使用数据，并管理已保存内容。',
    rows: [
      { label: 'AI 建议数据说明', detail: '任务标题、截止时间和偏好会用于生成建议。', type: 'info' },
      { label: '对话记录', detail: '查看或清除星期六内的 AI 对话。', type: 'button', action: '查看' },
      { label: '任务数据', detail: '导出或删除当前任务数据。', type: 'button', action: '导出' },
    ],
  },
  {
    name: '权限',
    description: '查看权限状态及星期六需要它们的原因。',
    rows: [
      { label: '通知权限', detail: '已开启，用于发送你允许的任务提醒。', type: 'status', action: '已开启' },
      { label: '屏幕录制权限', detail: '仅在你主动截图识别时使用。', type: 'status', action: '不需要' },
      { label: '文件访问权限', detail: '导入文件时会向你请求授权。', type: 'status', action: '未授权' },
    ],
  },
  {
    name: '关于星期六',
    description: '版本信息、帮助和反馈入口。',
    rows: [
      { label: '星期六版本', detail: '1.0.0', type: 'status', action: '复制' },
      { label: '使用帮助', detail: '了解基础操作和常见问题。', type: 'button', action: '打开' },
      { label: '用户反馈', detail: '提交问题前会说明附带的诊断信息。', type: 'button', action: '反馈' },
    ],
  },
]

function SettingsPanel() {
  const compactCategories = settingCategories.filter(item => ['个人偏好','桌宠与外观','任务与建议'].includes(item.name)).map(item => ({...item,rows:item.rows.filter(row => !['每日整理偏好','桌宠置顶'].includes(row.label))}))
  compactCategories.push({name:'作业来源',description:'授权指定网站，定时读取作业线索。',rows:[]})
  compactCategories.push({name:'AI 模型',description:'连接你自己的模型服务。',rows:[]})
  const [activeCategory, setActiveCategory] = useState('个人偏好')
  const values = usePreferences()
  const [, setToast] = useState('')
  const [confirmClear, setConfirmClear] = useState(false)
  const category =
    compactCategories.find((item) => item.name === activeCategory) ??
    compactCategories[0]

  const getValue = (label: string, fallback: string | boolean | undefined) =>
    values[label] ?? fallback
  const saveValue = (label: string, value: string | boolean) => {
    savePreference(label,value)
  }

  return (
    <section className="settings-panel" aria-label="设置">
      <header className="settings-heading">
        <h1>设置</h1>
        <p>管理星期六的个人偏好与功能权限。</p>
      </header>

      <nav className="settings-navigation" aria-label="设置分类">
        {compactCategories.map((item) => (
          <button
            className={item.name === activeCategory ? 'is-active' : ''}
            type="button"
            key={item.name}
            onClick={() => {
              setActiveCategory(item.name)
              setConfirmClear(false)
            }}
          >
            {item.name}
          </button>
        ))}
      </nav>

      <section className="settings-content">
        <header>
          <h2>{category.name}</h2>
          <p>{category.description}</p>
        </header>

        <div className="settings-group">
          {activeCategory==='桌宠与外观'&&<button type="button" className="setting-action" onClick={()=>window.dispatchEvent(new Event('saturday-reset-layout'))}>恢复默认布局</button>}
          {activeCategory==='作业来源'&&<SourceSettings/>}
          {activeCategory==='AI 模型'&&<AISettings/>}
          {category.rows.map((row) => (
            <div className={`settings-row settings-row-${row.type}`} key={row.label}>
              <div className="settings-copy">
                <h3>{row.label}</h3>
                <p>{row.detail}</p>
              </div>

              {row.type === 'switch' && (
                <button
                  className={`setting-switch ${
                    getValue(row.label, row.value) ? 'is-on' : ''
                  }`}
                  type="button"
                  aria-label={row.label}
                  aria-pressed={Boolean(getValue(row.label, row.value))}
                  onClick={() =>
                    saveValue(row.label, !Boolean(getValue(row.label, row.value)))
                  }
                >
                  <span />
                </button>
              )}

              {row.type === 'choice' && (
                <div className="setting-choice" aria-label={row.label}>
                  {row.options?.map((option) => (
                    <button
                      className={
                        getValue(row.label, row.value) === option ? 'is-selected' : ''
                      }
                      type="button"
                      key={option}
                      onClick={() => saveValue(row.label, option)}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              )}

              {row.type === 'input' && (
                <input
                  aria-label={row.label}
                  placeholder={row.detail}
                  value={String(getValue(row.label, ''))}
                  onChange={(event) => saveValue(row.label, event.target.value)}
                />
              )}

              {(row.type === 'button' || row.type === 'status') && (
                <button className="setting-action" type="button">
                  {row.action}
                </button>
              )}

              {row.type === 'danger' && (
                <button
                  className="setting-danger"
                  type="button"
                  onClick={() => setConfirmClear(true)}
                >
                  清除
                </button>
              )}
            </div>
          ))}
        </div>

        {confirmClear && (
          <section className="settings-confirmation" aria-label="清除识别记录确认">
            <strong>清除识别记录？</strong>
            <p>这会清除已保存的识别结果，且无法恢复。</p>
            <div>
              <button type="button" onClick={() => setConfirmClear(false)}>
                取消
              </button>
              <button
                className="is-destructive"
                type="button"
                onClick={() => {
                  setConfirmClear(false)
                  setToast('识别记录已清除')
                }}
              >
                确认清除
              </button>
            </div>
          </section>
        )}
      </section>

    </section>
  )
}

export default function App() {
  const {activePanel,requestedPanel,setActivePanel,visited,closing} = usePanelTransition()
  const [sliderValue, setSliderValue] = useState(0)
  const sliderPointerStart = useRef<number|null>(null)
  const sliderValueAtPointerDown = useRef<number|null>(null)
  const sliderWasDragged = useRef(false)
  const floating = useFloatingDrag(.46,{x:40,y:70})
  const [expanded,setExpanded]=useState(false)
  // Dismiss only on an explicit outside click, never while crossing the rail/panel gap.
  const dismiss=()=>{if(floating.dragging||visibleElements('.prototype-layout [data-panel-protected="true"]').length)return;setExpanded(false);setActivePanel(null)}
  useEffect(()=>installScreenBridge(),[])
  useEffect(()=>installPopoverBounds(),[])
  useLayoutEffect(()=>installDesktopLayout(),[])
  useEffect(()=>{document.documentElement.classList.toggle('reduce-app-motion',readPreferences()['动效']===false)},[])
  useEffect(()=>installOutsideClicks(event=>{if(event.type==='saturday-outside-click'||!(event.target instanceof Element&&event.target.closest('.prototype-layout,.companion-root')))dismiss()}),[floating.dragging])
  const taskState=useTasks(),nativeTasks=taskState.tasks
  const [backupName,setBackupName]=useState('')
  const [executionTarget,setExecutionTarget]=useState<{taskId?:string;projectId?:string}|null>(null)
  useEffect(()=>{const open=(e:Event)=>{setExecutionTarget((e as CustomEvent).detail??null);setExpanded(true);setActivePanel('execution')};window.addEventListener('saturday-open-execution',open);return()=>window.removeEventListener('saturday-open-execution',open)},[])
  useEffect(()=>{const error=(e:Event)=>window.alert((e as CustomEvent).detail);window.addEventListener('saturday-execution-error',error);return()=>window.removeEventListener('saturday-execution-error',error)},[])
  const [plannerTarget,setPlannerTarget]=useState<{projectId?:string;text?:string;token:number}|null>(null)
  useEffect(()=>{const open=(e:Event)=>{setPlannerTarget({...((e as CustomEvent).detail||{}),token:Date.now()});setExpanded(true);setActivePanel('planner')};window.addEventListener('saturday-open-planner',open);return()=>window.removeEventListener('saturday-open-planner',open)},[])
  useEffect(()=>{const open=()=>{setExpanded(true);setActivePanel('recognition')};window.addEventListener('saturday-open-review',open);return()=>window.removeEventListener('saturday-open-review',open)},[])


  const [courseReviewQueue,setCourseReviewQueue]=useState<CourseReviewItem[]>(()=>{try{const saved=JSON.parse(localStorage.getItem('saturday-course-review-v1')||'[]');return Array.isArray(saved)?saved.map((item:CourseReviewItem)=>{const deadline=item.origin==='chat'&&!item.dueDate?parseChatDeadline(item.description||item.title):null;return {...item,kind:item.kind??'homework',...(deadline?{dueAt:deadline.dueAt,dueDate:deadline.dueDate,dueTime:deadline.dueTime}:{}),title:item.title==='看视频'?`视频观看${item.subitems&&item.subitems.length>1?` ×${item.subitems.length}`:''}`:item.title==='参与线上讨论'?`讨论${item.subitems&&item.subitems.length>1?` ×${item.subitems.length}`:''}`:item.origin==='chat'?item.title.replace(/^[\s，,、；;：:。.!！?？]+/u,''):item.title}}):[]}catch{return []}})
  const courseReviewQueueRef=useRef(courseReviewQueue)
  useEffect(()=>{if(!courseReviewQueue.length||!taskState.ready)return;void stage(courseReviewQueue.map(item=>({...item,description:JSON.stringify(item)})),'聊天/畅课').then(()=>setCourseReviewQueue(current=>current.filter(item=>!courseReviewQueue.some(saved=>saved.id===item.id)))).catch(error=>setCourseReviewFeedback(error.message))},[courseReviewQueue,taskState.ready])
  const [courseReviewPartial,setCourseReviewPartial]=useState(false)
  const [courseReviewFeedback,setCourseReviewFeedback]=useState('')
  const [reviewFeedbackPlatform,setReviewFeedbackPlatform]=useState('微信')
  const receiveCourseReview=useCallback((items:CourseReviewItem[],partial:boolean)=>{courseReviewQueueRef.current=items;setReviewFeedbackPlatform('畅课');setCourseReviewFeedback('');setCourseReviewPartial(partial);setCourseReviewQueue(items);setExpanded(true);setActivePanel('recognition')},[])
  useEffect(()=>{
    const receiveChatReview=(event:Event)=>{
      const payload=(event as CustomEvent<{platform?:string;sourceName?:string;chatKind?:'single'|'group';suggestions?:string[];note?:string}>).detail
      const platform=payload?.platform||'聊天'
      setReviewFeedbackPlatform(platform)
      if(Array.isArray((payload as any)?.records)){const records=(payload as any).records;void stage(records.map((r:any)=>({id:`${r.captureId}:${r.frame}:${r.row}`,title:r.text,description:JSON.stringify(r)})),`窗口OCR:${platform}`).then(()=>{setExpanded(true);setActivePanel('recognition')}).catch(error=>setCourseReviewFeedback(error.message));setCourseReviewFeedback((payload as any).note||'');return}
      const suggestions=Array.isArray(payload?.suggestions)?payload.suggestions:[]
      const scanId=crypto.randomUUID()
      const items:CourseReviewItem[]=suggestions.flatMap((line,index)=>{
        const clean=line.trim().replace(/^[\s，,、；;：:。.!！?？]+/u,'').trim()
        if(!clean)return []
        const parsed=extractTasks(clean)[0]
        const deadline=parseChatDeadline(clean)
        const title=parsed?.title||clean.replace(/@\s*(所有人|全体成员)/g,'').trim()
        const id=`chat:${platform}:${scanId}:${index}:${clean}`
        return [{id,title,course:payload?.sourceName?.trim()||'',platform,chatKind:payload?.chatKind==='group'?'group':'single',scanId,type:'聊天任务',status:'待处理',dueRaw:'',description:clean,
          reviewStatus:'未提交' as const,dueAt:deadline.dueAt,dueDate:deadline.dueDate,dueTime:deadline.dueTime,duration:parsed?.duration||30,kind:'homework' as const,origin:'chat' as const}]
      })
      if(!items.length){setCourseReviewFeedback(payload?.note||'这次没有识别到明确的待办。');setExpanded(true);setActivePanel('recognition');return}
      const existing=courseReviewQueueRef.current
      const next=[...existing.map(saved=>{const updated=items.find(item=>item.id===saved.id);return updated&&saved.origin==='chat'&&!saved.dueDate?{...saved,dueAt:updated.dueAt,dueDate:updated.dueDate,dueTime:updated.dueTime}:saved}),...items.filter(item=>!existing.some(saved=>saved.id===item.id))]
      courseReviewQueueRef.current=next
      setCourseReviewQueue(next)
      setCourseReviewFeedback('')
      setExpanded(true);setActivePanel('recognition')
    }
    window.addEventListener('saturday-chat-review',receiveChatReview)
    return()=>window.removeEventListener('saturday-chat-review',receiveChatReview)
  },[nativeTasks])
  useEffect(()=>{courseReviewQueueRef.current=courseReviewQueue;localStorage.setItem('saturday-course-review-v1',JSON.stringify(courseReviewQueue))},[courseReviewQueue])
  const saveCourseReviewDraft=(id:string,draft:Partial<CourseReviewItem>)=>{
    const current=courseReviewQueueRef.current.find(entry=>entry.id===id)
    courseReviewQueueRef.current=courseReviewQueueRef.current.map(entry=>entry.id===id?{...entry,...draft}:current?.origin==='chat'&&current.scanId&&entry.scanId===current.scanId&&draft.course!==undefined?{...entry,course:draft.course}:entry)
    localStorage.setItem('saturday-course-review-v1',JSON.stringify(courseReviewQueueRef.current))
  }
  useLayoutEffect(()=>{
    if(!activePanel||window.matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('reduce-app-motion'))return
    const root=floating.elementRef.current
    const selector={task:'.task-window',calendar:'.calendar-panel',todo:'.todo-panel',recognition:taskState.candidates.some(c=>c.status==='pending')?'.course-review-deck':'.recognition-panel',add:'.add-todo-panel',settings:'.settings-panel',projects:'.projects-panel',planner:'.planning-panel',execution:'.planning-panel'}[activePanel]
    const target=root?.querySelector<HTMLElement>(selector)
    if(!root||!target)return
    const context=gsap.context(()=>{
      gsap.fromTo(target,{x:floating.dock==='right'?10:-10,scale:.985},{x:0,scale:1,duration:.3,ease:'power3.out',overwrite:'auto',clearProps:'transform'})
    },root)
    return()=>context.revert()
  },[activePanel,Boolean(courseReviewQueue.length)])
  const [calendarTarget,setCalendarTarget]=useState<CalendarTarget>(null)
  const openCalendar=(at:number)=>{setExpanded(true);setCalendarTarget({at,token:Math.random()});setActivePanel('calendar')}
  const addTasks=(items:Task[])=>taskService.add(items)
  const saveTask=async(task:NativeTask,_originalTitle:string)=>{
    await taskService.update(task)
    if(isFutureTask(task))openCalendar(taskDate(task)!)
  }
  const deleteTask=(id:string)=>{void taskService.delete(id).catch(()=>{})}

  return (
    <main className="task-prototype" data-tasks-ready={taskState.ready} data-task-count={nativeTasks.length}>
      {(!taskState.ready||taskState.message)&&<aside role="alert" aria-label="任务存储状态" style={{position:'fixed',left:16,top:16,maxWidth:'min(540px,calc(100vw - 32px))',zIndex:2000,background:'#fff',padding:12,borderRadius:12,fontSize:13}}>
        <p>{taskState.message||'正在读取任务…'}</p>{taskState.message&&<><button onClick={()=>void taskService.reload()}>重试读取任务</button><details><summary>从备份恢复任务</summary><p>填写 task-backups 文件夹内的 tasks- 开头备份文件名。恢复前会保留当前文件副本。</p><input aria-label="任务备份文件名" value={backupName} onChange={event=>setBackupName(event.target.value)}/><button disabled={!backupName} onClick={()=>void taskService.recover(backupName).catch(()=>{})}>恢复所选备份</button></details></>}
      </aside>}
      <div ref={floating.elementRef} className={`prototype-layout gsap-motion ${expanded?'rail-expanded':''} ${floating.dock?`dock-${floating.dock}`:''} ${floating.dragging?'is-dragging':''} ${closing?'panel-is-closing':''}`} style={{left:floating.position.x,top:floating.position.y}}>
        <section className="floating-controls" aria-label={expanded?'悬浮工具列表':'悬浮工具列表：点击展开'} tabIndex={0} onKeyDown={event=>{if(event.target===event.currentTarget&&(event.key==='Enter'||event.key===' ')){event.preventDefault();setExpanded(value=>!value)}}} onDragStart={event=>event.preventDefault()} {...floating.handlers} onClickCapture={event=>{
          floating.handlers.onClickCapture(event)
          if(event.defaultPrevented)return
          if(!expanded){event.preventDefault();event.stopPropagation();setExpanded(true)}
        }}>
          <div className="floating-list">
            <button
              className={`icon-button settings-button ${
                ['task', 'todo', 'recognition', 'add'].includes(activePanel ?? '')
                  ? 'is-active'
                  : ''
              }`}
              type="button"
              aria-label="主要功能"
              aria-pressed={['task', 'todo', 'recognition', 'add'].includes(
                activePanel ?? '',
              )}
              onClick={() => {setActivePanel(requestedPanel==='task'?null:'task')}}
            >
              <img src={`${assetPathPrefix}/e7bcd.svg`} alt="" />
            </button>

            <button
              className={`icon-button calendar-button ${
                activePanel === 'calendar' ? 'is-active' : ''
              }`}
              type="button"
              aria-label="日历"
              tabIndex={expanded?0:-1}
              aria-pressed={activePanel === 'calendar'}
              onClick={() => setActivePanel(requestedPanel==='calendar'?null:'calendar')}
            >
              <img src={`${assetPathPrefix}/28d49.svg`} alt="" />
            </button>

            <label className={`slider-control ${sliderValue>=46?'is-top':'is-bottom'}`} aria-label="专注模式 / 陪伴模式"
              onPointerDown={event=>{sliderPointerStart.current=event.clientY;sliderValueAtPointerDown.current=sliderValue;sliderWasDragged.current=false}}
              onPointerMove={event=>{if(sliderPointerStart.current!==null&&Math.abs(event.clientY-sliderPointerStart.current)>=6)sliderWasDragged.current=true}}
              onPointerUp={()=>{sliderPointerStart.current=null}}>
              <span className="mode-state">{sliderValue>=46?'专注模式':'陪伴模式'}</span><span className="slider-track" aria-hidden="true">
                <span
                  className="slider-thumb"
                  style={{ transform: `translateY(${-sliderValue}px)` }}
                />
              </span>
              <input
                type="range"
                tabIndex={expanded?0:-1}
                min="0"
                max="92"
                value={sliderValue}
                aria-label="专注模式 / 陪伴模式"
                aria-valuetext={sliderValue>=46?'专注模式':'陪伴模式'} title="专注模式 / 陪伴模式：影响对话侧重点，不是开关，不自动开始计时"
                onClick={()=>{if(!sliderWasDragged.current){const value=(sliderValueAtPointerDown.current??sliderValue)>=46?0:92;setSliderValue(value);nativePost('focusLevel',{value})}sliderValueAtPointerDown.current=null;sliderWasDragged.current=false}}
                onChange={(event) => {
                  const value = Number(event.target.value)
                  setSliderValue(value)
                  nativePost('focusLevel', { value })
                }}
              />
            </label>
          </div>

          <button
            className="round-action"
            type="button"
            aria-label="圆形悬浮按钮"
            aria-expanded={activePanel==='settings'}
            tabIndex={expanded?0:-1}
            onClick={() => setActivePanel(requestedPanel==='settings'?null:'settings')}
          >
            <img src={`${assetPathPrefix}/3b873.svg`} alt="" />
          </button>
        </section>

        {activePanel === 'task' && (
          <section className="task-dialog-layer" aria-label="任务悬浮窗">
            <section className="task-window" aria-label="悬浮窗">
              <button
                className="task-organizer-card"
                type="button"
                aria-label="整理当前任务"
                onClick={() => setActivePanel('recognition')}
              >
                <img
                  className="task-icon"
                  src={`${assetPathPrefix}/a82c6.svg`}
                  alt=""
                />
                <img
                  className="sparkle-icon"
                  src={`${assetPathPrefix}/926fe.svg`}
                  alt=""
                />
                <span className="task-title">整理当前任务</span>
                <span className="task-description">
                  从当前会话中找出与你有关的待办
                </span>
                <span className="chevron-wrap" aria-hidden="true">
                  <img src={`${assetPathPrefix}/24b24.svg`} alt="" />
                </span>
              </button>

              <button
                className="add-task-button"
                type="button"
                aria-label="添加"
                onClick={() => setActivePanel('add')}
              >
                <img src={`${assetPathPrefix}/9e507.svg`} alt="" />
                <span>添加</span>
              </button>

              <button
                className="task-option todo-option"
                type="button"
                onClick={() => setActivePanel('todo')}
              >
                <span>今日待办</span>
              </button>
              <button
                className="task-option custom-option"
                type="button"
                onClick={() => setActivePanel('projects')}
              >
                <span>项目</span>
              </button>
            </section>
          </section>
        )}
        {visited.has('execution')&&<section className="planning-dialog-layer" data-panel-protected="true" style={{display:activePanel==='execution'?'':'none'}}><ExecutionPanel target={executionTarget} onClose={()=>setActivePanel(null)}/></section>}
        {visited.has('planner')&&<section className="planning-dialog-layer" data-panel-protected="true" style={{display:activePanel==='planner'?'':'none'}} aria-label="规划悬浮窗"><PlanningPanel visible={activePanel==='planner'} target={plannerTarget} onClose={()=>setActivePanel(null)}/></section>}
        {visited.has('projects')&&<section className="projects-dialog-layer" style={{display:activePanel==='projects'?'':'none'}} aria-label="项目悬浮窗"><ProjectsPanel visible={activePanel==='projects'}/></section>}
        {visited.has('calendar') && (
          <section className="calendar-dialog-layer" aria-label="日历悬浮窗" style={{display:activePanel==='calendar'?'':'none'}} aria-hidden={activePanel!=='calendar'}>
            <CalendarPanel tasks={nativeTasks} target={calendarTarget} onDeleteTask={deleteTask} />
          </section>
        )}
        {visited.has('todo') && (
          <section className="todo-dialog-layer" aria-label="待办卡片悬浮窗" style={{display:activePanel==='todo'?'':'none'}} aria-hidden={activePanel!=='todo'}>
            <TodoPanel tasks={nativeTasks} onSave={saveTask} />
          </section>
        )}
        {
          <section className="recognition-dialog-layer" data-panel-protected="true" aria-label="识别设置悬浮窗" style={{display:activePanel==='recognition'?'':'none'}} aria-hidden={activePanel!=='recognition'}>
            {taskState.candidates.some(c=>c.status==='pending')?<CandidatePanel onClose={()=>setActivePanel(null)} onNewProject={()=>setActivePanel('projects')}/>:<RecognitionPanel onCourseReview={receiveCourseReview} initialStatus={courseReviewFeedback} initialPlatform={reviewFeedbackPlatform}/>}
          </section>
        }
        {visited.has('add') && (
          <section className="add-todo-dialog-layer" data-panel-protected="true" aria-label="添加待办悬浮窗" style={{display:activePanel==='add'?'':'none'}} aria-hidden={activePanel!=='add'}>
            <AddTodoPanel onAdd={async(task) => {
              const due=new Date();const labels=String(task.deadlineDay).match(/(\d+)月(\d+)日/);const parts=String(task.deadlineTime).split(':').map(Number)
              if(labels){const month=Number(labels[1])-1;if(due.getMonth()===11&&month===0)due.setFullYear(due.getFullYear()+1);due.setMonth(month,Number(labels[2]))}due.setHours(parts[0]||0,parts[1]||0,0,0)
              await addTasks([{id:String(task.id),projectId:typeof task.projectId==='string'?task.projectId:null,title:String(task.title),category:String(task.category||'工作'),time:typeof task.dueAt==='number'?new Date(task.dueAt).toLocaleString('zh-CN'):'时间待安排',dueAt:typeof task.dueAt==='number'?task.dueAt:undefined,rhythm:(['green','yellow','red'] as const)[Number(task.rhythm)||0],priority:'normal',isCompleted:false,duration:Number(task.duration)||undefined}])
              if(typeof task.dueAt==='number'&&isFutureTask({dueAt:task.dueAt} as NativeTask))openCalendar(task.dueAt)
              else setActivePanel('todo')
            }} />
          </section>
        )}
        {visited.has('settings') && (
          <section className="settings-dialog-layer" data-panel-protected="true" aria-label="设置悬浮窗" style={{display:activePanel==='settings'?'':'none'}} aria-hidden={activePanel!=='settings'}>
            <SettingsPanel />
          </section>
        )}
      </div>
      <button style={{position:'fixed',bottom:12,left:12,zIndex:1000,background:'#eef2eb',borderRadius:12,padding:8}} onClick={()=>{setExpanded(true);setActivePanel('recognition')}}>核对候选（{taskState.candidates.filter(c=>c.status==='pending').length}）</button>
      <Companion tasks={nativeTasks} focusMode={sliderValue>=46} add={addTasks} openCalendar={openCalendar} openTodos={()=>{setExpanded(true);setActivePanel('todo')}} complete={id=>taskService.complete(id)}/>
    </main>
  )
}
