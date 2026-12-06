import DeadlineField from './DeadlineField'
import {useRef,useState} from 'react'
import {taskService,useTasks,type Candidate} from './taskService'
import {ProjectSelect} from './ProjectsPanel'
import './projects.css'
function Editor({item,onNewProject}:{item:Candidate;onNewProject:()=>void}){
 const [draft,setDraft]=useState(item.draft),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const latest=useRef(draft),sequence=useRef(0),saving=useRef(false),[dateEditing,setDateEditing]=useState(false)
 const change=(patch:Partial<Candidate['draft']>)=>{const next={...latest.current,...patch};latest.current=next;setDraft(next);setError('');const token=++sequence.current;void taskService.candidateUpdate(item.id,next).catch(e=>{if(token===sequence.current)setError(e.message)})}
 const act=async(ignore=false)=>{if(saving.current)return;if(!ignore&&dateEditing){setError('请完成截止时间选择，或取消这次选择。');return}if(!ignore&&!latest.current.projectId){setError('请选择所属项目');return}saving.current=true;setBusy(true);setError('');try{if(ignore)await taskService.candidateIgnore(item.id);else{await taskService.candidateUpdate(item.id,latest.current);await taskService.candidateConfirm(item.id)}}catch(e){setError(e instanceof Error?e.message:'未保存，草稿保留。')}finally{saving.current=false;setBusy(false)}}
 const localDate=draft.dueAt?new Date(draft.dueAt-new Date(draft.dueAt).getTimezoneOffset()*60000).toISOString().slice(0,16):''
 return <section className="projects-panel course-review-front-card" data-panel-protected="true" aria-label="统一候选核对">
 <fieldset disabled={busy} style={{border:0,padding:0,margin:0}}><h1>核对候选任务</h1><p>只有选择项目并确认后才写入正式任务。</p>
 <label>任务名称<input aria-label="候选名称" value={draft.title} onChange={e=>change({title:e.target.value})}/></label>
 <ProjectSelect value={draft.projectId} onChange={projectId=>change({projectId})}/><button onClick={onNewProject}>新建项目（转到项目入口）</button>
 <section className="candidate-deadline"><label>截止时间</label><DeadlineField onEditingChange={setDateEditing} value={draft.dueAt} onChange={dueAt=>change({dueAt})}/></section><p>{draft.dueAt?'请人工核对日期依据':'截止未知，未补造日期；也可保持未设置。'}</p>
 <label>预计用时（分钟）<input type="number" min="1" max="1440" aria-label="候选估时" value={draft.duration??''} onChange={e=>change({duration:e.target.value?Number(e.target.value):null})}/></label><p>AI/规则估时仅为建议，不是实际用时。提交状态、识别文字和时间请人工核对。</p>
 <details><summary>来源、原始依据与修改记录</summary><p>{item.source}</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{item.original}</pre><p>已记录 {item.audit.length} 次接收/编辑操作；确认结果保存在同一数据文件。</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(item.audit,null,2)}</pre></details>
 {!draft.projectId&&<p role="alert">请选择所属项目</p>}{!draft.title.trim()&&<p role="alert">请填写任务名称</p>}{error&&<p role="alert">{error}</p>}<div className="course-review-actions" style={{position:'static',display:'flex',gap:12}}><button disabled={busy} onClick={()=>void act(true)}>忽略</button><button disabled={busy||!draft.title.trim()||!draft.projectId} onClick={()=>void act()}>确认加入</button></div>
 </fieldset></section>
}
export default function CandidatePanel({onClose,onNewProject}:{onClose:()=>void;onNewProject:()=>void}){
 const {candidates}=useTasks(),pending=candidates.filter(c=>c.status==='pending')
 return <div className="course-review-deck candidate-deck" data-panel-protected="true"><button aria-label="暂时关闭核对卡片" onClick={onClose}>暂时关闭（保留草稿）</button><p>待核对 {pending.length} 项</p>{pending[0]?<Editor key={pending[0].id} item={pending[0]} onNewProject={onNewProject}/>:<p>没有待核对候选。</p>}</div>
}
