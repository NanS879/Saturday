import { useEffect, useMemo, useRef, useState } from 'react'
import { type Project, TODAY, formatMinutes, projectRoles, splitName } from './data'

type Item = { key: string; date: string; title: string; project: string; projectId: string; kind: 'task' | 'planned' | 'deadline' | 'inbox'; role?: string; done?: boolean }

const pad = (n: number) => String(n).padStart(2, '0')
const keyOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`

// 点日期弹出的日历：沿用悬浮窗日历的格子排版，放大到整个项目面板
export type CalendarDraft = { title: string; projectId: string; role?: string; estimate: number; due: string }

export function ProjectCalendar({ projects, onClose, onOpenProject, onAdd, defaultProjectId }: { projects: Project[]; onClose: () => void; onOpenProject: (id: string) => void; onAdd: (draft: CalendarDraft) => void; defaultProjectId?: string }) {
  const today = new Date(`${TODAY}T00:00:00`)
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [picked, setPicked] = useState(TODAY)
  const [closing, setClosing] = useState(false)
  const [slide, setSlide] = useState<'' | 'next' | 'prev'>('')
  const firstProject = defaultProjectId ?? projects.find((p) => p.status !== '已完成')?.id ?? projects[0]?.id ?? ''
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<Omit<CalendarDraft, 'due'>>({ title: '', projectId: firstProject, estimate: 60 })
  const closeTimer = useRef(0)
  const close = () => { if (closing) return; setClosing(true); closeTimer.current = window.setTimeout(onClose, 240) }
  const closeRef = useRef(close)
  closeRef.current = close
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    window.addEventListener('keydown', key)
    return () => { window.removeEventListener('keydown', key); window.clearTimeout(closeTimer.current) }
  }, [])
  useEffect(() => { if (adding) { const t = window.setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 120); return () => window.clearTimeout(t) } }, [adding])
  const draftRoles = projectRoles(projects.find((p) => p.id === draft.projectId) ?? { role: '' })
  const submit = () => {
    if (!draft.title.trim() || !draft.projectId) return
    onAdd({ ...draft, title: draft.title.trim(), due: picked })
    setDraft((d) => ({ ...d, title: '' }))
    setAdding(false)
  }

  const items = useMemo(() => {
    const list: Item[] = []
    for (const p of projects) {
      const name = splitName(p.name)[0]
      if (p.deadline) list.push({ key: `${p.id}-dl`, date: p.deadline, title: '项目截止', project: name, projectId: p.id, kind: 'deadline' })
      for (const t of p.tasks) if (t.due) list.push({ key: t.id, date: t.due, title: `截止 · ${t.title}`, project: name, projectId: p.id, kind: 'task', role: t.role, done: t.done })
      for (const t of p.tasks) if(t.planned)list.push({key:`plan-${t.id}`,date:t.planned,title:`执行 · ${t.title}`,project:name,projectId:p.id,kind:'planned',role:t.role,done:t.done})
      for (const i of p.inbox) if (i.due) list.push({ key: `in-${i.id}`, date: i.due, title: i.title, project: name, projectId: p.id, kind: 'inbox', role: i.role })
    }
    return list
  }, [projects])
  const byDate = useMemo(() => {
    const map = new Map<string, Item[]>()
    for (const it of items) map.set(it.date, [...(map.get(it.date) ?? []), it])
    return map
  }, [items])

  const y = month.getFullYear(), m = month.getMonth()
  const offset = new Date(y, m, 1).getDay()
  const days = new Date(y, m + 1, 0).getDate()
  const cells = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(y, m, i - offset + 1)
    return { key: keyOf(d.getFullYear(), d.getMonth(), d.getDate()), day: d.getDate(), outside: d.getMonth() !== m }
  })
  const dayItems = byDate.get(picked) ?? []
  const pickedDate = new Date(`${picked}T00:00:00`)
  const shift = (n: number) => { setSlide(n > 0 ? 'next' : 'prev'); setMonth(new Date(y, m + n, 1)) }

  return (
    <div className={`pp-cal-layer ${closing ? 'is-closing' : ''}`} role="presentation" onClick={close}>
      <section className="pp-cal" role="dialog" aria-label="日历" onClick={(e) => e.stopPropagation()}>
        <div className="pp-cal-main">
          <header className="pp-cal-head">
            <button type="button" aria-label="上个月" onClick={() => shift(-1)}>‹</button>
            <h2>{y}年{m + 1}月</h2>
            <button type="button" aria-label="下个月" onClick={() => shift(1)}>›</button>
            <button type="button" className="pp-cal-today" onClick={() => { setSlide(''); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setPicked(TODAY) }}>今天</button>
          </header>
          <div className="pp-cal-week">{['周日', '周一', '周二', '周三', '周四', '周五', '周六'].map((w) => <span key={w}>{w}</span>)}</div>
          <div key={`${y}-${m}`} className={`pp-cal-grid ${slide ? `is-${slide}` : ''}`}>
            {cells.map((c) => {
              const list = byDate.get(c.key) ?? []
              const hasDeadline = list.some((it) => it.kind === 'deadline')
              return (
                <button type="button" key={c.key}
                  className={['pp-cal-day', c.key === TODAY ? 'is-today' : '', c.key === picked && c.key !== TODAY ? 'is-picked' : '', c.outside ? 'is-outside' : '', list.length ? 'has-items' : ''].filter(Boolean).join(' ')}
                  aria-label={`${c.day}日${list.length ? `，${list.length} 项` : ''}`}
                  onClick={() => { setPicked(c.key); if (c.outside) shift(c.key < keyOf(y, m, 1) ? -1 : 1) }}>
                  <b>{c.day}</b>
                  {list.length > 0 && <i className={hasDeadline ? 'is-deadline' : ''} aria-hidden="true" />}
                  {list.length > 0 && <small>{list.length > 1 ? `${list.length} 项` : list[0].title}</small>}
                </button>
              )
            })}
          </div>
        </div>
        <aside className="pp-cal-side">
          <div className="pp-cal-side-date">
            <b>{pickedDate.getDate()}</b>
            <span><em>{'星期' + '日一二三四五六'[pickedDate.getDay()]}</em><small>{pickedDate.getMonth() + 1}月</small></span>
          </div>
          <div className="pp-cal-list" key={picked}>
            {dayItems.length === 0 && !adding && <p className="pp-cal-empty">这天没有安排</p>}
            {dayItems.map((it) => (
              <button type="button" key={it.key} className={`pp-cal-item is-${it.kind} ${it.done ? 'is-done' : ''}`} onClick={() => { onOpenProject(it.projectId); close() }}>
                <span className="pp-cal-item-meta">{it.project}{it.role ? ` · ${it.role}` : ''}{it.kind === 'inbox' ? ' · 待确认' : ''}</span>
                <strong>{it.title}</strong>
              </button>
            ))}
          </div>
          <div className={`pp-cal-add ${adding ? 'is-open' : ''}`}>
            <div className="pp-collapse-inner">
              <div className="pp-cal-form">
                <input ref={inputRef} placeholder="要做什么" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') { e.stopPropagation(); setAdding(false) } }} />
                <span>项目</span>
                <div className="pp-ie-pills">
                  {projects.map((p) => <button key={p.id} type="button" className={draft.projectId === p.id ? 'is-on' : ''} onClick={() => setDraft({ ...draft, projectId: p.id, role: undefined })}>{splitName(p.name)[0]}</button>)}
                </div>
                {draftRoles.length > 0 && <>
                  <span>分工</span>
                  <div className="pp-ie-pills">
                    {draftRoles.map((r) => <button key={r} type="button" className={draft.role === r ? 'is-on' : ''} onClick={() => setDraft({ ...draft, role: draft.role === r ? undefined : r })}>{r}</button>)}
                  </div>
                </>}
                <span>预计用时</span>
                <div className="pp-ie-pills">
                  {[30, 60, 90, 120].map((n) => <button key={n} type="button" className={draft.estimate === n ? 'is-on' : ''} onClick={() => setDraft({ ...draft, estimate: n })}>{formatMinutes(n)}</button>)}
                </div>
              </div>
            </div>
          </div>
          <div className="pp-cal-actions">
            {adding ? <>
              <button type="button" className="pp-cal-close" onClick={() => setAdding(false)}>取消</button>
              <button type="button" className="pp-cal-primary" disabled={!draft.title.trim()} onClick={submit}>添加</button>
            </> : <>
              <button type="button" className="pp-cal-close" onClick={close}>关闭</button>
              <button type="button" className="pp-cal-primary" onClick={() => setAdding(true)}>添加事项</button>
            </>}
          </div>
        </aside>
      </section>
    </div>
  )
}
