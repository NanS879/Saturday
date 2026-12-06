import QuitButton from './components/QuitButton'
import DisplaySettings from './components/DisplaySettings'
import { command, useWorkspace, updateNativeTasks, getWorkspace } from './services/workspace'
import CompactCompanion from './CompactCompanion'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { ProjectPanel } from './projects/ProjectPanel'
import {courseHomeworkForReview,currentAcademicTermLabel,type CourseReviewItem} from './courseImport'
import {INBOX_ACCEPT,INBOX_OPEN,addToProject,openInbox,projectChoices,pushPending,type AcceptedItem,type IncomingItem} from './inboxBridge'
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
import {readPreferences,savePreference,usePreferences} from './preferences'

const assetPathPrefix = './assets'

type NativeTask = Task
type CalendarTarget = {at:number;token:number}|null
function taskDate(task:Task){return task.plannedAt??task.dueAt}
function isFutureTask(task:Task){const at=taskDate(task);if(!at)return false;const end=new Date();end.setHours(23,59,59,999);return at>end.getTime()}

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
  useEffect(()=>{
    if(!isTimePickerOpen)return
    const outside=(event:PointerEvent)=>{if(!(event.target as Element).closest('.event-time-control,.event-time-picker'))setIsTimePickerOpen(false)}
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setIsTimePickerOpen(false)}
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape)
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)}
  },[isTimePickerOpen])
  const {snapshot: calendarSnapshot} = useWorkspace()
  type DisplayEvent={id:number|string;year:number;month:number;date:number;title:string;category:string;startTime:string;endTime:string}
  const hhmm=(d:Date)=>`${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
  const createdEvents:DisplayEvent[]=calendarSnapshot.events.map(e=>{const d=new Date(e.startAt);return {id:e.id,year:d.getFullYear(),month:d.getMonth(),date:d.getDate(),title:e.title,category:e.category,startTime:hhmm(d),endTime:hhmm(new Date(e.endAt))}})
  const setCreatedEvents=(fn:DisplayEvent[]|((items:DisplayEvent[])=>DisplayEvent[]))=>{
    const next=typeof fn==='function'?fn(createdEvents):fn
    for(const item of createdEvents)if(!next.some(e=>e.id===item.id))void command('eventDelete',{id:String(item.id)})
    for(const item of next)if(!createdEvents.some(e=>e.id===item.id)){const date=`${item.year}-${String(item.month+1).padStart(2,'0')}-${String(item.date).padStart(2,'0')}`;void command('eventAdd',{event:{id:String(item.id),title:item.title,category:item.category,startAt:new Date(`${date}T${item.startTime}:00`).getTime(),endAt:new Date(`${date}T${item.endTime}:00`).getTime()}})}
  }
  const [deletedStaticDates, setDeletedStaticDates] = useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem('saturday-calendar-deleted')||'[]')}catch{return []}})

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
  useEffect(()=>{
    const receive=(event:Event)=>{
      const item=(event as CustomEvent<{id:string;title:string;startAt:number|null;dueAt:number|null;duration:number}>).detail
      const at=item.startAt??item.dueAt
      if(!item.title||!at)return
      const start=new Date(at),end=new Date(item.dueAt??at+item.duration*60000)
      const endValue=end.getTime()<=at?new Date(at+Math.max(1,item.duration)*60000):end
      const hhmm=(date:Date)=>`${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`
      setCreatedEvents(current=>current.some(value=>String(value.id)===item.id)?current:[...current,{id:item.id as unknown as number,year:start.getFullYear(),month:start.getMonth(),date:start.getDate(),title:item.title,category:'工作',startTime:hhmm(start),endTime:hhmm(endValue)}])
      setVisibleMonthOffset((start.getFullYear()-2026)*12+start.getMonth()-5)
    }
    window.addEventListener('saturday-add-calendar',receive)
    return()=>window.removeEventListener('saturday-add-calendar',receive)
  },[])
  useEffect(()=>{localStorage.setItem('saturday-calendar-deleted',JSON.stringify(deletedStaticDates))},[deletedStaticDates])
  const [eventError,setEventError]=useState('')
  const taskEvents=tasks.filter(task=>!task.isCompleted&&taskDate(task)).map(task=>{
    const end=new Date(taskDate(task)!)
    const sameDayStart=task.plannedAt&&new Date(task.plannedAt).toDateString()===end.toDateString()?task.plannedAt:null
    const start=new Date(sameDayStart??Math.max(new Date(end.getFullYear(),end.getMonth(),end.getDate()).getTime(),end.getTime()-(task.duration??30)*60000))
    const hhmm=(date:Date)=>`${String(date.getHours()).padStart(2,'0')}:${String(date.getMinutes()).padStart(2,'0')}`
    return {id:task.id,year:end.getFullYear(),month:end.getMonth(),date:end.getDate(),title:`${task.plannedAt?'执行':'截止'} · ${task.title}`,category:task.category,startTime:hhmm(start),endTime:hhmm(end)}
  }).filter(task=>!createdEvents.some(event=>String(event.id)===task.id))
  const allEvents=[...createdEvents,...taskEvents]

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
  const staticEvents: Record<string, string> = {}
  const selectedDateKey =
    composerDate === null ? '' : `${visibleYear}-${visibleMonth}-${composerDate}`

  const closeComposer = () => {
    if (isComposerClosing) return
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
        : setCreatedEvents((current) => current.filter((event) => event.id !== item.id)),
    })),
  ]
  const selectedTime = activeTimeField === 'end' ? eventEndTime : eventTime
  const [selectedHour = '00', selectedMinute = '00'] = selectedTime.split(':')
  const updateSelectedTime = (value: string) => {
    if (activeTimeField === 'end') setEventEndTime(value)
    else setEventTime(value)
  }

  return (
    <section className="calendar-panel" aria-label="日历面板">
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

              <div className="existing-event-list">
                {selectedEvents.map((item) => (
                  <article
                    className={`existing-event-card ${item.isPast ? 'is-past' : ''}`}
                    key={item.id}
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
                      onClick={() => {
                        item.onDelete()
                        if (selectedEvents.length === 1) closeComposer()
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
                  disabled={!eventTitle.trim()}
                  onClick={() => {
                    if (composerDate === null || !eventTitle.trim()) return
                    if(eventEndTime<=eventTime){setEventError('截止时间需要晚于起始时间。');return}
                    setEventError('')
                    setCreatedEvents((current) => [
                      ...current,
                      {
                        id: Date.now(),
                        year: visibleYear,
                        month: visibleMonth,
                        date: composerDate,
                        title: eventTitle.trim(),
                        category: eventCategory,
                        startTime: eventTime,
                        endTime: eventEndTime,
                      },
                    ])
                    closeComposer()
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

const prototypeTodos: NativeTask[] = todoItems.map((item,index)=>({
  id:`prototype-todo-${index+1}`,title:item.title,category:item.category,time:item.time,
  plannedTime:item.time,priority:'normal',isCompleted:false,
  rhythm:index===0?'red':'yellow',
  duration:index===0?15:index===1?150:30,
}))
function withPrototypeTodos(tasks:NativeTask[]):NativeTask[]{
  return [...prototypeTodos.map(example=>{
    const saved=tasks.find(task=>task.id===example.id||task.title===example.title)
    return saved?{...example,...saved,plannedTime:saved.plannedTime??example.plannedTime,rhythm:saved.rhythm??example.rhythm}:example
  }),...tasks.filter(task=>!prototypeTodos.some(example=>example.id===task.id||example.title===task.title))]
}

function TodoPanel({ tasks,onSave }: { tasks: NativeTask[];onSave:(task:NativeTask,originalTitle:string)=>void }) {
  const [startedTask, setStartedTask] = useState<string | null>(null)
  const [editingId,setEditingId]=useState<string|null>(null)
  const [taskRhythms,setTaskRhythms]=useState<Record<string,'green'|'yellow'|'red'>>({})
  const editingTask=tasks.find(task=>task.id===editingId)
  const begin=(task:NativeTask)=>{
    setStartedTask(task.id)
    window.dispatchEvent(new CustomEvent('saturday-start',{detail:task}))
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
        {!visibleItems.length && <p className="todo-empty" style={{padding:24,color:'#747c76'}}>暂无待办，从“添加”或桌宠对话开始。</p>}
        {visibleItems.map((item, index) => (
          <article
            className={`todo-item todo-item-${index + 1}`}
            key={item.id}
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
                <button type="button" className={`todo-focus-dot todo-focus-dot-${rhythm} ${(taskRhythms[item.id]??item.rhythm??'yellow')===rhythm?'is-selected':''}`}
                  aria-label={`${item.title}：${rhythm==='green'?'缓和':rhythm==='yellow'?'适中':'紧急'}节奏`}
                  aria-pressed={(taskRhythms[item.id]??item.rhythm??'yellow')===rhythm}
                  key={`${item.id}-${rhythm}`} onClick={event=>{event.stopPropagation();setTaskRhythms(current=>({...current,[item.id]:rhythm}));onSave({...item,rhythm},item.title)}}/>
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
    {editingTask&&<TodoDetailCard task={editingTask} onClose={()=>setEditingId(null)} onSave={(task,originalTitle)=>{onSave(task,originalTitle);setEditingId(null)}} onStart={(task,originalTitle)=>{onSave(task,originalTitle);setEditingId(null);begin(task)}}/>}
  </>
}

function RecognitionPanel({onCourseReview,initialStatus='',initialPlatform='微信',pending=0,onOpenInbox}:{onCourseReview:(items:CourseReviewItem[],partial:boolean)=>void;initialStatus?:string;initialPlatform?:string;pending?:number;onOpenInbox:()=>void}) {
  const [application,setApplication]=useState(initialPlatform)
  const [chatWindows,setChatWindows]=useState<{id:string;name:string}[]>([])
  const [windowId,setWindowId]=useState(''),[conversation,setConversation]=useState('')
  useEffect(()=>{const receive=(event:Event)=>{const d=(event as CustomEvent).detail;if(d.platform!==application)return;setChatWindows(d.windows??[]);setWindowId('');setStatus(d.message??'')};window.addEventListener('saturday-chat-windows',receive);return()=>window.removeEventListener('saturday-chat-windows',receive)},[application])
  const [status,setStatus]=useState(initialStatus)
  useEffect(()=>{if(initialStatus){setApplication(initialPlatform);setStatus(initialStatus)}},[initialStatus,initialPlatform])
  const [courseBusy,setCourseBusy]=useState(false)
  const coursePending=useRef<CourseReviewItem[]>([])
  const coursePartial=useRef(false)
  const courseRequest=useRef<string|null>(null)
  const [selectedDate,setSelectedDate]=useState(()=>{const date=new Date();date.setDate(date.getDate()-3);return date})
  const [selectedTime,setSelectedTime]=useState('10:00')
  useEffect(()=>{
    const statusHandler=(event:Event)=>{const message=(event as CustomEvent<{message:string}>).detail?.message;if(message){setStatus(message);if(/已打开|失败|失效|无法|重试/.test(message))setCourseBusy(false)}}
    const dataHandler=(event:Event)=>{
      const payload=(event as CustomEvent<{items:unknown[];total:number;partial?:boolean}>).detail
      const homework=courseHomeworkForReview(payload?.items)
      coursePending.current=homework
      coursePartial.current=Boolean(payload?.partial)
      if(!homework.length){setCourseBusy(false);onCourseReview([],coursePartial.current);setStatus(coursePartial.current?'暂未找到本学期待办作业；部分课程名称未能读取，可稍后重试。':'首页待办中没有本学期的作业。');return}
      const id=crypto.randomUUID();courseRequest.current=id
      setStatus(`找到 ${homework.length} 项待办作业，正在准备核对卡片…`)
      nativePost('courseAnalyze',{id,model:localStorage.getItem('saturday-ai-model')||'deepseek-flash',text:'请为畅课首页待办中的作业估计用时；不要猜测完成状态或截止时间。',courseItems:homework.slice(0,40)})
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
  const dateValue=`${selectedDate.getFullYear()}-${String(selectedDate.getMonth()+1).padStart(2,'0')}-${String(selectedDate.getDate()).padStart(2,'0')}`
  const startScan=()=>{
    const bridge=(window as any).webkit?.messageHandlers?.saturday
    if(!bridge){setStatus('请在桌面应用中扫描。');return}
    if(!windowId||!conversation.trim()){setStatus('请选择目标窗口并填写当前会话名称。');return}
    const [hour,minute]=selectedTime.split(':').map(Number)
    const since=new Date(selectedDate.getFullYear(),selectedDate.getMonth(),selectedDate.getDate(),hour,minute).getTime()
    if(!Number.isFinite(since)){setStatus('请填写有效的起始日期和时间。');return}
    if(since>Date.now()){setStatus('起始时间不能晚于现在。');return}
    setStatus('正在整理当前聊天，可随时停止。')
    nativePost('scanApplication',{application,since,windowId,conversation:conversation.trim(),focusRhythm:null})
  }
  return <section className="recognition-panel recognition-flow" aria-label="识别设置">
    <header><h1>识别设置</h1><p>选择来源，核对范围，再整理为待确认事项。</p></header>
    <section className="recognition-source" aria-label="识别来源">
      <h2>选择平台</h2><label>识别平台<select aria-label="选择识别平台" value={application} onChange={event=>{setApplication(event.target.value);setWindowId('');setChatWindows([]);setStatus('')}}>{['微信','QQ','飞书','畅课'].map(name=><option key={name}>{name}</option>)}</select></label>
    </section>
    {application==='畅课'?<section className="recognition-course" aria-label="畅课作业">
      <h2>畅课作业</h2><p className="recognition-card-help">只读取首页「待办事项」中{currentAcademicTermLabel()}的作业，整理后请到项目中核对。</p>
      <div className="recognition-flow-actions"><button type="button" onClick={()=>{setStatus('正在打开畅课…');setCourseBusy(true);nativePost('courseOpen')}}>打开畅课并登录</button><button type="button" className="recognition-primary" disabled={courseBusy} onClick={()=>{setStatus('正在读取首页待办作业…');setCourseBusy(true);nativePost('courseScan')}}>整理作业</button></div>
    </section>:<>
      <section className="recognition-target" aria-label="聊天来源">
        <div className="recognition-source-line"><h2>聊天来源</h2><button type="button" onClick={()=>nativePost('chatWindows',{application})}>刷新聊天窗口</button></div>
        <label>目标窗口<select aria-label="目标聊天窗口" value={windowId} onChange={event=>setWindowId(event.target.value)}><option value="">请选择窗口</option>{chatWindows.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>当前会话名称<input aria-label="当前会话名称" value={conversation} onChange={event=>setConversation(event.target.value)} placeholder="填写窗口内显示的聊天或群名称"/></label>
        <p className="recognition-card-help">仅整理所选窗口中已加载的聊天内容，请保持当前会话打开。</p>
      </section>
      <section className="recognition-range" aria-label="识别时间范围">
        <h2>识别时间范围</h2><p className="recognition-card-help">选择开始整理的日期与时间。</p>
        <div className="recognition-range-fields"><label>起始日期<input type="date" aria-label="识别起始日期" value={dateValue} onChange={event=>{if(event.target.value)setSelectedDate(new Date(`${event.target.value}T00:00:00`))}}/></label><label>起始时间<input type="time" aria-label="识别起始时间" value={selectedTime} onChange={event=>setSelectedTime(event.target.value)}/></label></div>
        <div className="recognition-flow-actions"><button type="button" className="recognition-primary" onClick={startScan}>开始整理</button><button type="button" onClick={()=>nativePost('stopChatScan')}>停止整理</button></div>
      </section>
    </>}
    <p className="recognition-feedback" role="status">{status||(application==='畅课'?'由你手动登录，不读取密码，也不代替你提交作业。':'请先刷新窗口，选择来源后开始整理。')}</p>
    {pending>0&&<button className="recognition-review-link" type="button" onClick={onOpenInbox}><span>识别到 <b>{pending}</b> 项待确认</span><em>去确认 →</em></button>}
  </section>
}

function AddTodoPanel({ onAdd }: { onAdd: (task: Record<string, unknown>) => void }) {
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
  const [projects] = useState(projectChoices)
  const [projectName, setProjectName] = useState(() => projects[0]?.name ?? '不属于项目')
  const [added, setAdded] = useState('')
  const [focusRhythm, setFocusRhythm] = useState(0)
  const [isDeadlineOpen, setDeadlineOpen] = useState(false)
  const [deadlineDay, setDeadlineDay] = useState(deadlineDates[0])
  const [deadlineTime, setDeadlineTime] = useState('10:00')
  const [duration, setDuration] = useState('50')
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
    <p className="add-todo-intro">选好项目，加好后会出现在项目面板里</p>
    <section className="add-todo-card task-name-card">
      <input aria-label="待办事项" placeholder="添加一件要做的事..." value={taskName} onChange={event=>setTaskName(event.target.value)}/>
      <div className="task-category-dropdown"><Dropdown label="归属项目" value={projectName} options={[...projects.map(p=>p.name),'不属于项目']} onChange={setProjectName}/></div>
    </section>
    <section className="add-todo-card focus-rhythm-card">
      <h2>专注节奏</h2><p>{rhythmOptions[focusRhythm].label}</p>
      <span className="add-todo-dots" aria-label="专注节奏">{rhythmOptions.map((option,index)=><button className={['add-focus-dot',`add-focus-dot-${option.color}`,focusRhythm===index?'is-selected':''].filter(Boolean).join(' ')} type="button" aria-label={option.label} aria-pressed={focusRhythm===index} key={option.color} onClick={()=>setFocusRhythm(index)}/>)}</span>
    </section>
    <section className="add-todo-card deadline-card">
      <h2>截止时间</h2><p>填写近三天ddl，AI 帮你规划</p>
      <button className="deadline-day" type="button" onClick={()=>setDeadlineOpen(open=>!open)}>{deadlineDay}</button>
      <button className="deadline-time" type="button" onClick={()=>setDeadlineOpen(open=>!open)}>{deadlineTime}</button>
    </section>
    {isDeadlineOpen&&<section className="deadline-editor" aria-label="选择截止时间">
      <div className="deadline-editor-date"><span>选择日期</span><div className="deadline-days">{deadlineDates.map(day=><button className={deadlineDay===day?'is-selected':''} type="button" key={day} onClick={()=>setDeadlineDay(day)}>{day}</button>)}</div></div>
      <div className="deadline-editor-time"><span>选择时间</span><div className="deadline-time-viewport"><div className="deadline-time-picker" aria-label="截止时间选择" ref={deadlineTimePickerRef}>{deadlineTimes.map(time=><button className={deadlineTime===time?'is-selected':''} type="button" key={time} onClick={()=>{setDeadlineTime(time);setDeadlineOpen(false)}}>{time}</button>)}</div></div></div>
    </section>}
    <section className="add-todo-card duration-card">
      <h2>预计用时</h2><p>预估任务所需时间</p>
      <input className="duration-value" aria-label="预计用时" inputMode="numeric" pattern="[0-9]*" value={isDurationEditing?duration:formattedDuration} onFocus={()=>setDurationEditing(true)} onBlur={()=>setDurationEditing(false)} onChange={event=>setDuration(event.target.value.replace(/\D/g,'').slice(0,3))}/>
    </section>
    <button className="add-todo-confirm" type="button" disabled={!taskName.trim()} onClick={()=>{const project=projects.find(p=>p.name===projectName);onAdd({title:taskName.trim(),projectId:project?.id??'',deadlineDay,deadlineTime,duration:Number(duration||0),rhythm:focusRhythm});setAdded(project?'':`已加入「${taskName.trim()}」`);setTaskName('')}}>确认</button>
    {added&&<p className="add-todo-feedback" role="status">{added}</p>}
  </section>
}
type SettingRow = { label: string; detail: string; type: 'switch' | 'choice' | 'input'; options?: string[]; value?: string | boolean }
const settingPages: Array<{ name: string; description: string; rows: SettingRow[] }> = [
  {
    name: '个人偏好',
    description: '星期六怎么称呼你、怎么给你排任务。',
    rows: [
      { label: '用户称呼', detail: '星期六该怎么称呼你', type: 'input' },
      { label: '做事风格', detail: '影响建议的节奏和语气', type: 'choice', options: ['尽快推进', '稳步安排', '弹性一点'], value: '弹性一点' },
    ],
  },
  {
    name: '桌宠与外观',
    description: '桌宠和悬浮栏的显示方式。',
    rows: [
      { label: '显示桌宠', detail: '关掉后只留悬浮栏', type: 'switch', value: true },
      { label: '桌宠大小', detail: '改完马上能看到', type: 'choice', options: ['小', '中', '大'], value: '中' },
      { label: '动效', detail: '关掉后减少装饰动画', type: 'switch', value: true },
    ],
  },
  { name: '作业来源', description: '授权一个作业网站，定时读取作业线索。', rows: [] },
  { name: 'AI 模型', description: '连接你自己的模型服务。', rows: [] },
]

function SettingsPanel() {
  const [active, setActive] = useState(settingPages[0].name)
  const values = usePreferences()
  const page = settingPages.find((item) => item.name === active) ?? settingPages[0]
  const get = (row: SettingRow) => values[row.label] ?? row.value
  return (
    <section className="settings-panel sp-panel" aria-label="设置">
      <nav className="sp-side" aria-label="设置分类">
        <img className="sp-logo" src={`${assetPathPrefix}/projects/saturday-logo.svg`} alt="星期六" />
        <div className="sp-nav">
          {settingPages.map((item) => (
            <button type="button" key={item.name} className={item.name === active ? 'is-active' : ''} aria-current={item.name === active ? 'page' : undefined} onClick={() => setActive(item.name)}>
              {item.name}
            </button>
          ))}
        </div>
        <QuitButton />
      </nav>
      <main className="sp-main" key={page.name}>
        <header className="sp-head">
          <h1>{page.name}</h1>
          <p>{page.description}</p>
        </header>
        <div className="sp-body">
          {page.name === '桌宠与外观' && <DisplaySettings />}
          {page.name === '作业来源' && <div className="sp-tile sp-embed"><SourceSettings /></div>}
          {page.name === 'AI 模型' && <div className="sp-tile sp-embed"><AISettings /></div>}
          {page.rows.length > 0 && (
            <div className="sp-tile">
              {page.rows.map((row) => (
                <div className={`sp-row is-${row.type}`} key={row.label}>
                  <div className="sp-copy">
                    <h3>{row.label}</h3>
                    <p>{row.detail}</p>
                  </div>
                  {row.type === 'switch' && (
                    <button type="button" className={`sp-switch ${get(row) ? 'is-on' : ''}`} role="switch" aria-label={row.label} aria-checked={Boolean(get(row))} onClick={() => savePreference(row.label, !get(row))}>
                      <span />
                    </button>
                  )}
                  {row.type === 'choice' && (
                    <div className="sp-choice" role="group" aria-label={row.label}>
                      {row.options?.map((option) => (
                        <button type="button" key={option} className={get(row) === option ? 'is-selected' : ''} aria-pressed={get(row) === option} onClick={() => savePreference(row.label, option)}>
                          {option}
                        </button>
                      ))}
                    </div>
                  )}
                  {row.type === 'input' && (
                    <input className="sp-input" aria-label={row.label} placeholder="例如：同学" value={String(get(row) ?? '')} onChange={(event) => savePreference(row.label, event.target.value)} />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </section>
  )
}

export default function App() {
  const {activePanel,requestedPanel,setActivePanel,closing} = usePanelTransition()
  const [pinned,setPinned]=useState(()=>localStorage.getItem('saturday-window-pinned')!=='false')
  useEffect(()=>{localStorage.setItem('saturday-window-pinned',String(pinned));nativePost('setWindowPinned',{value:pinned})},[pinned])
  const floating = useFloatingDrag(.46,{x:40,y:70})
  const [expanded,setExpanded]=useState(false)
  const [edgeHidden,setEdgeHidden]=useState(false)
  const [edgePopping,setEdgePopping]=useState(false)
  const hideTimer=useRef<ReturnType<typeof setTimeout>|null>(null)
  const popTimer=useRef<ReturnType<typeof setTimeout>|null>(null)
  const keepVisible=()=>{if(hideTimer.current)clearTimeout(hideTimer.current)}
  const reveal=()=>{
    keepVisible()
    if(!edgeHidden)return
    setExpanded(false);setActivePanel(null);setEdgeHidden(false);setEdgePopping(true)
    if(popTimer.current)clearTimeout(popTimer.current)
    popTimer.current=setTimeout(()=>setEdgePopping(false),720)
  }
  // Dismiss only on an explicit outside click, never while crossing the rail/panel gap.
  const dismiss=()=>{if(floating.dragging||edgePopping)return;keepVisible();setExpanded(false);setActivePanel(null);if(floating.dock)hideTimer.current=setTimeout(()=>setEdgeHidden(true),680)}
  useEffect(()=>installScreenBridge(),[])
  useEffect(()=>installPopoverBounds(),[])
  useEffect(()=>{document.documentElement.classList.toggle('reduce-app-motion',readPreferences()['动效']===false)},[])
  useEffect(()=>{const outside=(event:PointerEvent)=>{if(!(event.target as Element).closest('.prototype-layout,.edge-recall,.companion-root,.project-dialog-layer,.project-date-popover'))dismiss()};window.addEventListener('pointerdown',outside);return()=>window.removeEventListener('pointerdown',outside)},[floating.dock,floating.dragging,edgePopping])
  useEffect(()=>{const nativeOutside=()=>{if(activePanel!=='projects')dismiss()};window.addEventListener('saturday-outside-click',nativeOutside);return()=>window.removeEventListener('saturday-outside-click',nativeOutside)},[activePanel,floating.dock,floating.dragging,edgePopping])
  useEffect(()=>{if(floating.dragging){keepVisible();setEdgeHidden(false)}},[floating.dragging])
  useEffect(()=>()=>{if(hideTimer.current)clearTimeout(hideTimer.current);if(popTimer.current)clearTimeout(popTimer.current)},[])
  const {snapshot: workspaceSnapshot} = useWorkspace()
  const nativeTasks = workspaceSnapshot.tasks
  const toIncoming=(item:CourseReviewItem):IncomingItem=>{const chat=item.origin==='chat';const platform=item.platform||(chat?'聊天':'畅课');return {id:`${chat?'chat':'changke'}:${item.id}`,title:item.title.replace(/^[\s，,、；;：:。.!！?？]+/u,''),due:item.dueDate||'',dueTime:item.dueTime,estimate:item.duration||30,source:chat?'聊天识别':'畅课识别',origin:[platform,item.course].filter(Boolean).join(' · '),sourceName:item.course||''}}
  const [inboxNotice,setInboxNotice]=useState(0)
  // 旧版核对队列里没处理完的事项，一次性搬进项目面板的待确认事项
  useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem('saturday-course-review-v1')||'[]');if(Array.isArray(saved)&&saved.length){pushPending(saved.map(toIncoming));setInboxNotice(saved.length)}}catch{/* ignore */}localStorage.removeItem('saturday-course-review-v1')},[])

  const [courseReviewPartial,setCourseReviewPartial]=useState(false)
  const [courseReviewFeedback,setCourseReviewFeedback]=useState('')
  const [reviewFeedbackPlatform,setReviewFeedbackPlatform]=useState('微信')
  const showInboxNotice=(count:number,platform:string)=>{setReviewFeedbackPlatform(platform);setInboxNotice(count);setCourseReviewFeedback(count?'':'这次没有识别到需要处理的事项。');setEdgeHidden(false);setExpanded(true);setActivePanel('recognition')}
  const receiveCourseReview=useCallback((items:CourseReviewItem[],partial:boolean)=>{setCourseReviewPartial(partial);pushPending(items.filter(item=>item.reviewStatus!=='已提交').map(toIncoming));showInboxNotice(items.length,'畅课')},[])
  useEffect(()=>{
    const receiveChatReview=(event:Event)=>{
      const payload=(event as CustomEvent<{platform?:string;sourceName?:string;chatKind?:'single'|'group';suggestions?:string[];note?:string}>).detail
      const platform=payload?.platform||'聊天'
      setReviewFeedbackPlatform(platform)
      const suggestions=Array.isArray(payload?.suggestions)?payload.suggestions:[]
      const scanId=crypto.randomUUID()
      const items:CourseReviewItem[]=suggestions.flatMap(line=>{
        const clean=line.trim().replace(/^[\s，,、；;：:。.!！?？]+/u,'').trim()
        if(!clean)return []
        const parsed=extractTasks(clean)[0]
        const deadline=parseChatDeadline(clean)
        const title=parsed?.title||clean.replace(/@\s*(所有人|全体成员)/g,'').trim()
        const id=`chat:${platform}:${clean}`
        return [{id,title,course:payload?.sourceName?.trim()||'',platform,chatKind:payload?.chatKind==='group'?'group':'single',scanId,type:'聊天任务',status:'待处理',dueRaw:'',description:clean,
          reviewStatus:'未提交' as const,dueAt:deadline.dueAt,dueDate:deadline.dueDate,dueTime:deadline.dueTime,duration:parsed?.duration||30,kind:'homework' as const,origin:'chat' as const}]
      })
      if(!items.length){setCourseReviewFeedback(payload?.note||'这次没有识别到明确的待办。');setEdgeHidden(false);setExpanded(true);setActivePanel('recognition');return}
      pushPending(items.map(toIncoming));showInboxNotice(items.length,platform)
    }
    window.addEventListener('saturday-chat-review',receiveChatReview)
    return()=>window.removeEventListener('saturday-chat-review',receiveChatReview)
  },[nativeTasks])
  useEffect(()=>{
    const open=()=>{setEdgeHidden(false);setExpanded(true);setActivePanel('projects')}
    window.addEventListener(INBOX_OPEN,open)
    return()=>{window.removeEventListener(INBOX_OPEN,open)}
  })
  useLayoutEffect(()=>{
    if(!activePanel||window.matchMedia('(prefers-reduced-motion: reduce)').matches||document.documentElement.classList.contains('reduce-app-motion'))return
    const root=floating.elementRef.current
    const selector={task:'.task-window',calendar:'.calendar-panel',todo:'.todo-panel',recognition:'.recognition-panel',add:'.add-todo-panel',settings:'.settings-panel',projects:'.pp-panel'}[activePanel]
    const target=root?.querySelector<HTMLElement>(selector)
    if(!root||!target)return
    const context=gsap.context(()=>{
      gsap.fromTo(target,{x:floating.dock==='right'?10:-10,scale:.985},{x:0,scale:1,duration:.3,ease:'power3.out',overwrite:'auto',clearProps:'transform'})
    },root)
    return()=>context.revert()
  },[activePanel])
  const [projectPosition,setProjectPosition]=useState({left:0,top:0})
  useLayoutEffect(()=>{
    if(activePanel!=='projects')return
    const place=()=>{
      const rail=floating.elementRef.current?.querySelector('.floating-controls')?.getBoundingClientRect()
      const panel=document.querySelector<HTMLElement>('.project-dialog-layer')
      if(!rail||!panel)return
      const width=panel.getBoundingClientRect().width
      const right=rail.right+40, left=rail.left-40-width
      setProjectPosition({left:right+width<=window.innerWidth-16?right:left>=16?left:Math.max(16,(window.innerWidth-width)/2),top:Math.max(0,Math.min(rail.top-24,window.innerHeight-panel.getBoundingClientRect().height))})
    }
    place();window.addEventListener('resize',place)
    return()=>window.removeEventListener('resize',place)
  },[activePanel,floating.position.x,floating.position.y,expanded])
  const [calendarTarget,setCalendarTarget]=useState<CalendarTarget>(null)
  const openCalendar=(at:number)=>{keepVisible();setEdgeHidden(false);setEdgePopping(false);setExpanded(true);setCalendarTarget({at,token:Math.random()});setActivePanel('calendar')}
  const addTasks=(items:Task[])=>{updateNativeTasks(current=>[...current,...items.filter(item=>!current.some(task=>task.id===item.id))])}
  const saveTask=(task:NativeTask,_originalTitle:string)=>{updateNativeTasks(current=>current.map(item=>item.id===task.id?{...item,...task}:item))}
  const deleteTask=(id:string)=>{updateNativeTasks(current=>current.filter(task=>task.id!==id))}

  return (
    <main className="task-prototype">
      <CompactCompanion tasks={nativeTasks} add={addTasks} complete={id=>{void command('complete',{id})}} openTodos={()=>{setExpanded(true);setActivePanel('todo')}} openCalendar={openCalendar} focusMode={false} />
      <div ref={floating.elementRef} className={`prototype-layout gsap-motion ${expanded?'rail-expanded':''} ${floating.dock?`dock-${floating.dock}`:''} ${edgeHidden?'is-edge-hidden':''} ${edgePopping?'edge-is-popping':''} ${floating.dragging?'is-dragging':''} ${closing?'panel-is-closing':''}`} style={{left:floating.position.x,top:floating.position.y}} onMouseEnter={keepVisible} onFocus={keepVisible}>
        <section className="floating-controls" aria-label={expanded?'悬浮工具列表':'悬浮工具列表：点击展开'} tabIndex={0} onKeyDown={event=>{if(event.target===event.currentTarget&&(event.key==='Enter'||event.key===' ')){event.preventDefault();if(!edgePopping)setExpanded(value=>!value)}}} onDragStart={event=>event.preventDefault()} {...floating.handlers} onClickCapture={event=>{
          floating.handlers.onClickCapture(event)
          if(event.defaultPrevented)return
          if(edgePopping||!expanded){event.preventDefault();event.stopPropagation();if(!edgePopping)setExpanded(true)}
        }}>
          <div className="floating-list">
            <button
              className={`icon-button settings-button ${
                ['task', 'recognition', 'add'].includes(activePanel ?? '')
                  ? 'is-active'
                  : ''
              }`}
              type="button"
              aria-label="主要功能"
              aria-pressed={['task', 'recognition', 'add'].includes(
                activePanel ?? '',
              )}
              onClick={() => {setActivePanel(requestedPanel==='recognition'?null:'recognition')}}
            >
              <img src={`${assetPathPrefix}/e7bcd.svg`} alt="" />
            </button>

            <button
              className={`icon-button calendar-button ${
                activePanel === 'projects' ? 'is-active' : ''
              }`}
              type="button"
              aria-label="项目"
              tabIndex={expanded?0:-1}
              aria-pressed={activePanel === 'projects'}
              onClick={() => setActivePanel(requestedPanel==='projects'?null:'projects')}
            >
              <img src={`${assetPathPrefix}/project-entry.svg`} alt="" />
            </button>

            <button type="button" className="icon-button extra-rail is-todo" aria-label="今日待办" title="今日待办" tabIndex={expanded?0:-1} onClick={()=>setActivePanel('todo')}><svg viewBox="0 0 24 24"><path d="m3 6 2 2 4-4M12 6h9M3 13h5m4 0h9M3 20h5m4 0h9"/></svg></button>
            <button type="button" className="icon-button extra-rail is-calendar" aria-label="日历" title="日历" tabIndex={expanded?0:-1} onClick={()=>setActivePanel('calendar')}><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 11h18"/></svg></button>
            <button type="button" className="icon-button extra-rail is-add-task" aria-label="添加待办" title="添加待办" tabIndex={expanded?0:-1} onClick={()=>setActivePanel('add')}><svg viewBox="0 0 24 24"><path d="M12 4v16M4 12h16"/></svg></button>

            <button className={`slider-control ${pinned?'is-top':'is-bottom'}`} type="button" role="switch" aria-label="窗口置顶" aria-checked={pinned} title={pinned?'已锁定在最前，点击取消':'点击锁定在最前'} onClick={()=>setPinned(value=>!value)}>
              <span className="slider-track" aria-hidden="true"><span className="slider-thumb" /></span>
            </button>
          </div>

          <button
            className="round-action"
            type="button"
            aria-label="圆形悬浮按钮"
            tabIndex={expanded?0:-1}
            onClick={() => setActivePanel('settings')}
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

            </section>
          </section>
        )}
        {
          <section className="recognition-dialog-layer" aria-label="识别设置悬浮窗" style={{display:activePanel==='recognition'?'':'none'}} aria-hidden={activePanel!=='recognition'}>
            {<RecognitionPanel onCourseReview={receiveCourseReview} initialStatus={courseReviewFeedback} initialPlatform={reviewFeedbackPlatform} pending={inboxNotice} onOpenInbox={()=>{setInboxNotice(0);openInbox()}}/>}
          </section>
        }
        {activePanel==='todo'&&<section className="todo-dialog-layer"><TodoPanel tasks={nativeTasks} onSave={saveTask}/></section>}
        {activePanel==='calendar'&&<section className="calendar-dialog-layer"><CalendarPanel tasks={nativeTasks} target={calendarTarget} onDeleteTask={deleteTask}/></section>}
        {activePanel==='add'&&<section className="add-todo-dialog-layer"><AddTodoPanel onAdd={data=>{
          const dates=Array.from({length:3},(_,offset)=>{const d=new Date();d.setDate(d.getDate()+offset);return d})
          const due=dates.find(d=>`${d.getMonth()+1}月${d.getDate()}日`===data.deadlineDay)??new Date()
          const [h,m]=String(data.deadlineTime||'23:59').split(':').map(Number);due.setHours(h,m,0,0)
          const task={id:crypto.randomUUID(),title:String(data.title),projectId:data.projectId?String(data.projectId):null,category:'学习',time:'待安排',priority:'normal' as const,isCompleted:false,dueAt:+due,duration:Number(data.duration)||undefined,rhythm:(['green','yellow','red'] as const)[Number(data.rhythm)||0]}
          updateNativeTasks(tasks=>[...tasks,task])
        }}/></section>}
        {activePanel === 'settings' && (
          <section className="settings-dialog-layer" aria-label="设置悬浮窗">
            <SettingsPanel />
          </section>
        )}
      </div>
      <section className="project-dialog-layer" aria-label="项目面板悬浮窗" style={{left:projectPosition.left,top:projectPosition.top}} hidden={activePanel!=='projects'}><ProjectPanel /></section>
      {edgeHidden&&floating.dock&&<button className={`edge-recall edge-${floating.dock}`} style={{top:floating.position.y*.46+40}} aria-label="展开悬浮栏" onMouseEnter={reveal} onClick={reveal}>{floating.dock==='left'?'›':'‹'}</button>}

    </main>
  )
}
