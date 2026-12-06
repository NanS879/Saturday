import {taskService,useTasks} from './taskService'
import {stage} from './candidateService'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {readPoint,savePoint,petKey} from './desktopLayout'
import { type Task } from './taskLogic'
import PetAvatar, { moodNames, type PetMood } from './PetAvatar'
import './workflow.css'
import './companion-chat.css'
import {usePreferences,savePreference} from './preferences'
import {installOutsideClicks} from './panelLifecycle'

type Session={id:string;title:string;start:number;elapsed:number;running:boolean}
type ReviewTask={id:string;title:string;dueAt:number|null;startAt:number|null;duration:number;rhythm:'gentle'|'normal'|'intense'}
function toTodo(item:ReviewTask):Task{
 return {id:item.id,title:item.title.trim(),category:'工作',priority:'normal',isCompleted:false,time:item.dueAt?new Date(item.dueAt).toLocaleString('zh-CN'):'时间待安排',dueAt:item.dueAt??undefined,duration:item.duration,plannedAt:item.startAt??undefined,plannedTime:item.startAt?new Date(item.startAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):undefined,rhythm:item.rhythm==='gentle'?'green':item.rhythm==='intense'?'red':'yellow'}
}
function parseAIAt(value:unknown):number|null{
 let at:number
 if(typeof value==='number')at=value
 else if(typeof value==='string')at=/^\d+$/.test(value)?Number(value):Date.parse(value)
 else return null
 if(at>1e9&&at<1e11)at*=1000
 return Number.isFinite(at)&&at>Date.now()-86400000&&at<Date.now()+366*86400000?at:null
}
const arrangementPrompt='帮我安排一下接下来先做什么，结合截止时间、预计用时和我现在的状态。'
export default function CompactCompanion({tasks,add,complete,openTodos,openCalendar,focusMode}:{tasks:Task[];add:(t:Task[])=>Promise<void>;complete:(id:string)=>Promise<void>;openTodos:()=>void;openCalendar:(at:number)=>void;focusMode:boolean}) {
 const preferences=usePreferences()
 const candidateState=useTasks()
 const [offset,setOffset]=useState(()=>readPoint(petKey)||{x:0,y:0})
 useLayoutEffect(()=>{const place=(event:Event)=>{moving.current=null;setPetMoving(false);setOffset((event as CustomEvent).detail)};window.addEventListener('saturday-place-pet',place);return()=>window.removeEventListener('saturday-place-pet',place)},[])
 const [mood,setMood]=useState<PetMood>('calm'),[petMoving,setPetMoving]=useState(false)
 const [input,setInput]=useState(''),[notice,setNotice]=useState('')
 const [pendingTasks,setPendingTasks]=useState<Task[]|null>(null),[taskSaving,setTaskSaving]=useState(false)
 const taskSavingRef=useRef(false)
 const pendingTaskReply=useRef('')
 const [suggestion,setSuggestion]=useState<string|null>(null)
 const [voiceState,setVoiceState]=useState('idle')
 const voiceDraft=useRef(''),voiceId=useRef<string|null>(null)
 const voiceActive=['authorizing','recording','finishing'].includes(voiceState)
 const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false),[consentText,setConsentText]=useState('')
 const consent=useRef(localStorage.getItem('saturday-ai-consent-v1')==='yes'),requestId=useRef<string|null>(null),lastText=useRef('')
 const history=useRef<Array<{role:string;content:string}>>((()=>{try{const value=JSON.parse(localStorage.getItem('saturday-chat-history')||'[]');return Array.isArray(value)?value:[]}catch{return []}})())
 const current=useRef({tasks,add,openTodos,openCalendar});current.current={tasks,add,openTodos,openCalendar}
 const showAdded=(items:Task[])=>{const future=items.filter(item=>{const at=item.dueAt??item.plannedAt;if(!at)return false;const end=new Date();end.setHours(23,59,59,999);return at>end.getTime()}).sort((a,b)=>(a.dueAt??a.plannedAt??0)-(b.dueAt??b.plannedAt??0));if(future.length)current.current.openCalendar(future[0].dueAt??future[0].plannedAt!);else current.current.openTodos();return future.length>0}
 const [chatDuringTimer,setChatDuringTimer]=useState(false)
 const activeExecution=candidateState.execution.records.find(r=>['running','paused'].includes(r.status));const session=activeExecution?{id:activeExecution.taskId,title:activeExecution.title,start:0,elapsed:activeExecution.ms,running:activeExecution.status==='running'}:null
 const [clock,setClock]=useState(Date.now())
 const [collapsed,setCollapsed]=useState(false)
 const [timerCollapsed,setTimerCollapsed]=useState(false)
 const [petHidden,setPetHidden]=useState(false)
 const [replyVisible,setReplyVisible]=useState(true)
 const [review,setReview]=useState<ReviewTask[]>(()=>{try{const value=JSON.parse(localStorage.getItem('saturday-review-queue-v1')||'[]');return Array.isArray(value)?value:[]}catch{return []}})
 const reviewRef=useRef(review);reviewRef.current=review
 const [historyOpen,setHistoryOpen]=useState(false)
 const [conversation,setConversation]=useState(()=>history.current.slice())
 const [drinkInterval,setDrinkInterval]=useState(()=>Number(localStorage.getItem('saturday-drink-minutes')||0))
 useEffect(()=>{localStorage.setItem('saturday-review-queue-v1',JSON.stringify(review))},[review])
 useEffect(()=>{if(review.length)void stage(review,'旧AI候选').then(()=>setReview([])).catch(error=>setNotice(error.message))},[])
 useEffect(()=>{if(!drinkInterval)return;const id=setInterval(()=>{setNotice('休息一下，喝点水吧。');setReplyVisible(true)},drinkInterval*60000);return()=>clearInterval(id)},[drinkInterval])
 useEffect(()=>{setPetHidden(preferences['显示桌宠']===false)},[preferences['显示桌宠']])

 useEffect(()=>{setReplyVisible(true)},[notice,session?.id,busy,consentText,failed,voiceActive])
 useEffect(()=>{
  return installOutsideClicks(event=>{
   if(input.trim()||busy||voiceActive||consentText||review.length)return
   if(event.type==='saturday-outside-click'||!(event.target instanceof Element&&event.target.closest('.companion-composer,.chat-history-panel')))setCollapsed(true)
  })
 },[input,busy,voiceActive,consentText,review.length])
 const composer=useRef<HTMLTextAreaElement>(null),lastInteraction=useRef(Date.now()),dragMoved=useRef(false)
 const moving=useRef<{x:number;y:number;ox:number;oy:number;left:number;right:number;top:number;bottom:number}|null>(null)
 const seconds=session?Math.max(0,Math.floor((session.elapsed)/1000)):0
 const petMood:PetMood=session?.running?'focus':mood
 const duration=session?tasks.find(t=>t.id===session.id)?.duration:undefined
 const remaining=duration?Math.max(0,duration*60-seconds):null
 const finishTime=remaining!==null?new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Shanghai'}).format(new Date(clock+remaining*1000)):null
 useEffect(()=>{const el=composer.current;if(el){el.style.height='25px';const height=Math.min(76,Math.max(25,el.scrollHeight));el.style.height=`${height}px`;el.parentElement?.style.setProperty('--composer-height',`${height+52}px`)}},[input])
 const finishMove=()=>{if(moving.current&&dragMoved.current)savePoint(petKey,offset);moving.current=null;setPetMoving(false)}

 useEffect(()=>{const timer=setInterval(()=>{setClock(Date.now());if(Date.now()-lastInteraction.current>120000)setMood('sleepy')},1000);return()=>clearInterval(timer)},[])
 const start=(task:Task)=>{void taskService.planning('executionStart',{taskId:task.id,id:crypto.randomUUID()}).then(()=>window.dispatchEvent(new CustomEvent('saturday-open-execution',{detail:{taskId:task.id}}))).catch(e=>setNotice(e.message))}
 const focusInput=()=>{savePreference('显示桌宠',true);setPetHidden(false);setCollapsed(false);requestAnimationFrame(()=>composer.current?.focus())}
 const prefill=()=>{lastInteraction.current=Date.now();window.dispatchEvent(new CustomEvent('saturday-open-planner',{detail:{text:input}}))}
 const voice=()=>{
  const bridge=(window as any).webkit?.messageHandlers?.saturday
  if(!bridge){setNotice('请在桌面应用中使用语音输入。');setReplyVisible(true);return}
  if(voiceActive){bridge.postMessage({action:'stopDictation',owner:'companion',id:voiceId.current});return}
  if(busy)return
  voiceDraft.current=input;focusInput();setVoiceState('authorizing');setChatDuringTimer(true);setReplyVisible(true);setNotice('正在准备语音输入…')
  voiceId.current=crypto.randomUUID();bridge.postMessage({action:'startDictation',owner:'companion',id:voiceId.current})
 }
 const cancelVoice=()=>{(window as any).webkit?.messageHandlers?.saturday?.postMessage({action:'cancelDictation',owner:'companion',id:voiceId.current});setNotice('正在取消语音输入，文字将保留。')}
 useEffect(()=>{
  const receive=(event:Event)=>{const result=(event as CustomEvent).detail;if(result.owner!=='companion'||result.id!==voiceId.current)return;setVoiceState(result.state);setReplyVisible(true)
   if(typeof result.text==='string')setInput(voiceDraft.current+(voiceDraft.current&&result.text?' ':'')+result.text)
   if(result.state==='recording')setNotice('正在聆听，点击麦克风停止。')
   else if(result.state==='finishing')setNotice('正在整理语音…')
   else if(result.message)setNotice(result.message)
  }
  window.addEventListener('saturday-voice',receive)
  return()=>{window.removeEventListener('saturday-voice',receive);(window as any).webkit?.messageHandlers?.saturday?.postMessage({action:'cancelDictation',owner:'companion',id:voiceId.current})}
 },[])

 useEffect(()=>{
  const onStart=(e:Event)=>start((e as CustomEvent<Task>).detail)
  const onScan=()=>{const bridge=(window as any).webkit?.messageHandlers?.saturday
   if(bridge){bridge.postMessage({action:'scanChat'});setNotice('识别后的文字会放进输入框，检查后发送即可。')}
   else{composer.current?.focus();setNotice('把聊天文字粘贴到下面，发送后整理成待办。截图识别需在桌面应用中使用。')}
  }
  const onOCR=(e:Event)=>{setInput((e as CustomEvent<string>).detail);setNotice('文字已放入输入框，检查后发送，我帮你整理。');focusInput()}
  window.addEventListener('saturday-start',onStart);window.addEventListener('saturday-extract',onScan);window.addEventListener('saturday-ocr',onOCR)
  return()=>{window.removeEventListener('saturday-start',onStart);window.removeEventListener('saturday-extract',onScan);window.removeEventListener('saturday-ocr',onOCR)}
 },[session])
 const finish=async()=>{if(activeExecution)try{await taskService.planning('executionComplete',{id:activeExecution.id})}catch(e){setNotice(e instanceof Error?e.message:'保存失败')} }
 const persistTasks=async(items:Task[],reply?:string)=>{try{await stage(items,'AI');setPendingTasks(null);setNotice((reply||'')+' 候选已准备，请选择项目后核对确认。');window.dispatchEvent(new Event('saturday-open-review'))}catch(error){setPendingTasks(items);setInput(value=>value||lastText.current);setNotice(error instanceof Error?error.message:'候选保存失败，输入已保留。')}}
 const cancel=()=>{const bridge=(window as any).webkit?.messageHandlers?.saturday;if(requestId.current)bridge?.postMessage({action:'aiCancel',id:requestId.current});requestId.current=null;setBusy(false);setNotice('已停止回复。');setInput(value=>value||lastText.current)}
 const requestReply=(text:string)=>{
  if(pendingTasks||taskSavingRef.current){setNotice('还有任务尚未保存，请先重试保存；当前输入已保留。');return}
  if(requestId.current)return
  const bridge=(window as any).webkit?.messageHandlers?.saturday
  if(!bridge){setNotice('请在桌面应用内使用真实对话。');return}
  const savedModel=localStorage.getItem('saturday-ai-model')
  const model=savedModel||'deepseek-flash'
  const id=crypto.randomUUID();requestId.current=id;lastText.current=text;setInput('');setBusy(true);setFailed(false);setSuggestion(null);setMood('thinking');setChatDuringTimer(true);setNotice('正在回复…');setReplyVisible(true)
  const planning=/安排|规划|先做|优先级|待办|整理任务/.test(text)
  const context=planning?tasks.filter(t=>!t.isCompleted).slice(0,30).map(({id,title,dueAt,duration})=>({id,title,dueAt,duration})):[]
  bridge.postMessage({action:'aiChat',id,text,model,focus:focusMode,history:history.current.slice(-12),tasks:context,pendingReview:candidateState.candidates.filter(c=>c.status==='pending').map(c=>({id:c.id,...c.draft})),preferences:{称呼:preferences['用户称呼']||'',做事风格:preferences['做事风格']||'弹性一点',补充习惯:'',完成用时习惯:''}})
 }
 const send=()=>{const text=input.trim();if(!text||requestId.current||voiceActive)return;lastInteraction.current=Date.now();if(!consent.current){setConsentText(text);setNotice('发送后，本条文字、最近几轮对话及称呼/节奏偏好会交给 DeepSeek；请求规划时另附未完成待办。扫描文字也仅在你发送后上传。');setChatDuringTimer(true);setReplyVisible(true);return}requestReply(text)}
 useEffect(()=>{
  const receive=(event:Event)=>{
   const detail=(event as CustomEvent).detail;if(detail.id!==requestId.current)return;const replyId=detail.id
   requestId.current=null;setBusy(false);setMood('calm');setReplyVisible(true)
   if(detail.error){setNotice(detail.error);setFailed(true);setInput(value=>value||lastText.current);return}
   const result=detail.result
   if(!result||typeof result.reply!=='string'){setNotice('回复不完整，请重试。');setInput(value=>value||lastText.current);setFailed(true);return}
   setFailed(false);setNotice(result.reply)
   if(/(?:关闭|取消|停止).{0,8}(?:喝水|饮水)提醒/.test(lastText.current)){localStorage.setItem('saturday-drink-minutes','0');setDrinkInterval(0)}
   else {const match=lastText.current.match(/每(?:隔)?\s*(\d{1,3})\s*分钟.{0,12}提醒.{0,6}(?:喝水|饮水)/);if(match){const minutes=Math.max(2,Math.min(180,Number(match[1])));localStorage.setItem('saturday-drink-minutes',String(minutes));setDrinkInterval(minutes)}}
   history.current=[...history.current,{role:'user',content:lastText.current},{role:'assistant',content:result.reply}]
   setConversation(history.current.slice())
   try{localStorage.setItem('saturday-chat-history',JSON.stringify(history.current))}catch{setNotice(result.reply+'\n本机存储空间不足，这轮对话未能保存。')}
   if(result.intent==='plan'&&typeof result.suggestedTaskId==='string'&&current.current.tasks.some(t=>t.id===result.suggestedTaskId&&!t.isCompleted))setSuggestion(result.suggestedTaskId)
   const hypothetical=lastText.current.includes('假设')||lastText.current.includes('比如')||lastText.current.includes('例如')||/[?？]/.test(lastText.current)
   const structured=Array.isArray(result.tasks)?result.tasks:[]
   const candidates=result.intent==='add_tasks'||result.intent==='revise_tasks'?structured:[]
   if((result.intent==='add_tasks'||result.intent==='revise_tasks')&&!hypothetical&&candidates.length){
    const items:ReviewTask[]=candidates.slice(0,20).flatMap((item:any,index:number)=>{
     if(typeof item.title!=='string'||!item.title.trim()||item.title.length>160)return[]
     return [{id:replyId+':'+index,title:item.title.trim(),dueAt:parseAIAt(item.dueAt),startAt:null,duration:typeof item.duration==='number'&&item.duration>0&&item.duration<=1440?Math.round(item.duration):30,rhythm:['gentle','normal','intense'].includes(item.rhythm)?item.rhythm:'normal'}]
    })
    if(items.length)void persistTasks(items.map(item=>({...toTodo(item),source:(result.intent==='revise_tasks'?'这是修改建议，原草稿保留，需人工决定是否忽略原候选。\n':'')+lastText.current})),result.reply)
   }
  }
  window.addEventListener('saturday-ai-reply',receive)
  return()=>{window.removeEventListener('saturday-ai-reply',receive);if(requestId.current)(window as any).webkit?.messageHandlers?.saturday?.postMessage({action:'aiCancel',id:requestId.current})}
 },[])
 useEffect(()=>{if(!busy)return;const timer=setTimeout(()=>{cancel();setNotice('回复超时，请重试。');setFailed(true)},120000);return()=>clearTimeout(timer)},[busy])
 const chatActions=<>{pendingTasks&&<button type="button" className="chat-inline-action" disabled={taskSaving} onClick={()=>void persistTasks(pendingTasks)}>重试准备候选</button>}{voiceActive&&<button type="button" className="chat-inline-action" onClick={cancelVoice}>取消录音</button>}{consentText&&<div className="chat-request-actions"><button type="button" onClick={()=>{consent.current=true;localStorage.setItem('saturday-ai-consent-v1','yes');const text=consentText;setConsentText('');requestReply(text)}}>同意并发送</button><button type="button" onClick={()=>{setConsentText('');setNotice('已取消，内容未发送。')}}>取消</button></div>}{busy&&<button type="button" className="chat-inline-action" onClick={cancel}>停止回复</button>}{failed&&!busy&&<button type="button" className="chat-inline-action" onClick={()=>requestReply(lastText.current)}>重试</button>}</>

 return <aside className="companion-root companion-chat-root" aria-label="桌宠与对话" data-offset={JSON.stringify(offset)} style={{transform:`translate(${offset.x}px,${offset.y}px)`,'--pet-size':preferences['桌宠大小']==='小'?'128px':preferences['桌宠大小']==='大'?'172px':'148px'} as React.CSSProperties} onPointerDown={e=>{
  if(e.button!==0)return
  const origin=e.target as HTMLElement
  const target=origin.closest<HTMLElement>('.companion-pet,.companion-composer')
  if(!target)return
  if(target.classList.contains('companion-composer')&&origin.closest('button,textarea,input,select'))return
  lastInteraction.current=Date.now();dragMoved.current=false;target.setPointerCapture(e.pointerId);const pet=target.getBoundingClientRect()
  const root=e.currentTarget.getBoundingClientRect()
  moving.current={x:e.clientX,y:e.clientY,ox:offset.x,oy:offset.y,left:8-root.left,right:innerWidth-8-root.right,top:12-root.top,bottom:innerHeight-12-root.bottom}
 }} onPointerMove={e=>{const m=moving.current;if(!m)return;const dx=e.clientX-m.x,dy=e.clientY-m.y;if(Math.hypot(dx,dy)<=4&&!dragMoved.current)return;if(!dragMoved.current){dragMoved.current=true;setPetMoving(true)}setOffset({x:m.ox+Math.max(m.left,Math.min(m.right,dx)),y:m.oy+Math.max(m.top,Math.min(m.bottom,dy))})}} onPointerUp={finishMove} onPointerCancel={finishMove} onLostPointerCapture={finishMove}>
  {historyOpen&&<section className="chat-history-panel" aria-label="聊天记录"><header><strong>聊天记录</strong><button type="button" onClick={()=>setHistoryOpen(false)} aria-label="关闭聊天记录">×</button></header><div className="chat-history-list">{conversation.length===0?<p>还没有聊天记录</p>:conversation.map((message,index)=><p key={index} className={message.role==='user'?'is-user':'is-assistant'}>{message.content}</p>)}</div></section>}
  <div hidden={petHidden||!replyVisible||(!session&&!notice)} className={`companion-speech chat-reply ${session?'is-timing':''} ${session&&timerCollapsed?'timer-is-collapsed':''}`} role="status" aria-live="polite">{!session&&<><button type="button" className="reply-dismiss" aria-label="关闭聊天气泡" onClick={()=>setReplyVisible(false)}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button><p>{notice}</p>{chatActions}</>}
   {session&&<button type="button" className="timer-collapse" onClick={()=>setTimerCollapsed(!timerCollapsed)} aria-expanded={!timerCollapsed} aria-label={timerCollapsed?'展开计时卡':'收起计时卡'}><svg viewBox="0 0 20 20" aria-hidden="true"><path d={timerCollapsed?'M5 12l5-5 5 5':'M5 8l5 5 5-5'}/></svg></button>}
   {suggestion&&!session&&<button className="chat-inline-action" onClick={()=>{const task=tasks.find(t=>t.id===suggestion);if(task)start(task)}}>就做这件，开始计时 ↗</button>}
   {session&&<><div className="focus-clock" aria-label="已专注时间">{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</div><div className="focus-title">{session.title}</div><div className="focus-estimate"><span>预计用时 {duration?`${duration} 分钟`:'待补充'}</span><span>{!session.running?'已暂停':remaining===0?'已超过预计用时':`预计完成 ${finishTime??'待补充'}`}</span></div><div className="workflow-options"><button onClick={()=>{if(activeExecution)void taskService.planning(session.running?'executionPause':'executionResume',{id:activeExecution.id}).catch(e=>setNotice(e.message))}}>{session.running?'暂停':'继续'}</button><button className="focus-done" onClick={finish}>完成</button></div></>}
  </div>
  {session&&chatDuringTimer&&replyVisible&&!petHidden&&<div className="companion-speech chat-reply" role="status"><button type="button" className="reply-dismiss" aria-label="关闭对话回复" onClick={()=>setChatDuringTimer(false)}>×</button><p>{notice}</p>{chatActions}</div>}
  {!petHidden&&<button className="companion-pet" onClick={()=>{if(dragMoved.current)return;lastInteraction.current=Date.now();const sequence:PetMood[]=['calm','happy','thinking','sleepy'];setMood(sequence[(sequence.indexOf(mood)+1)%sequence.length])}} onDoubleClick={()=>{if(!dragMoved.current)focusInput()}} onContextMenu={e=>{e.preventDefault();prefill()}} aria-label={`桌宠：${moodNames[petMood]}，拖动移动，点击换表情，双击输入，右键打开项目规划`} title="拖动移动 · 点击换表情 · 双击输入 · 右键安排"><PetAvatar mood={petMood} moving={petMoving} position={offset}/></button>}
  <form className={`companion-composer ${collapsed?'is-collapsed':''}`} aria-label="和星期六对话" onSubmit={e=>{e.preventDefault();send()}}>

   <textarea ref={composer} aria-label="消息" placeholder="说点什么，或记下一件事…" value={input} rows={1} maxLength={12000} readOnly={voiceActive} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send()}}}/>
   <div className="composer-toolbar"><button type="button" className="arrange-prompt" onClick={prefill} aria-label="帮我安排"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2l1.8 5.8L18 10l-6.2 2.2L10 18l-1.8-5.8L2 10l6.2-2.2z"/></svg><span>帮我安排</span></button><button type="button" onClick={()=>window.dispatchEvent(new CustomEvent('saturday-open-execution'))}>执行／习惯</button><button type="button" className="history-launch" onClick={()=>setHistoryOpen(value=>!value)} aria-label="聊天记录" aria-expanded={historyOpen} title="聊天记录"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 7a7 7 0 117 10 7 7 0 01-6.6-4.7M3 3v4h4M10 6v4l3 2"/></svg></button><button type="button" className={`composer-mic-outside ${voiceActive?'is-recording':''}`} onClick={voice} disabled={busy||voiceState==='finishing'} aria-pressed={voiceActive} aria-label={voiceActive?'停止语音输入':'语音输入'} title={voiceActive?'停止语音输入':'语音输入'}><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="2" width="6" height="10" rx="3"/><path d="M4.5 9a5.5 5.5 0 0011 0M10 14.5V18M7 18h6"/></svg></button><button type="button" className="composer-edit" onClick={focusInput} aria-label="编辑消息" title="编辑消息"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11.5 4H5a1 1 0 00-1 1v10a1 1 0 001 1h10a1 1 0 001-1V9M10 11l1.2-3.6L16 2.6 18 4.6l-4.8 4.8L10 11z"/></svg></button><button className="composer-send" type="submit" disabled={!input.trim()||busy||!!consentText||voiceActive} aria-label="发送"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 15V5M5.5 9.5L10 5l4.5 4.5"/></svg></button></div>
   <button type="button" className="composer-hide" onClick={()=>{savePreference('显示桌宠',petHidden);setPetHidden(!petHidden);setCollapsed(true)}} aria-label={petHidden?'显示桌宠':'隐藏桌宠'} title={petHidden?'显示桌宠':'隐藏桌宠'}><svg viewBox="0 0 16 16" aria-hidden="true"><path d={petHidden?'M4 10l4-4 4 4':'M4 4l8 8M12 4l-8 8'}/></svg></button>
  </form>
 </aside>
}
