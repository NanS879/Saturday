import {useRef,useState} from 'react'
import {taskService,useTasks} from './taskService'

export type Attachment={id:string;projectId:string;name:string;note:string;outcomeId:string|null;type:string;size:number;sha256:string;rev:number;removed:boolean}
export type ArchiveScope={token:string;project:string;tasks:number;execution:number;contributions:number;experiences:number;rehearsals:number;history:boolean;omissions:string[];files:{id:string;name:string;size:number;included:boolean}[]}
const labels:Record<string,string>={draft:'草稿',confirmed:'已确认',withdrawn:'已撤回',discarded:'已放弃',contribution:'个人贡献',resume:'简历经历',portfolio:'作品集经历'}
const date=(value?:number|null)=>value==null?'未设置':new Date(value).toLocaleString('zh-CN')
const fresh=()=>({id:crypto.randomUUID() as string,name:'',note:'',outcomeId:null as null|string,rev:undefined as number|undefined})

export default function ProjectArchivePanel({projectId,onBack,onPortfolio,onRehearsal,onEditProject,onTask}:{projectId:string;onBack:()=>void;onPortfolio:()=>void;onRehearsal:(id?:string)=>void;onEditProject:()=>void;onTask:(id:string)=>void}){
 const data=useTasks(),project=data.projects.find(p=>p.id===projectId)
 const tasks=data.tasks.filter(t=>t.projectId===projectId),records=data.execution.records.filter(r=>r.projectId===projectId)
 const outcomes=[...(data.portfolio?.contributions??[]),...(data.portfolio?.experiences??[])].filter((o:any)=>o.projectId===projectId)
 const sessions=(data.rehearsals??[]).filter(r=>r.projectId===projectId)
 const attachments=(data.attachments??[]).filter(a=>a.projectId===projectId&&!a.removed)
 const [editor,setEditor]=useState<ReturnType<typeof fresh>|null>(null),[status,setStatus]=useState<Record<string,string>>({})
 const [history,setHistory]=useState(false),[rehearsals,setRehearsals]=useState(false),[attachmentIds,setAttachmentIds]=useState<string[]>([])
 const [scope,setScope]=useState<ArchiveScope|null>(null),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const operation=useRef<string|null>(null),attempt=useRef<{key:string;id:string}|null>(null)
 const options={history,rehearsals,attachmentIds:attachmentIds.filter(id=>attachments.some(a=>a.id===id))}
 const run=async(action:string,params:Record<string,unknown>,after?:(r:Awaited<ReturnType<typeof taskService.planning>>)=>void,onError?:()=>void)=>{
  if(operation.current)return
  const key=JSON.stringify({action,params})
  if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()}
  const operationId=attempt.current.id
  operation.current=operationId;setBusy(true);setMessage('');setError('')
  try{const r=await taskService.planning(action,{projectId,...params,operationId});if(r.cancelled)setMessage('已取消，原资料保留。');else after?.(r);attempt.current=null}
  catch(e){setError((e as Error).message);onError?.()}
  finally{operation.current=null;setBusy(false)}
 }
 const save=(selectFile:boolean)=>{
  if(!editor)return
  const {rev,...fields}=editor
  void run(selectFile?'archiveChoose':'archiveEdit',{...fields,expectedRev:rev},()=>{
   setEditor(null);setScope(null);setStatus(old=>({...old,[editor.id]:selectFile?'副本已核验':old[editor.id]||'待检查'}));setMessage('成果文件关联已保存。')
  })
 }
 return <section className="project-workbench" aria-label="项目档案" data-panel-protected="true">
  <header><h3>项目档案</h3><button disabled={busy} onClick={onBack}>返回项目详情</button></header>
  <h4>{project?.name}</h4><p>{project?.description||'暂无项目简介'}</p><button disabled={busy} onClick={onEditProject}>返回编辑简介</button>
  <details open><summary>正式任务（完成 {tasks.filter(t=>t.isCompleted).length} / {tasks.length}）</summary>
   {tasks.map(t=>{const source=data.candidates.find(c=>c.status==='confirmed'&&c.taskId===t.id);return <div className="workbench-card" key={t.id}><strong>{t.title}</strong><p>{t.isCompleted?'已完成':'未完成'} · 预计用时 {t.duration==null?'未设置':t.duration+' 分钟'}<br/>来源 {t.source||source?.source||'未记录'}<br/>截止 {date(t.dueAt)}<br/>执行 {date(t.plannedAt)}{t.plannedEndAt?' 至 '+date(t.plannedEndAt):''}</p>
    {source&&<details><summary>查看本机提取依据</summary><p>{source.original}</p></details>}<button disabled={busy} onClick={()=>onTask(t.id)}>返回该任务编辑</button></div>})}
  </details>
  <details><summary>完成与投入记录（{records.length}）</summary>{records.map(r=><p key={r.id}>{r.title} · {(r.ms/60000).toFixed(2)} 分钟 · {r.status}{!data.tasks.some(t=>t.id===r.taskId)?' · 任务已删除':''}</p>)}<button disabled={busy} onClick={()=>window.dispatchEvent(new CustomEvent('saturday-open-execution',{detail:{projectId}}))}>打开项目执行记录</button></details>
  <details><summary>个人贡献与项目经历（{outcomes.length}）</summary>{outcomes.map((o:any)=><div className="workbench-card" key={o.id}><strong>{labels[o.kind]} · {labels[o.status]}{o.basisChanged?' · 依据已变化':''}</strong><p>{[o.fields.background,o.fields.role,o.fields.method,o.fields.result].filter(Boolean).join('\n')}</p>{o.history?.length>0&&<p>含 {o.history.length} 条历史记录，可在贡献与经历中核对。</p>}</div>)}<button disabled={busy} onClick={onPortfolio}>打开贡献与经历</button></details>
  <details><summary>彩排记录（{sessions.length}）</summary>{sessions.map(s=><p key={s.id}>{s.goal} · {s.status==='active'?'进行中':'已结束'} · {s.questions.length} 题{s.basisChanged?' · 依据已变化':''} <button disabled={busy} onClick={()=>onRehearsal(s.id)}>打开这次彩排</button></p>)}<button disabled={busy} onClick={()=>onRehearsal()}>打开彩排列表</button></details>
  <p>PPT 生成、排版和可编辑导出由队友负责，当前待交付。已有演示稿可作为成果附件加入。</p>
  <fieldset disabled={busy}><legend>成果文件</legend>
   <p>添加后保留应用管理的副本。移除关联会保留原文件及备份可能引用的副本。</p>
   <button onClick={()=>setEditor(fresh())}>添加成果文件</button>
   {attachments.map(a=><div className="workbench-card" key={a.id}>
    <strong>{a.name}</strong><p>{a.type} · {a.size.toLocaleString()} 字节 · {status[a.id]||'副本待检查'}<br/>{a.note}</p>
    {a.outcomeId&&<p>关联 {outcomes.find(o=>o.id===a.outcomeId)?.fields.background||a.outcomeId}{outcomes.some(o=>o.id===a.outcomeId&&o.status==='confirmed')?'':'（成果已撤回或不可用）'}</p>}
    <details><summary>SHA-256</summary><p>{a.sha256}</p></details>
    <button onClick={()=>void run('archiveStatus',{id:a.id},()=>setStatus(v=>({...v,[a.id]:'副本已核验'})),()=>setStatus(v=>({...v,[a.id]:'副本缺失或不可用'})))}>检查副本</button>
    {['txt','pdf','png','jpg','jpeg','gif','webp','docx','pptx','xlsx','mp4','mp3','wav'].includes(a.type)&&<button onClick={()=>void run('archiveOpen',{id:a.id})}>打开文档或媒体副本</button>}
    <button onClick={()=>void run('archiveReveal',{id:a.id},()=>setStatus(v=>({...v,[a.id]:'副本已核验'})),()=>setStatus(v=>({...v,[a.id]:'副本缺失或不可用'})))}>在资源管理器中查看副本</button>
    <button onClick={()=>setEditor({id:a.id,name:a.name,note:a.note,outcomeId:a.outcomeId,rev:a.rev})}>编辑说明／重新关联</button>
    <button onClick={()=>{if(window.confirm('移除“'+a.name+'”的项目关联？原文件仍会保留。'))void run('archiveRemove',{id:a.id,expectedRev:a.rev},()=>{if(editor?.id===a.id)setEditor(null);setScope(null);setMessage('已移除关联。')})}}>移除关联</button>
   </div>)}
   {editor&&<div className="workbench-card">
    <label>显示名称（添加时可留空）<input aria-label="附件显示名称" maxLength={200} value={editor.name} onChange={e=>setEditor({...editor,name:e.target.value})}/></label>
    <label>用途说明<textarea maxLength={4000} value={editor.note} onChange={e=>setEditor({...editor,note:e.target.value})}/></label>
    <label>关联成果<select value={editor.outcomeId??''} onChange={e=>setEditor({...editor,outcomeId:e.target.value||null})}><option value="">仅关联项目</option>{outcomes.filter(o=>o.status==='confirmed'||o.id===editor.outcomeId).map(o=><option key={o.id} value={o.id}>{labels[o.kind]} · {o.fields.background||o.id} · {labels[o.status]}</option>)}</select></label>
    {editor.rev!==undefined&&<button disabled={!editor.name.trim()} onClick={()=>save(false)}>保存说明与关联</button>}
    <button onClick={()=>save(true)}>{editor.rev===undefined?'选择文件并复制':'选择文件重新关联'}</button><button onClick={()=>setEditor(null)}>取消编辑</button>
   </div>}
  </fieldset>
  <fieldset disabled={busy}><legend>导出项目包</legend>
   <p>默认包含项目、正式任务、投入记录、已确认贡献和经历。项目包用于独立阅读和校验，完整备份另行管理。</p>
   <label><input type="checkbox" checked={rehearsals} onChange={e=>{setRehearsals(e.target.checked);setScope(null)}}/>包含彩排与已提交的回答</label>
   <label><input type="checkbox" checked={history} onChange={e=>{setHistory(e.target.checked);setScope(null)}}/>包含草稿和已撤回的成果（选中彩排时也包含回答草稿）</label>
   {attachments.map(a=><label key={a.id}><input type="checkbox" checked={options.attachmentIds.includes(a.id)} onChange={e=>{setAttachmentIds(e.target.checked?[...options.attachmentIds,a.id]:options.attachmentIds.filter(id=>id!==a.id));setScope(null)}}/>包含文件 {a.name}</label>)}
   <button onClick={()=>void run('archivePreview',{options},r=>setScope(r.scope??null))}>核对导出范围</button>
   {scope&&<div className="workbench-card" aria-label="导出范围">
    <p>{scope.project} · {scope.tasks} 项任务 · {scope.execution} 条投入 · {scope.contributions} 条贡献 · {scope.experiences} 条经历 · {scope.rehearsals} 次彩排{scope.history?' · 含草稿和撤回记录':''}</p>
    {scope.files.map(a=><p key={a.id}>{a.included?'包含':'不包含'} {a.name}</p>)}{scope.omissions.map(v=><p key={v}>{v}</p>)}
    <button onClick={()=>void run('archiveExport',{options,scopeToken:scope.token},r=>setMessage('项目包已生成：'+r.directory))}>确认范围并选择导出位置</button>
   </div>}
  </fieldset>
  {busy&&<button onClick={()=>void taskService.planning('archiveCancel',{operationId:operation.current}).then(()=>setMessage('已请求取消。')).catch(e=>setError(e.message))}>取消当前文件操作</button>}
  {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
 </section>
}
