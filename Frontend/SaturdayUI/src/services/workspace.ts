import { useSyncExternalStore } from 'react'
import { createUi, type Project, type PendingTask, type ProjectUi } from '../projects/data'
import type { Task } from '../taskLogic'

export type NativeProject = { id: string; name: string; description: string; details?: Partial<Omit<Project, 'id' | 'name' | 'intro' | 'tasks' | 'inbox' | 'ui' | 'progress'>> & {draftState?:ProjectUi} }
export type NativeTask = Task & { projectId?: string | null; note?: string; role?: string; origin?: string; taskSource?: string; plannedEndAt?: number | null }
export type Candidate = { id: string; taskId: string; source: string; original: string; status: string; draft: { title: string; dueAt?: number | null; duration?: number | null; projectId?: string | null }; audit: unknown[] }
export type ExecutionRecord = { id: string; taskId: string; title: string; ms: number; status: string; startedAt: number }
export type CalendarEvent = { id: string; title: string; category: string; startAt: number; endAt: number }
export type Snapshot = { revision: number; projects: NativeProject[]; tasks: NativeTask[]; candidates: Candidate[]; events: CalendarEvent[]; execution: { records: ExecutionRecord[] }; plans: unknown[] }
type Reply = { requestId: string; ok: boolean; snapshot?: Snapshot; error?: { code: string; message: string }; [key: string]: unknown }
type Bridge = { request: (body: Record<string, unknown>) => Promise<Reply> }
type State = { ready: boolean; pending: number; error: string; snapshot: Snapshot; projects: Project[]; loose: PendingTask[]; active: ExecutionRecord | null }
const empty = (): Snapshot => ({ revision: -1, projects: [], tasks: [], candidates: [], events: [], execution: { records: [] }, plans: [] })
const ui = new Map<string, ProjectUi>()
const listeners = new Set<() => void>()
const bridge = () => (window as unknown as { saturdayTasks?: Bridge }).saturdayTasks
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value))
export const dateOnly = (at?: number | null) => {
  if (at == null) return ''
  const d = new Date(at)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const atDate = (value: string, previous?: number | null) => !value ? null : dateOnly(previous) === value ? previous : new Date(`${value}T23:59:00`).getTime()
function pending(c: Candidate): PendingTask {
  const d = c.draft.dueAt == null ? null : new Date(c.draft.dueAt)
  return { id: c.id, title: c.draft.title, due: dateOnly(c.draft.dueAt), dueTime: d ? `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : '', estimate: c.draft.duration ?? 0, source: c.source.includes('畅课') ? '畅课识别' : '聊天识别', origin: c.original }
}
function projectView(s: Snapshot): Project[] {
  return s.projects.map(p => ({ id: p.id, name: p.name, intro: p.description, type: '课程项目', goal: '', role: '', deadline: '', status: '进行中', contributions: [], drafts: [], materials: [], evaluations: [], reviews: [], activities: [], ...p.details,
    tasks: s.tasks.filter(t => t.projectId === p.id).map(t => ({ id: t.id, title: t.title, due: dateOnly(t.dueAt), estimate: t.duration ?? 0, done: t.isCompleted, source: (t.taskSource ?? '手动添加') as Project['tasks'][number]['source'], origin: t.origin ?? t.source, note: t.note ?? '', role: t.role, planned: dateOnly(t.plannedAt), focusMinutes: Math.floor(s.execution.records.filter(r => r.taskId === t.id).reduce((sum, r) => sum + r.ms, 0) / 60000) })),
    inbox: s.candidates.filter(c => c.status === 'pending' && c.draft.projectId === p.id).map(pending),
    ui: ui.get(p.id) ?? p.details?.draftState ?? createUi(),
  }))
}
let state: State = { ready: false, pending: 0, error: '', snapshot: empty(), projects: [], loose: [], active: null }
let acknowledged = empty(), initializing: Promise<void> | null = null
type Command = { body: Record<string, unknown>; resolve: (reply: Reply) => void; reject: (error: Error) => void }
const queue: Command[] = []
let draining = false
function publish(snapshot = state.snapshot, extra: Partial<State> = {}) {
  state = { ...state, ...extra, snapshot, projects: projectView(snapshot), loose: snapshot.candidates.filter(c => c.status === 'pending' && !c.draft.projectId).map(pending), active: snapshot.execution.records.find(r => ['running', 'paused'].includes(r.status)) ?? null }
  for (const listener of listeners) listener()
}
async function drain() {
  if (draining || state.error || !state.ready) return
  draining = true
  try {
    while (queue.length && !state.error) {
      const item = queue[0]
      try {
        const transport = bridge()
        if (!transport) throw Error('请通过“启动星期六”打开桌面应用。网页预览不能保存正式数据。')
        const reply = await transport.request(item.body)
        if (!reply.ok) throw Error(reply.error?.message ?? '保存失败，修改尚未写入。')
        if (reply.snapshot && reply.snapshot.revision >= acknowledged.revision) acknowledged = reply.snapshot
        queue.shift()
        publish(queue.length ? state.snapshot : acknowledged, { pending: queue.length, error: '' })
        item.resolve(reply)
      } catch (error) {
        if(item.body.action !== 'workspacePatch'){queue.shift();publish(queue.length?state.snapshot:acknowledged,{pending:queue.length});item.reject(error as Error);continue}
        // Keep the command, its stable IDs and the visible draft for an explicit retry.
        publish(state.snapshot, { error: (error as Error).message, pending: queue.length })
        break
      }
    }
  } finally { draining = false }
}
export function command(action: string, payload: Record<string, unknown> = {}): Promise<Reply> {
  if (!state.ready) return Promise.reject(Error('数据尚未就绪。'))
  const promise = new Promise<Reply>((resolve, reject) => queue.push({ body: clone({ action, requestId: crypto.randomUUID(), ...payload }), resolve, reject }))
  publish(state.snapshot, { pending: queue.length })
  void drain()
  return promise
}
export function retry() { publish(state.snapshot, { error: '' }); if (!state.ready) void initialize(); else void drain() }
export async function recoverBackup(backupName: string) {
  if (draining || queue.length) throw Error('请先处理未保存的修改，再恢复备份。')
  const transport = bridge()
  if (!transport) throw Error('请在桌面应用中恢复。')
  const reply = await transport.request({ action: 'recover', requestId: crypto.randomUUID(), backupName })
  if (!reply.ok || !reply.snapshot) throw Error(reply.error?.message ?? '恢复失败，原数据保留。')
  acknowledged = reply.snapshot
  ui.clear()
  publish(acknowledged, { ready: true, error: '', pending: 0 })
}
export async function discardAndReload() {
  if (draining) return
  for (const item of queue) item.reject(Error('已放弃未保存修改。'))
  queue.length = 0
  clearTimeout(draftTimer);draftsDirty=false;ui.clear()
  publish(acknowledged, { error: '', pending: 0, ready: false })
  await initialize()
}
export function getWorkspace() { return state }
export function useWorkspace() { return useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener) } }, getWorkspace) }
export async function initialize() {
  if (initializing) return initializing
  initializing = (async () => {
    try {
      const transport = bridge()
      if (!transport) throw Error('网页仅供预览。请运行“启动星期六.cmd”以使用本机保存、AI 和采集。')
      // This integration uses its own data directory; never silently import demo caches.
      const reply = await transport.request({ action: 'initialize', requestId: crypto.randomUUID() })
      if (!reply.ok || !reply.snapshot) throw Error(reply.error?.message ?? '读取失败。')
      acknowledged = reply.snapshot
      publish(acknowledged, { ready: true, error: '', pending: 0 })
    } catch (error) { publish(state.snapshot, { ready: false, error: (error as Error).message }) }
    finally { initializing = null }
  })()
  return initializing
}
window.addEventListener('saturday-tasks', event => {
  const s = (event as CustomEvent<Snapshot>).detail
  if (!s || !Array.isArray(s.tasks) || s.revision < acknowledged.revision) return
  acknowledged = s
  if (!queue.length) publish(s)
  else publish({ ...state.snapshot, execution: s.execution })
})

function changes<T extends { id: string }>(before: T[], after: T[]) {
  const old = new Map(before.map(x => [x.id, x])), next = new Map(after.map(x => [x.id, x]))
  return [...new Set([...old.keys(), ...next.keys()])].flatMap(id => same(old.get(id), next.get(id)) ? [] : [{ id, before: old.get(id) ?? null, after: next.get(id) ?? null }])
}
function commit(next: Snapshot) {
  const delta = { projects: changes(state.snapshot.projects, next.projects), tasks: changes(state.snapshot.tasks, next.tasks) }
  if (!delta.projects.length && !delta.tasks.length) { publish(next); return }
  publish(next)
  void command('workspacePatch', { changes: delta }).catch(() => {})
}
let draftTimer: ReturnType<typeof setTimeout>|undefined
let draftsDirty=false
export function flushDrafts(){
 if(!draftsDirty||!state.ready)return
 clearTimeout(draftTimer);draftsDirty=false
 const next=clone(state.snapshot)
 next.projects=next.projects.map(p=>{
  const draft=ui.get(p.id)
  if(!draft)return p
  const clean=clone(draft);clean.generating=false;clean.interview.submitting=false;clean.interview.transcribing=false
  return {...p,details:{...p.details,draftState:clean}}
 })
 commit(next)
}
export function setProjects(value: Project[] | ((projects: Project[]) => Project[])) {
  const list = typeof value === 'function' ? value(state.projects) : value
  const next = clone(state.snapshot)
  next.projects = list.map(p => {
    ui.set(p.id, p.ui)
    const { id, name, intro, tasks: _tasks, inbox: _inbox, ui: _ui, progress: _progress, ...details } = p
    return { id, name: name.trim(), description: intro, details }
  })
  const ids = new Set(list.map(p => p.id))
  const oldTasks = new Map(next.tasks.map(t => [t.id, t]))
  next.tasks = [...next.tasks.filter(t => !t.projectId || !ids.has(t.projectId)), ...list.flatMap(p => p.tasks.map(t => {
    const old = oldTasks.get(t.id)
    return { ...old, id: t.id, projectId: p.id, title: t.title, dueAt: atDate(t.due, old?.dueAt), duration: t.estimate || null, isCompleted: t.done, category: old?.category ?? '学习', priority: old?.priority ?? 'normal', time: old?.time ?? '待安排', taskSource: t.source, source: old?.source ?? t.source, note: t.note, role: t.role, origin: t.origin ?? '', plannedAt: t.planned ? dateOnly(old?.plannedAt) === t.planned ? old?.plannedAt : new Date(`${t.planned}T09:00:00`).getTime() : old?.plannedAt }
  }))] as NativeTask[]
  commit(clone(next))
  draftsDirty=true;clearTimeout(draftTimer);draftTimer=setTimeout(flushDrafts,650)
}
export function updateNativeTasks(fn: (tasks: NativeTask[]) => NativeTask[]) { commit({ ...state.snapshot, tasks: clone(fn(state.snapshot.tasks)) }) }
export async function enqueueIncoming(items: { id: string; title: string; due: string; dueTime?: string; estimate: number; source: string; origin: string }[]) {
  const candidates = items.map(item => ({ id: item.id.length <= 200 ? item.id : `candidate-${crypto.randomUUID()}`, taskId: crypto.randomUUID(), source: item.source, original: item.origin, draft: { title: item.title, dueAt: item.due ? new Date(`${item.due}T${item.dueTime || '23:59'}:00`).getTime() : null, duration: item.estimate || null, projectId: null } }))
  for (let index = 0; index < candidates.length; index += 100) await command('candidateEnqueue', { candidates: candidates.slice(index, index + 100) })
}
export function editCandidate(item: PendingTask, projectId: string | null) {
  return command('candidateUpdate', { id: item.id, draft: { title: item.title, dueAt: item.due ? new Date(`${item.due}T${item.dueTime || '23:59'}:00`).getTime() : null, duration: item.estimate || null, projectId: projectId && projectId !== 'none' ? projectId : null } })
}
export function acceptCandidate(id: string) { return command('candidateConfirm', { id }) }
export function ignoreCandidate(id: string) { return command('candidateIgnore', { id }) }
export function startExecution(taskId: string) { return command('executionStart', { id: crypto.randomUUID(), taskId }) }
export function pauseExecution() { const r = state.active; if (r) return command(r.status === 'running' ? 'executionPause' : 'executionResume', { id: r.id }) }
export function endExecution(complete = false) { const r = state.active; if (r) return command(complete ? 'executionComplete' : 'executionEnd', { id: r.id }) }
