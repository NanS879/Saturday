export type ViewKey = 'overview' | 'contribution' | 'materials' | 'interview'
export type ProjectStatus = '进行中' | '已完成'
export type TaskSource = '手动添加' | '聊天识别' | '畅课识别' | '复盘补充'
export type Purpose = 'resume' | 'portfolio' | 'report'
export type EvalPurpose = 'course' | 'portfolio' | 'pitch'
export type Scene = 'course' | 'portfolio' | 'pitch'

export type Task = {
  id: string
  title: string
  due: string
  estimate: number
  done: boolean
  source: TaskSource
  origin?: string
  note: string
  planned?: string
  focusMinutes: number
  role?: string
}

export function adjustTaskCompletion(tasks: Task[], target: number): Task[] {
  const next = tasks.map(task => ({ ...task }))
  let current = next.filter(task => task.done).length
  if (target > current) {
    for (const task of next) { if (!task.done && current < target) { task.done = true; current++ } }
  } else if (target < current) {
    for (let index = next.length - 1; index >= 0 && current > target; index--) { if (next[index].done) { next[index].done = false; current-- } }
  }
  return next
}

export type PendingTask = {
  id: string
  title: string
  due: string
  estimate: number
  source: '聊天识别' | '畅课识别'
  origin: string
  dueTime?: string
  sourceName?: string
  role?: string
}

export type ContributionValues = {
  title: string
  responsibility: string
  problem: string
  decision: string
  result: string
  taskIds: string[]
  attachments: string[]
}

export type Contribution = ContributionValues & {
  id: string
  createdAt: string
  updatedAt?: string
}

export type DraftVersion = {
  id: string
  label: string
  purpose: Purpose
  text: string
  recordIds: string[]
  request: string
  createdAt: string
  savedAt?: string
  warnings: string[]
}

export type Material = {
  id: string
  name: string
  kind: 'pdf' | 'image'
  pages: number
  status: 'parsing' | 'ready' | 'failed'
  family: string
  version: number
  uploadedAt: string
  pageTitles: string[]
  pageTexts?: string[]
  previewUrl?: string
  failOnce?: boolean
  demoDeck?: boolean
}

export type IssueState = 'open' | 'todo' | 'done'

export type Issue = {
  id: string
  materialId: string
  page: number
  topic: string
  problem: string
  why: string
  fix: string
  state: IssueState
}

export type Evaluation = {
  id: string
  label: string
  materialIds: string[]
  purpose: EvalPurpose
  context: string
  duration: string
  createdAt: string
  status: 'analyzing' | 'done'
  issues: Issue[]
}

export type Feedback = {
  clear: string[]
  vague: string[]
  evidence: string[]
  next: string[]
  reference: string
  missing: string[]
}

export type QA = {
  id: string
  question: string
  focus: string
  answer: string
  skipped: boolean
  feedback: Feedback | null
  followUp: boolean
}

export type Suggestion = {
  text: string
  view: ViewKey
  contributionId?: string
  materialId?: string
  page?: number
}

export type Review = {
  id: string
  scene: Scene
  createdAt: string
  qa: QA[]
  clear: string[]
  gaps: string[]
  suggestions: Suggestion[]
  todoDrafts: Array<{ id: string; title: string; checked: boolean; added: boolean }>
  savedAt?: string
}

export type Activity = {
  id: string
  kind: '贡献' | '材料' | '评估' | '问答' | '任务' | '经历' | '项目'
  text: string
  time: string
  view: ViewKey
  selection?: Selection
  evaluationId?: string
  reviewId?: string
  draftId?: string
}

export type Selection =
  | { kind: 'task'; id: string }
  | { kind: 'contribution'; id: string }
  | { kind: 'issue'; id: string; evaluationId: string }
  | { kind: 'qa'; id: string; reviewId?: string }
  | null

export type PlanItem = { taskId: string; day: string }

export type InterviewState = {
  scene: Scene
  stage: 'setup' | 'qa' | 'review'
  contributionIds: string[]
  materialIds: string[]
  focus: string
  outline: string[]
  outlineHistory: string[][]
  qa: QA[]
  current: { question: string; focus: string; followUp: boolean } | null
  bankIndex: number
  answer: string
  transcribing: boolean
  submitting: boolean
  feedbackOpen: boolean
  pendingFeedback: QA | null
  reviewDraft: Review | null
  viewingReviewId: string | null
}

export type ProjectUi = {
  taskForm: { open: boolean; title: string; due: string; estimate: string; role?: string }
  taskFilter: 'all' | 'open' | 'soon' | 'done'
  inboxOpen: boolean
  introEdit: { editing: boolean; goal: string; role: string; deadline: string }
  plan: PlanItem[] | null
  contribForm: { open: boolean; editingId: string | null; values: ContributionValues }
  draftRecordIds: string[]
  draftPurpose: Purpose
  draftRequest: string
  activeDraftId: string | null
  draftEdits: Record<string, string>
  generating: boolean
  evalSetup: {
    materialIds: string[]
    purpose: EvalPurpose
    context: string
    duration: string
  }
  activeEvalId: string | null
  previewMaterialId: string | null
  previewPage: number
  issueFilter: 'page' | 'all'
  interview: InterviewState
}

export type Project = {
  id: string
  progress?: number
  name: string
  type: string
  intro: string
  goal: string
  role: string
  deadline: string
  status: ProjectStatus
  tasks: Task[]
  inbox: PendingTask[]
  contributions: Contribution[]
  drafts: DraftVersion[]
  materials: Material[]
  evaluations: Evaluation[]
  reviews: Review[]
  activities: Activity[]
  ui: ProjectUi
}

export const TODAY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })()
export const projectTypes = ['课程项目', '个人创作', '社团项目', '实习项目', '其他']

export const purposeLabels: Record<Purpose, string> = {
  resume: '简历项目经历',
  portfolio: '作品集项目介绍',
  report: '汇报中的个人贡献',
}

export const evalPurposeLabels: Record<EvalPurpose, string> = {
  course: '课程汇报',
  portfolio: '作品集面试',
  pitch: '项目路演',
}

export const sceneInfo: Record<Scene, { label: string; role: string; focus: string }> = {
  course: {
    label: '课程汇报',
    role: '老师视角',
    focus: '对课程要求的回应、方法选择、完成过程和个人理解',
  },
  portfolio: {
    label: '作品集面试',
    role: '面试官视角',
    focus: '个人职责、设计判断、解决问题的过程和岗位相关能力',
  },
  pitch: {
    label: '项目路演',
    role: '评委视角',
    focus: '问题价值、目标用户、方案差异、可行性和成果依据',
  },
}

let idSeed = 100
export const uid = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}-${idSeed++}`

export function nowLabel() {
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  return `${now.getMonth()+1}月${now.getDate()}日 ${hh}:${mm}`
}

export function formatDate(value: string) {
  if (!value) return ''
  const [, month, day] = value.split('-')
  return `${Number(month)}月${Number(day)}日`
}

export function formatMinutes(minutes: number) {
  if (!minutes) return '未估计'
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`
}

export const hasNumber = (text: string) => /\d|[一二三四五六七八九十百]+(位|人|次|个|项|倍|%)/.test(text)

const emptyContribution = (): ContributionValues => ({
  title: '',
  responsibility: '',
  problem: '',
  decision: '',
  result: '',
  taskIds: [],
  attachments: [],
})

export function createUi(contributionIds: string[] = []): ProjectUi {
  return {
    taskForm: { open: false, title: '', due: '', estimate: '60' },
    taskFilter: 'all',
    inboxOpen: false,
    introEdit: { editing: false, goal: '', role: '', deadline: '' },
    plan: null,
    contribForm: { open: false, editingId: null, values: emptyContribution() },
    draftRecordIds: contributionIds,
    draftPurpose: 'resume',
    draftRequest: '',
    activeDraftId: null,
    draftEdits: {},
    generating: false,
    evalSetup: { materialIds: [], purpose: 'course', context: '', duration: '' },
    activeEvalId: null,
    previewMaterialId: null,
    previewPage: 1,
    issueFilter: 'page',
    interview: {
      scene: 'course',
      stage: 'setup',
      contributionIds,
      materialIds: [],
      focus: '',
      outline: [],
      outlineHistory: [],
      qa: [],
      current: null,
      bankIndex: 0,
      answer: '',
      transcribing: false,
      submitting: false,
      feedbackOpen: true,
      pendingFeedback: null,
      reviewDraft: null,
      viewingReviewId: null,
    },
  }
}

export { emptyContribution }

export function createProject(values: {
  name: string
  type: string
  intro: string
  deadline: string
}): Project {
  const id = uid('p')
  return {
    id,
    ...values,
    goal: '',
    role: '',
    status: '进行中',
    tasks: [],
    inbox: [],
    contributions: [],
    drafts: [],
    materials: [],
    evaluations: [],
    reviews: [],
    activities: [
      { id: uid('a'), kind: '项目', text: `创建了项目「${values.name}」`, time: nowLabel(), view: 'overview' },
    ],
    ui: createUi(),
  }
}

const bookTasks: Task[] = [
  { id: 't1', title: '完成 6 位同学的用户访谈', due: '2026-06-03', estimate: 90, done: true, source: '手动添加', note: '覆盖大一到大四，每人 20 分钟。', focusMinutes: 110 },
  { id: 't2', title: '绘制用户旅程图', due: '2026-06-05', estimate: 60, done: true, source: '手动添加', note: '', focusMinutes: 70 },
  { id: 't3', title: '完成发布流程低保真原型', due: '2026-06-08', estimate: 120, done: true, source: '聊天识别', origin: '小组群聊 · 6月4日 · 组长：发布流程这块交给你', note: '', focusMinutes: 135 },
  { id: 't4', title: '组织第一轮可用性测试', due: '2026-06-10', estimate: 90, done: true, source: '手动添加', note: '测试 5 人，3 个任务。', focusMinutes: 95 },
  { id: 't5', title: '整理用户测试结论', due: '2026-06-13', estimate: 60, done: false, source: '手动添加', note: '', focusMinutes: 0 },
  { id: 't6', title: '修改高保真原型的发布流程', due: '2026-06-15', estimate: 120, done: false, source: '聊天识别', origin: '小组群聊 · 6月10日 · 王同学：测试完记得改一下发布页', note: '', focusMinutes: 0 },
  { id: 't7', title: '制作结课汇报 PPT', due: '2026-06-16', estimate: 150, done: false, source: '畅课识别', origin: '畅课 · 交互设计 · 结课汇报通知', note: '汇报 8 分钟，含 2 分钟问答。', focusMinutes: 0 },
  { id: 't8', title: '结课汇报彩排', due: '2026-06-17', estimate: 45, done: false, source: '手动添加', note: '', focusMinutes: 0 },
]

const bookContributions: Contribution[] = [
  {
    id: 'c1',
    title: '用户访谈与需求归纳',
    responsibility: '独立设计访谈提纲，访谈 6 位不同年级的同学，并整理成需求清单。',
    problem: '前两次访谈问题太宽泛，同学只说“挺方便的”，得不到具体痛点。',
    decision: '把提纲改成围绕“上一次卖书”的具体经历追问，并加入卡片排序环节。',
    result: '归纳出“沟通成本高、价格不透明、交接地点难约”3 个核心痛点，成为小组确定方案方向的依据。',
    taskIds: ['t1', 't2'],
    attachments: ['访谈提纲_v2.docx', '需求清单.xlsx'],
    createdAt: '6月5日 22:10',
  },
  {
    id: 'c2',
    title: '发布流程重新设计',
    responsibility: '负责书籍发布流程的交互设计与低保真原型。',
    problem: '原流程需要填写 9 个字段，测试中同学普遍觉得麻烦。',
    decision: '提出扫描 ISBN 自动填充书名和定价，把必填项从 9 个减少到 4 个。',
    result: '第一轮测试中，发布一本书的平均用时从 3 分 40 秒降到 1 分 20 秒。',
    taskIds: ['t3', 't4'],
    attachments: ['发布流程原型.fig'],
    createdAt: '6月8日 20:35',
  },
  {
    id: 'c3',
    title: '可用性测试组织',
    responsibility: '和组员一起组织第一轮可用性测试，我负责测试任务设计和现场记录。',
    problem: '最初招募的测试对象都是同一个寝室的同学，样本单一。',
    decision: '临时增加两位非本专业同学参与测试。',
    result: '测试让方案更好用了，大家反馈不错。',
    taskIds: ['t4'],
    attachments: [],
    createdAt: '6月10日 21:40',
  },
]

function seedBookProject(): Project {
  return {
    id: 'p-book',
    name: '书渡 · 校园二手书交换小程序',
    type: '课程项目',
    intro: '交互设计课程小组项目，帮助同校学生低成本交换闲置教材。',
    goal: '让同学在 2 分钟内发布一本闲置教材，并能就近约定交接地点。',
    role: '用户调研\n交互设计',
    deadline: '2026-06-17',
    status: '进行中',
    tasks: bookTasks,
    inbox: [
      { id: 'i1', title: '把测试视频剪成 1 分钟片段', due: '2026-06-14', estimate: 40, source: '聊天识别', origin: '小组群聊 · 6月11日 · 王同学：@你 周日前把测试视频剪一下，汇报要用' },
      { id: 'i2', title: '提交课程反思报告（不少于 1500 字）', due: '2026-06-20', estimate: 120, source: '畅课识别', origin: '畅课 · 交互设计 · 作业通知' },
    ],
    contributions: bookContributions,
    drafts: [],
    materials: [],
    evaluations: [],
    reviews: [],
    activities: [
      { id: 'a1', kind: '贡献', text: '新增贡献记录「可用性测试组织」', time: '6月10日 21:40', view: 'contribution', selection: { kind: 'contribution', id: 'c3' } },
      { id: 'a2', kind: '任务', text: '完成任务「组织第一轮可用性测试」', time: '6月10日 18:05', view: 'overview', selection: { kind: 'task', id: 't4' } },
      { id: 'a3', kind: '贡献', text: '新增贡献记录「发布流程重新设计」', time: '6月8日 20:35', view: 'contribution', selection: { kind: 'contribution', id: 'c2' } },
      { id: 'a4', kind: '贡献', text: '新增贡献记录「用户访谈与需求归纳」', time: '6月5日 22:10', view: 'contribution', selection: { kind: 'contribution', id: 'c1' } },
    ],
    ui: createUi(['c1', 'c2', 'c3']),
  }
}

function seedPhotoProject(): Project {
  return {
    id: 'p-photo',
    name: '城市边角 · 独立摄影集',
    type: '个人创作',
    intro: '记录老城区街角的日常，计划整理成 40 页的自印摄影集。',
    goal: '完成 40 页样书排版，并在毕业作品展中展出。',
    role: '独立完成拍摄、选片与排版',
    deadline: '',
    status: '进行中',
    tasks: [
      { id: 'pt1', title: '补拍菜市场清晨的系列照片', due: '', estimate: 180, done: true, source: '手动添加', note: '', focusMinutes: 200 },
      { id: 'pt2', title: '从 300 张中初选 60 张', due: '', estimate: 120, done: true, source: '手动添加', note: '', focusMinutes: 150 },
      { id: 'pt3', title: '确定样书开本与纸张', due: '', estimate: 60, done: false, source: '手动添加', note: '', focusMinutes: 0 },
      { id: 'pt4', title: '完成前 20 页排版', due: '', estimate: 240, done: false, source: '手动添加', note: '', focusMinutes: 0 },
      { id: 'pt5', title: '联系印厂询价', due: '', estimate: 30, done: false, source: '手动添加', note: '', focusMinutes: 0 },
    ],
    inbox: [],
    contributions: [
      {
        id: 'pc1',
        title: '确定“边角”主题与选片标准',
        responsibility: '独立完成主题策划与选片。',
        problem: '初期照片题材分散，缺少统一线索。',
        decision: '只保留有“人与空间留白”关系的画面，作为选片标准。',
        result: '从 300 张中筛出 60 张，形成 4 个章节。',
        taskIds: ['pt2'],
        attachments: ['选片清单.pdf'],
        createdAt: '5月28日 23:02',
      },
    ],
    drafts: [],
    materials: [],
    evaluations: [],
    reviews: [],
    activities: [
      { id: 'pa1', kind: '贡献', text: '新增贡献记录「确定“边角”主题与选片标准」', time: '5月28日 23:02', view: 'contribution', selection: { kind: 'contribution', id: 'pc1' } },
    ],
    ui: createUi(['pc1']),
  }
}

function seedClubProject(): Project {
  return {
    id: 'p-club',
    name: '摄影社 2026 春季招新 · 活动策划案',
    type: '社团项目',
    intro: '策划并执行摄影社春季招新，包括线下摊位与线上推文。',
    goal: '招募 40 名新社员，并完成首次外拍活动。',
    role: '宣传组负责人',
    deadline: '2026-03-20',
    status: '已完成',
    tasks: [
      { id: 'ct1', title: '设计招新海报', due: '2026-03-01', estimate: 120, done: true, source: '手动添加', note: '', focusMinutes: 130 },
      { id: 'ct2', title: '撰写招新推文', due: '2026-03-03', estimate: 90, done: true, source: '手动添加', note: '', focusMinutes: 80 },
      { id: 'ct3', title: '布置线下摊位', due: '2026-03-08', estimate: 180, done: true, source: '聊天识别', origin: '社团群 · 社长：周六摊位你来负责', note: '', focusMinutes: 200 },
      { id: 'ct4', title: '统计报名数据', due: '2026-03-12', estimate: 45, done: true, source: '手动添加', note: '', focusMinutes: 40 },
      { id: 'ct5', title: '组织首次外拍', due: '2026-03-20', estimate: 240, done: true, source: '手动添加', note: '', focusMinutes: 260 },
      { id: 'ct6', title: '撰写招新总结', due: '2026-03-20', estimate: 60, done: true, source: '手动添加', note: '', focusMinutes: 55 },
    ],
    inbox: [],
    contributions: [
      {
        id: 'cc1',
        title: '招新推文与海报',
        responsibility: '负责招新视觉与推文撰写。',
        problem: '往年推文阅读量低，新生不了解社团活动内容。',
        decision: '改为用往届社员作品串联推文，并在海报加入外拍日期。',
        result: '推文阅读量 2300+，较去年增长约 1.8 倍；最终报名 52 人。',
        taskIds: ['ct1', 'ct2'],
        attachments: ['招新海报.png'],
        createdAt: '3月4日 19:20',
      },
    ],
    drafts: [],
    materials: [],
    evaluations: [],
    reviews: [],
    activities: [
      { id: 'ca1', kind: '任务', text: '完成任务「撰写招新总结」', time: '3月20日 21:00', view: 'overview', selection: { kind: 'task', id: 'ct6' } },
      { id: 'ca2', kind: '贡献', text: '新增贡献记录「招新推文与海报」', time: '3月4日 19:20', view: 'contribution', selection: { kind: 'contribution', id: 'cc1' } },
    ],
    ui: createUi(['cc1']),
  }
}

function seedFilmProject(): Project {
  return {
    id: 'p-film',
    name: '声音地图 · 校园纪录短片',
    type: '课程项目',
    intro: '纪录片创作课小组作业，用校园里的声音串起一部 8 分钟短片。',
    goal: '完成 8 分钟成片，并在期末放映会上展映。',
    role: '导演\n剪辑',
    deadline: '2026-12-20',
    status: '进行中',
    tasks: [
      { id: 'ft1', title: '确定拍摄地点与采访对象', due: '2026-11-20', estimate: 90, done: true, source: '手动添加', note: '', focusMinutes: 100 },
      { id: 'ft2', title: '完成食堂与操场的外景拍摄', due: '2026-11-28', estimate: 240, done: false, source: '聊天识别', origin: '小组群聊 · 摄影：周六上午拍操场', note: '', focusMinutes: 0 },
      { id: 'ft3', title: '整理同期声素材', due: '2026-12-03', estimate: 120, done: false, source: '手动添加', note: '', focusMinutes: 0 },
      { id: 'ft4', title: '粗剪第一版', due: '2026-12-10', estimate: 300, done: false, source: '手动添加', note: '', focusMinutes: 0 },
    ],
    inbox: [
      { id: 'fi1', title: '借学院的录音笔和防风罩', due: '2026-11-27', estimate: 20, source: '聊天识别', origin: '小组群聊 · 录音：周五下午去设备室借' },
    ],
    contributions: [],
    drafts: [],
    materials: [],
    evaluations: [],
    reviews: [],
    activities: [
      { id: 'fa1', kind: '任务', text: '完成任务「确定拍摄地点与采访对象」', time: '11月20日 18:30', view: 'overview', selection: { kind: 'task', id: 'ft1' } },
    ],
    ui: createUi(),
  }
}

export const seedFilmProjectOnce = seedFilmProject

export const seedProjects = (): Project[] => [seedBookProject(), seedPhotoProject(), seedClubProject(), seedFilmProject()]

export function nearestDeadline(project: Project) {
  const candidates = [
    ...project.tasks.filter((task) => !task.done && task.due).map((task) => ({ date: task.due, label: task.title })),
    ...(project.deadline ? [{ date: project.deadline, label: '项目截止' }] : []),
  ].sort((a, b) => a.date.localeCompare(b.date))
  return candidates[0] ?? null
}

export const demoDeckTitles = [
  '封面：书渡——校园二手书交换',
  '项目背景',
  '用户研究发现',
  '方案亮点：提升使用效率',
  '团队分工',
  '发布流程设计',
  '可用性测试',
  '测试结果',
  '总结与展望',
  '致谢',
]

export const demoDeckTitlesV2 = [
  '封面：书渡——校园二手书交换',
  '项目背景与目标',
  '团队分工与我的职责',
  '用户研究发现',
  '方案亮点：发布用时对比',
  '发布流程设计',
  '可用性测试任务与发现',
  '测试结果数据',
  '目标回顾与展望',
  '致谢',
]

export function splitName(name: string): [string, string] {
  const [title, ...rest] = name.split(' · ')
  return [title, rest.join(' · ')]
}

// 项目里「我」的分工，每行 / 顿号 / 逗号分开
export function projectRoles(project: { role: string }) {
  const text = project.role === '4 人小组中负责用户研究与发布流程交互设计' ? '用户调研\n交互设计' : project.role || ''
  return text.split(/\n|、|，|,/).map((r) => r.trim()).filter(Boolean)
}

export function shortDate(value: string) {
  if (!value) return ''
  const [, month, day] = value.split('-')
  return `${Number(month)}.${Number(day)}`
}

export const todayWeekday = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][
  new Date(`${TODAY}T00:00:00`).getDay()
]

export function daysUntil(value: string) {
  return Math.round((new Date(`${value}T00:00:00`).getTime() - new Date(`${TODAY}T00:00:00`).getTime()) / 86400000)
}
