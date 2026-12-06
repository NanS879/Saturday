import { useRef, useState } from 'react'
import type { PanelCtx } from './context'
import { type Contribution, type DraftVersion, type Purpose, emptyContribution, hasNumber, nowLabel, purposeLabels, uid } from './data'
import { requestAI } from './request'
import { Check, Chip, Empty, Loading, SectionHead } from './ui'

const fields: Array<{ key: 'responsibility' | 'problem' | 'decision' | 'result'; label: string; placeholder: string }> = [
  { key: 'responsibility', label: '我负责了什么', placeholder: '例如：独立设计访谈提纲，访谈 6 位同学' },
  { key: 'problem', label: '遇到了什么问题', placeholder: '例如：访谈问题太宽泛，得不到具体痛点' },
  { key: 'decision', label: '做了什么决定或调整', placeholder: '例如：改为围绕具体经历追问' },
  { key: 'result', label: '产生了什么结果', placeholder: '尽量写出数据、对比或具体案例' },
]

export function Contributions({ ctx }: { ctx: PanelCtx }) {
  const { project, updateUi } = ctx
  const { ui } = project
  const form = ui.contribForm
  const values = form.values
  const fileInput = useRef<HTMLInputElement>(null)
  const doneTasks = project.tasks.filter((task) => task.done)
  const activeDraft = project.drafts.find((d) => d.id === ui.activeDraftId) ?? project.drafts[0]
  const selectedRecords = project.contributions.filter((c) => ui.draftRecordIds.includes(c.id))

  const setValues = (patch: Partial<typeof values>) =>
    updateUi((u) => ({ ...u, contribForm: { ...u.contribForm, values: { ...u.contribForm.values, ...patch } } }))

  const openForm = (record?: Contribution) =>
    updateUi((u) => ({
      ...u,
      contribForm: record
        ? {
            open: true,
            editingId: record.id,
            values: {
              title: record.title,
              responsibility: record.responsibility,
              problem: record.problem,
              decision: record.decision,
              result: record.result,
              taskIds: record.taskIds,
              attachments: record.attachments,
            },
          }
        : u.contribForm.open && !u.contribForm.editingId
          ? u.contribForm
          : { open: true, editingId: null, values: u.contribForm.editingId ? emptyContribution() : u.contribForm.values },
    }))

  const saveRecord = () => {
    const editingId = form.editingId
    if (editingId) {
      ctx.update((p) => ({
        ...p,
        contributions: p.contributions.map((c) => (c.id === editingId ? { ...c, ...values, updatedAt: nowLabel() } : c)),
        ui: { ...p.ui, contribForm: { open: false, editingId: null, values: emptyContribution() } },
      }))
      ctx.select({ kind: 'contribution', id: editingId })
      ctx.toast('贡献记录已更新')
    } else {
      const record: Contribution = { ...values, id: uid('c'), createdAt: nowLabel() }
      ctx.update((p) => ({
        ...p,
        contributions: [record, ...p.contributions],
        ui: {
          ...p.ui,
          draftRecordIds: [...p.ui.draftRecordIds, record.id],
          contribForm: { open: false, editingId: null, values: emptyContribution() },
        },
      }))
      ctx.log({ kind: '贡献', text: `新增贡献记录「${record.title}」`, view: 'contribution', selection: { kind: 'contribution', id: record.id } })
      ctx.select({ kind: 'contribution', id: record.id })
      ctx.toast('已添加贡献记录')
    }
  }

  const generate = (request: string) => {
    if (!selectedRecords.length) return
    const projectId = project.id
    const purpose = ui.draftPurpose
    const snapshot = project
    const records = selectedRecords
    updateUi((u) => ({ ...u, generating: true }))
    void requestAI<{text:string;warnings:string[]}>(`请根据项目与个人贡献整理${purpose}项目经历。仅使用给出的事实，缺少的证据放进 warnings。用户补充要求：${request}。输出 JSON：{"text":"项目经历","warnings":["提示"]}。资料：${JSON.stringify({project:{name:snapshot.name,intro:snapshot.intro,goal:snapshot.goal,role:snapshot.role},records})}`).then(({text,warnings}) => {
      if(typeof text!=='string'||!Array.isArray(warnings))throw Error('AI 回复格式不正确，请重试。')
      ctx.updateById(projectId, (p) => {
        const draft: DraftVersion = {
          id: uid('d'),
          label: `v${p.drafts.length + 1}`,
          purpose,
          text,
          warnings,
          recordIds: records.map((r) => r.id),
          request,
          createdAt: nowLabel(),
        }
        return {
          ...p,
          drafts: [draft, ...p.drafts],
          ui: { ...p.ui, generating: false, activeDraftId: draft.id, draftRequest: '' },
        }
      })
    }).catch(error=>{updateUi(u=>({...u,generating:false}));ctx.toast(error.message||'生成失败，请重试。')})
  }

  const editedText = activeDraft ? (ui.draftEdits[activeDraft.id] ?? activeDraft.text) : ''
  const dirty = activeDraft ? ui.draftEdits[activeDraft.id] !== undefined && ui.draftEdits[activeDraft.id] !== activeDraft.text : false

  return (
    <div className="pp-scroll">

      <section className="pp-card">
        <SectionHead
          title="贡献记录"
          hint={`${project.contributions.length} 条`}
          actions={
            <button type="button" className="pp-btn pp-btn-primary" onClick={() => openForm()}>
              添加记录
            </button>
          }
        />

        {form.open && (
          <form
            className="pp-contrib-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (values.title.trim() && values.responsibility.trim()) saveRecord()
            }}
          >
            <div className="pp-form-title">
              <strong>{form.editingId ? '编辑贡献记录' : '新的贡献记录'}</strong>
              
            </div>
            <label className="pp-field">
              <span>记录标题</span>
              <input value={values.title} placeholder="例如：发布流程重新设计" onChange={(e) => setValues({ title: e.target.value })} />
            </label>
            <div className="pp-form-grid">
              {fields.map((field) => (
                <label className="pp-field" key={field.key}>
                  <span>{field.label}</span>
                  <textarea rows={2} value={values[field.key]} placeholder={field.placeholder} onChange={(e) => setValues({ [field.key]: e.target.value })} />
                </label>
              ))}
            </div>
            {values.result && !hasNumber(values.result) && (
              <p className="pp-hint-warn">结果中没有数据或具体案例，整理经历时会提示补充。</p>
            )}
            <div className="pp-field">
              <span>关联已完成任务（可选）</span>
              {doneTasks.length ? (
                <div className="pp-chip-row">
                  {doneTasks.map((task) => (
                    <button
                      type="button"
                      key={task.id}
                      className={`pp-pill ${values.taskIds.includes(task.id) ? 'is-selected' : ''}`}
                      onClick={() =>
                        setValues({
                          taskIds: values.taskIds.includes(task.id) ? values.taskIds.filter((id) => id !== task.id) : [...values.taskIds, task.id],
                        })
                      }
                    >
                      {task.title}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="pp-muted">当前项目还没有已完成的任务。</p>
              )}
            </div>
            <div className="pp-field">
              <span>附件（可选）</span>
              <div className="pp-chip-row">
                {values.attachments.map((name) => (
                  <span className="pp-file-chip" key={name}>
                    {name}
                    <button type="button" aria-label={`移除 ${name}`} onClick={() => setValues({ attachments: values.attachments.filter((a) => a !== name) })}>
                      ×
                    </button>
                  </span>
                ))}
                <button type="button" className="pp-pill" onClick={() => fileInput.current?.click()}>
                  + 添加附件
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    const names = Array.from(e.target.files ?? []).map((f) => f.name)
                    setValues({ attachments: [...new Set([...values.attachments, ...names])] })
                    e.target.value = ''
                  }}
                />
              </div>
            </div>
            <div className="pp-inline-actions">
              <button
                type="button"
                className="pp-btn"
                onClick={() => updateUi((u) => ({ ...u, contribForm: { ...u.contribForm, open: false } }))}
              >
                收起
              </button>
              {(form.editingId || Object.values(values).some((v) => (Array.isArray(v) ? v.length : v))) && (
                <button
                  type="button"
                  className="pp-btn pp-btn-ghost"
                  onClick={() => updateUi((u) => ({ ...u, contribForm: { open: false, editingId: null, values: emptyContribution() } }))}
                >
                  放弃编辑
                </button>
              )}
              <button type="submit" className="pp-btn pp-btn-primary" disabled={!values.title.trim() || !values.responsibility.trim()}>
                {form.editingId ? '保存修改' : '保存记录'}
              </button>
            </div>
          </form>
        )}
        {!form.open && (form.editingId || values.title || values.responsibility) && (
          <button type="button" className="pp-resume" onClick={() => updateUi((u) => ({ ...u, contribForm: { ...u.contribForm, open: true } }))}>
            有一条未保存的{form.editingId ? '修改' : '记录'}「{values.title || '未命名'}」，点击继续编辑
          </button>
        )}

        {project.contributions.length === 0 ? (
          <Empty title="还没有贡献记录" body="完成一项任务后，花一分钟写下你负责了什么、做了什么决定。" />
        ) : (
          <ul className="pp-record-list">
            {project.contributions.map((record) => {
              const selected = ctx.selection?.kind === 'contribution' && ctx.selection.id === record.id
              const checked = ui.draftRecordIds.includes(record.id)
              return (
                <li key={record.id}>
                  <div
                    role="button"
                    tabIndex={0}
                    className={`pp-record ${selected ? 'is-selected' : ''} ${checked ? 'is-checked' : ''}`}
                    onClick={() => ctx.select({ kind: 'contribution', id: record.id })}
                    onKeyDown={(e) => e.key === 'Enter' && ctx.select({ kind: 'contribution', id: record.id })}
                  >
                    <Check
                      checked={checked}
                      label={`用于整理：${record.title}`}
                      onChange={() =>
                        updateUi((u) => ({
                          ...u,
                          draftRecordIds: checked ? u.draftRecordIds.filter((id) => id !== record.id) : [...u.draftRecordIds, record.id],
                        }))
                      }
                    />
                    <div className="pp-record-body">
                      <div className="pp-record-title">
                        <strong>{record.title}</strong>
                        {!hasNumber(record.result) && <Chip tone="yellow">结果待补充依据</Chip>}
                      </div>
                      <p>{record.responsibility}</p>
                      <small>
                        {record.createdAt}
                        {record.taskIds.length > 0 && ` · 关联 ${record.taskIds.length} 项任务`}
                        {record.attachments.length > 0 && ` · ${record.attachments.length} 个附件`}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="pp-btn pp-btn-small pp-btn-ghost"
                      onClick={(e) => {
                        e.stopPropagation()
                        openForm(record)
                      }}
                    >
                      编辑
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="pp-card">
        <SectionHead title="经历整理" hint={`已选 ${selectedRecords.length} 条`} />
        <div className="pp-field pp-purpose-field">
          <span>用途</span>
          <div className="pp-purpose-seg" role="radiogroup" aria-label="用途">
            {(Object.keys(purposeLabels) as Purpose[]).map((purpose) => (
              <button
                type="button"
                key={purpose}
                role="radio"
                aria-checked={ui.draftPurpose === purpose}
                className={ui.draftPurpose === purpose ? 'is-active' : ''}
                onClick={() => updateUi((u) => ({ ...u, draftPurpose: purpose }))}
              >
                {purposeLabels[purpose]}
              </button>
            ))}
          </div>
        </div>
        <div className="pp-inline-actions pp-actions-left">
          <button
            type="button"
            className="pp-btn pp-btn-primary"
            disabled={!selectedRecords.length || ui.generating}
            onClick={() => generate('')}
          >
            整理项目经历
          </button>
          {!selectedRecords.length && <span className="pp-muted">先勾选记录</span>}
        </div>

        {ui.generating && <Loading title="正在整理项目经历" steps={['读取勾选的贡献记录', '区分团队成果与个人贡献', '按用途组织结构']} />}

        {!ui.generating && activeDraft && (
          <div className="pp-draft">
            <div className="pp-version-row" role="tablist" aria-label="草稿版本">
              {project.drafts.map((draft) => (
                <button
                  type="button"
                  role="tab"
                  key={draft.id}
                  aria-selected={draft.id === activeDraft.id}
                  className={draft.id === activeDraft.id ? 'is-active' : ''}
                  onClick={() => updateUi((u) => ({ ...u, activeDraftId: draft.id }))}
                >
                  {draft.label}
                  <small>{draft.savedAt ? '已保存' : '草稿'}</small>
                </button>
              ))}
            </div>
            <div className="pp-draft-meta">
              <Chip tone="soft">{purposeLabels[activeDraft.purpose]}</Chip>
              <span className="pp-muted">
                生成于 {activeDraft.createdAt} · 基于 {activeDraft.recordIds.length} 条记录
                {activeDraft.request && ` · 补充要求：${activeDraft.request}`}
              </span>
              {activeDraft.savedAt ? <Chip tone="green">已保存 {activeDraft.savedAt}</Chip> : <Chip tone="yellow">未保存草稿</Chip>}
              {dirty && <Chip tone="dark">有未保存的修改</Chip>}
            </div>
            {activeDraft.warnings.length > 0 && (
              <ul className="pp-warnings">
                {activeDraft.warnings.map((warning, i) => (
                  <li key={`${warning}-${i}`}>{warning}</li>
                ))}
              </ul>
            )}
            <textarea
              className="pp-draft-editor"
              value={editedText}
              aria-label="经历草稿"
              onChange={(e) => updateUi((u) => ({ ...u, draftEdits: { ...u.draftEdits, [activeDraft.id]: e.target.value } }))}
            />
            <div className="pp-inline-actions pp-actions-left">
              <button
                type="button"
                className="pp-btn"
                onClick={() => {
                  navigator.clipboard
                    ?.writeText(editedText)
                    .then(() => ctx.toast('已复制到剪贴板'))
                    .catch(() => ctx.toast('复制失败，请手动选择文字复制'))
                }}
              >
                复制文字
              </button>
              <button
                type="button"
                className="pp-btn pp-btn-primary"
                disabled={Boolean(activeDraft.savedAt) && !dirty}
                onClick={() => {
                  const id = activeDraft.id
                  ctx.update((p) => {
                    const edits = { ...p.ui.draftEdits }
                    delete edits[id]
                    return {
                      ...p,
                      drafts: p.drafts.map((d) => (d.id === id ? { ...d, text: editedText, savedAt: nowLabel() } : d)),
                      ui: { ...p.ui, draftEdits: edits },
                    }
                  })
                  ctx.log({ kind: '经历', text: `保存经历草稿 ${activeDraft.label}（${purposeLabels[activeDraft.purpose]}）`, view: 'contribution', draftId: id })
                  ctx.toast(`已保存 ${activeDraft.label}`)
                }}
              >
                保存版本
              </button>
            </div>
            <div className="pp-regen">
              <input
                value={ui.draftRequest}
                placeholder="补充要求，例如：更精简 / 突出用户研究能力"
                onChange={(e) => updateUi((u) => ({ ...u, draftRequest: e.target.value }))}
              />
              <button type="button" className="pp-btn" disabled={!selectedRecords.length} onClick={() => generate(ui.draftRequest)}>
                重新整理
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
