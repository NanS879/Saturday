import type { ReactNode } from 'react'
import type { PanelCtx } from './context'
import { type IssueState, hasNumber } from './data'
import { FeedbackView, findQa } from './Interview'
import { Chip } from './ui'
import { Icon } from './icons'

export function DetailPanel({ ctx, onClose }: { ctx: PanelCtx; onClose: () => void }) {
  const { selection, project } = ctx
  let title = ''
  let body: ReactNode = null

  if (selection?.kind === 'contribution') {
    const record = project.contributions.find((c) => c.id === selection.id)
    title = '贡献记录'
    body = record ? (
      <div className="pp-detail-stack">
        <h3>{record.title}</h3>
        <p className="pp-muted pp-small">
          记录于 {record.createdAt}
          {record.updatedAt && ` · 更新于 ${record.updatedAt}`}
        </p>
        {(
          [
            ['我负责了什么', record.responsibility],
            ['遇到了什么问题', record.problem],
            ['做了什么决定或调整', record.decision],
            ['产生了什么结果', record.result],
          ] as const
        ).map(([label, value]) => (
          <div className="pp-detail-field" key={label}>
            <span>{label}</span>
            <p>{value || '未填写'}</p>
          </div>
        ))}
        {!hasNumber(record.result) && <p className="pp-hint-warn">结果缺少数据或案例依据，整理经历时会标注“待补充”。</p>}
        <div className="pp-detail-field">
          <span>关联任务</span>
          {record.taskIds.length ? (
            <ul className="pp-detail-links">
              {record.taskIds.map((id) => {
                const task = project.tasks.find((t) => t.id === id)
                return task ? (
                  <li key={id}>
                    <button type="button" onClick={() => ctx.go('overview', null)}>
                      {task.done ? '✓ ' : ''}
                      {task.title}
                    </button>
                  </li>
                ) : null
              })}
            </ul>
          ) : (
            <p className="pp-muted">未关联任务</p>
          )}
        </div>
        <div className="pp-detail-field">
          <span>材料与附件</span>
          {record.attachments.length ? (
            <div className="pp-chip-row">
              {record.attachments.map((name) => (
                <span className="pp-file-chip" key={name}>
                  {name}
                </span>
              ))}
            </div>
          ) : (
            <p className="pp-muted">暂无附件</p>
          )}
        </div>
        <div className="pp-inline-actions pp-actions-left">
          <button
            type="button"
            className="pp-btn pp-btn-primary"
            onClick={() => {
              ctx.updateUi((u) => ({
                ...u,
                contribForm: {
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
                },
              }))
              ctx.go('contribution', { kind: 'contribution', id: record.id })
            }}
          >
            编辑 / 补充
          </button>
          <button
            type="button"
            className="pp-btn pp-btn-ghost"
            onClick={() =>
              ctx.confirm({
                title: `删除「${record.title}」？`,
                body: '删除后不会出现在经历整理和模拟面试中，已生成的草稿不受影响。',
                confirmLabel: '删除',
                destructive: true,
                onConfirm: () => {
                  ctx.update((p) => ({
                    ...p,
                    contributions: p.contributions.filter((c) => c.id !== record.id),
                    ui: {
                      ...p.ui,
                      draftRecordIds: p.ui.draftRecordIds.filter((id) => id !== record.id),
                      interview: { ...p.ui.interview, contributionIds: p.ui.interview.contributionIds.filter((id) => id !== record.id) },
                    },
                  }))
                  ctx.select(null)
                  ctx.toast('已删除贡献记录')
                },
              })
            }
          >
            删除
          </button>
        </div>
      </div>
    ) : (
      <Missing />
    )
  } else if (selection?.kind === 'issue') {
    const evaluation = project.evaluations.find((e) => e.id === selection.evaluationId)
    const issue = evaluation?.issues.find((i) => i.id === selection.id)
    const material = project.materials.find((m) => m.id === issue?.materialId)
    title = '评估意见'
    const setState = (state: IssueState) =>
      ctx.update((p) => ({
        ...p,
        evaluations: p.evaluations.map((e) =>
          e.id === selection.evaluationId ? { ...e, issues: e.issues.map((i) => (i.id === selection.id ? { ...i, state } : i)) } : e,
        ),
      }))
    body =
      issue && evaluation ? (
        <div className="pp-detail-stack">
          <div className="pp-chip-row">
            <Chip tone="dark">{material?.kind === 'image' ? '图片' : `第 ${issue.page} 页`}</Chip>
            <Chip tone="soft">{issue.topic}</Chip>
          </div>
          <p className="pp-muted pp-small">
            {material ? `${material.name} · ${material.pageTitles[issue.page - 1] ?? ''}` : '材料已删除'} · {evaluation.label}
          </p>
          <div className="pp-detail-field">
            <span>具体问题</span>
            <p>{issue.problem}</p>
          </div>
          <div className="pp-detail-field">
            <span>为什么需要调整</span>
            <p>{issue.why}</p>
          </div>
          <div className="pp-detail-field">
            <span>可以怎么改</span>
            <p>{issue.fix}</p>
          </div>
          <div className="pp-detail-field">
            <span>处理状态</span>
            <div className="pp-segment pp-segment-small">
              {(
                [
                  ['open', '未标记'],
                  ['todo', '待修改'],
                  ['done', '已处理'],
                ] as const
              ).map(([state, label]) => (
                <button type="button" key={state} className={issue.state === state ? 'is-active' : ''} onClick={() => setState(state)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          {material && (
            <button
              type="button"
              className="pp-btn"
              onClick={() => {
                ctx.updateUi((u) => ({ ...u, activeEvalId: evaluation.id, previewMaterialId: material.id, previewPage: issue.page }))
                ctx.go('materials', selection)
              }}
            >
              定位到对应页面
            </button>
          )}
        </div>
      ) : (
        <Missing />
      )
  } else if (selection?.kind === 'qa') {
    const qa = findQa(ctx, selection.id)
    title = '问答记录'
    body = qa ? (
      <div className="pp-detail-stack">
        <Chip tone="soft">
          {qa.followUp ? '追问' : '主问题'} · {qa.focus}
        </Chip>
        <h3>{qa.question}</h3>
        <div className="pp-detail-field">
          <span>我的回答</span>
          <p>{qa.skipped ? '已跳过' : qa.answer}</p>
        </div>
        <FeedbackView qa={qa} />
      </div>
    ) : (
      <Missing />
    )
  }

  return (
    <aside className="pp-detail" aria-label={title}>
      <header>
        <span className="pp-detail-badge" aria-hidden="true">
          <Icon name={selection?.kind === 'contribution' ? 'contribution' : selection?.kind === 'issue' ? 'materials' : 'interview'} size={16} />
        </span>
        <strong>{title}</strong>
        <button type="button" aria-label="关闭详情" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="pp-detail-scroll">{body}</div>
    </aside>
  )
}

function Missing() {
  return <p className="pp-muted">该内容已被删除。</p>
}

