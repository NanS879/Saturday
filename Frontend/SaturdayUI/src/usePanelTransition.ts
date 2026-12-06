import { useState } from 'react'
export type Panel = 'task'|'calendar'|'todo'|'recognition'|'add'|'settings'|'projects'|null
export function usePanelTransition() {
  const [requested,setRequested]=useState<Panel>(null)
  return {activePanel:requested,requestedPanel:requested,setActivePanel:setRequested,closing:false}
}
