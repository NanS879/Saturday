import { useCallback, useState } from 'react'
export type Panel = 'task'|'calendar'|'todo'|'recognition'|'add'|'settings'|'projects'|'planner'|'execution'|null
export function usePanelTransition() {
  const [requested,setRequested]=useState<Panel>(null)
  const [visited,setVisited]=useState<Set<Panel>>(()=>new Set())
  const setActivePanel=useCallback((panel:Panel)=>{if(panel)setVisited(old=>old.has(panel)?old:new Set([...old,panel]));setRequested(panel)},[])
  return {activePanel:requested,requestedPanel:requested,setActivePanel,visited,closing:false}
}
