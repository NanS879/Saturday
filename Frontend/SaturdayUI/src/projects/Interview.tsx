import { useEffect, useRef, useState } from 'react'
import type { PanelCtx } from './context'
import { type InterviewState, type QA, type Review, type Scene, type Task, nowLabel, sceneInfo, uid } from './data'
import { analyzeAnswer, buildReview, nextQuestion } from './ai'
import { Icon } from './icons'
import { requestAI } from './request'
import { latestMaterials } from './Materials'
import { Check, Chip, Empty, Loading, SectionHead } from './ui'
import { useJelly } from './useJelly'

export function findQa(ctx: PanelCtx, id: string): QA | undefined {
  const iv = ctx.project.ui.interview
  return (
    iv.qa.find((q) => q.id === id) ??
    iv.reviewDraft?.qa.find((q) => q.id === id) ??
    ctx.project.reviews.flatMap((r) => r.qa).find((q) => q.id === id)
  )
}

export function Interview({ ctx }: { ctx: PanelCtx }) {
  const [thinking, setThinking] = useState('')
  const { project } = ctx
  const iv = project.ui.interview
  const setIv = (fn: (iv: InterviewState) => InterviewState) =>
    ctx.updateUi((u) => ({ ...u, interview: fn(u.interview) }))
  const records = project.contributions.filter((c) => iv.contributionIds.includes(c.id))
  const materials = latestMaterials(project).filter((m) => m.status === 'ready')
  const viewing = iv.viewingReviewId ? project.reviews.find((r) => r.id === iv.viewingReviewId) : null
  const generateOutline = () => {
    if (thinking) return
    setThinking('正在整理提纲')
    void requestAI<{outline:string[]}>(`根据场景 ${iv.scene} 和项目材料整理简短讲述提纲，输出 JSON {"outline":["要点"]}。${JSON.stringify({project:{name:project.name,intro:project.intro,goal:project.goal,role:project.role},records,focus:iv.focus})}`).then(({outline})=>{if(!Array.isArray(outline))throw Error('AI 回复格式不正确。');setIv(s=>({...s,outline,outlineHistory:s.outline.length?[s.outline,...s.outlineHistory]:s.outlineHistory}));ctx.toast('已整理讲述提纲')}).catch(e=>ctx.toast(e.message)).finally(()=>setThinking(''))
  }

  const ask = async (qa: QA[]) => {
    const selectedMaterials=materials.filter(m=>iv.materialIds.includes(m.id)).map(m=>({name:m.name,pages:m.pageTexts||[]}))
    const result=await requestAI<{question:string;focus:string;followUp:boolean}>(`你是模拟面试官，场景 ${iv.scene}。根据项目资料和已有问答提出下一个问题，可以追问上一轮。不要假设未提供的事实。输出 JSON：{"question":"问题","focus":"考察点","followUp":true}。资料：${JSON.stringify({name:project.name,intro:project.intro,goal:project.goal,records,materials:selectedMaterials,qa,focus:iv.focus})}`)
    if(!result.question||!result.focus)throw Error('AI 问题格式不正确。')
    return result
  }
  const askOrLocal = (qa: QA[], _bankIndex: number) => ask(qa)
  const start = () => {
    if (thinking) return
    setThinking('正在准备问题')
    void askOrLocal([], 0).then(first=>{setIv(s=>({...s,stage:'qa',qa:[],current:first,bankIndex:1,answer:'',pendingFeedback:null,reviewDraft:null,viewingReviewId:null}));ctx.select(null)}).catch(e=>ctx.toast(e.message)).finally(()=>setThinking(''))
  }
  const finish = () => {
    const review = buildReview(project, iv.scene, iv.qa, records)
    setIv((s) => ({ ...s, stage: 'review', reviewDraft: { ...review, createdAt: nowLabel() }, current: null, pendingFeedback: null, viewingReviewId: null }))
    ctx.select(null)
  }
  const advance = (qa: QA[], bankIndex: number) => {
    if (thinking) return
    setThinking('正在准备下一题')
    void askOrLocal(qa, bankIndex).then(question=>setIv(s=>({...s,current:question,bankIndex:bankIndex+1,pendingFeedback:null,answer:''}))).catch(e=>ctx.toast(e.message)).finally(()=>setThinking(''))
  }

  const sceneJelly = useJelly(Object.keys(sceneInfo).length, (Object.keys(sceneInfo) as Scene[]).indexOf(iv.scene), { swell: 0.04, barge: 2, shrink: 0.03 })

  if (iv.stage === 'qa') {
    return <QaStage ctx={ctx} iv={iv} setIv={setIv} records={records} thinking={thinking} onFinish={finish} onAdvance={advance} />
  }

  return (
    <div className="pp-scroll">
      {thinking && <Loading title={thinking} steps={[]} />}

      <section className="pp-scene-grid" aria-label="场景设置">
        {(Object.keys(sceneInfo) as Scene[]).map((scene, index) => (
          <button
            type="button"
            key={scene}
            ref={sceneJelly(index)}
            disabled={iv.stage === 'qa' && iv.scene !== scene}
            className={`pp-scene pp-jelly ${iv.scene === scene ? 'is-active' : ''}`}
            aria-pressed={iv.scene === scene}
            onClick={() => setIv((s) => ({ ...s, scene }))}
          >
            <span className="pp-scene-role">{sceneInfo[scene].role}</span>
            <strong>{sceneInfo[scene].label}</strong>
            
          </button>
        ))}
      </section>

      {iv.stage === 'setup' && (
        <>
          <section className="pp-card">
            <SectionHead title="参考内容" actions={<button type="button" className="pp-btn" disabled={Boolean(thinking)} onClick={generateOutline}>{iv.outline.length ? '重新整理提纲' : '整理讲述提纲'}</button>} />
            <div className="pp-field">
              <span>贡献记录</span>
              {project.contributions.length ? (
                <div className="pp-chip-row pp-select-list">
                  {project.contributions.map((c) => {
                    const checked = iv.contributionIds.includes(c.id)
                    return (
                      <label key={c.id} className={`pp-select-item ${checked ? 'is-checked' : ''}`}>
                        <Check
                          checked={checked}
                          label={c.title}
                          onChange={() =>
                            setIv((s) => ({ ...s, contributionIds: checked ? s.contributionIds.filter((id) => id !== c.id) : [...s.contributionIds, c.id] }))
                          }
                        />
                        <span>{c.title}</span>
                      </label>
                    )
                  })}
                </div>
              ) : (
                <p className="pp-muted">
                  还没有贡献记录。
                  <button type="button" className="pp-link" onClick={() => ctx.go('contribution')}>去添加</button>
                </p>
              )}
            </div>
            <div className="pp-field">
              <span>展示材料 <button type="button" className="pp-link" onClick={() => ctx.go('materials')}>导入材料</button></span>
              {materials.length ? (
                <div className="pp-chip-row pp-select-list">
                  {materials.map((m) => {
                    const checked = iv.materialIds.includes(m.id)
                    return (
                      <label key={m.id} className={`pp-select-item ${checked ? 'is-checked' : ''}`}>
                        <Check
                          checked={checked}
                          label={m.name}
                          onChange={() => setIv((s) => ({ ...s, materialIds: checked ? s.materialIds.filter((id) => id !== m.id) : [...s.materialIds, m.id] }))}
                        />
                        <span>{m.name}</span>
                      </label>
                    )
                  })}
                </div>
              ) : null}
            </div>
            <label className="pp-field">
              <span>本轮重点练习（可选）</span>
              <textarea className="pp-focus-input" rows={2} value={iv.focus} placeholder="例如：讲清我在发布流程中的设计判断" onChange={(e) => setIv((s) => ({ ...s, focus: e.target.value }))} />
            </label>
            <div className="pp-inline-actions pp-start-row">
              <button type="button" className="pp-btn pp-btn-primary" disabled={Boolean(thinking)} onClick={start}>
                开始模拟
              </button>
            </div>
          </section>

          {iv.outline.length > 0 && (
          <section className={`pp-card pp-outline-card ${iv.outline.length ? '' : 'is-empty'}`}>
            <SectionHead
              title="讲述提纲"
              actions={
                <>
                  {iv.outlineHistory.length > 0 && (
                    <button
                      type="button"
                      className="pp-btn pp-btn-ghost"
                      onClick={() => setIv((s) => ({ ...s, outline: s.outlineHistory[0], outlineHistory: s.outlineHistory.slice(1) }))}
                    >
                      恢复上一版
                    </button>
                  )}
                </>
              }
            />
            {iv.outline.length === 0 ? (
              <p className="pp-muted">可选，也可以直接开始。</p>
            ) : (
              <ol className="pp-outline">
                {iv.outline.map((point, index) => (
                  <li key={index}>
                    <span>{index + 1}</span>
                    <input
                      value={point}
                      aria-label={`要点 ${index + 1}`}
                      className={point.includes('【待补充') ? 'has-gap' : ''}
                      onChange={(e) => setIv((s) => ({ ...s, outline: s.outline.map((p, i) => (i === index ? e.target.value : p)) }))}
                    />
                    <button type="button" aria-label="删除要点" onClick={() => setIv((s) => ({ ...s, outline: s.outline.filter((_, i) => i !== index) }))}>
                      ×
                    </button>
                  </li>
                ))}
                <li>
                  <button type="button" className="pp-link" onClick={() => setIv((s) => ({ ...s, outline: [...s.outline, ''] }))}>
                    + 添加要点
                  </button>
                </li>
              </ol>
            )}
          </section>
          )}

          {project.reviews.length > 0 && (
            <section className="pp-card">
              <SectionHead title="历史复盘" />
              <ul className="pp-activity">
                {project.reviews.map((review) => (
                  <li key={review.id}>
                    <button type="button" onClick={() => setIv((s) => ({ ...s, stage: 'review', viewingReviewId: review.id }))}>
                      <Chip tone="soft">{sceneInfo[review.scene].label}</Chip>
                      <span>
                        {review.qa.length} 道题 · 待补充 {review.gaps.length} 项
                      </span>
                      <time>{review.createdAt}</time>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}


      {iv.stage === 'review' && (viewing || iv.reviewDraft) && (
        <ReviewStage
          ctx={ctx}
          review={(viewing ?? iv.reviewDraft)!}
          saved={Boolean(viewing)}
          setIv={setIv}
          onContinue={() => {
            if (!viewing && iv.reviewDraft && !iv.reviewDraft.savedAt) {
              ctx.confirm({
                title: '本轮复盘还没有保存',
                body: '继续练习会开始新的一轮，未保存的复盘将被丢弃。',
                confirmLabel: '不保存，继续练习',
                destructive: true,
                onConfirm: start,
              })
            } else start()
          }}
        />
      )}
    </div>
  )
}

function QaStage({
  ctx,
  iv,
  setIv,
  records,
  thinking,
  onFinish,
  onAdvance,
}: {
  ctx: PanelCtx
  iv: InterviewState
  setIv: (fn: (iv: InterviewState) => InterviewState) => void
  records: PanelCtx['project']['contributions']
  thinking: string
  onFinish: () => void
  onAdvance: (qa: QA[], bankIndex: number) => void
}) {
  const projectId = ctx.project.id
  const current = iv.current
  const pending = iv.pendingFeedback
  const answered = iv.qa.filter((q) => !q.skipped).length
  const number = iv.qa.length + (pending ? 0 : 1)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const busy = iv.submitting || iv.transcribing || Boolean(thinking)

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [iv.qa.length, current?.question, iv.submitting, thinking, pending?.id])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`
  }, [iv.answer])

  const dictationId=useRef(crypto.randomUUID())
  const voiceOriginal=useRef('')
  const voiceOwner=`interview:${projectId}`
  const voicePost=(action:string)=>(window as any).webkit?.messageHandlers?.saturday?.postMessage({action,owner:voiceOwner,id:dictationId.current})
  useEffect(()=>{
    const receive=(event:Event)=>{const d=(event as CustomEvent).detail;if(d.owner!==voiceOwner||d.id!==dictationId.current)return;setIv(s=>({...s,transcribing:['recording','finishing'].includes(d.state),answer:d.state==='cancelled'?voiceOriginal.current:voiceOriginal.current+(d.text?' '+d.text:'')}));if(d.message)ctx.toast(d.message)}
    window.addEventListener('saturday-voice',receive)
    return()=>{window.removeEventListener('saturday-voice',receive);voicePost('cancelDictation')}
  },[voiceOwner])
  const transcribe=()=>{if(iv.transcribing){voicePost('stopDictation');return}voiceOriginal.current=iv.answer;voicePost('startDictation')}


  const save = (qa: QA) =>
    ctx.updateById(projectId, (p) => ({ ...p, ui: { ...p.ui, interview: { ...p.ui.interview, submitting: false, qa: [...p.ui.interview.qa, qa], pendingFeedback: qa, answer: '' } } }))

  const submit = () => {
    if (!current || !iv.answer.trim() || busy || pending) return
    const answer = iv.answer.trim()
    setIv((s) => ({ ...s, submitting: true }))
    void requestAI<{clear:string[];vague:string[];evidence:string[];next:string[];reference:string;missing:string[]}>(`作为 ${iv.scene} 场景的模拟面试官，依据项目资料评估本次回答；指出清楚之处、含糊之处、证据缺口和建议，仅根据提供事实，不编造。输出 JSON 对象，字段 clear、vague、evidence、next、missing 为字符串数组，reference 为参考表述字符串。${JSON.stringify({question:current.question,answer,records,history:iv.qa})}`)
      .then((feedback) => {
        if (!['clear','vague','evidence','next','missing'].every((k) => Array.isArray((feedback as any)[k]))) throw Error('format')
        return feedback
      })
      .then((feedback) => save({ id: uid('qa'), question: current.question, focus: current.focus, answer, skipped: false, feedback, followUp: current.followUp }))
      .catch(error=>{setIv(s=>({...s,submitting:false}));ctx.toast(error.message || '评估失败，回答已保留，请重试。')})
  }

  const skip = () => {
    if (!current || busy || pending) return
    const qa: QA = { id: uid('qa'), question: current.question, focus: current.focus, answer: '', skipped: true, feedback: null, followUp: current.followUp }
    const list = [...iv.qa, qa]
    setIv((s) => ({ ...s, qa: list, answer: '' }))
    onAdvance(list, iv.bankIndex)
  }

  return (
    <section className="pp-chat" aria-label="模拟答辩对话">
      <header className="pp-chat-top">
        <div className="pp-chat-who">
          <span className="pp-chat-avatar" aria-hidden="true">{sceneInfo[iv.scene].role.slice(0, 1)}</span>
          <div>
            <strong>{sceneInfo[iv.scene].label}</strong>
            <small>{sceneInfo[iv.scene].role} · {current ? `第 ${number} 题` : '问题已完成'} · 已答 {answered}</small>
          </div>
        </div>
        <button type="button" className="pp-chat-end" onClick={onFinish}>结束并复盘</button>
      </header>

      <div className="pp-chat-list" ref={listRef}>
        {iv.qa.map((q) => (
          <div className="pp-chat-turn" key={q.id}>
            <div className="pp-msg is-ask">
              <span className="pp-msg-tag">{q.followUp ? '追问' : '提问'} · {q.focus}</span>
              <p>{q.question}</p>
            </div>
            <div className={`pp-msg is-me ${q.skipped ? 'is-skipped' : ''}`}>
              <p>{q.skipped ? '跳过了这道题' : q.answer}</p>
            </div>
            {q.feedback && (
              <details className="pp-msg-fb" open={pending?.id === q.id}>
                <summary>本题反馈</summary>
                <FeedbackView qa={q} />
              </details>
            )}
          </div>
        ))}
        {current && !pending && (
          <div className="pp-msg is-ask">
            <span className="pp-msg-tag">{current.followUp ? '追问' : '提问'} · {current.focus}</span>
            <p>{current.question}</p>
          </div>
        )}
        {busy && (
          <div className={`pp-msg ${iv.submitting ? 'is-me' : 'is-ask'} is-typing`} aria-label={iv.submitting ? '正在分析回答' : thinking}>
            <span /><span /><span />
          </div>
        )}
        {!current && !busy && (
          <div className="pp-chat-done">
            <strong>这一轮问完了</strong>
            <button type="button" className="pp-chat-end is-solid" onClick={onFinish}>查看复盘</button>
          </div>
        )}
      </div>

      <div className="pp-chat-bar">
        {pending ? (
          <div className="pp-chat-next">
            <span>看完反馈后继续</span>
            <button type="button" className="pp-chat-send is-wide" disabled={busy} onClick={() => onAdvance(iv.qa, iv.bankIndex)}>
              下一题 <Icon name="arrow" size={14} />
            </button>
          </div>
        ) : (
          <div className="pp-chat-input">
            <button type="button" className="pp-chat-icon" aria-label="语音转写" onClick={transcribe}><Icon name="mic" size={18} /></button>
            <textarea
              ref={inputRef}
              rows={1}
              value={iv.answer}
              disabled={!current || busy}
              placeholder={current ? '输入你的回答…' : '本轮已结束'}
              onChange={(e) => setIv((s) => ({ ...s, answer: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  submit()
                }
              }}
            />
            <button type="button" className="pp-chat-skip" disabled={!current || busy} onClick={skip}>跳过</button>
            <button type="button" className="pp-chat-send" aria-label="发送回答" disabled={!current || busy || !iv.answer.trim()} onClick={submit}>
              <Icon name="up" size={18} />
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

export function FeedbackView({ qa }: { qa: QA }) {
  const fb = qa.feedback
  if (!fb) return <p className="pp-muted">此题已跳过，没有反馈。</p>
  const groups: Array<[string, string[], string]> = [
    ['讲清楚的地方', fb.clear, 'green'],
    ['表述不够明确', fb.vague, 'yellow'],
    ['需要案例或证据', fb.evidence, 'red'],
    ['下次可以这样调整', fb.next, 'dark'],
  ]
  return (
    <div className="pp-feedback-body">
      {groups.map(([title, items, tone]) =>
        items.length ? (
          <div key={title} className={`pp-fb-group pp-fb-${tone}`}>
            <strong>{title}</strong>
            <ul>
              {items.map((item, i) => (
                <li key={`${item}-${i}`}>{item}</li>
              ))}
            </ul>
          </div>
        ) : null,
      )}
      <div className="pp-fb-reference">
        <strong>参考表达（基于已有项目事实）</strong>
        <p>{fb.reference}</p>
        {fb.missing.length > 0 && (
          <ul className="pp-warnings">
            {fb.missing.map((m, i) => (
              <li key={`${m}-${i}`}>{m}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function ReviewStage({
  ctx,
  review,
  saved,
  setIv,
  onContinue,
}: {
  ctx: PanelCtx
  review: Review
  saved: boolean
  setIv: (fn: (iv: InterviewState) => InterviewState) => void
  onContinue: () => void
}) {
  const updateReview = (fn: (r: Review) => Review) => {
    if (saved) ctx.update((p) => ({ ...p, reviews: p.reviews.map((r) => (r.id === review.id ? fn(r) : r)) }))
    else setIv((s) => ({ ...s, reviewDraft: s.reviewDraft ? fn(s.reviewDraft) : null }))
  }
  const pendingTodos = review.todoDrafts.filter((t) => t.checked && !t.added)

  return (
    <section className="pp-card pp-review">
      <SectionHead
        title="本轮复盘"
        hint={`${sceneInfo[review.scene].label} · ${review.createdAt} · ${review.qa.length} 道题${review.savedAt ? ' · 已保存' : ' · 未保存'}`}
        actions={
          <>
            {saved && (
              <button type="button" className="pp-btn pp-btn-ghost" onClick={() => setIv((s) => ({ ...s, stage: 'setup', viewingReviewId: null }))}>
                返回设置
              </button>
            )}
            <button type="button" className="pp-btn" onClick={onContinue}>
              继续练习
            </button>
            <button
              type="button"
              className="pp-btn pp-btn-primary"
              disabled={Boolean(review.savedAt)}
              onClick={() => {
                const record = { ...review, savedAt: nowLabel() }
                ctx.update((p) => ({
                  ...p,
                  reviews: [record, ...p.reviews],
                  ui: { ...p.ui, interview: { ...p.ui.interview, reviewDraft: null, viewingReviewId: record.id, qa: [] } },
                }))
                ctx.log({ kind: '问答', text: `保存${sceneInfo[review.scene].label}模拟复盘（${review.qa.length} 道题）`, view: 'interview', reviewId: record.id })
                ctx.toast('复盘已保存')
              }}
            >
              {review.savedAt ? '已保存' : '保存复盘'}
            </button>
          </>
        }
      />
      <div className="pp-review-grid">
        <div className="pp-review-block">
          <h4>已讲清楚的内容</h4>
          <ul>
            {review.clear.map((item, i) => (
              <li key={`${item}-${i}`}>{item}</li>
            ))}
          </ul>
        </div>
        <div className="pp-review-block is-warn">
          <h4>最需要补充的问题</h4>
          {review.gaps.length ? (
            <ul>
              {review.gaps.map((item, i) => (
                <li key={`${item}-${i}`}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="pp-muted">本轮没有明显缺口。</p>
          )}
        </div>
      </div>

      <div className="pp-review-block">
        <h4>建议修改的材料或贡献记录</h4>
        {review.suggestions.length ? (
          <ul className="pp-suggestions">
            {review.suggestions.map((s, i) => (
              <li key={`${s.text}-${i}`}>
                <button
                  type="button"
                  onClick={() => {
                    if (s.view === 'materials' && s.materialId) ctx.updateUi((u) => ({ ...u, previewMaterialId: s.materialId!, previewPage: s.page ?? 1, issueFilter: 'page' }))
                    ctx.go(s.view, s.contributionId ? { kind: 'contribution', id: s.contributionId } : null)
                  }}
                >
                  {s.text}
                  <span aria-hidden="true">→</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pp-muted">暂无需要修改的材料或记录。</p>
        )}
      </div>

      <div className="pp-review-block">
        <h4>转为待办草稿</h4>
        <ul className="pp-todo-drafts">
          {review.todoDrafts.map((todo) => (
            <li key={todo.id} className={todo.added ? 'is-added' : ''}>
              <Check
                checked={todo.checked}
                disabled={todo.added}
                label={todo.title}
                onChange={() => updateReview((r) => ({ ...r, todoDrafts: r.todoDrafts.map((t) => (t.id === todo.id ? { ...t, checked: !t.checked } : t)) }))}
              />
              <input
                value={todo.title}
                disabled={todo.added}
                aria-label="待办名称"
                onChange={(e) => updateReview((r) => ({ ...r, todoDrafts: r.todoDrafts.map((t) => (t.id === todo.id ? { ...t, title: e.target.value } : t)) }))}
              />
              {todo.added && <Chip tone="green">已加入</Chip>}
            </li>
          ))}
        </ul>
        <div className="pp-inline-actions pp-actions-left">
          <button
            type="button"
            className="pp-btn"
            disabled={!pendingTodos.length}
            onClick={() =>
              ctx.confirm({
                title: `加入 ${pendingTodos.length} 项待办？`,
                body: pendingTodos.map((t) => `· ${t.title}`).join('\n'),
                confirmLabel: '确认加入',
                onConfirm: () => {
                  const tasks: Task[] = pendingTodos.map((t) => ({ id: uid('t'), title: t.title, due: '', estimate: 45, done: false, source: '复盘补充', note: '来自模拟面试复盘', focusMinutes: 0 }))
                  ctx.update((p) => ({ ...p, tasks: [...p.tasks, ...tasks] }))
                  updateReview((r) => ({ ...r, todoDrafts: r.todoDrafts.map((t) => (t.checked ? { ...t, added: true } : t)) }))
                  ctx.toast(`已加入 ${tasks.length} 项任务`)
                },
              })
            }
          >
            加入任务清单
          </button>
        </div>
      </div>

      <div className="pp-review-block">
        <h4>本轮问答记录</h4>
        <ul className="pp-qa-history-list">
          {review.qa.map((q, i) => (
            <li key={q.id}>
              <button
                type="button"
                className={ctx.selection?.kind === 'qa' && ctx.selection.id === q.id ? 'is-selected' : ''}
                onClick={() => ctx.select({ kind: 'qa', id: q.id, reviewId: review.id })}
              >
                <span>{i + 1}</span>
                <strong>{q.question}</strong>
                <small>{q.skipped ? '已跳过' : q.answer}</small>
              </button>
            </li>
          ))}
          {review.qa.length === 0 && <p className="pp-muted">本轮没有回答问题。</p>}
        </ul>
      </div>
    </section>
  )
}
