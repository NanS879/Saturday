import type { PanelCtx } from './context'
import Shredder from './Shredder'
import { type Activity, type Task, TODAY, adjustTaskCompletion, daysUntil, formatDate, formatMinutes, projectRoles, shortDate, uid } from './data'
import { ChipPicker } from './ChipPicker'
import { buildPlan, planDays } from './ai'
import { Dots, Empty, Tile } from './ui'
import { Icon } from './icons'
import { DatePicker } from './DatePicker'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { InlineEdit } from './InlineEdit'
import { JellyPress } from './useJelly'

export function openActivity(ctx: PanelCtx, activity: Activity) {
  const { project } = ctx
  if (activity.evaluationId && project.evaluations.some((e) => e.id === activity.evaluationId)) {
    ctx.updateUi((ui) => ({ ...ui, activeEvalId: activity.evaluationId! }))
  }
  if (activity.reviewId && project.reviews.some((r) => r.id === activity.reviewId)) {
    ctx.updateUi((ui) => ({ ...ui, interview: { ...ui.interview, stage: 'review', viewingReviewId: activity.reviewId! } }))
  }
  if (activity.draftId && project.drafts.some((d) => d.id === activity.draftId)) {
    ctx.updateUi((ui) => ({ ...ui, activeDraftId: activity.draftId! }))
  }
  // 任务详情页已移除：任务类动态只回到概览
  const selection = activity.selection?.kind === 'task' ? null : activity.selection
  const exists =
    !selection ||
    (selection.kind === 'contribution' && project.contributions.some((c) => c.id === selection.id)) ||
    selection.kind === 'issue' ||
    selection.kind === 'qa'
  if (!exists) ctx.toast('对应内容已被删除')
  ctx.go(activity.view, exists ? (selection ?? null) : null)
}

export function toggleTask(ctx: PanelCtx, task: Task) {
  ctx.update((p) => ({ ...p, tasks: p.tasks.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)) }))
  if (!task.done) {
    ctx.log({ kind: '任务', text: `完成任务「${task.title}」`, view: 'overview', selection: { kind: 'task', id: task.id } })
    ctx.toast('已完成，进度已更新')
  }
}

export function Overview({ ctx }: { ctx: PanelCtx }) {
  const [expandedActivity, setExpandedActivity] = useState<string | null>(null)
  const { project, updateUi } = ctx
  const { ui } = project
  const done = project.tasks.filter((task) => task.done).length
  const total = project.tasks.length
  const pct = (total ? Math.round((done / total) * 100) : 0)
  const sorted = project.tasks
  const next = sorted.find((task) => !task.done)
  const visibleTasks = sorted.filter(
    (task) => ui.taskFilter === 'all' || (ui.taskFilter === 'open' ? !task.done : ui.taskFilter === 'done' ? task.done : true),
  )
  const taskForm = ui.taskForm
  const intro = ui.introEdit
  const plan = ui.plan
  const left = project.deadline ? daysUntil(project.deadline) : null
  const roles = projectRoles(project)
  const week = Array.from({ length: 7 }, (_, index) => {
    const d = new Date(`${TODAY}T00:00:00`)
    d.setDate(d.getDate() + index)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const dueTasks = project.tasks.filter((t) => !t.done && t.due === key).map((t) => t.title)
    return {
      key,
      date: d.getDate(),
      weekday: '日一二三四五六'[d.getDay()],
      isToday: index === 0,
      due: [...dueTasks, ...(key === project.deadline ? ['项目截止'] : [])].join('、'),
    }
  })

  return (
    <div className="pp-scroll">
      <div className="pp-bento">
        <Tile tone="gray" className="pp-b-deadline">
          <div className="pp-dl-date">
            <div className="pp-dl-date-top">
              <div className="pp-dl-when">
                <InlineEdit className="pp-t-date" value={project.deadline ? shortDate(project.deadline) : ''} onSave={value => { const match = value.match(/^(?:(\d{4})[-/.])?(\d{1,2})[-/.](\d{1,2})$/); if (match) ctx.update(p => ({ ...p, deadline: `${match[1] || TODAY.slice(0, 4)}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}` })) }}>{project.deadline ? shortDate(project.deadline) : '—'}</InlineEdit>
                <span className="pp-dl-left">{left === null ? '未设截止' : left > 0 ? <>还有 <b>{left}</b> 天</> : left === 0 ? '今天截止' : `已过 ${-left} 天`}{project.status === '已完成' ? ' · 已完成' : ''}</span>
              </div>
              <img className="pp-dl-avatar" src="./assets/projects/avatar.svg" alt="我的头像" title="我的项目" />
            </div>
            <div className="pp-dl-bottom">
              <p className="pp-dl-next">
                <span>下一项</span>
                <b>{next ? next.title : '全部完成'}</b>
              </p>
              <div className="pp-dl-roles" title="双击编辑分工，每行一项">
                <InlineEdit value={roles.join('\n')} onSave={role => ctx.update(p => ({ ...p, role }))} multiline>
                  {roles.length ? roles.slice(0, 3).map((r) => <span key={r} className="pp-dl-role-chip">{r}</span>) : <span className="pp-dl-role-chip is-empty">双击填分工</span>}
                </InlineEdit>
              </div>
            </div>
          </div>
        </Tile>

        <JellyPress className="pp-b-progress-wrap">
        <Tile tone="black" className="pp-b-progress">
          <div className="pp-t-pct">{pct}%</div>
          <div className="pp-t-foot">
            <Dots total={5} done={Math.round(pct / 20)} />
            <span>&nbsp;&nbsp;</span>
          </div>
        </Tile>
        </JellyPress>

        <Tile className="pp-b-tasks">
          <div className="pp-t-head">
            <h3>任务</h3>
            <div className="pp-mini-tabs" role="tablist" aria-label="任务筛选">
              {([
                ['all', '全部'],
                ['open', '未完成'],
                ['done', '已完成'],
              ] as const).map(([key, label]) => (
                <button type="button" role="tab" key={key} aria-selected={ui.taskFilter === key} className={ui.taskFilter === key ? 'is-active' : ''} onClick={() => updateUi(u => ({ ...u, taskFilter: key }))}>
                  {label}
                </button>
              ))}
            </div>
            <span className="pp-spacer" />
            <button
              type="button"
              className="pp-text-btn"
              disabled={!next || Boolean(plan)}
              onClick={() => window.dispatchEvent(new Event('saturday-project-tools'))}
            >
              帮我安排
            </button>
            <button
              type="button"
              className="pp-round pp-round-black pp-round-small"
              aria-label="添加任务"
              onClick={() => updateUi((u) => ({ ...u, taskForm: { ...u.taskForm, open: !u.taskForm.open } }))}
            >
              <Icon name={taskForm.open ? 'close' : 'plus'} size={14} />
            </button>
          </div>


          {taskForm.open && <TaskFormModal ctx={ctx} />}

          {plan ? (
            <div className="pp-plan-mini">
              <p className="pp-t-meta">规划草稿 · 确认后写入任务</p>
              <ol>
                {plan.map((item) => {
                  const task = project.tasks.find((t) => t.id === item.taskId)
                  if (!task) return null
                  const late = Boolean(task.due) && item.day > task.due
                  return (
                    <li key={item.taskId} className={late ? 'is-late' : ''}>
                      <DatePicker label={`${task.title} 的安排日期`} value={item.day} onChange={day => updateUi(u => ({ ...u, plan: u.plan?.map(p => p.taskId === item.taskId ? { ...p, day } : p) ?? null }))} />
                      <span>{task.title}</span>
                      <small>{late ? '晚于截止' : formatMinutes(task.estimate)}</small>
                    </li>
                  )
                })}
              </ol>
              <div className="pp-inline-actions">
                <button type="button" className="pp-text-btn" onClick={() => updateUi((u) => ({ ...u, plan: null }))}>
                  放弃
                </button>
                <button
                  type="button"
                  className="pp-pill-btn"
                  onClick={() => {
                    ctx.update((p) => ({
                      ...p,
                      tasks: p.tasks.map((t) => {
                        const item = plan.find((i) => i.taskId === t.id)
                        return item ? { ...t, planned: item.day } : t
                      }),
                      ui: { ...p.ui, plan: null },
                    }))
                    ctx.toast(`已安排 ${plan.length} 项任务`)
                  }}
                >
                  确认安排
                </button>
              </div>
            </div>
          ) : visibleTasks.length === 0 ? (
            <Empty title={total ? '没有符合条件的任务' : '还没有任务'} body={total ? '切换筛选看看。' : '点右上角 + 添加。'} />
          ) : (
            <div className="pp-task-scroll" key={ui.taskFilter}><Shredder
              items={visibleTasks}
              renderItem={(task: Task) => (
                    <div className={`pp-trow ${task.done ? 'is-done' : ''}`}>
                      <button
                        type="button"
                        className={`pp-tcheck ${task.done ? 'is-on' : ''}`}
                        aria-pressed={task.done}
                        aria-label={`${task.done ? '取消完成' : '完成'}：${task.title}`}
                        onClick={() => toggleTask(ctx, task)}
                      >
                        {task.done && <Icon name="check" size={12} />}
                      </button>
                      <InlineEdit className="pp-trow-title" value={task.title} onSave={title => ctx.update(p => ({ ...p, tasks: p.tasks.map(t => t.id === task.id ? { ...t, title } : t) }))}>{task.title}</InlineEdit>
                      <ChipPicker className={`pp-trow-role ${task.role ? '' : 'is-unset'}`} label={task.role || '分工'} current={task.role ?? ''}
                        options={roles.map((r) => ({ id: r, label: r }))} empty="先在截止卡片里填分工" clearLabel={task.role ? '不归入分工' : undefined}
                        onPick={(role) => ctx.update(p => ({ ...p, tasks: p.tasks.map(t => t.id === task.id ? { ...t, role: role || undefined } : t) }))} />
                      <span className="pp-trow-date">{task.due ? shortDate(task.due) : ''}</span>{!task.done && <button type="button" className="pp-text-btn" aria-label={`开始计时：${task.title}`} onClick={()=>ctx.startFocus(task.id)}>开始</button>}
                    </div>
              )}
              onShred={(task: Task) => ctx.update(p => ({ ...p, tasks: p.tasks.filter(t => t.id !== task.id), contributions: p.contributions.map(c => ({ ...c, taskIds: c.taskIds.filter(id => id !== task.id) })), ui: { ...p.ui, plan: p.ui.plan?.filter(item => item.taskId !== task.id) ?? null } }))}
              onReorder={(next: Task[]) => ctx.update(p => { const ids = new Set(next.map(t => t.id)); const remaining = p.tasks.filter(t => !ids.has(t.id)); return { ...p, tasks: [...next, ...remaining] } })}
              width={340}
              height={Math.max(240, visibleTasks.length * 56 + 170)}
              feedSpeed={180}
              bite={18}
              stripWidth={10}
              curl={1}
              autoAnimate={false}
              loop={false}
              loopAfterDelete={false}
              fallHeight={140}
              className="pp-task-shredder"
            /></div>
          )}
        </Tile>

        <Tile className="pp-b-goal">
          <div className="pp-t-head"><span className="pp-t-label">目标</span></div>
          <InlineEdit className="pp-goal-text" value={project.goal || ''} onSave={goal => ctx.update(p => ({ ...p, goal }))} multiline fit>{project.goal || '还没有填写目标'}</InlineEdit>
        </Tile>

        <Tile tone="gray" className="pp-b-activity">
          <span className="pp-t-label">动态</span>
          {project.activities.length === 0 ? (
            <p className="pp-t-meta">暂无</p>
          ) : (
            <ul className="pp-alist">
              {project.activities.map((activity) => (
                <li key={activity.id} className={expandedActivity === activity.id ? 'is-expanded' : ''}>
                  <button type="button" aria-expanded={expandedActivity === activity.id} onClick={() => setExpandedActivity(current => current === activity.id ? null : activity.id)}>
                    <span>{activity.text}</span>
                    <time>{activity.time.split(' ')[0]}</time>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Tile>
      </div>
    </div>
  )
}

// 任务旁边「＋」弹出的添加窗口，排版和「新建项目」一致
function TaskFormModal({ ctx }: { ctx: PanelCtx }) {
  const { updateUi } = ctx
  const form = ctx.project.ui.taskForm
  const modalRoles = projectRoles(ctx.project)
  const anchor = useRef<HTMLSpanElement>(null)
  const [host, setHost] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => { setHost(anchor.current?.closest<HTMLElement>('.pp-panel') ?? null) }, [])
  const set = (patch: Partial<typeof form>) => updateUi((u) => ({ ...u, taskForm: { ...u.taskForm, ...patch } }))
  const close = () => set({ open: false })
  const submit = () => {
    if (!form.title.trim()) return
    const task: Task = { id: uid('t'), title: form.title.trim(), due: form.due, estimate: Number(form.estimate) || 0, done: false, source: '手动添加', note: '', focusMinutes: 0, role: form.role || undefined }
    ctx.update((p) => ({ ...p, tasks: [...p.tasks, task], ui: { ...p.ui, taskForm: { open: false, title: '', due: '', estimate: '60', role: form.role } } }))
    ctx.log({ kind: '任务', text: `添加任务「${task.title}」`, view: 'overview', selection: { kind: 'task', id: task.id } })
    ctx.toast('任务已添加')
  }
  const modal = (
    <div className="pp-modal-layer" role="presentation" onClick={close} onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
      <form className="pp-modal pp-task-modal" aria-label="添加任务" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); submit() }}>
        <h2>添加任务</h2>
        <label className="pp-field">
          <span>任务名称</span>
          <input autoFocus value={form.title} placeholder="例如：整理访谈录音" onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label className="pp-field">
          <span>截止日期（可选）</span>
          <DatePicker label="任务截止日期" value={form.due} onChange={(due) => set({ due })} />
        </label>
        {modalRoles.length > 0 && (
          <div className="pp-field">
            <span>属于哪项分工</span>
            <div className="pp-chip-row">
              {modalRoles.map((r) => (
                <button type="button" key={r} className={`pp-pill ${form.role === r ? 'is-selected' : ''}`} onClick={() => set({ role: form.role === r ? '' : r })}>{r}</button>
              ))}
              <button type="button" className={`pp-pill ${!form.role ? 'is-selected' : ''}`} onClick={() => set({ role: '' })}>不归入</button>
            </div>
          </div>
        )}
        <div className="pp-field">
          <span>预计用时</span>
          <div className="pp-chip-row">
            {['30', '60', '90', '120'].map((m) => (
              <button type="button" key={m} className={`pp-pill ${form.estimate === m ? 'is-selected' : ''}`} onClick={() => set({ estimate: m })}>
                {formatMinutes(Number(m))}
              </button>
            ))}
            <label className="pp-unit-input pp-task-minutes">
              <input inputMode="numeric" aria-label="自定义用时（分钟）" value={form.estimate} onChange={(e) => set({ estimate: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
              <span>分钟</span>
            </label>
          </div>
        </div>
        <div className="pp-modal-actions">
          <span className="pp-modal-note">关闭后已填写内容会保留</span>
          <button className="pp-btn" type="button" onClick={close}>取消</button>
          <button className="pp-btn pp-btn-primary" type="submit" disabled={!form.title.trim()}>添加</button>
        </div>
      </form>
    </div>
  )
  return <span ref={anchor} hidden>{host && createPortal(modal, host)}</span>
}
