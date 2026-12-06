import { useState } from 'react'
import { command, useWorkspace, type CalendarEvent } from '../services/workspace'
import './project-tools.css'

type Plan = { id: string; status: string; warnings: string[]; slots: { taskId: string; startAt: number; endAt: number; reason: string }[]; omitted: { taskId: string; reason: string }[] }
type Attachment = { id: string; projectId: string; name: string; size: number; rev: number; removed: boolean }
export function ProjectTools({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { snapshot, pending } = useWorkspace()
  const [tab, setTab] = useState<'plan' | 'execution' | 'archive'>('plan')
  const [start, setStart] = useState(''), [end, setEnd] = useState(''), [budget, setBudget] = useState(120)
  const [notice, setNotice] = useState(''), [busy, setBusy] = useState(false), [planId, setPlanId] = useState('')
  const [scope, setScope] = useState<{ token: string; tasks: number; execution: number; files: unknown[] } | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [history, setHistory] = useState(false)
  const plan = (snapshot.plans as Plan[]).find(p => p.id === planId)
  const tasks = snapshot.tasks.filter(t => t.projectId === projectId)
  const records = snapshot.execution.records.filter(r => tasks.some(t => t.id === r.taskId))
  const attachments = ((snapshot as unknown as { attachments?: Attachment[] }).attachments ?? []).filter(a => a.projectId === projectId && !a.removed)
  const options = { attachmentIds: selected, history, rehearsals: true }
  const act = async (operation: () => Promise<unknown>) => {
    if (busy || pending) return
    setBusy(true); setNotice('')
    try { await operation() } catch (error) { setNotice((error as Error).message) } finally { setBusy(false) }
  }
  const generate = () => act(async () => {
    if (!start || !end || +new Date(end) <= +new Date(start)) throw Error('请填写实际空闲的开始和结束时间。')
    const id = crypto.randomUUID()
    await command('planGenerate', { id, input: { projectId, date: start.slice(0, 10), totalMinutes: budget, energy: 'medium', preference: 'deadline', windows: [{ startAt: +new Date(start), endAt: +new Date(end) }], estimates: {} } })
    setPlanId(id); setNotice('规划草稿已保存。请核对，确认后才应用。')
  })
  return <div className="project-tools-layer" role="presentation"><section className="project-tools" role="dialog" aria-modal="true" aria-label="项目工具">
    <header><div><small>星期六 / 项目工作台</small><h2>让每一步都有记录</h2></div><button onClick={onClose} aria-label="关闭项目工具">×</button></header>
    <nav aria-label="项目工具导航">{([['plan', '时间规划'], ['execution', '投入记录'], ['archive', '项目档案']] as const).map(([key, label]) => <button key={key} aria-pressed={tab === key} className={tab === key ? 'is-active' : ''} onClick={() => setTab(key)}>{label}</button>)}</nav>
    {tab === 'plan' && <div className="project-tools-content"><p>结合截止、完整估时和日历占用安排任务；保留已有安排。</p>
      <div className="project-tools-fields"><label>空闲开始<input type="datetime-local" value={start} onChange={e => setStart(e.target.value)} /></label><label>空闲结束<input type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} /></label><label>可投入分钟<input type="number" min={1} max={1440} value={budget} onChange={e => setBudget(Number(e.target.value))} /></label></div>
      <button className="is-primary" disabled={busy || !!pending} onClick={generate}>生成本地规划</button>
      {plan && <><h3>{plan.status === 'confirmed' ? '已确认安排' : '核对规划草稿'}</h3>{plan.slots.map(slot => <article key={slot.taskId}><strong>{tasks.find(t => t.id === slot.taskId)?.title}</strong><p>{new Date(slot.startAt).toLocaleString('zh-CN')} — {new Date(slot.endAt).toLocaleTimeString('zh-CN')}</p><small>{slot.reason}</small></article>)}{plan.warnings.map((w, i) => <p key={i}>{w}</p>)}{plan.omitted.map(o => <p key={o.taskId}>{tasks.find(t => t.id === o.taskId)?.title}：{o.reason}</p>)}{plan.status === 'draft' && <button className="is-primary" disabled={busy || !!pending || !plan.slots.length} onClick={() => void act(async () => { await command('planConfirm', { id: plan.id }); setNotice('安排已应用，今日待办和日历已同步。') })}>确认并应用安排</button>}</>}
      <details><summary>历史规划（{snapshot.plans.filter(p => (p as { input?: { projectId: string } }).input?.projectId === projectId).length}）</summary>{(snapshot.plans as (Plan & { input: { projectId: string } })[]).filter(p => p.input.projectId === projectId).map(p => <button key={p.id} onClick={() => setPlanId(p.id)}>{p.status === 'confirmed' ? '已应用' : p.status === 'draft' ? '草稿' : '已取消'} · {p.slots.length} 项任务</button>)}</details>
    </div>}
    {tab === 'execution' && <div className="project-tools-content"><p>计时由桌面服务记录。暂停、结束本次和完成任务分别保存；退出期间不补计时长。</p><strong className="project-tools-total">{Math.floor(records.reduce((sum, r) => sum + r.ms, 0) / 60000)} <small>分钟累计投入</small></strong>{!records.length && <p>还没有计时记录。在任务旁点击开始即可记录投入。</p>}{records.map(r => <article key={r.id}><strong>{r.title}</strong><p>{(r.ms / 60000).toFixed(1)} 分钟 · {({ running: '进行中', paused: '已暂停', completed: '已完成', ended: '已结束', interrupted: '中断待核对' } as Record<string, string>)[r.status] ?? r.status}</p></article>)}</div>}
    {tab === 'archive' && <div className="project-tools-content"><p>将成果文件复制到本机项目档案，原文件移动后仍可使用副本。导出前请核对项目范围与附件。</p><button disabled={busy || !!pending} onClick={() => void act(async () => { await command('archiveChoose', { projectId, id: crypto.randomUUID(), operationId: crypto.randomUUID(), note: '', outcomeId: null }); setScope(null); setNotice('文件副本已保存。') })}>添加成果文件</button>
      {attachments.map(a => <article key={a.id}><label><input type="checkbox" checked={selected.includes(a.id)} onChange={e => { setScope(null); setSelected(e.target.checked ? [...selected, a.id] : selected.filter(id => id !== a.id)) }} />{a.name} <small>{(a.size / 1024).toFixed(1)} KB</small></label><button onClick={() => void act(async () => { await command('archiveOpen', { id: a.id, projectId }) })}>打开副本</button><button onClick={() => void act(async () => { await command('archiveReveal', { id: a.id, projectId }) })}>所在位置</button></article>)}
      <label><input type="checkbox" checked={history} onChange={e => { setHistory(e.target.checked); setScope(null) }} />包含历史版本与答辩记录</label>
      <p>导出项目、任务、投入、成果整理、材料分析和答辩复盘。密钥、全量聊天和候选原文不包含在项目包中。</p>
      <button disabled={busy || !!pending} onClick={() => void act(async () => { const r = await command('archivePreview', { projectId, options }); setScope(r.scope as typeof scope) })}>核对导出范围</button>
      {scope && <div><p>正式任务 {scope.tasks} 项 · 投入记录 {scope.execution} 项 · 已选文件 {selected.length} 份</p><button className="is-primary" disabled={busy || !!pending} onClick={() => void act(async () => { const r = await command('archiveExport', { projectId, options, scopeToken: scope.token, operationId: crypto.randomUUID() }); setNotice(r.cancelled ? '已取消导出。' : `项目包已保存：${r.directory}`) })}>确认并选择导出位置</button></div>}
    </div>}
    {(busy || notice) && <footer role="status">{busy ? '正在处理…' : notice}</footer>}
  </section></div>
}
