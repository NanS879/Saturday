const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto')
const { TaskStore } = require('../task-store.cjs')
const req = (store, action, data = {}) => store.request({ action, requestId: crypto.randomUUID(), ...data })
const project = id => ({ id, name: '合成项目', description: '仅用于测试', details: { type: '课程项目', goal: '', role: '', deadline: '', status: '进行中', contributions: [], drafts: [], materials: [], evaluations: [], reviews: [], activities: [] } })
const task = (id, projectId) => ({ id, title: '同名任务', projectId, isCompleted: false, duration: 30, note: '合成备注', role: '设计' })
async function setup(t, options) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'saturday-integration-unit-'))
  const store = new TaskStore(directory, options)
  await store.open(); assert.equal((await req(store, 'initialize')).ok, true)
  t.after(async () => { await store.close(); await fs.rm(directory, { recursive: true, force: true, maxRetries: 6, retryDelay: 80 }) })
  return store
}
test('整合：项目与多个同名任务同次原子保存，两个进程读取一致', async t => {
  const store = await setup(t), p = project('p'), a = task('a', 'p'), b = task('b', 'p')
  const changes = { projects: [{ id: 'p', before: null, after: p }], tasks: [a, b].map(after => ({ id: after.id, before: null, after })) }
  const first = await req(store, 'workspacePatch', { changes })
  assert.equal(first.ok, true); assert.equal(first.snapshot.tasks.length, 2)
  const revision = first.snapshot.revision
  assert.equal((await req(store, 'workspacePatch', { changes })).snapshot.revision, revision)
  const reader = new TaskStore(store.directory, { readOnly: true }); await req(reader, 'initialize')
  assert.deepEqual(reader.snapshot().tasks, store.snapshot().tasks); assert.deepEqual(reader.projects, store.projects)
  assert.equal(JSON.parse(await fs.readFile(store.file)).version, 9)
})
test('整合：字段比较防旧界面覆盖，非冲突更新保留主进程字段', async t => {
  const store = await setup(t); await req(store, 'projectAdd', { project: project('p') }); const a = task('a', 'p')
  await req(store, 'add', { tasks: [a] })
  await req(store, 'update', { id: 'a', task: { id: 'a', duration: 45 } })
  assert.equal((await req(store, 'workspacePatch', { changes: { tasks: [{ id: 'a', before: a, after: { ...a, title: '新标题' } }] } })).ok, true)
  assert.equal(store.tasks[0].duration, 45)
  const before = await fs.readFile(store.file, 'utf8')
  assert.equal((await req(store, 'workspacePatch', { changes: { tasks: [{ id: 'a', before: a, after: { ...a, title: '旧界面覆盖' } }] } })).ok, false)
  assert.equal(await fs.readFile(store.file, 'utf8'), before)
})
test('整合：写入失败不发布半份项目任务，恢复重试保持原身份', async t => {
  let broken = false
  const store = await setup(t, { io: { ...fs, rename: async (...args) => { if (broken) throw Object.assign(Error('synthetic'), { code: 'EACCES' }); return fs.rename(...args) } } })
  const before = await fs.readFile(store.file, 'utf8'), changes = { projects: [{ id: 'p', before: null, after: project('p') }], tasks: [{ id: 'a', before: null, after: task('a', 'p') }] }
  broken = true; assert.equal((await req(store, 'workspacePatch', { changes })).ok, false)
  assert.equal(await fs.readFile(store.file, 'utf8'), before); assert.deepEqual(store.projects, [])
  broken = false; assert.equal((await req(store, 'workspacePatch', { changes })).ok, true)
})
test('整合：候选不能绕过项目核对写入正式任务；确认后全局只有一条', async t => {
  const store = await setup(t); await req(store, 'projectAdd', { project: project('p') })
  await req(store, 'candidateEnqueue', { candidates: [{ id: 'c', taskId: 'a', source: '合成聊天', original: '合成原文', draft: { title: '同名任务', projectId: 'p', duration: 30 } }] })
  assert.equal((await req(store, 'workspacePatch', { changes: { tasks: [{ id: 'a', before: null, after: task('a', 'p') }] } })).ok, false)
  assert.equal((await req(store, 'candidateConfirm', { id: 'c' })).ok, true)
  assert.equal((await req(store, 'candidateConfirm', { id: 'c' })).ok, true)
  assert.equal(store.tasks.length, 1)
})
test('整合：拒绝未知字段、恶意原型、悬空归属与临时图片地址', async t => {
  const store = await setup(t), bad = project('bad')
  for (const details of [{ tasks: [] }, JSON.parse('{"__proto__":{}}'), { materials: [{ id: 'm', kind: 'image', name: 'bad', previewUrl: 'blob:lost' }] }]) {
    assert.equal((await req(store, 'workspacePatch', { changes: { projects: [{ id: 'bad', before: null, after: { ...bad, details } }] } })).ok, false)
  }
  assert.equal((await req(store, 'workspacePatch', { changes: { tasks: [{ id: 'a', before: null, after: task('a', 'missing') }] } })).ok, false)
  assert.deepEqual(store.tasks, []); assert.deepEqual(store.projects, [])
})
test('整合：完成任务与活动计时原子结束；旧快照不复活删掉的任务', async t => {
  const store = await setup(t); await req(store, 'projectAdd', { project: project('p') }); const a = task('a', 'p')
  await req(store, 'add', { tasks: [a] }); await req(store, 'executionStart', { id: 'r', taskId: 'a' })
  assert.equal((await req(store, 'workspacePatch', { changes: { tasks: [{ id: 'a', before: a, after: { ...a, isCompleted: true } }] } })).ok, true)
  assert.equal(store.execution.records[0].status, 'completed')
  await req(store, 'delete', { id: 'a' })
  assert.equal((await req(store, 'workspacePatch', { changes: { tasks: [{ id: 'a', before: a, after: { ...a, title: '不能复活' } }] } })).ok, false)
})
test('整合：v8 升级有备份且保留正式 ID、空列表重启不注入示例', async t => {
  const store = await setup(t), current = JSON.parse(await fs.readFile(store.file, 'utf8'))
  current.version = 8; await fs.writeFile(store.file, JSON.stringify(current))
  assert.equal((await req(store, 'initialize')).ok, true)
  assert.equal(JSON.parse(await fs.readFile(store.file, 'utf8')).version, 9)
  assert.deepEqual(store.tasks, []); assert.deepEqual(store.projects, [])
  assert.ok((await fs.readdir(store.backups)).length > 0)
})
test('整合：项目导出包含新界面的成果和复盘，不带原始候选或图片数据', async t => {
  const store = await setup(t), p = project('p')
  p.details.contributions = [{ id: 'c', title: '本人贡献', responsibility: '本人完成', problem: '', decision: '', result: '合成结果', taskIds: [], attachments: [] }]
  p.details.materials = [{ id: 'm', name: '合成图片', kind: 'image', previewUrl: 'data:image/png;base64,AAAA', pages: 1 }]
  await req(store, 'projectAdd', { project: p })
  const output = require('../project-archive.cjs').projection(store.snapshot(), 'p', { rehearsals: true })
  assert.equal(output.workspace.contributions[0].title, '本人贡献')
  assert.equal(output.workspace.materials[0].previewUrl, undefined)
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'saturday-export-integration-'))
  t.after(() => fs.rm(parent, { recursive: true, force: true, maxRetries: 6, retryDelay: 80 }))
  const bundle = await require('../project-archive.cjs').writePackage(store.directory, parent, store.snapshot(), 'p', { attachmentIds: [], rehearsals: true }, crypto.randomUUID())
  assert.equal(JSON.parse(await fs.readFile(path.join(bundle, 'project.json'), 'utf8')).workspace.contributions[0].title, '本人贡献')
  assert.match(await fs.readFile(path.join(bundle, '报告.md'), 'utf8'), /本人贡献/)
  assert.equal(JSON.parse(await fs.readFile(path.join(bundle, 'manifest.json'), 'utf8')).files.length, 2)
})
test('整合：项目 AI 使用指定模型和显式材料，错误/取消不伪造结果', async () => {
  const service = require('../project-ai.cjs'); let sent
  const fetchImpl = async (_url, options) => { sent = JSON.parse(options.body); return { ok: true, json: async () => ({ choices: [{ message: { content: '{"outline":["合成提纲"]}' } }] }) } }
  const result = await service.generate({ prompt: '仅合成材料', model: 'deepseek-flash', secret: 'synthetic', fetchImpl })
  assert.deepEqual(result, { outline: ['合成提纲'] }); assert.equal(sent.model, 'deepseek-flash'); assert.equal(sent.messages[1].content, '仅合成材料')
  await assert.rejects(service.generate({ prompt: 'x', model: 'wrong', secret: 'synthetic', fetchImpl }))
  await assert.rejects(service.generate({ prompt: 'x', model: 'deepseek-flash', secret: '', fetchImpl }))
  assert.throws(() => service.parse('not json')); assert.throws(() => service.parse('[]'))
  await assert.rejects(service.generate({ prompt: 'x', model: 'deepseek-flash', secret: 'synthetic', signal: AbortSignal.abort(), fetchImpl }))
})
test('整合：IPC 只接受明确动作及有界的点击区域', () => {
  const { validAction } = require('../ipc-policy.cjs')
  assert.equal(validAction({ action: 'runShell' }), false)
  assert.equal(validAction({ action: 'hitRegions', regions: [{ x: 1, y: 2, width: Infinity, height: 10 }] }), false)
  assert.equal(validAction({ action: 'hitRegions', regions: [{ x: 1, y: 2, width: 20, height: 10 }] }), true)
  assert.equal(validAction({ action: 'projectAI', prompt: 'x'.repeat(16_000_001) }), false)
})
test('整合：真实前端草稿结构能保存，界面状态不污染任务', async t => {
  const store = await setup(t), p = project('p')
  p.details.draftState = require('../../Frontend/SaturdayUI/src/projects/data.ts').createUi()
  p.details.draftState.taskForm = { open: true, title: '未提交输入', due: '', estimate: '60' }
  assert.equal((await req(store, 'projectAdd', { project: p })).ok, true)
  assert.deepEqual(store.tasks, [])
  const reader = new TaskStore(store.directory, { readOnly: true }); assert.equal((await req(reader, 'initialize')).ok, true)
  assert.equal(reader.projects[0].details.draftState.taskForm.title, '未提交输入')
})
test('整合：界面草稿不使排期失效，实际估时变化仍要求重新核对', async t => {
  const store = await setup(t), p = project('p'); await req(store, 'projectAdd', { project: p }); await req(store, 'add', { tasks: [task('a', 'p')] })
  const fingerprint = require('../planning.cjs').fingerprint, before = fingerprint(store.snapshot())
  const changed = { ...p, details: { ...p.details, draftState: { taskFilter: 'done' } } }
  assert.equal((await req(store, 'projectUpdate', { project: changed })).ok, true)
  assert.equal(fingerprint(store.snapshot()), before)
  await req(store, 'update', { id: 'a', task: { id: 'a', duration: 45 } })
  assert.notEqual(fingerprint(store.snapshot()), before)
})
