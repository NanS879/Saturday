'use strict'

// Application service for the redesigned UI. Tasks are never stored inside projects.
// Entity patches use field-level compare-and-swap, and are committed by TaskStore once.
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const forbidden = new Set(['__proto__', 'prototype', 'constructor'])
const detailKeys = ['draftState', 'type', 'goal', 'role', 'deadline', 'status', 'contributions', 'drafts', 'materials', 'evaluations', 'reviews', 'activities']
function assert(condition, message) { if (!condition) throw Object.assign(new Error(message), { code: 'WORKSPACE_INVALID' }) }
function json(value, depth = 0) {
  assert(depth < 40, '资料层级过深。')
  if (value === null || typeof value === 'boolean') return
  if (typeof value === 'number') { assert(Number.isFinite(value), '资料包含无效数字。'); return }
  if (typeof value === 'string') { assert(value.length <= 2_000_000, '单项资料过长。'); return }
  assert(value && typeof value === 'object', '资料不是有效 JSON。')
  if (Array.isArray(value)) { assert(value.length <= 5000, '资料条目过多。'); value.forEach(v => json(v, depth + 1)); return }
  for (const [key, v] of Object.entries(value)) { assert(!forbidden.has(key), '资料字段无效。'); json(v, depth + 1) }
}
function details(value) {
  assert(value && !Array.isArray(value) && typeof value === 'object', '项目资料无效。')
  assert(Object.keys(value).every(k => detailKeys.includes(k)), '项目资料含未知字段。')
  assert(JSON.stringify(value).length <= 12_000_000, '项目资料超过 12 MB，请减少材料内容。')
  json(value)
  for (const key of ['type', 'goal', 'role', 'deadline', 'status']) if (value[key] !== undefined) assert(typeof value[key] === 'string', '项目文字字段无效。')
  if (value.deadline) assert(/^\d{4}-\d{2}-\d{2}$/.test(value.deadline) && !Number.isNaN(Date.parse(value.deadline)), '项目截止日期无效。')
  if (value.status !== undefined) assert(['进行中', '已完成'].includes(value.status), '项目状态无效。')
  for (const key of ['contributions', 'drafts', 'materials', 'evaluations', 'reviews', 'activities']) {
    if (value[key] === undefined) continue
    assert(Array.isArray(value[key]), '项目资料列表无效。')
    const ids = new Set()
    for (const item of value[key]) {
      assert(item && typeof item.id === 'string' && item.id.length > 0 && item.id.length <= 200 && !ids.has(item.id), '项目资料缺少唯一身份。')
      ids.add(item.id)
      if (key === 'materials') {
        assert(['pdf', 'image'].includes(item.kind) && typeof item.name === 'string', '材料格式无效。')
        assert(!item.previewUrl || /^data:image\/(?:png|jpeg|webp);base64,/.test(item.previewUrl), '材料预览必须是可持久化的图片。')
      }
    }
  }
  return structuredClone(value)
}

function patch(items, changes, validate, allowed) {
  assert(Array.isArray(changes) && changes.length <= 1000, '保存批次无效。')
  const next = structuredClone(items), seen = new Set()
  for (const change of changes) {
    assert(change && typeof change.id === 'string' && change.id && !seen.has(change.id), '保存身份无效或重复。')
    seen.add(change.id)
    const index = next.findIndex(item => item.id === change.id), current = next[index] ?? null
    const before = change.before ?? null, after = change.after ?? null
    if (equal(current, after)) continue // Acknowledgement loss: retries are idempotent.
    if (after === null) {
      assert(equal(current, before), '记录已变化，请重新读取后再删除。')
      if (index >= 0) next.splice(index, 1)
    } else if (before === null) {
      assert(current === null, '记录身份冲突，请重新读取。')
      assert(after.id === change.id, '不能修改记录身份。')
      next.push(validate(after))
    } else {
      assert(current && before.id === change.id && after.id === change.id, '记录已删除或身份无效。')
      const merged = { ...current }
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (equal(before[key], after[key])) continue
        assert(allowed.includes(key) && key !== 'id', '修改字段无效。')
        assert(equal(current[key], before[key]) || equal(current[key], after[key]), '同一字段已在别处更新，请重新读取；本次未覆盖。')
        if (after[key] === undefined) delete merged[key]; else merged[key] = after[key]
      }
      next[index] = validate(merged)
    }
  }
  return next
}
function operate(state, request, { project, record, taskFields }) {
  assert(Object.keys(request.changes ?? {}).every(k => ['projects', 'tasks'].includes(k)), '保存集合无效。')
  const projects = patch(state.projects, request.changes?.projects ?? [], project, ['id', 'name', 'description', 'details'])
  // Project deletion is intentionally unsupported: preserve historical references.
  assert(state.projects.every(p => projects.some(n => n.id === p.id)), '请归档项目，不能直接删除历史项目。')
  const tasks = patch(state.tasks, request.changes?.tasks ?? [], v => record(v, true), taskFields)
  const projectIds = new Set(projects.map(p => p.id))
  assert(tasks.every(t => t.projectId == null || projectIds.has(t.projectId)), '所属项目不存在。')
  // A pending candidate can enter the formal list only through candidateConfirm.
  for (const t of tasks) if (!state.tasks.some(old => old.id === t.id)) {
    assert(!state.candidates.some(c => c.taskId === t.id), '识别结果请通过核对入口确认。')
  }
  return { projects, tasks }
}
module.exports = { details, operate, patch }
