import {useEffect,useRef,useState} from 'react'
import {taskService,useTasks} from './taskService'

export type Feedback = {clear:string[];expressionGaps:string[];factGaps:string[];suggestions:string[];reference:string}
type Submission = {id:string;text:string;at:number;feedback:{id:string;content:Feedback;at:number}[]}
type Question = {id:string;text:string;draft:string;skipped:boolean;submissions:Submission[]}
export type Rehearsal = {
 id:string;projectId:string;goal:string;status:'active'|'ended';rev:number;createdAt:number;basisChanged:boolean
 evidence:{warnings:string[];data:unknown;refs:Record<string,string[]>}
 questions:Question[]
}
const groups=['tasks','contributions','experiences'] as const
const labels={tasks:'正式任务',contributions:'已确认贡献',experiences:'已确认经历'}
const freshRefs=()=>({tasks:[] as string[],contributions:[] as string[],experiences:[] as string[]})
const voicePost=(action:string,owner:string,id:string)=>(window as any).webkit?.messageHandlers?.saturday?.postMessage({action,owner,id})

export default function RehearsalPanel({projectId,visible,onBack,target}:{projectId:string;visible:boolean;onBack:()=>void;target?:string}){
 const state=useTasks(),project=state.projects.find(p=>p.id===projectId)
 const sessions=(state.rehearsals??[]).filter(s=>s.projectId===projectId)
 const [sessionId,selectSession]=useState(''),[questionId,selectQuestion]=useState('')
 const [goal,setGoal]=useState('课程汇报'),[refs,setRefs]=useState(freshRefs),[setupAck,setSetupAck]=useState(false),[historicalAck,setHistoricalAck]=useState(false)
 const [question,setQuestion]=useState(''),[edits,setEdits]=useState<Record<string,string>>({})
 const [busy,setBusy]=useState(''),[message,setMessage]=useState(''),[voiceNote,setVoiceNote]=useState(''),[listening,setListening]=useState(false)
 const running=useRef(''),retry=useRef<{key:string;id:string}|null>(null),aiToken=useRef<string|null>(null)
 const recording=useRef<{owner:string;id:string;questionKey:string;original:string}|null>(null)
 useEffect(()=>{if(target){selectSession(target);selectQuestion('');setHistoricalAck(false)}},[target])
 const session=sessions.find(s=>s.id===sessionId)
 const current=session?.questions.find(q=>q.id===questionId)??session?.questions.at(-1)
 const questionKey=session&&current?JSON.stringify([session.id,current.id]):''
 const answer=edits[questionKey]??current?.draft??''
 const active=session?.status==='active'
 const hasUnsaved=session?.questions.some(q=>{const draft=edits[JSON.stringify([session.id,q.id])];return draft!==undefined&&draft!==q.draft})
 const locked=!!busy||listening
 const choices={tasks:state.tasks.filter(t=>t.projectId===projectId),contributions:(state.portfolio?.contributions??[]).filter((p:any)=>p.projectId===projectId&&p.status==='confirmed'),experiences:(state.portfolio?.experiences??[]).filter((p:any)=>p.projectId===projectId&&p.status==='confirmed')}
 const selectedStale=[...choices.contributions,...choices.experiences].some((v:any)=>v.basisChanged&&(refs.contributions.includes(v.id)||refs.experiences.includes(v.id)))

 useEffect(()=>{
  const receive=(event:Event)=>{
   const detail=(event as CustomEvent).detail,r=recording.current
   if(!r||r.id!==detail.id||r.owner!==detail.owner)return
   if(detail.text)setEdits(old=>({...old,[r.questionKey]:[r.original,detail.text].filter(Boolean).join('\n').slice(0,20000)}))
   if(detail.state!=='recording'&&detail.state!=='finishing'){recording.current=null;setListening(false)}
   if(detail.message)setVoiceNote(detail.message)
  }
  window.addEventListener('saturday-voice',receive)
  return()=>{window.removeEventListener('saturday-voice',receive);const r=recording.current;if(r)voicePost('cancelDictation',r.owner,r.id)}
 },[])
 useEffect(()=>{
  if(visible)return
  const r=recording.current
  if(r)voicePost('stopDictation',r.owner,r.id)
  if(aiToken.current&&sessionId)void taskService.planning('rehearsalAICancel',{id:sessionId,operationId:aiToken.current}).catch(e=>setMessage(e.message))
 },[visible,sessionId])
 const run=async(action:string,args:Record<string,unknown>,after?:(reply:Awaited<ReturnType<typeof taskService.planning>>)=>void)=>{
  if(running.current)return
  running.current=action;setBusy(action);setMessage('')
  try{const reply=await taskService.planning(action,args);after?.(reply)}
  catch(e){setMessage((e as Error).message)}
  finally{running.current='';aiToken.current=null;setBusy('')}
 }
 const stable=(key:string)=>{if(retry.current?.key!==key)retry.current={key,id:crypto.randomUUID()};return retry.current.id}
 const base={id:session?.id,expectedRev:session?.rev,questionId:current?.id}
 const review=(submissionId?:string)=>{
  if(!session||running.current)return
  const operationId=stable(JSON.stringify(['ai',session.id,current?.id,submissionId]))
  aiToken.current=operationId
  void run('rehearsalAI',{...base,questionId:submissionId?current?.id:operationId,submissionId,feedbackId:operationId,operationId,kind:submissionId?'rehearsal_feedback':'rehearsal_question',model:localStorage.getItem('saturday-ai-model')||'deepseek-flash',acknowledgeChanged:historicalAck},()=>{
   retry.current=null
   if(!submissionId)selectQuestion(operationId)
  })
 }
 const startVoice=()=>{
  if(!session||!current||recording.current)return
  if(!(window as any).webkit?.messageHandlers?.saturday){setVoiceNote('桌面语音入口不可用，可继续写文字。');return}
  const r={owner:'rehearsal:'+questionKey,id:crypto.randomUUID(),questionKey,original:answer}
  recording.current=r;setListening(true);setVoiceNote('正在准备转写…');voicePost('startDictation',r.owner,r.id)
 }
 const stopVoice=(action:string)=>{const r=recording.current;if(r)voicePost(action,r.owner,r.id)}
 return <section className="project-workbench" aria-label="展示彩排" data-panel-protected="true">
  <header><h3>展示彩排</h3><button disabled={locked} onClick={onBack}>返回项目详情</button></header>
  <label>彩排记录<select aria-label="彩排记录" disabled={locked} value={sessionId} onChange={e=>{selectSession(e.target.value);selectQuestion('');setHistoricalAck(false);setMessage('')}}>
   <option value="">新建彩排</option>{sessions.map(s=><option key={s.id} value={s.id}>{s.goal} · {s.status==='active'?'进行中':'已结束'} · {new Date(s.createdAt).toLocaleString()}</option>)}
  </select></label>
  {!session?<fieldset disabled={locked}><legend>创建会话</legend>
   <label>展示目标<select value={goal} onChange={e=>setGoal(e.target.value)}>{['课程汇报','项目介绍','答辩练习'].map(g=><option key={g}>{g}</option>)}</select></label>
   <p>项目简介会纳入依据。勾选本轮要使用的资料。PPT 页纲待队友交付。</p>
   {!project?.description&&<p>项目暂无简介，可以先用手动问题练习。</p>}
   {groups.map(key=><div key={key}><strong>{labels[key]}</strong>{choices[key].length===0&&<span> 暂无</span>}{choices[key].map((v:any)=><label className="workbench-choice" key={v.id}><input type="checkbox" checked={refs[key].includes(v.id)} onChange={e=>{setRefs({...refs,[key]:e.target.checked?[...refs[key],v.id]:refs[key].filter(id=>id!==v.id)});setSetupAck(false)}}/>{v.title||v.fields?.background||v.fields?.role||v.id}{v.basisChanged?'（依据已变化）':''}</label>)}</div>)}
   {selectedStale&&<label className="workbench-choice"><input type="checkbox" checked={setupAck} onChange={e=>setSetupAck(e.target.checked)}/>已核对变化提示，保留本次历史依据</label>}
   <button disabled={selectedStale&&!setupAck} onClick={()=>{const id=stable(JSON.stringify(['create',projectId,goal,refs]));void run('rehearsalCreate',{id,projectId,goal,refs,acknowledgeChanged:setupAck},()=>{selectSession(id);retry.current=null})}}>创建彩排</button>
  </fieldset>:<>
   {session.basisChanged&&<label className="workbench-choice"><input type="checkbox" disabled={locked} checked={historicalAck} onChange={e=>setHistoricalAck(e.target.checked)}/>依据已变化。我已核对，允许 AI 使用这次彩排的历史依据</label>}
   {session.evidence.warnings.map((w,i)=><p key={i}>{w}</p>)}
   <details><summary>查看本次依据（创建时的快照）</summary><pre>{JSON.stringify(session.evidence.data,null,2)}</pre></details>
   {active&&<fieldset disabled={locked}><legend>添加下一题</legend><label>手动问题<input aria-label="手动问题" maxLength={4000} value={question} onChange={e=>setQuestion(e.target.value)}/></label>
    <button disabled={!question.trim()} onClick={()=>{const id=stable(JSON.stringify(['question',sessionId,question]));void run('rehearsalQuestion',{...base,questionId:id,text:question},()=>{selectQuestion(id);setQuestion('');retry.current=null})}}>保存问题</button>
    <button disabled={session.basisChanged&&!historicalAck} onClick={()=>review()}>发送所选资料给 AI 出题</button>
   </fieldset>}
   {session.questions.length>0&&<label>当前题目<select disabled={locked} value={current?.id} onChange={e=>{selectQuestion(e.target.value);setVoiceNote('')}}>{session.questions.map((q,i)=><option key={q.id} value={q.id}>第 {i+1} 题{q.skipped?' · 已跳过':''}</option>)}</select></label>}
   {current&&<><h4>{current.text}</h4>
    <label>回答草稿<textarea aria-label="回答草稿" rows={4} maxLength={20000} readOnly={locked||!active} value={answer} onChange={e=>setEdits({...edits,[questionKey]:e.target.value})}/></label>
    {active&&<div className="workbench-actions">
     <button disabled={locked} onClick={startVoice}>开始语音转写</button>
     <button disabled={!listening} onClick={()=>stopVoice('stopDictation')}>停止并保留转写</button>
     <button disabled={!listening} onClick={()=>stopVoice('cancelDictation')}>取消录音</button>
     <button disabled={locked} onClick={()=>void run('rehearsalDraft',{...base,text:answer},()=>setMessage('回答草稿已保存。'))}>保存回答草稿</button>
     <button disabled={locked||!answer.trim()||current.submissions.at(-1)?.text===answer} onClick={()=>void run('rehearsalSubmit',{...base,text:answer,submissionId:stable(JSON.stringify(['answer',questionKey,answer]))},()=>{retry.current=null;setMessage('回答已提交到本机，可单独请求反馈。')})}>核对并提交回答</button>
     <button disabled={locked} onClick={()=>void run('rehearsalSkip',base,()=>{const next=session.questions[session.questions.indexOf(current)+1];if(next)selectQuestion(next.id);setMessage('已标记跳过，仍可回看或添加下一题。')})}>跳过本题</button>
    </div>}
    {voiceNote&&<p role="status">{voiceNote}</p>}
    {current.submissions.map((a,i)=><div className="workbench-card" key={a.id}>
     <h4>已提交回答 {i+1}</h4><p>{a.text}</p>
     {active&&<button disabled={locked||session.basisChanged&&!historicalAck} onClick={()=>review(a.id)}>发送该回答及所选资料，请 AI 反馈</button>}
     {a.feedback.map((f,j)=><details key={f.id} open={j===a.feedback.length-1}><summary>内容反馈 {j+1}</summary>
      {([['clear','清楚之处'],['expressionGaps','表达欠缺'],['factGaps','依据不符或无法核实'],['suggestions','补充建议']] as const).map(([k,l])=><div key={k}><strong>{l}</strong>{f.content[k].length?<ul>{f.content[k].map((v,n)=><li key={n}>{v}</li>)}</ul>:<p>无</p>}</div>)}
      {f.content.reference&&<p>参考表达（建议）：{f.content.reference}</p>}
     </details>)}
    </div>)}
   </>}
   <p>语音只做本机转写，转写后可编辑。AI 出题和反馈仅在主动点击时发起，可能计费。</p>
   {hasUnsaved&&<p>结束前请保存各题的回答草稿。</p>}
   {active&&<button disabled={locked||hasUnsaved} onClick={()=>void run('rehearsalEnd',base)}>结束彩排（保留记录）</button>}
   {busy==='rehearsalAI'&&<button onClick={()=>void taskService.planning('rehearsalAICancel',{id:sessionId,operationId:aiToken.current}).then(()=>setMessage('取消已请求，草稿保留。')).catch(e=>setMessage(e.message))}>取消 AI 请求</button>}
  </>}
  {message&&<p role="status">{message}</p>}
 </section>
}
