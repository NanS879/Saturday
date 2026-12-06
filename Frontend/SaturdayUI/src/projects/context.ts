import type { Activity, Project, ProjectUi, Selection, ViewKey } from './data'

export type ConfirmOptions = {
  title: string
  body: string
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => void
}

export type PanelCtx = {
  project: Project
  update: (fn: (project: Project) => Project) => void
  updateById: (id: string, fn: (project: Project) => Project) => void
  updateUi: (fn: (ui: ProjectUi) => ProjectUi) => void
  selection: Selection
  select: (selection: Selection) => void
  go: (view: ViewKey, selection?: Selection) => void
  toast: (message: string) => void
  confirm: (options: ConfirmOptions) => void
  log: (activity: Omit<Activity, 'id' | 'time'>) => void
  focus: { taskId: string; startedAt: number } | null
  startFocus: (taskId: string) => void
}
