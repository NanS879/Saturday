import {
  type Contribution,
  type EvalPurpose,
  type Evaluation,
  type Feedback,
  type Issue,
  type Material,
  type PlanItem,
  type Project,
  type Purpose,
  type QA,
  type Review,
  type Scene,
  TODAY,
  hasNumber,
  uid,
} from './data'

const trimEnd = (text: string) => text.replace(/[。；;，,\s]+$/, '')

/* ---------- 经历整理 ---------- */

export function generateDraft(
  project: Project,
  records: Contribution[],
  purpose: Purpose,
  request: string,
): { text: string; warnings: string[] } {
  const warnings: string[] = []
  records.forEach((record) => {
    if (!hasNumber(record.result)) {
      warnings.push(`「${record.title}」的结果“${trimEnd(record.result)}”缺少可核对的数据或案例，请补充。`)
    }
    if (/我们|大家|和组员|一起/.test(record.responsibility)) {
      warnings.push(`「${record.title}」涉及团队协作，草稿已把团队成果与你的个人贡献分开表述，请确认你本人负责的范围。`)
    }
  })
  if (!project.goal) warnings.push('项目目标尚未填写，背景部分只能使用项目简介。')

  const result = (record: Contribution) =>
    hasNumber(record.result)
      ? trimEnd(record.result)
      : `${trimEnd(record.result)}【待补充：可验证的结果，例如测试人数、前后对比数据】`
  const personal = (record: Contribution) =>
    trimEnd(record.responsibility).replace(/^和组员一起/, '团队共同').replace(/，?我负责/, '；其中我负责')
  const short = /精简|简短|压缩|更短/.test(request)
  const background = project.goal || project.intro
  const lines: string[] = []

  if (purpose === 'resume') {
    lines.push(`${project.name}｜${project.type}｜${project.role || '【待补充：本人角色】'}`)
    lines.push(`项目背景：${trimEnd(background)}。`)
    records.forEach((record) => {
      lines.push(
        short
          ? `· ${trimEnd(record.decision)}，${result(record)}。`
          : `· ${personal(record)}；针对“${trimEnd(record.problem)}”，${trimEnd(record.decision)}，${result(record)}。`,
      )
    })
  } else if (purpose === 'portfolio') {
    lines.push(`【项目背景】\n${trimEnd(project.intro)}。项目目标是${trimEnd(background)}。`)
    lines.push(`【我的职责】\n${project.role || '【待补充：本人角色】'}。${records.map((r) => personal(r)).join('；')}。`)
    lines.push(
      `【解决过程】\n${records
        .map((r, i) => `${i + 1}. ${r.title}：${trimEnd(r.problem)}。我的判断是${trimEnd(r.decision)}。`)
        .join('\n')}`,
    )
    lines.push(`【结果与反思】\n${records.map((r) => `· ${result(r)}`).join('\n')}\n· 反思：【待补充：如果重做，你会调整什么】`)
  } else {
    const team = records.filter((r) => /我们|和组员|一起|团队/.test(r.responsibility))
    lines.push(`【项目背景】${trimEnd(background)}。`)
    lines.push(
      `【团队成果】${team.length ? team.map((r) => result(r)).join('；') : '【待补充：小组整体完成了什么】'}。`,
    )
    lines.push(
      `【我的贡献】\n${records
        .map((r) => `· ${r.title}：${personal(r)}。过程中${trimEnd(r.decision)}，${result(r)}。`)
        .join('\n')}`,
    )
    lines.push('【下一步】【待补充：汇报后计划如何继续迭代】')
  }

  if (request.trim() && !short) {
    lines.push(`（已按补充要求“${request.trim()}”调整：突出了相关记录中的决策与结果。）`)
  }
  return { text: lines.join('\n\n'), warnings }
}

/* ---------- 材料评估 ---------- */

type IssueTemplate = Omit<Issue, 'id' | 'materialId' | 'state'>

const deckIssuesV1: IssueTemplate[] = [
  {
    page: 2,
    topic: '项目目标',
    problem: '项目背景只写了“二手书交易不方便”，没有说明本项目要达成的目标。',
    why: '听众无法判断后续方案是否真正回应了问题。',
    fix: '在本页末尾用一句话写明目标，例如“让同学在 2 分钟内完成一本书的发布”。',
  },
  {
    page: 4,
    topic: '证据支撑',
    problem: '第 4 页提出“提升使用效率”，但没有给出前后对比。',
    why: '“提升效率”是结论，没有对比数据时容易被追问依据。',
    fix: '补充一个具体操作案例：发布一本书的平均用时从 3 分 40 秒降到 1 分 20 秒。',
  },
  {
    page: 4,
    topic: '内容顺序',
    problem: '“方案亮点”出现在“团队分工”和“发布流程设计”之前，先给结论再讲过程。',
    why: '听众还没理解方案怎么来的，就先看到结论，叙述线索被打断。',
    fix: '按“问题 → 研究发现 → 方案 → 验证”的顺序调整，把亮点并入第 8 页的测试结果。',
  },
  {
    page: 5,
    topic: '个人职责',
    problem: '团队分工页只列出四个人的名字和模块，没有写清你本人做了哪些决定。',
    why: '老师或面试官需要区分团队成果与个人贡献。',
    fix: '补充一句“我负责用户访谈与发布流程设计，提出了 ISBN 自动填充方案”。',
  },
  {
    page: 7,
    topic: '关键过程',
    problem: '可用性测试只展示了现场照片，遗漏了测试任务和发现的问题。',
    why: '缺少过程信息，测试结论的可信度会降低。',
    fix: '列出 3 个测试任务，以及每个任务中发现的主要问题。',
  },
  {
    page: 8,
    topic: '证据支撑',
    problem: '测试结果写“大家反馈不错”，没有可核对的数据或用户原话。',
    why: '主观评价无法支撑“方案有效”的结论。',
    fix: '注明测试人数（5 人），并引用 1–2 条用户原话或任务完成率。',
  },
  {
    page: 9,
    topic: '遗漏结果',
    problem: '总结只写了展望，没有回顾项目目标是否达成。',
    why: '结尾缺少对目标的回应，汇报显得没有收束。',
    fix: '用一页对照“目标 vs 实际结果”，再写下一步计划。',
  },
]

const genericIssues: Array<Omit<IssueTemplate, 'page'>> = [
  {
    topic: '项目目标',
    problem: '开头没有用一句话说明项目要解决什么问题、达成什么目标。',
    why: '听众难以判断后续内容的重点。',
    fix: '在开头加入“问题 + 目标”一句话概括。',
  },
  {
    topic: '个人职责',
    problem: '页面中多次出现“我们完成了”，没有区分你本人的职责。',
    why: '展示场景需要看到你个人做了什么判断。',
    fix: '为关键页面加上“我负责……”的说明。',
  },
  {
    topic: '证据支撑',
    problem: '结论性描述缺少数据、案例或前后对比。',
    why: '没有依据的结论容易被追问。',
    fix: '补充一个具体案例或可核对的数据。',
  },
  {
    topic: '关键过程',
    problem: '从问题直接跳到最终方案，缺少中间的尝试与调整。',
    why: '过程是体现思考深度的关键。',
    fix: '补充 1–2 个被放弃的方案及放弃原因。',
  },
]

export function generateIssues(
  project: Project,
  materials: Material[],
  purpose: EvalPurpose,
  duration: string,
  previous: Evaluation | undefined,
): Issue[] {
  const handled = new Set(
    (previous?.issues ?? []).filter((issue) => issue.state === 'done').map((issue) => `${issue.topic}-${issue.page}`),
  )
  const issues: Issue[] = []
  materials.forEach((material) => {
    const push = (template: IssueTemplate) =>
      issues.push({ ...template, id: uid('issue'), materialId: material.id, state: 'open' })
    if (material.demoDeck) {
      const templates =
        material.version > 1
          ? deckIssuesV1.filter((t) => !handled.has(`${t.topic}-${t.page}`)).slice(0, 2).map((t) => ({
              ...t,
              problem: `修改版中仍存在：${t.problem}`,
            }))
          : deckIssuesV1
      templates.forEach(push)
      if (material.version > 1 && templates.length === 0) {
        push({
          page: 9,
          topic: '遗漏结果',
          problem: '目标回顾页已补充，但“下一步计划”仍较笼统。',
          why: '老师可能追问后续迭代安排。',
          fix: '写明下一轮测试的时间和要验证的问题。',
        })
      }
      if (purpose === 'portfolio') {
        push({
          page: 6,
          topic: '个人职责',
          problem: '作品集面试更关注设计判断，本页只展示了最终界面。',
          why: '面试官想知道你为什么这样设计、放弃了什么。',
          fix: '补充“9 个字段减到 4 个”的取舍依据和被放弃的方案。',
        })
      }
      if (purpose === 'pitch') {
        push({
          page: 2,
          topic: '项目目标',
          problem: '路演场景缺少问题规模的说明，例如校内每学期有多少闲置教材。',
          why: '评委会先判断问题是否值得解决。',
          fix: '补充一个问题规模的数据来源，或标注为“待调研”。',
        })
      }
    } else if (material.kind === 'image') {
      push({
        page: 1,
        topic: '证据支撑',
        problem: `「${material.name}」没有图注，单独出现时看不出它证明了什么。`,
        why: '截图和照片需要说明场景，才能作为证据。',
        fix: '加一行图注，说明拍摄时间、测试任务或截图来源。',
      })
    } else {
      genericIssues.forEach((template, index) => {
        const page = Math.min(material.pages, [1, Math.ceil(material.pages / 3), Math.ceil(material.pages / 2), material.pages - 1][index] || 1)
        if (!handled.has(`${template.topic}-${page}`)) push({ ...template, page: Math.max(1, page) })
      })
    }
  })

  const minutes = Number(duration)
  const totalPages = materials.reduce((sum, material) => sum + (material.kind === 'pdf' ? material.pages : 0), 0)
  const firstDeck = materials.find((material) => material.kind === 'pdf')
  if (firstDeck && minutes > 0 && totalPages > minutes * 1.2) {
    issues.push({
      id: uid('issue'),
      materialId: firstDeck.id,
      page: 1,
      topic: '内容量',
      problem: `共 ${totalPages} 页内容，在 ${minutes} 分钟内讲完可能偏紧（约每页 ${Math.round((minutes * 60) / totalPages)} 秒）。`,
      why: '时间不足时，最容易被压缩的是个人贡献和结论部分。',
      fix: '合并封面、致谢等过渡页，把时间留给测试结果与个人职责。',
      state: 'open',
    })
  }
  void project
  return issues.sort((a, b) => a.page - b.page)
}

/* ---------- 模拟面试 ---------- */

export function generateOutline(project: Project, records: Contribution[], scene: Scene, focus: string) {
  const points = [
    `背景与目标：${project.goal || project.intro}`,
    `我的角色：${project.role || '【待补充：本人角色】'}`,
    ...records.map((record) =>
      `${record.title}：${trimEnd(record.decision)} → ${hasNumber(record.result) ? trimEnd(record.result) : '【待补充：结果依据】'}`,
    ),
  ]
  if (scene === 'course') points.push('对课程要求的回应：【待补充：老师最看重的评分点】')
  if (scene === 'portfolio') points.push('与岗位的关联：用户研究 + 交互设计的完整链路')
  if (scene === 'pitch') points.push('下一步与可行性：【待补充：上线所需资源】')
  if (focus.trim()) points.push(`本轮重点：${focus.trim()}`)
  return points
}

export function questionBank(scene: Scene, records: Contribution[]): Array<{ question: string; focus: string }> {
  const main = records.find((record) => hasNumber(record.result)) ?? records[0]
  const decision = main ? `你在「${main.title}」中提到“${trimEnd(main.decision).slice(0, 28)}”` : '你在项目中做过的关键决定'
  if (scene === 'course') {
    return [
      { question: '请先用一分钟说明：这个项目回应了课程的哪些要求？', focus: '课程要求' },
      { question: '你们为什么选择访谈和可用性测试，而不是问卷？', focus: '方法选择' },
      { question: `${decision}，这一步对最终方案影响有多大？`, focus: '完成过程' },
      { question: '如果重新做一次，你会调整哪个环节？为什么？', focus: '个人理解' },
    ]
  }
  if (scene === 'portfolio') {
    return [
      { question: '这个项目里，哪些部分是你本人负责的？', focus: '个人职责' },
      { question: `${decision}，这个设计判断是怎么做出来的？`, focus: '设计判断' },
      { question: '项目中最棘手的问题是什么？你是怎么解决的？', focus: '解决过程' },
      { question: '这段经历和你应聘的岗位有什么关系？', focus: '岗位相关能力' },
    ]
  }
  return [
    { question: '你们要解决的问题有多普遍？有什么依据？', focus: '问题价值' },
    { question: '目标用户是谁？他们现在是怎么解决这个问题的？', focus: '目标用户' },
    { question: '和现有的方式相比，你们的方案差别在哪里？', focus: '方案差异' },
    { question: '如果真正上线，最大的落地风险是什么？', focus: '可行性' },
    { question: '目前有哪些成果能证明方案有效？', focus: '成果依据' },
  ]
}

export function analyzeAnswer(answer: string, records: Contribution[]): Feedback {
  const text = answer.trim()
  const clear: string[] = []
  const vague: string[] = []
  const evidence: string[] = []
  const next: string[] = []
  const missing: string[] = []

  const personal = text.match(/我(负责|提出|设计|组织|决定|主导|发现|调整)[^，。,.]{0,18}/)
  if (personal) clear.push(`讲清了你本人的职责：“${personal[0]}”。`)
  if (hasNumber(text)) clear.push('给出了具体数字，结论更容易被验证。')
  records.forEach((record) => {
    if (record.title.split(/[与和·\s]/).some((word) => word.length >= 2 && text.includes(word))) {
      clear.push(`回应了「${record.title}」中的关键事实。`)
    }
  })

  if (/我们/.test(text) && !personal) vague.push('多次使用“我们”，听者难以区分团队成果和你的个人贡献。')
  const fuzzy = text.match(/很多|一些|比较|挺|大概|差不多/)
  if (fuzzy) vague.push(`“${fuzzy[0]}”等程度词较模糊，可以换成具体范围或数字。`)
  if (text.length < 40) vague.push('回答偏短，只给出了结论，缺少过程。')

  const claim = text.match(/提升|优化|更好用|效率|好评|反馈不错|很好|有效/)
  if (claim && !hasNumber(text)) evidence.push(`“${claim[0]}”是结论，需要一个案例或前后对比来支撑。`)

  if (vague.length) next.push('先用一句话说清“我负责什么”，再按“问题 → 决定 → 结果”展开。')
  if (evidence.length) next.push('为结论配一个可核对的事实，例如测试人数、用时变化或用户原话。')
  if (!next.length) next.push('结构已经清楚，可以补一句“如果重做会怎么改”，体现反思。')

  const main = records.find((record) => hasNumber(record.result)) ?? records[0]
  let reference = '【待补充：当前没有可引用的贡献记录，请先在“总结贡献”中添加】'
  if (main) {
    reference = `我主要${trimEnd(main.responsibility).replace(/^我?/, '')}。当时遇到的问题是${trimEnd(main.problem)}，所以我${trimEnd(main.decision)}。`
    if (hasNumber(main.result)) reference += `结果是${trimEnd(main.result)}。`
    else {
      reference += '结果【待补充：可验证的数据】。'
      missing.push(`「${main.title}」缺少结果数据。`)
    }
  }
  records.filter((record) => record !== main && !hasNumber(record.result)).forEach((record) => {
    missing.push(`「${record.title}」的结果没有依据，引用前请补充。`)
  })
  if (!clear.length) clear.push('回答了问题本身，方向正确。')
  return { clear: [...new Set(clear)].slice(0, 3), vague, evidence, next, reference, missing }
}

export function nextQuestion(
  scene: Scene,
  records: Contribution[],
  qa: QA[],
  bankIndex: number,
): { question: { question: string; focus: string; followUp: boolean } | null; bankIndex: number } {
  const last = qa[qa.length - 1]
  if (last && !last.skipped && !last.followUp && last.feedback) {
    if (last.answer.trim().length < 40) {
      return {
        question: { question: '你的回答比较简短。能结合一个具体场景，再展开说说吗？', focus: `${last.focus} · 追问`, followUp: true },
        bankIndex,
      }
    }
    const claim = last.answer.match(/提升|优化|更好用|效率|好评|反馈不错|有效/)
    if (claim && !hasNumber(last.answer)) {
      return {
        question: { question: `你提到“${claim[0]}”，有什么数据或案例可以支撑这个结论？`, focus: `${last.focus} · 追问`, followUp: true },
        bankIndex,
      }
    }
    if (/我们/.test(last.answer) && !/我(负责|提出|设计|组织|决定)/.test(last.answer)) {
      return {
        question: { question: '刚才你多次提到“我们”。其中哪些决定是你本人做出的？', focus: `${last.focus} · 追问`, followUp: true },
        bankIndex,
      }
    }
  }
  const bank = questionBank(scene, records)
  if (bankIndex >= bank.length) return { question: null, bankIndex }
  return { question: { ...bank[bankIndex], followUp: false }, bankIndex: bankIndex + 1 }
}

export function buildReview(project: Project, scene: Scene, qa: QA[], records: Contribution[]): Review {
  const answered = qa.filter((item) => item.feedback)
  const clear = [...new Set(answered.flatMap((item) => item.feedback!.clear))].slice(0, 4)
  const gaps = [
    ...new Set([
      ...answered.flatMap((item) => item.feedback!.evidence),
      ...answered.flatMap((item) => item.feedback!.vague),
      ...qa.filter((item) => item.skipped).map((item) => `跳过了“${item.question}”，这一部分还没有准备好。`),
    ]),
  ].slice(0, 4)
  const suggestions: Review['suggestions'] = []
  records.filter((record) => !hasNumber(record.result)).forEach((record) => {
    suggestions.push({ text: `补充贡献记录「${record.title}」的结果数据`, view: 'contribution', contributionId: record.id })
  })
  const latestEval = project.evaluations.find((evaluation) => evaluation.status === 'done')
  latestEval?.issues
    .filter((issue) => issue.state !== 'done')
    .slice(0, 2)
    .forEach((issue) => {
      const material = project.materials.find((m) => m.id === issue.materialId)
      suggestions.push({
        text: `修改「${material?.name ?? '材料'}」第 ${issue.page} 页：${issue.topic}`,
        view: 'materials',
        materialId: issue.materialId,
        page: issue.page,
      })
    })
  const todoTitles = new Set<string>()
  if (gaps.some((gap) => /案例|数据|对比/.test(gap)) || records.some((r) => !hasNumber(r.result))) todoTitles.add('补充用户测试案例与数据')
  if (gaps.some((gap) => /我们|个人/.test(gap))) todoTitles.add('在讲述稿中写清个人职责')
  if (qa.some((item) => item.skipped)) todoTitles.add('准备被跳过问题的回答要点')
  if (!todoTitles.size) todoTitles.add('整理一段“如果重做会怎么改”的反思')
  return {
    id: uid('review'),
    scene,
    createdAt: '',
    qa,
    clear: clear.length ? clear : ['本轮回答较少，暂未形成明确结论。'],
    gaps,
    suggestions,
    todoDrafts: [...todoTitles].map((title) => ({ id: uid('todo'), title, checked: true, added: false })),
  }
}

/* ---------- 帮我安排 ---------- */

export function buildPlan(project: Project): PlanItem[] {
  const open = project.tasks
    .filter((task) => !task.done)
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'))
  const start = new Date(`${TODAY}T00:00:00`)
  let dayOffset = 0
  let load = 0
  return open.map((task) => {
    if (load + task.estimate > 150 && load > 0) {
      dayOffset += 1
      load = 0
    }
    load += task.estimate
    const date = new Date(start)
    date.setDate(start.getDate() + dayOffset)
    const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return { taskId: task.id, day }
  })
}

export function planDays() {
  const start = new Date(`${TODAY}T00:00:00`)
  return Array.from({ length: 10 }, (_, index) => {
    const date = new Date(start)
    date.setDate(start.getDate() + index)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  })
}
