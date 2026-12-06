import { ProjectTools } from '../components/ProjectTools'
import { getWorkspace, useWorkspace, setProjects, editCandidate, ignoreCandidate, acceptCandidate, startExecution, endExecution } from '../services/workspace'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './projects.css'
// @ts-ignore Registry component is supplied as JavaScript.
import JellyRadio from './JellyRadio'
import { DatePicker } from './DatePicker'
import {
  type Activity,
  type Project,
  type PendingTask,
  type ProjectStatus,
  type Selection,
  type ViewKey,
  TODAY,
  adjustTaskCompletion,
  createProject,
  shortDate,
  formatMinutes,
  projectRoles,
  splitName,
  todayWeekday,
  nowLabel,
  projectTypes,
  seedProjects,
  seedFilmProjectOnce,
  uid,
} from './data'
import type { ConfirmOptions, PanelCtx } from './context'
import { Dots, Empty } from './ui'
import { Icon } from './icons'
import { Overview } from './Overview'
import { ChipPicker } from './ChipPicker'
import { ProjectCalendar } from './ProjectCalendar'
import { Contributions } from './Contributions'
import { Materials } from './Materials'
import { Interview } from './Interview'
import { DetailPanel } from './DetailPanel'
import { useJelly } from './useJelly'
import Shredder from './Shredder'
import { createPortal } from 'react-dom'
import { InlineEdit } from './InlineEdit'
import { INBOX_ADD, INBOX_OPEN, PROJECT_ADD, acceptToTodo, takePending, takeProjectAdds, type IncomingItem } from '../inboxBridge'

const projectAssets = './assets/projects'

const navItems: Array<{ key: ViewKey; label: string; short: string; hint: string }> = [
  { key: 'overview', label: '项目概览', short: '概览', hint: '' },
  { key: 'contribution', label: '成果整理', short: '贡献', hint: '' },
  { key: 'materials', label: '材料分析', short: '材料', hint: '' },
  { key: 'interview', label: '模拟答辩', short: '面试', hint: '' },
]

type ProjectForm = {
  name: string
  type: string
  intro: string
  deadline: string
  status: ProjectStatus
}

const blankForm = (): ProjectForm => ({ name: '', type: '课程项目', intro: '', deadline: '', status: '进行中' })

export function ProjectPanel() {
  const {projects, loose, active: execution} = useWorkspace()
  const [toolsOpen,setToolsOpen]=useState(false)
  useEffect(()=>{const open=()=>setToolsOpen(true);window.addEventListener('saturday-project-tools',open);return()=>window.removeEventListener('saturday-project-tools',open)},[])
  const [openId, setOpenId] = useState<string | null>(null)
  const projectsRef = useRef(projects)
  projectsRef.current = projects
  const looseRef = useRef(loose)
  looseRef.current = loose
  const [freshIds, setFreshIds] = useState<string[]>([])
  const freshTimer = useRef(0)
  useEffect(() => () => window.clearTimeout(freshTimer.current), [])
  useEffect(()=>{const open=()=>setOpenId(null);window.addEventListener(INBOX_OPEN,open);return()=>window.removeEventListener(INBOX_OPEN,open)},[])
  const [entered, setEntered] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setEntered(true), 600); return () => window.clearTimeout(t) }, [])
  const [views, setViews] = useState<Record<string, ViewKey>>({})
  const [selections, setSelections] = useState<Record<string, Selection>>({})
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'全部' | ProjectStatus>('全部')
  const [createForm, setCreateForm] = useState<ProjectForm | null>(null)
  const [createDraft, setCreateDraft] = useState<ProjectForm>(blankForm)
  const [toastText, setToastText] = useState<string | null>(null)
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const focus = execution ? {projectId: projects.find(p=>p.tasks.some(t=>t.id===execution.taskId))?.id ?? '', taskId: execution.taskId, startedAt: execution.startedAt} : null
  const toastTimer = useRef<number | undefined>(undefined)
  const holdTimer = useRef<number | undefined>(undefined)
  const holdReadyTimer = useRef<number | undefined>(undefined)
  const suppressCardClick = useRef(false)
  const [holdReadyId, setHoldReadyId] = useState<string | null>(null)
  const [holdingId, setHoldingId] = useState<string | null>(null)
  const [archivedFlashId, setArchivedFlashId] = useState<string | null>(null)

  useEffect(() => () => { window.clearTimeout(toastTimer.current); window.clearTimeout(holdTimer.current); window.clearTimeout(holdReadyTimer.current) }, [])


  // 列表页固定一行三张卡片：按面板宽度和两行高度算缩放，不随筛选结果变化
  const listScrollRef = useRef<HTMLDivElement>(null)
  const [cardScale, setCardScale] = useState(1)
  useLayoutEffect(() => {
    const el = listScrollRef.current
    const body = el?.parentElement
    if (!el || !body) return
    const measure = () => {
      const style = getComputedStyle(el)
      const bodyStyle = getComputedStyle(body)
      // 右侧「待确认事项」至少留 236px
      const width = body.clientWidth - parseFloat(bodyStyle.paddingRight) - parseFloat(style.paddingLeft) - 236 - 5
      const height = el.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
      const rows = 2
      const byWidth = width / (3 * 280 + 2 * 4)
      const byHeight = height / (rows * 245 + (rows - 1) * 14 + 18)
      setCardScale(Math.max(0.5, Math.min(1, byWidth, byHeight)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [openId])

  const toast = (message: string) => {
    setToastText(getWorkspace().pending ? '修改已提交，保存结果见左下角。' : message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastText(null), 2400)
  }

  const updateById = (id: string, fn: (project: Project) => Project) =>
    setProjects((current) => current.map((project) => (project.id === id ? fn(project) : project)))

  const cancelHold = () => { window.clearTimeout(holdTimer.current); window.clearTimeout(holdReadyTimer.current); setHoldingId(null); setHoldReadyId(null) }
  const startHold = (id: string) => {
    cancelHold()
    setHoldingId(id)
    setHoldReadyId(id)
    holdTimer.current = window.setTimeout(() => {
      suppressCardClick.current = true
      setProjects((current) => current.map((item) => item.id === id ? { ...item, status: item.status === '已完成' ? '进行中' : '已完成' } : item))
      setHoldingId(null)
      setArchivedFlashId(id)
      window.setTimeout(() => setArchivedFlashId((current) => current === id ? null : current), 1200)
    }, 1200)
  }

  const weather = useWeather()
  const project = projects.find((item) => item.id === openId) ?? null
  const navJelly = useJelly(navItems.length, project ? navItems.findIndex((item) => item.key === (views[project.id] ?? 'overview')) : -1, { axis: 'y', swell: 0.06, barge: 3, shrink: 0.03 })

  if (!project) {
    const keyword = search.trim()
    const visible = projects.filter(
      (item) =>
        (filter === '全部' || item.status === filter) &&
        (!keyword || `${item.name}${item.type}${item.intro}`.includes(keyword)),
    ).sort((a, b) => Number(a.status === '已完成') - Number(b.status === '已完成'))
    const form = createForm
    return (
      <section className={`pp-panel pp-list-view ${entered ? 'is-entered' : ''}`} aria-label="我的项目">
        <header className="pp-list-head">
          <div className="pp-list-title">
            <h1>我的项目</h1>
          </div>
          <div className="pp-list-pills" aria-label="日期与天气">
            <button type="button" className="pp-list-pill is-date" aria-label="打开日历" title="打开日历" onClick={() => setCalendarOpen(true)}><b>{Number(TODAY.slice(8, 10))}</b><span className="pp-date-side"><em>{todayWeekday}</em><small>{Number(TODAY.slice(5, 7))}月</small></span></button>
            {weather && <span className="pp-list-pill is-white" title="北京天气"><b>{weather.temp}°C</b><small>{weather.text}</small></span>}
          </div>
          <p className="pp-date">
            <b>{shortDate(TODAY)}</b>
            <span>{todayWeekday}</span>
          </p>
        </header>
        <div className="pp-list-tools">
          <label className="pp-list-search">
            <img src={`${projectAssets}/28a15.svg`} alt="" width={14.1875} height={16} />
            <input value={search} placeholder="搜索" aria-label="搜索项目" onChange={(event) => setSearch(event.target.value)} />
          </label>
          <JellyRadio className="pp-list-jelly" ariaLabel="状态筛选" items={(['全部', '进行中', '已完成'] as const).map(item => ({ value: item, label: `${item} ${item === '全部' ? projects.length : projects.filter(p => p.status === item).length}` }))} value={filter} onChange={(value: '全部' | ProjectStatus) => setFilter(value)} chipColor="#ffffff" activeColor="#111111" textColor="#111111" activeTextColor="#ffffff" size="md" gap={8} radius={18} swell={0.2} barge={6} shrink={0.05} jelly={1} bounce={0.25} stagger={22} stiffness={580} />
        </div>
        <div className="pp-list-body" style={{ '--pp-card-scale': cardScale } as React.CSSProperties}>
        <div className="pp-list-scroll" ref={listScrollRef}>
          <div className="pp-list-grid" style={{ '--pp-card-scale': cardScale } as React.CSSProperties}>
            {visible.map((item) => {
              const done = item.tasks.filter((task) => task.done).length
              const total = item.tasks.length
              const [title, subtitle] = splitName(item.name)
              const dark = true
              return (
                <button
                  type="button"
                  key={item.id}
                  className={`pp-pcard ${dark ? 'is-dark' : 'is-light'} ${holdingId === item.id ? 'is-holding' : ''} ${holdReadyId === item.id ? 'is-hold-ready' : ''} ${archivedFlashId === item.id ? 'is-archive-flash' : ''} ${item.status === '已完成' ? 'is-archived' : ''}`}
                  aria-label={`${item.name}，已完成 ${done} / ${total} 项`}
                  onPointerDown={() => startHold(item.id)}
                  onPointerUp={cancelHold}
                  onPointerLeave={cancelHold}
                  onPointerCancel={cancelHold}
                  onClick={() => { if (suppressCardClick.current) { suppressCardClick.current = false; return } if (archivedFlashId !== item.id) setOpenId(item.id) }}
                >
                  <span className="pp-hold-fill" aria-hidden="true" />
                  {archivedFlashId === item.id && <span className="pp-hold-done"><b>{item.status === '已完成' ? '已归档' : '已恢复'}</b></span>}
                  <span className="pp-pcard-arrow" aria-hidden="true">
                    <img src={`${projectAssets}/d8d3d.svg`} alt="" width={14.7} height={14.7} />
                  </span>
                  <strong className={`pp-pcard-title ${title.length > 6 ? 'is-long' : ''}`}>{title}</strong>
                  {subtitle && <span className="pp-pcard-sub">{subtitle}</span>}
                  <span className="pp-pcard-tag">{item.type}</span>
                                    {item.status === '已完成' ? <span className="pp-pcard-archived" aria-label="已归档">已归档</span> : <span className="pp-pcard-pct">{item.progress ?? (total ? Math.round((done / total) * 100) : 0)}%</span>}
                  {item.status !== '已完成' && <Dots total={5} done={Math.round((item.progress ?? (total ? done / total * 100 : 0)) / 20)} />}
                </button>
              )
            })}
            {!keyword && filter === '全部' && (
              <button type="button" className="pp-pcard is-add" onClick={() => setCreateForm(createDraft)}>
                <strong className="pp-pcard-title">添加</strong>
                <span className="pp-pcard-plus" aria-hidden="true">
                  <Icon name="plus" size={14} />
                </span>
              </button>
            )}
          </div>
          {visible.length === 0 && (
            <Empty
              title={keyword ? `没有找到“${keyword}”` : '没有项目'}
              body={keyword ? '换个关键词试试。' : '切换筛选，或新建一个项目。'}
              action={
                <button className="pp-btn" type="button" onClick={() => (keyword ? setSearch('') : setCreateForm(createDraft))}>
                  {keyword ? '清除搜索' : '新建项目'}
                </button>
              }
            />
          )}
        </div>
        <InboxColumn
          projects={projects}
          loose={loose}
          freshIds={freshIds}
          onIgnore={(_projectId,itemId)=>{void ignoreCandidate(itemId).then(()=>toast('已忽略')).catch(e=>toast(e.message))}}
          onReorder={()=>{}}
          onEdit={(projectId,item)=>{void editCandidate(item,projectId).catch(e=>toast(e.message))}}
          onMove={(_fromId,toId,item)=>{void editCandidate(item,toId).catch(e=>toast(e.message))}}
          onAccept={(projectId,item)=>{
            if(!projectId){toast('请先双击事项，选择所属项目并保存，再确认加入。');return}
            void acceptCandidate(item.id).then(()=>toast('已加入任务')).catch(e=>toast(e.message))
          }}
        />
        </div>
        {form && (
          <ProjectFormModal
            title="新建项目"
            form={form}
            showStatus={false}
            submitLabel="创建并进入"
            onChange={(next) => {
              setCreateForm(next)
              setCreateDraft(next)
            }}
            onCancel={() => setCreateForm(null)}
            onSubmit={() => {
              const created = createProject(form)
              setProjects((current) => [created, ...current])
              setCreateForm(null)
              setCreateDraft(blankForm())
              setOpenId(created.id)
              toast(`已创建「${created.name}」`)
            }}
          />
        )}
        {calendarOpen && <ProjectCalendar projects={projects} onClose={() => setCalendarOpen(false)} onOpenProject={(id) => { setCalendarOpen(false); setViews((v) => ({ ...v, [id]: 'overview' })); setOpenId(id) }} defaultProjectId={openId ?? undefined} onAdd={(d) => { updateById(d.projectId, (p) => ({ ...p, tasks: [...p.tasks, { id: uid('t'), title: d.title, due: d.due, estimate: d.estimate, done: false, source: '手动添加', note: '', focusMinutes: 0, role: d.role }] })); toast(`已加到「${splitName(projects.find((p) => p.id === d.projectId)?.name ?? '').at(0) ?? ''}」`) }} />}
        {toastText && <div className="pp-toast" role="status">{toastText}</div>}
      </section>
    )
  }

  const view = views[project.id] ?? 'overview'
  const chatting = view === 'interview' && project.ui.interview.stage === 'qa'
  const selection = selections[project.id] ?? null
  const select = (next: Selection) => setSelections((current) => ({ ...current, [project.id]: next }))
  const update = (fn: (p: Project) => Project) => updateById(project.id, fn)
  const log = (activity: Omit<Activity, 'id' | 'time'>) =>
    update((p) => ({ ...p, activities: [{ ...activity, id: uid('a'), time: nowLabel() }, ...p.activities] }))

  const ctx: PanelCtx = {
    project,
    update,
    updateById,
    updateUi: (fn) => update((p) => ({ ...p, ui: fn(p.ui) })),
    selection,
    select,
    go: (nextView, nextSelection) => {
      setViews((current) => ({ ...current, [project.id]: nextView }))
      if (nextSelection !== undefined) select(nextSelection)
      else if (nextView !== view) select(null)
    },
    toast,
    confirm: setConfirmState,
    log,
    focus: focus && focus.projectId === project.id ? focus : null,
    startFocus: (taskId) => { if(taskId)void startExecution(taskId).catch(e=>toast(e.message));else void endExecution() },
  }


  return (
    <section className="pp-panel pp-detail-view" aria-label={`项目：${project.name}`}>
      {toolsOpen && <ProjectTools projectId={project.id} onClose={()=>setToolsOpen(false)} />}
      <div className={`pp-shell ${selection ? 'has-detail' : ''}`}>
        <nav className="pp-side" aria-label="项目导航">
          <button type="button" className="pp-side-back pp-side-logo-back" aria-label="返回我的项目" title="返回我的项目" onClick={() => setOpenId(null)}>
            <img src={`${projectAssets}/saturday-logo.svg`} alt="" />
          </button>
          <div className="pp-side-nav">
            {navItems.map((item, index) => (
              <button
                type="button"
                key={item.key}
                ref={navJelly(index)}
                className={`pp-jelly ${view === item.key ? 'is-active' : ''}`}
                aria-current={view === item.key ? 'page' : undefined}
                onClick={() => ctx.go(item.key)}
              >
                <Icon name={item.key} size={18} />
                {item.label}
              </button>
            ))}
          </div>
        </nav>
        <main className={`pp-main ${chatting ? 'is-chat' : ''}`} key={`${project.id}-${view}`}>
          {!chatting && <header className="pp-head">
            <button type="button" className="project-tools-launch" onClick={()=>setToolsOpen(true)}>规划与档案</button><div className="pp-head-title">
              <h1>{splitName(project.name)[0]}</h1>
              <p>{splitName(project.name)[1] || project.type}</p>
            </div>
            <div className="pp-list-pills" aria-label="日期与天气">
              <button type="button" className="pp-list-pill is-date" aria-label="打开日历" title="打开日历" onClick={() => setCalendarOpen(true)}><b>{Number(TODAY.slice(8, 10))}</b><span className="pp-date-side"><em>{todayWeekday}</em><small>{Number(TODAY.slice(5, 7))}月</small></span></button>
              {weather && <span className="pp-list-pill is-white" title="北京天气"><b>{weather.temp}°C</b><small>{weather.text}</small></span>}
            </div>
          </header>}
          <div className="pp-view">
            {view === 'overview' && <Overview ctx={ctx} />}
            {view === 'contribution' && <Contributions ctx={ctx} />}
            {view === 'materials' && <Materials ctx={ctx} />}
            {view === 'interview' && <Interview ctx={ctx} />}
          </div>
        </main>
        {selection && <DetailPanel ctx={ctx} onClose={() => select(null)} />}
      </div>
      {confirmState && (
        <div className="pp-modal-layer" role="presentation" onClick={() => setConfirmState(null)}>
          <div className="pp-modal pp-confirm" role="alertdialog" aria-label={confirmState.title} onClick={(e) => e.stopPropagation()}>
            <h2>{confirmState.title}</h2>
            <p>{confirmState.body}</p>
            <div className="pp-modal-actions">
              <button className="pp-btn" type="button" onClick={() => setConfirmState(null)}>
                取消
              </button>
              <button
                className={`pp-btn ${confirmState.destructive ? 'pp-btn-danger' : 'pp-btn-primary'}`}
                type="button"
                onClick={() => {
                  confirmState.onConfirm()
                  setConfirmState(null)
                }}
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
      {calendarOpen && <ProjectCalendar projects={projects} onClose={() => setCalendarOpen(false)} onOpenProject={(id) => { setCalendarOpen(false); setViews((v) => ({ ...v, [id]: 'overview' })); setOpenId(id) }} defaultProjectId={openId ?? undefined} onAdd={(d) => { updateById(d.projectId, (p) => ({ ...p, tasks: [...p.tasks, { id: uid('t'), title: d.title, due: d.due, estimate: d.estimate, done: false, source: '手动添加', note: '', focusMinutes: 0, role: d.role }] })); toast(`已加到「${splitName(projects.find((p) => p.id === d.projectId)?.name ?? '').at(0) ?? ''}」`) }} />}
      {toastText && <div className="pp-toast" role="status">{toastText}</div>}
    </section>
  )
}

function ProjectFormModal({
  title,
  form,
  showStatus,
  submitLabel,
  onChange,
  onCancel,
  onSubmit,
}: {
  title: string
  form: ProjectForm
  showStatus: boolean
  submitLabel: string
  onChange: (form: ProjectForm) => void
  onCancel: () => void
  onSubmit: () => void
}) {
  const set = (patch: Partial<ProjectForm>) => onChange({ ...form, ...patch })
  return (
    <div className="pp-modal-layer" role="presentation" onClick={onCancel}>
      <form
        className="pp-modal"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          if (form.name.trim()) onSubmit()
        }}
      >
        <h2>{title}</h2>
        <label className="pp-field">
          <span>项目名称</span>
          <input autoFocus value={form.name} placeholder="例如：书渡 · 校园二手书交换小程序" onChange={(e) => set({ name: e.target.value })} />
        </label>
        <div className="pp-field">
          <span>项目类型</span>
          <div className="pp-chip-row">
            {projectTypes.map((type) => (
              <button
                type="button"
                key={type}
                className={`pp-pill ${form.type === type ? 'is-selected' : ''}`}
                onClick={() => set({ type })}
              >
                {type}
              </button>
            ))}
          </div>
        </div>
        <label className="pp-field">
          <span>一句话简介</span>
          <textarea rows={2} value={form.intro} placeholder="这个项目做什么、为谁做" onChange={(e) => set({ intro: e.target.value })} />
        </label>
        <label className="pp-field">
          <span>截止时间（可选）</span>
          <DatePicker value={form.deadline} onChange={deadline => set({ deadline })} label="项目截止日期" />
        </label>
        {showStatus && (
          <div className="pp-field">
            <span>项目状态</span>
            <div className="pp-chip-row">
              {(['进行中', '已完成'] as const).map((status) => (
                <button
                  type="button"
                  key={status}
                  className={`pp-pill ${form.status === status ? 'is-selected' : ''}`}
                  onClick={() => set({ status })}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="pp-modal-actions">
          <span className="pp-modal-note">关闭后已填写内容会保留</span>
          <button className="pp-btn" type="button" onClick={onCancel}>
            取消
          </button>
          <button className="pp-btn pp-btn-primary" type="submit" disabled={!form.name.trim()}>
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  )
}

const weatherText = (code: number) =>
  code === 0 ? '晴' : code <= 2 ? '少云' : code === 3 ? '阴' : code <= 48 ? '雾' : code <= 57 ? '毛毛雨' : code <= 67 ? '雨' : code <= 77 ? '雪' : code <= 82 ? '阵雨' : code <= 86 ? '阵雪' : '雷雨'

function useWeather() { return null as {temp:number;text:string}|null }

type InboxEntry = { id: string; projectId: string; projectName: string; item: PendingTask }
type InboxEditing = { key: string; from: string; to: string; draft: PendingTask }

// 高度从 0 平滑展开 / 收起，展开时把下面的卡片顶下去
function Collapse({ open, children }: { open: boolean; children: React.ReactNode }) {
  return <div className={`pp-collapse ${open ? 'is-open' : ''}`} aria-hidden={!open}><div className="pp-collapse-inner">{children}</div></div>
}

// 截止日期输入框：随便怎么写，失焦或回车后统一成「12月3日 周四」
function DueInput({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const pretty = (v: string) => { if (!v) return ''; const d = new Date(`${v}T00:00:00`); return `${d.getMonth() + 1}月${d.getDate()}日 周${'日一二三四五六'[d.getDay()]}` }
  const [text, setText] = useState(pretty(value))
  const [bad, setBad] = useState(false)
  useEffect(() => { setText(pretty(value)) }, [value])
  const commit = () => {
    const next = parseDueText(text, value)
    if (next === null) { setBad(true); setText(pretty(value)); window.setTimeout(() => setBad(false), 900); return }
    onChange(next)
    setText(pretty(next))
  }
  return <input className={`pp-ie-input ${bad ? 'is-bad' : ''}`} aria-label="截止日期" placeholder="如 12.3、明天、下周三" value={text}
    onChange={(e) => setText(e.target.value)} onFocus={(e) => e.currentTarget.select()} onBlur={commit}
    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />
}

function parseDueText(raw: string, fallback: string): string | null {
  const text = raw.trim().replace(/\s+/g, '')
  if (!text) return ''
  const today = new Date(`${TODAY}T00:00:00`)
  const out = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const add = (n: number) => { const d = new Date(today); d.setDate(d.getDate() + n); return out(d) }
  if (/^今天/.test(text)) return add(0)
  if (/^明天/.test(text)) return add(1)
  if (/^后天/.test(text)) return add(2)
  const week = text.match(/^(下下|下|这|本)?(?:周|星期|礼拜)([一二三四五六日天1-7])/)
  if (week) {
    const target = '一二三四五六日'.indexOf(week[2] === '天' ? '日' : week[2]) >= 0 ? '一二三四五六日'.indexOf(week[2] === '天' ? '日' : week[2]) : Number(week[2]) - 1
    const nowIdx = (today.getDay() + 6) % 7
    const extra = week[1] === '下' ? 7 : week[1] === '下下' ? 14 : 0
    let diff = target - nowIdx + extra
    if (!week[1] && diff < 0) diff += 7
    return add(diff)
  }
  const days = text.match(/^(\d{1,3})天后$/)
  if (days) return add(Number(days[1]))
  let y = 0, m = 0, d = 0
  const full = text.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/)
  const short = text.match(/^(\d{1,2})[-/.月](\d{1,2})[日号]?/)
  const packed = text.match(/^(\d{2})(\d{2})$/)
  if (full) [y, m, d] = [Number(full[1]), Number(full[2]), Number(full[3])]
  else if (short) [m, d] = [Number(short[1]), Number(short[2])]
  else if (packed) [m, d] = [Number(packed[1]), Number(packed[2])]
  else if (/^\d{1,2}[日号]?$/.test(text)) { d = parseInt(text); m = today.getMonth() + 1; if (d < today.getDate()) m += 1 }
  else return null
  // 没写年份：取离今天最近的那一个（两个月以前的日期算明年）
  if (!y) { y = today.getFullYear(); if (new Date(y, m - 1, d).getTime() < today.getTime() - 60 * 86400000) y += 1 }
  const date = new Date(y, m - 1, d)
  if (date.getMonth() !== (m - 1 + 12) % 12 || d < 1) return null
  return out(date)
}

function InboxEditor({ projects, editing, onChange, onCancel, onSave }: { projects: Project[]; editing: InboxEditing; onChange: (next: InboxEditing) => void; onCancel: () => void; onSave: () => void }) {
  const { draft, to } = editing
  const set = (patch: Partial<PendingTask>) => onChange({ ...editing, draft: { ...draft, ...patch } })
  const target = projects.find((p) => p.id === to)
  const roles = target ? projectRoles(target) : []
  const step = (n: number) => { const cur = draft.estimate || 0; const snapped = n > 0 ? Math.floor(cur / 15) * 15 + 15 : Math.ceil(cur / 15) * 15 - 15; set({ estimate: Math.min(600, Math.max(15, snapped)) }) }
  const options = [...projects.map((p) => ({ id: p.id, label: splitName(p.name)[0] })), { id: 'none', label: '不属于项目' }]
  return (
    <div className="pp-inbox-editor" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <textarea className="pp-ie-title" rows={2} aria-label="事项" value={draft.title} onChange={(e) => set({ title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSave() } if (e.key === 'Escape') onCancel() }} />
      <div className="pp-ie-line">
        <span>截止</span>
        <DueInput value={draft.due} onChange={(due) => set({ due })} />
      </div>
      <div className="pp-ie-line">
        <span>预计用时</span>
        <div className="pp-ie-stepper">
          <button type="button" aria-label="少 15 分钟" onClick={() => step(-15)}>−</button>
          <b>{draft.estimate ? formatMinutes(draft.estimate) : '—'}</b>
          <button type="button" aria-label="多 15 分钟" onClick={() => step(15)}>+</button>
        </div>
      </div>
      <div className="pp-ie-block">
        <span>项目</span>
        <div className="pp-ie-grid">
          {options.map((o) => <button key={o.id} type="button" title={o.label} className={to === o.id ? 'is-on' : ''} onClick={() => onChange({ ...editing, to: o.id, draft: { ...draft, role: undefined } })}>{o.label}</button>)}
        </div>
      </div>
      {target && (
        <div className="pp-ie-block">
          <span>分工</span>
          {roles.length === 0 ? <em>这个项目还没填分工</em> : <div className="pp-ie-grid">
            {roles.map((r) => <button key={r} type="button" className={draft.role === r ? 'is-on' : ''} onClick={() => set({ role: draft.role === r ? undefined : r })}>{r}</button>)}
          </div>}
        </div>
      )}
      <div className="pp-list-inbox-actions">
        <button type="button" className="is-ghost" onClick={onCancel}>取消</button>
        <button type="button" className="is-solid" onClick={onSave}>保存</button>
      </div>
    </div>
  )
}

function InboxColumn({ projects, loose, freshIds, onIgnore, onAccept, onReorder, onEdit, onMove }: { projects: Project[]; loose: PendingTask[]; freshIds: string[]; onIgnore: (projectId: string, itemId: string) => void; onAccept: (projectId: string, item: PendingTask) => void; onReorder: (next: InboxEntry[]) => void; onEdit: (projectId: string, item: PendingTask) => void; onMove: (fromId: string, toId: string, item: PendingTask) => void }) {
  const items: InboxEntry[] = [
    ...loose.map((item) => ({ id: `loose-${item.id}`, projectId: '', projectName: item.sourceName === '__none__' ? '不属于项目' : '未归类', item })),
    ...projects.flatMap((p) => p.inbox.map((item) => ({ id: `${p.id}-${item.id}`, projectId: p.id, projectName: splitName(p.name)[0], item }))),
  ]
  const [editing, setEditingRaw] = useState<InboxEditing | null>(null)
  // 收起时先保留一份内容，等高度动画结束再卸载，避免「啪」地一下合上
  const [closingEdit, setClosingEdit] = useState<InboxEditing | null>(null)
  const closingTimer = useRef(0)
  const setEditing = (next: InboxEditing | null) => {
    if (editing && (!next || next.key !== editing.key)) {
      setClosingEdit(editing)
      window.clearTimeout(closingTimer.current)
      closingTimer.current = window.setTimeout(() => setClosingEdit(null), 380)
    }
    setEditingRaw(next)
  }
  useEffect(() => () => window.clearTimeout(closingTimer.current), [])
  const editingKey = editing?.key
  useEffect(() => {
    if (!editingKey) return
    // 展开动画结束后，把整张卡片滚进可视区
    const t = window.setTimeout(() => {
      // 只在待确认列表里上下滚，不用 scrollIntoView（它会把外层面板也横向挪动）
      const list = listRef.current
      const el = list?.querySelector<HTMLElement>('.pp-list-inbox-item.is-editing')
      if (!list || !el) return
      const box = list.getBoundingClientRect(), r = el.getBoundingClientRect()
      const below = r.bottom - box.bottom + 12, above = r.top - box.top
      if (above < 0) list.scrollBy({ top: above, behavior: 'smooth' })
      else if (below > 0) list.scrollBy({ top: Math.min(below, above), behavior: 'smooth' })
    }, 380)
    return () => window.clearTimeout(t)
  }, [editingKey])
  const listRef = useRef<HTMLDivElement>(null)
  const [contentHeight, setContentHeight] = useState(items.length * 160)
  const itemKey = items.map((entry) => entry.id).join('|')
  useLayoutEffect(() => {
    const list = listRef.current?.querySelector<HTMLElement>('.shredder__list')
    if (!list) return
    const fit = () => { if (!list.querySelector('[data-active], [data-gone]') && list.offsetHeight > 0) setContentHeight(list.offsetHeight) }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(list)
    return () => observer.disconnect()
  }, [itemKey])
  return (
    <aside className="pp-list-inbox" aria-label="待确认事项">
      <header>
        <h2>待确认事项</h2>
        <span className="pp-list-inbox-count">{items.length}</span>
      </header>
      <div className="pp-list-inbox-list" ref={listRef}>
        {items.length === 0 ? (
          <p className="pp-list-inbox-empty">都处理完了</p>
        ) : (
          <Shredder
            items={items}
            renderItem={({ id, item, projectId, projectName }: InboxEntry) => (
              <div className={`pp-list-inbox-item ${freshIds.includes(id) ? 'is-fresh' : ''} ${editing?.key === id ? 'is-editing' : ''}`} title={editing?.key === id ? undefined : '双击编辑'}
                onDoubleClick={() => { if (editing?.key !== id) setEditing({ key: id, from: projectId, to: projectId || (item.sourceName === '__none__' ? 'none' : ''), draft: { ...item } }) }}>
                <div className="pp-list-inbox-meta">
                  <span className={`pp-list-inbox-src ${item.source === '畅课识别' ? 'is-course' : ''}`}>{item.source === '畅课识别' ? '畅课' : '聊天'}</span>
                  <span className={`pp-inbox-tag ${projectId ? '' : 'is-loose'}`}>{projectName}</span>
                  {item.role && <span className="pp-inbox-tag is-role">{item.role}</span>}
                </div>
                <Collapse open={editing?.key !== id}>
                  <strong>{item.title}</strong>
                  <div className="pp-inbox-facts">
                    <time>{item.due ? `${shortDate(item.due)} 截止` : '没有截止日期'}</time>
                    <span>{item.estimate ? `约 ${formatMinutes(item.estimate)}` : '没估用时'}</span>
                  </div>
                  <div className="pp-list-inbox-actions" onPointerDown={(event) => event.stopPropagation()}>
                    <button type="button" className="is-ghost" onClick={() => onIgnore(projectId, item.id)}>忽略</button>
                    <button type="button" className="is-solid" onClick={() => onAccept(projectId, item)}>加入任务</button>
                  </div>
                </Collapse>
                <Collapse open={editing?.key === id}>
                  {closingEdit?.key === id && editing?.key !== id && <InboxEditor projects={projects} editing={closingEdit} onChange={() => {}} onCancel={() => {}} onSave={() => {}} />}
                  {editing?.key === id && <InboxEditor projects={projects} editing={editing} onChange={setEditing}
                    onCancel={() => setEditing(null)}
                    onSave={() => {
                      const { from, to, draft } = editing
                      const next = { ...draft, title: draft.title.trim() || item.title }
                      setEditing(null)
                      if (to === from || (!from && !to)) onEdit(from, next)
                      else onMove(from, to, next)
                    }} />}
                </Collapse>
              </div>
            )}
            onShred={(entry: InboxEntry) => onIgnore(entry.projectId, entry.item.id)}
            onReorder={onReorder}
            width={600}
            height={contentHeight + 60 + 4}
            gap={8}
            feedSpeed={180}
            bite={18}
            stripWidth={10}
            curl={1}
            autoAnimate={false}
            loop={false}
            loopAfterDelete={false}
            fallHeight={60}
            noShred
            className="pp-task-shredder pp-inbox-shredder"
          />
        )}
      </div>
    </aside>
  )
}
