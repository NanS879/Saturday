import { useRef, useState } from 'react'
import type { PanelCtx } from './context'
import {
  type EvalPurpose,
  type Evaluation,
  type Material,
  type Project,
  demoDeckTitles,
  demoDeckTitlesV2,
  evalPurposeLabels,
  nowLabel,
  uid,
} from './data'
import { requestAI } from './request'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Check, Chip, Empty, Loading, SectionHead } from './ui'

const issueStateLabel = { open: '未标记', todo: '待修改', done: '已处理' } as const

export const latestMaterials = (project: Project) =>
  project.materials.filter(
    (material) => !project.materials.some((other) => other.family === material.family && other.version > material.version),
  )

function scheduleParse(ctx: PanelCtx, projectId: string, materialId: string) {
  window.setTimeout(
    () => {
      ctx.updateById(projectId, (p) => {
        const target = p.materials.find((m) => m.id === materialId)
        if (!target) return p
        const failed = Boolean(target.failOnce)
        const materials = p.materials.map((m) =>
          m.id === materialId ? { ...m, status: failed ? ('failed' as const) : ('ready' as const), failOnce: false } : m,
        )
        if (failed) return { ...p, materials }
        const siblings = p.materials.filter((m) => m.family === target.family && m.id !== target.id).map((m) => m.id)
        const selected = p.ui.evalSetup.materialIds.filter((id) => !siblings.includes(id))
        return {
          ...p,
          materials,
          ui: { ...p.ui, evalSetup: { ...p.ui.evalSetup, materialIds: [...new Set([...selected, materialId])] } },
        }
      })
    },
    0,
  )
}

export function Materials({ ctx }: { ctx: PanelCtx }) {
  const { project, updateUi } = ctx
  const { ui } = project
  const uploadInput = useRef<HTMLInputElement>(null)
  const versionInput = useRef<HTMLInputElement>(null)
  const [versionTarget, setVersionTarget] = useState<Material | null>(null)
  const [dragging, setDragging] = useState(false)
  const [showHistory, setShowHistory] = useState(false)

  const current = latestMaterials(project)
  const history = project.materials.filter((m) => !current.includes(m))
  const ready = current.filter((m) => m.status === 'ready')
  const setup = ui.evalSetup
  const evaluation = project.evaluations.find((e) => e.id === ui.activeEvalId) ?? project.evaluations[0]

  const addMaterials = (items: Array<Omit<Material, 'id' | 'status' | 'uploadedAt'>>, message: string) => {
    const created = items.map((item) => ({ ...item, id: uid('m'), status: 'parsing' as const, uploadedAt: nowLabel() }))
    ctx.update((p) => ({ ...p, materials: [...p.materials, ...created] }))
    created.forEach((m) => scheduleParse(ctx, project.id, m.id))
    ctx.log({ kind: '材料', text: message, view: 'materials' })
    ctx.toast(message)
  }

  const fromFiles = async (files: File[], family?: Material) => {
    const results: Array<Omit<Material, 'id' | 'status' | 'uploadedAt'>> = []
    for (const file of files) {
      if(file.size>9_000_000){ctx.toast(`${file.name} 超过 9 MB，请压缩后导入`);continue}
      const pdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name)
      if(!pdf&&!file.type.startsWith('image/'))continue
      try {
        let pageTexts:string[]=[]
        let previewUrl:string|undefined
        if(pdf){
          const pdfjs=await import('pdfjs-dist');pdfjs.GlobalWorkerOptions.workerSrc=workerUrl
          const doc=await pdfjs.getDocument({data:await file.arrayBuffer()}).promise
          for(let page=1;page<=doc.numPages;page++){
            const content=await (await doc.getPage(page)).getTextContent()
            pageTexts.push(content.items.map(item=>'str' in item?item.str:'').join(' '))
          }
        } else {
          const image=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(Error('读取图片失败'));reader.readAsDataURL(file)})
          previewUrl=image
          const result=await requestAI<{text:string}>('',image);pageTexts=[result.text||'']
        }
        results.push({name:file.name,kind:pdf?'pdf':'image',pages:pageTexts.length,family:family?.family??uid('f'),version:family?family.version+1:1,pageTitles:pageTexts.map((_,i)=>pdf?`第 ${i+1} 页`:file.name),pageTexts,previewUrl})
      }catch(error){ctx.toast(`${file.name} 读取失败：${(error as Error).message}`)}
    }
    return results
  }
  const handleFiles = async (files: File[]) => {
    ctx.toast('正在读取材料内容…')
    const items=await fromFiles(files)
    if(items.length)addMaterials(items,`导入 ${items.length} 份材料`)
    else ctx.toast('没有可读取的 PDF 或图片')
  }

  const importDemo = () =>
    addMaterials(
      [
        { name: '书渡_结课汇报_v1.pdf', kind: 'pdf', pages: 10, family: 'deck', version: 1, pageTitles: demoDeckTitles, demoDeck: true },
        { name: '测试现场照片.jpg', kind: 'image', pages: 1, family: 'photo', version: 1, pageTitles: ['测试现场照片'] },
        { name: '访谈记录截图.png', kind: 'image', pages: 1, family: 'notes', version: 1, pageTitles: ['访谈记录截图'], failOnce: true },
      ],
      '导入 3 份示例材料',
    )

  const uploadVersion = (material: Material) => {
    if (material.demoDeck) {
      ctx.confirm({
        title: '上传修改后的版本？',
        body: `将导入「书渡_结课汇报_v${material.version + 1}.pdf」作为新版本。v${material.version} 及其评估结果会保留在历史中。`,
        confirmLabel: '上传新版本',
        onConfirm: () =>
          addMaterials(
            [
              {
                name: `书渡_结课汇报_v${material.version + 1}.pdf`,
                kind: 'pdf',
                pages: 10,
                family: material.family,
                version: material.version + 1,
                pageTitles: demoDeckTitlesV2,
                demoDeck: true,
              },
            ],
            `上传「${material.name}」的修改版 v${material.version + 1}`,
          ),
      })
    } else {
      setVersionTarget(material)
      versionInput.current?.click()
    }
  }

  const removeMaterial = (material: Material) =>
    ctx.confirm({
      title: `删除「${material.name}」？`,
      body: '删除后不能用于新的评估和模拟问答。已完成的评估记录会保留，但无法再预览该材料。',
      confirmLabel: '删除',
      destructive: true,
      onConfirm: () => {
        ctx.update((p) => ({
          ...p,
          materials: p.materials.filter((m) => m.id !== material.id),
          ui: {
            ...p.ui,
            evalSetup: { ...p.ui.evalSetup, materialIds: p.ui.evalSetup.materialIds.filter((id) => id !== material.id) },
            interview: { ...p.ui.interview, materialIds: p.ui.interview.materialIds.filter((id) => id !== material.id) },
          },
        }))
        ctx.toast(`已删除「${material.name}」`)
      },
    })

  const startEvaluation = () => {
    const materials = ready.filter((m) => setup.materialIds.includes(m.id))
    if (!materials.length) return
    const projectId = project.id
    const previous = project.evaluations.find((e) => e.status === 'done')
    const id = uid('e')
    const label = `第 ${project.evaluations.length + 1} 次评估`
    const draft: Evaluation = {
      id,
      label,
      materialIds: materials.map((m) => m.id),
      purpose: setup.purpose,
      context: setup.context,
      duration: setup.duration,
      createdAt: nowLabel(),
      status: 'analyzing',
      issues: [],
    }
    const snapshot = project
    ctx.update((p) => ({
      ...p,
      evaluations: [draft, ...p.evaluations],
      ui: { ...p.ui, activeEvalId: id, previewMaterialId: materials[0].id, previewPage: 1 },
    }))
    ctx.select(null)
    const extracted=materials.map(m=>({id:m.id,name:m.name,pages:m.pageTexts||[]}))
    if(extracted.some(m=>!m.pages.some(p=>p.trim()))) {
      ctx.updateById(projectId,p=>({...p,evaluations:p.evaluations.filter(e=>e.id!==id)}))
      ctx.toast('材料没有提取到文字；图片型 PDF 暂不支持，请使用文字版 PDF 或单张图片。')
      return
    }
    void requestAI<{issues:Array<{materialId:string;page:number;topic:string;problem:string;why:string;fix:string}>}>(`请评估项目演示材料，按课程汇报、作品集面试或路演的用途指出具体问题，禁止臆造未提供的内容。只引用实际页码。输出 JSON：{"issues":[{"materialId":"原文件id","page":1,"topic":"主题","problem":"问题","why":"原因","fix":"建议"}]}。项目：${JSON.stringify({name:snapshot.name,intro:snapshot.intro,goal:snapshot.goal})}；用途：${setup.purpose}；补充：${setup.context}；时长：${setup.duration}；页面文字：${JSON.stringify(extracted)}`).then(result=>{
      if(!Array.isArray(result.issues))throw Error('AI 回复格式不正确。')
      const issues=result.issues.filter(x=>materials.some(m=>m.id===x.materialId&&x.page>=1&&x.page<=m.pages)).map(x=>({...x,id:uid('issue'),state:'open' as const}))
      ctx.updateById(projectId,p=>({...p,evaluations:p.evaluations.map(e=>e.id===id?{...e,status:'done',issues}:e)}))
    }).catch(error=>{ctx.updateById(projectId,p=>({...p,evaluations:p.evaluations.filter(e=>e.id!==id)}));ctx.toast(error.message||'分析失败，请重试。')})
  }

  return (
    <div className="pp-scroll">

      <section className="pp-card">
        <SectionHead
          title="材料"
          hint="PDF / 图片"
          actions={
            history.length > 0 && (
              <button type="button" className="pp-btn pp-btn-ghost" onClick={() => setShowHistory((v) => !v)}>
                {showHistory ? '收起历史版本' : `历史版本 ${history.length}`}
              </button>
            )
          }
        />
        <div
          className={`pp-dropzone ${dragging ? 'is-dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false) }}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            handleFiles(Array.from(e.dataTransfer.files))
          }}
        >
          
          <button type="button" className="pp-btn pp-btn-primary" onClick={() => uploadInput.current?.click()}>
            选择 PDF / 图片
          </button>

          <input
            ref={uploadInput}
            type="file"
            multiple
            hidden
            accept="application/pdf,image/*"
            onChange={(e) => {
              handleFiles(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          <input
            ref={versionInput}
            type="file"
            hidden
            accept="application/pdf,image/*"
            onChange={async (e) => {
              const target = versionTarget
              const items = target ? await fromFiles(Array.from(e.target.files ?? []).slice(0, 1), target) : []
              if (target && items.length) addMaterials(items, `上传「${target.name}」的修改版 v${target.version + 1}`)
              setVersionTarget(null)
              e.target.value = ''
            }}
          />
        </div>

        {current.length > 0 && (
          <ul className="pp-material-list">
            {current.map((material) => (
              <MaterialRow key={material.id} material={material} ctx={ctx} onVersion={() => uploadVersion(material)} onRemove={() => removeMaterial(material)} />
            ))}
          </ul>
        )}
        {showHistory && history.length > 0 && (
          <ul className="pp-material-list is-history">
            {history.map((material) => (
              <MaterialRow key={material.id} material={material} ctx={ctx} history onRemove={() => removeMaterial(material)} />
            ))}
          </ul>
        )}
      </section>

      {current.length > 0 && (
        <section className="pp-card">
          <SectionHead title="本次评估" />
          {ready.length === 0 ? (
            <p className="pp-muted">材料解析完成后可选择。</p>
          ) : (
            <div className="pp-chip-row pp-select-list">
              {ready.map((material) => {
                const checked = setup.materialIds.includes(material.id)
                return (
                  <label key={material.id} className={`pp-select-item ${checked ? 'is-checked' : ''}`}>
                    <Check
                      checked={checked}
                      label={material.name}
                      onChange={() =>
                        updateUi((u) => ({
                          ...u,
                          evalSetup: {
                            ...u.evalSetup,
                            materialIds: checked ? u.evalSetup.materialIds.filter((id) => id !== material.id) : [...u.evalSetup.materialIds, material.id],
                          },
                        }))
                      }
                    />
                    <span>{material.name}</span>
                  </label>
                )
              })}
            </div>
          )}
          <div className="pp-field">
            <span>展示用途</span>
            <div className="pp-chip-row">
              {(Object.keys(evalPurposeLabels) as EvalPurpose[]).map((purpose) => (
                <button
                  type="button"
                  key={purpose}
                  className={`pp-pill ${setup.purpose === purpose ? 'is-selected' : ''}`}
                  onClick={() => updateUi((u) => ({ ...u, evalSetup: { ...u.evalSetup, purpose } }))}
                >
                  {evalPurposeLabels[purpose]}
                </button>
              ))}
            </div>
          </div>
          <div className="pp-form-grid pp-form-grid-wide">
            <label className="pp-field">
              <span>背景补充（可选）</span>
              <textarea
                rows={2}
                value={setup.context}
                placeholder="老师要求、岗位信息、汇报重点等"
                onChange={(e) => updateUi((u) => ({ ...u, evalSetup: { ...u.evalSetup, context: e.target.value } }))}
              />
            </label>
            <label className="pp-field">
              <span>展示时长（可选）</span>
              <span className="pp-unit-input">
                <input
                  inputMode="numeric"
                  value={setup.duration}
                  placeholder="例如 8"
                  onChange={(e) => updateUi((u) => ({ ...u, evalSetup: { ...u.evalSetup, duration: e.target.value.replace(/\D/g, '') } }))}
                />
                <span>分钟</span>
              </span>
            </label>
          </div>
          <div className="pp-inline-actions pp-actions-left">
            <button
              type="button"
              className="pp-btn pp-btn-primary"
              disabled={!ready.some((m) => setup.materialIds.includes(m.id)) || evaluation?.status === 'analyzing'}
              onClick={startEvaluation}
            >
              {project.evaluations.length ? '重新评估' : '开始评估'}
            </button>
            
          </div>
        </section>
      )}

      {current.length === 0 && project.evaluations.length === 0 && (
        <Empty title="还没有导入材料" body="导入汇报 PDF、作品集页面或截图后，可以选择用途开始评估。" />
      )}

      {evaluation && <EvaluationWorkspace ctx={ctx} evaluation={evaluation} />}
    </div>
  )
}

function MaterialRow({
  material,
  ctx,
  history,
  onVersion,
  onRemove,
}: {
  material: Material
  ctx: PanelCtx
  history?: boolean
  onVersion?: () => void
  onRemove: () => void
}) {
  return (
    <li className={`pp-material-row is-${material.status}`}>
      <span className="pp-file-icon">{material.kind === 'pdf' ? 'PDF' : 'IMG'}</span>
      <div className="pp-material-name">
        <strong>{material.name}</strong>
        <small>
          {material.kind === 'pdf' ? `${material.pages} 页` : '1 张图片'} · v{material.version} · {material.uploadedAt}
          {history && ' · 历史版本'}
        </small>
      </div>
      {material.status === 'parsing' && (
        <span className="pp-status-parsing">
          <span className="pp-spinner pp-spinner-small" aria-hidden="true" />
          解析中
        </span>
      )}
      {material.status === 'ready' && <Chip tone="green">已解析</Chip>}
      {material.status === 'failed' && (
        <>
          <Chip tone="red">解析失败</Chip>
          <button
            type="button"
            className="pp-btn pp-btn-small"
            onClick={() => {
              ctx.update((p) => ({ ...p, materials: p.materials.map((m) => (m.id === material.id ? { ...m, status: 'parsing' } : m)) }))
              scheduleParse(ctx, ctx.project.id, material.id)
            }}
          >
            重试
          </button>
        </>
      )}
      {!history && material.status === 'ready' && onVersion && (
        <button type="button" className="pp-btn pp-btn-small" onClick={onVersion}>
          上传修改版
        </button>
      )}
      <button type="button" className="pp-btn pp-btn-small pp-btn-ghost" onClick={onRemove} disabled={material.status === 'parsing'}>
        删除
      </button>
    </li>
  )
}

function EvaluationWorkspace({ ctx, evaluation }: { ctx: PanelCtx; evaluation: Evaluation }) {
  const { project, updateUi } = ctx
  const { ui } = project
  const materials = evaluation.materialIds.map((id) => project.materials.find((m) => m.id === id))
  const previewId = evaluation.materialIds.includes(ui.previewMaterialId ?? '') ? ui.previewMaterialId! : evaluation.materialIds[0]
  const material = project.materials.find((m) => m.id === previewId)
  const page = Math.min(ui.previewPage, material?.pages ?? 1)
  const issues = evaluation.issues
  const visibleIssues = ui.issueFilter === 'page' ? issues.filter((i) => i.materialId === previewId && i.page === page) : issues
  const selectedIssueId = ctx.selection?.kind === 'issue' ? ctx.selection.id : null
  const counts = { todo: issues.filter((i) => i.state === 'todo').length, done: issues.filter((i) => i.state === 'done').length }
  const index = project.evaluations.indexOf(evaluation)
  const previous = project.evaluations[index + 1]

  const setPreview = (materialId: string, nextPage: number) => updateUi((u) => ({ ...u, previewMaterialId: materialId, previewPage: nextPage }))

  return (
    <section className="pp-card pp-eval">
      <SectionHead
        title="评估结果"
        hint={`${evaluation.label} · ${evalPurposeLabels[evaluation.purpose]} · ${evaluation.createdAt}${evaluation.duration ? ` · ${evaluation.duration} 分钟` : ''}`}
        actions={
          project.evaluations.length > 1 && (
            <select
              className="pp-select"
              aria-label="评估历史"
              value={evaluation.id}
              onChange={(e) => {
                updateUi((u) => ({ ...u, activeEvalId: e.target.value, previewPage: 1, previewMaterialId: null }))
                ctx.select(null)
              }}
            >
              {project.evaluations.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.label} · {e.createdAt}
                  {e.status === 'analyzing' ? '（分析中）' : ''}
                </option>
              ))}
            </select>
          )
        }
      />
      {evaluation.status === 'analyzing' ? (
        <Loading
          title="正在分析材料，完成前不会展示结论"
          steps={['提取每页文字与结构', '检查目标、顺序与个人职责', '核对结论是否有依据', '整理修改建议']}
          interval={700}
        />
      ) : (
        <>
          <div className="pp-eval-summary">
            <span>
              共 <strong>{issues.length}</strong> 条意见
            </span>
            <span>
              待修改 <strong>{counts.todo}</strong>
            </span>
            <span>
              已处理 <strong>{counts.done}</strong>
            </span>
            {previous && previous.status === 'done' && (
              <span className="pp-muted">
                上次 {previous.issues.length} 条 → 本次 {issues.length} 条
              </span>
            )}
          </div>
          <div className="pp-eval-grid">
            <div className="pp-preview">
              {materials.length > 1 && (
                <div className="pp-version-row">
                  {materials.map((m, i) =>
                    m ? (
                      <button type="button" key={m.id} className={m.id === previewId ? 'is-active' : ''} onClick={() => setPreview(m.id, 1)}>
                        {m.name}
                      </button>
                    ) : (
                      <button type="button" key={evaluation.materialIds[i]} disabled>
                        材料已删除
                      </button>
                    ),
                  )}
                </div>
              )}
              {material ? (
                <>
                  <Slide material={material} page={page} highlight={issues.filter((i) => i.materialId === material.id && i.page === page).length} />
                  <div className="pp-pager">
                    <button type="button" className="pp-btn pp-btn-small" disabled={page <= 1} onClick={() => setPreview(material.id, page - 1)}>
                      上一页
                    </button>
                    <span>
                      {material.kind === 'pdf' ? `第 ${page} / ${material.pages} 页` : '图片'}
                    </span>
                    <button type="button" className="pp-btn pp-btn-small" disabled={page >= material.pages} onClick={() => setPreview(material.id, page + 1)}>
                      下一页
                    </button>
                  </div>
                  {material.pages > 1 && (
                    <div className="pp-thumbs">
                      {Array.from({ length: material.pages }, (_, i) => {
                        const n = issues.filter((issue) => issue.materialId === material.id && issue.page === i + 1).length
                        return (
                          <button type="button" key={i} className={i + 1 === page ? 'is-active' : ''} onClick={() => setPreview(material.id, i + 1)}>
                            {i + 1}
                            {n > 0 && <small>{n}</small>}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </>
              ) : (
                <Empty title="材料已删除" body="该材料已被删除，评估意见仍然保留。" />
              )}
            </div>
            <div className="pp-issues">
              <div className="pp-segment pp-segment-small">
                <button type="button" className={ui.issueFilter === 'page' ? 'is-active' : ''} onClick={() => updateUi((u) => ({ ...u, issueFilter: 'page' }))}>
                  本页意见
                </button>
                <button type="button" className={ui.issueFilter === 'all' ? 'is-active' : ''} onClick={() => updateUi((u) => ({ ...u, issueFilter: 'all' }))}>
                  全部意见
                </button>
              </div>
              {visibleIssues.length === 0 ? (
                <p className="pp-muted pp-issues-empty">{ui.issueFilter === 'page' ? '这一页没有发现问题。' : '本次评估没有发现问题。'}</p>
              ) : (
                <ul>
                  {visibleIssues.map((issue) => {
                    const m = project.materials.find((x) => x.id === issue.materialId)
                    return (
                      <li key={issue.id}>
                        <button
                          type="button"
                          className={`pp-issue ${selectedIssueId === issue.id ? 'is-selected' : ''} is-${issue.state}`}
                          onClick={() => {
                            setPreview(issue.materialId, issue.page)
                            ctx.select({ kind: 'issue', id: issue.id, evaluationId: evaluation.id })
                          }}
                        >
                          <span className="pp-issue-head">
                            <Chip tone="dark">{m?.kind === 'image' ? '图片' : `第 ${issue.page} 页`}</Chip>
                            <Chip tone="soft">{issue.topic}</Chip>
                            <Chip tone={issue.state === 'done' ? 'green' : issue.state === 'todo' ? 'yellow' : 'neutral'}>{issueStateLabel[issue.state]}</Chip>
                          </span>
                          <span className="pp-issue-text">{issue.problem}</span>
                          {ui.issueFilter === 'all' && materials.length > 1 && <small className="pp-muted">{m?.name ?? '材料已删除'}</small>}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}

function Slide({ material, page, highlight }: { material: Material; page: number; highlight: number }) {
  if (material.kind === 'image') {
    return (
      <div className="pp-slide pp-slide-image">
        {material.previewUrl ? <img src={material.previewUrl} alt={material.name} /> : <div className="pp-photo-placeholder"><span>{material.pageTitles[0]}</span></div>}
        {highlight > 0 && <span className="pp-slide-flag">{highlight} 条意见</span>}
      </div>
    )
  }
  const title = material.pageTitles[page - 1] ?? `第 ${page} 页`
  const isCover = page === 1 && material.demoDeck
  return (
    <div className={`pp-slide ${isCover ? 'is-cover' : ''}`} aria-label={`${material.name} 第 ${page} 页预览`}>
      <span className="pp-slide-name">{material.name}</span>
      <h4>{title}</h4>
      {!isCover && (
        <div className="pp-slide-body">
          <span style={{ width: '82%' }} />
          <span style={{ width: '64%' }} />
          <span style={{ width: '72%' }} />
          <div className="pp-slide-blocks">
            <i />
            <i />
            {page % 2 === 0 && <i />}
          </div>
        </div>
      )}
      <span className="pp-slide-page">{page}</span>
      {highlight > 0 && <span className="pp-slide-flag">{highlight} 条意见</span>}
    </div>
  )
}
