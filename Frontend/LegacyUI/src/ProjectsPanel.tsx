import ProjectArchivePanel from './ProjectArchivePanel'
import RehearsalPanel from './RehearsalPanel'
import PortfolioPanel from './PortfolioPanel'
import {projectSummary} from './projectLogic'
import {useRef,useState} from 'react'
import {taskService,useTasks} from './taskService'
import type {Project,Task} from './taskLogic'
import './projects.css'
export function ProjectSelect({value,onChange}:{value?:string|null;onChange:(id:string|null)=>void}){
 const {projects}=useTasks()
 return <label className="project-select">所属项目 <select aria-label="所属项目" value={value??''} onChange={e=>onChange(e.target.value||null)}><option value="">待归类</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
}
export default function ProjectsPanel({visible}:{visible:boolean}){
 const {projects,tasks,ready}=useTasks()
 const [selected,select]=useState<string|null>(null),[projectDraft,setProject]=useState<Project|null>(null)
 const [taskDraft,setTask]=useState<{id:string;title:string;projectId:string|null;existing:boolean}|null>(null)
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),saving=useRef(false)
 const [showArchive,setShowArchive]=useState(false),[rehearsalTarget,setRehearsalTarget]=useState<string|undefined>()
 const [showPortfolio,setShowPortfolio]=useState(false),[showRehearsal,setShowRehearsal]=useState(false)
 const [detail,setDetail]=useState(false),[projectForm,setProjectForm]=useState(false),[taskForm,setTaskForm]=useState(false)
 const project=projects.find(p=>p.id===selected),items=tasks.filter(t=>(t.projectId??null)===selected)
 const perform=async(action:()=>Promise<void>,done:()=>void=()=>{})=>{if(saving.current)return;saving.current=true;setBusy(true);setError('');try{await action();done()}catch(e){setError(e instanceof Error?e.message:'未保存，输入已保留。')}finally{saving.current=false;setBusy(false)}}
 const summary=(list:Task[])=>{const s=projectSummary(list);return <><p>{s.total?`${s.done} / ${s.total} · ${Math.round(s.done/s.total*100)}%`:'暂无任务'}</p><p>最近截止：{s.due!=null?new Date(s.due).toLocaleString('zh-CN'):'未设置'}</p><p>下一步：{s.next?.title??(s.total?'全部完成':'添加第一条任务')}</p></>}
 return <section className="projects-panel" aria-label="项目" data-panel-protected={projectDraft||taskDraft?'true':undefined}>
  <header><h1>项目</h1><button onClick={()=>window.dispatchEvent(new CustomEvent('saturday-open-execution'))}>执行记录与习惯</button><button aria-label="新建项目" disabled={busy} onClick={()=>{setError('');setProjectForm(true);if(!projectDraft)setProject({id:crypto.randomUUID(),name:'',description:''})}}>＋ 新建项目</button></header>
  <p>项目进度来自正式任务；下一步按最近截止、再按列表顺序推荐。</p>
  {error&&<p role="alert">{error}</p>}
  {projectDraft&&<form hidden={!projectForm} aria-label="项目编辑" onSubmit={e=>{e.preventDefault();void perform(()=>projects.some(p=>p.id===projectDraft.id)?taskService.projectUpdate(projectDraft):taskService.projectAdd(projectDraft),()=>{select(projectDraft.id);setDetail(true);setProjectForm(false);setProject(current=>current&&current.id===projectDraft.id&&current.name===projectDraft.name&&current.description===projectDraft.description?null:current)})}}>
   <label>项目名称<input aria-label="项目名称" required maxLength={200} value={projectDraft.name} onChange={e=>setProject({...projectDraft,name:e.target.value})}/></label>
   <label>简介<textarea aria-label="项目简介" maxLength={10000} value={projectDraft.description} onChange={e=>setProject({...projectDraft,description:e.target.value})}/></label>
   <button type="button" onClick={()=>setProjectForm(false)}>返回来源页面（保留草稿）</button><button disabled={busy||!ready}>保存项目</button><button type="button" disabled={busy} onClick={()=>setProject(null)}>取消并放弃草稿</button>
  </form>}
  {projectDraft&&!projectForm&&<button onClick={()=>setProjectForm(true)}>继续编辑项目草稿</button>}<nav aria-label="项目列表"><button aria-pressed={selected===null} onClick={()=>{select(null);setDetail(true)}}>待归类（{tasks.filter(t=>!t.projectId).length}）</button>{projects.map(p=><button className="project-card" key={p.id} data-project-id={p.id} aria-pressed={selected===p.id} onClick={()=>{select(p.id);setDetail(true);setRehearsalTarget(undefined)}}><strong>{p.name}</strong>{summary(tasks.filter(t=>t.projectId===p.id))}</button>)}</nav>
  {!projects.length&&<p>还没有项目，点击“新建项目”开始。</p>}
  <section hidden={!detail} aria-label="项目详情"><button onClick={()=>{setDetail(false);setProjectForm(false);setTaskForm(false);setShowArchive(false);setShowRehearsal(false)}}>返回项目列表</button>{taskDraft&&!taskForm&&<button onClick={()=>setTaskForm(true)}>继续编辑任务草稿</button>}<h2>{project?.name??'待归类'}</h2><p>{project?.description??'原有任务保留在这里，可手动选择所属项目。'}</p>
  {project&&<button onClick={()=>{setShowArchive(false);setRehearsalTarget(undefined);setShowRehearsal(v=>!v)}}>展示彩排</button>}
  {project&&<div hidden={!showRehearsal}><RehearsalPanel key={project.id} projectId={project.id} target={rehearsalTarget} visible={visible&&detail&&showRehearsal} onBack={()=>setShowRehearsal(false)}/></div>}
  {project&&<button onClick={()=>{setShowRehearsal(false);setShowPortfolio(false);setShowArchive(v=>!v)}}>项目档案</button>}
  {project&&<div hidden={!showArchive}><ProjectArchivePanel key={project.id} projectId={project.id} onBack={()=>setShowArchive(false)}
   onPortfolio={()=>{setShowArchive(false);setShowPortfolio(true)}}
   onRehearsal={id=>{setRehearsalTarget(id);setShowArchive(false);setShowRehearsal(true)}}
   onEditProject={()=>{setShowArchive(false);setProjectForm(true);if(!projectDraft)setProject({...project})}}
   onTask={id=>{const t=items.find(t=>t.id===id);if(!t)return;setShowArchive(false);setTaskForm(true);if(!taskDraft)setTask({id:t.id,title:t.title,projectId:t.projectId??null,existing:true})}}/></div>}
  {project&&<button onClick={()=>{setShowArchive(false);setShowRehearsal(false);setShowPortfolio(v=>!v)}}>个人贡献与项目经历</button>}{project&&<div hidden={!showPortfolio}><PortfolioPanel key={project.id} projectId={project.id}/></div>}
  {project&&<button onClick={()=>window.dispatchEvent(new CustomEvent('saturday-open-planner',{detail:{projectId:project.id}}))}>规划这个项目</button>}{project&&<button onClick={()=>{setError('');setProjectForm(true);if(!projectDraft)setProject({...project})}}>编辑项目</button>}{summary(items)}<button onClick={()=>window.dispatchEvent(new CustomEvent('saturday-open-execution',{detail:{projectId:selected}}))}>项目执行记录</button>
  <button disabled={busy||!ready} onClick={()=>{setError('');setTaskForm(true);if(!taskDraft)setTask({id:crypto.randomUUID(),title:'',projectId:selected,existing:false})}}>添加项目任务</button>
  {taskDraft&&<form hidden={!taskForm} aria-label="项目任务编辑" onSubmit={e=>{e.preventDefault();void perform(()=>taskDraft.existing?taskService.patch(taskDraft.id,{title:taskDraft.title.trim(),projectId:taskDraft.projectId}):taskService.add([{id:taskDraft.id,title:taskDraft.title.trim(),projectId:taskDraft.projectId,category:'其他',time:'时间待安排',priority:'normal',isCompleted:false}]),()=>setTask(current=>current&&current.id===taskDraft.id&&current.title===taskDraft.title&&current.projectId===taskDraft.projectId?null:current))}}>
   <label>任务名称<input required aria-label="项目任务名称" maxLength={2000} value={taskDraft.title} onChange={e=>setTask({...taskDraft,title:e.target.value})}/></label>
   <button type="button" onClick={()=>setTaskForm(false)}>返回项目详情（保留草稿）</button><ProjectSelect value={taskDraft.projectId} onChange={id=>setTask({...taskDraft,projectId:id})}/><button disabled={busy||!taskDraft.title.trim()}>保存任务</button><button type="button" disabled={busy} onClick={()=>setTask(null)}>取消并放弃草稿</button>
  </form>}
  {!items.length&&<p>暂无任务，可在这里添加任务，或从待归类中调整归属。</p>}
  {items.map(t=><article key={t.id} data-project-task-id={t.id}><label><input type="checkbox" aria-label={`完成 ${t.title}`} checked={t.isCompleted} disabled={busy} onChange={e=>void perform(()=>taskService.patch(t.id,{isCompleted:e.target.checked}))}/>{t.title}</label><button disabled={t.isCompleted} onClick={()=>void taskService.planning('executionStart',{taskId:t.id,id:crypto.randomUUID()}).then(()=>window.dispatchEvent(new CustomEvent('saturday-open-execution',{detail:{taskId:t.id}}))).catch(e=>setError(e.message))}>开始计时</button><button onClick={()=>window.dispatchEvent(new CustomEvent('saturday-open-execution',{detail:{taskId:t.id}}))}>投入记录</button><span>{t.dueAt!=null?new Date(t.dueAt).toLocaleString('zh-CN'):'截止未设置'}</span><button onClick={()=>{setError('');setTaskForm(true);if(!taskDraft)setTask({id:t.id,title:t.title,projectId:t.projectId??null,existing:true})}}>编辑归属与名称</button><button disabled={busy} onClick={()=>void perform(()=>taskService.delete(t.id))}>删除任务</button></article>)}
  </section>
 </section>
}
