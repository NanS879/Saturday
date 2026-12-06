import {useEffect,useRef,useState} from 'react'
import {taskService} from './taskService'
export default function VisionCapture(props:{application:string;windowId:string;layout:string;regions?:unknown}){
 const [preview,setPreview]=useState<any>(null),[confirmed,confirm]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('')
 const epoch=useRef(0)
 const cancel=()=>{epoch.current++;setBusy(false);confirm(false);setPreview(null);void taskService.planning('visionCancel',{id:crypto.randomUUID()}).catch(()=>{})}
 useEffect(()=>{cancel();return()=>{epoch.current++;void taskService.planning('visionCancel',{id:crypto.randomUUID()}).catch(()=>{})}},[props.application,props.windowId,props.layout,JSON.stringify(props.regions)])
 const run=async(send:boolean)=>{const n=++epoch.current;setBusy(true);setMessage('');try{const reply:any=await taskService.planning(send?'visionSend':'visionPreview',send?{id:preview.id,confirmed,model:localStorage.getItem('saturday-ai-model')||'deepseek-flash'}:{...props,id:crypto.randomUUID()});if(epoch.current!==n)return;if(send)setMessage('识别完成，请打开“核对候选”；无任务时不会创建候选。');else{setPreview(reply.preview);confirm(false)}}catch(e){if(epoch.current===n)setMessage((e as Error).message)}finally{if(epoch.current===n)setBusy(false)}}
 return <fieldset data-panel-protected="true"><legend>AI识别当前截图（单张）</legend><p>此入口会把下方预览交给 DeepSeek 分析并产生费用。本地OCR仍是独立离线入口。请核对完整通知和来源，不需要标题OCR完全相同。</p><button disabled={busy||!props.windowId} onClick={()=>void run(false)}>截取并预览实际上传区域</button><button onClick={cancel}>取消并清除截图</button>{preview&&<><p>{preview.source}</p><img alt="即将发送给DeepSeek的固定截图" src={preview.image} style={{width:'100%',maxHeight:260,objectFit:'contain'}}/><label><input type="checkbox" checked={confirmed} onChange={e=>confirm(e.target.checked)}/>我已核对本次来源与范围，允许发送给DeepSeek</label><button disabled={busy||!confirmed} onClick={()=>void run(true)}>发送截图识别／重试</button></>}{busy&&<p>处理中，可取消。</p>}{message&&<p role="status">{message}</p>}</fieldset>
}
