import {useEffect,useState} from 'react'
import Dropdown from './Dropdown'
export default function AISettings(){
 const isWindows=(window as any).saturdayPlatform==='windows'
 const [key,setKey]=useState(''),[visible,setVisible]=useState(false),[saved,setSaved]=useState(false),[busy,setBusy]=useState(false),[connected,setConnected]=useState(false)
 const [status,setStatus]=useState('尚未配置'),[models,setModels]=useState<string[]>([])
 const [model,setModel]=useState(()=>localStorage.getItem('saturday-ai-model')||'deepseek-flash')
 const [removeConfirm,setRemoveConfirm]=useState(false)
 const post=(action:string,payload={})=>{const bridge=(window as any).webkit?.messageHandlers?.saturday;if(!bridge){setStatus('请在桌面应用内配置');return}setBusy(true);bridge.postMessage({action,...payload})}
 useEffect(()=>{const handle=(e:Event)=>{const result=(e as CustomEvent).detail;setBusy(false);setConnected(result.connected===true);if(typeof result.saved==='boolean')setSaved(result.saved);setStatus(result.message||'');if(result.saved)setKey('');if(Array.isArray(result.models)){setModels(result.models);if(result.models.length&&!result.models.includes(model)){setModel(result.models[0]);localStorage.setItem('saturday-ai-model',result.models[0])}}};window.addEventListener('saturday-ai-status',handle);post('aiStatus');return()=>window.removeEventListener('saturday-ai-status',handle)},[])
 useEffect(()=>{if(!busy)return;const timer=setTimeout(()=>{setBusy(false);setStatus('操作超时，请重试')},25000);return()=>clearTimeout(timer)},[busy])
 return <div className="ai-settings">
 <section className="ai-provider"><div className="ai-provider-mark" aria-hidden="true">D</div><div><h3>DeepSeek</h3><p>官方 API · 按实际用量计费</p></div><span className="ai-state">{connected?'已连接':saved?'已配置':'未配置'}</span></section>
 <section className="ai-settings-section"><h3>连接配置</h3><label htmlFor="deepseek-key">API 密钥</label><div className="ai-key-field"><input id="deepseek-key" type={visible?'text':'password'} autoComplete="off" spellCheck={false} value={key} onChange={e=>setKey(e.target.value)} placeholder={saved?'已保存 · 可输入新密钥替换':'粘贴你的 API Key'}/><button type="button" onClick={()=>setVisible(!visible)} aria-label={visible?'隐藏密钥':'显示密钥'} aria-pressed={visible}>{visible?'隐藏':'显示'}</button></div><p>{isWindows?'密钥由 Windows 系统加密保存，重启后无需重填。':'密钥由 macOS 钥匙串安全保留，重启后无需重填。首次使用或应用更新后，系统可能需要你确认授权。'}</p>
 <div className="ai-connection-actions"><button type="button" className="ai-primary" disabled={!key.trim()||busy} onClick={()=>post('aiSave',{key})}>保存密钥</button><button type="button" disabled={!saved||busy||!!key.trim()} onClick={()=>post('aiTest')}>{busy?'处理中…':'测试连接'}</button></div><p className="ai-inline-status" role="status">{status}</p>
 {models.length>0&&<div className="ai-model-row"><label>使用模型</label><Dropdown label="选择 AI 模型" value={model} options={models} onChange={value=>{setModel(value);localStorage.setItem('saturday-ai-model',value)}}/></div>}
 </section>
 <details className="ai-data-details"><summary>数据与隐私</summary><p>连接测试仅请求模型列表。对话发送后会上传本条消息、最近几轮对话、称呼/节奏偏好，以及已有足够样本时的同类任务完成用时统计；请求规划时另附最多30件未完成待办。扫描内容仅在发送后上传，首次发送需确认。密钥安全保存；对话、偏好和完成用时保存在本机，退出不会主动清除。</p></details>
 {saved&&(removeConfirm?<div className="ai-connection-actions"><button type="button" disabled={busy} onClick={()=>{setModels([]);setRemoveConfirm(false);post('aiRemove')}}>确认清空密钥</button><button type="button" onClick={()=>setRemoveConfirm(false)}>取消</button></div>:<button type="button" className="ai-remove" disabled={busy} onClick={()=>setRemoveConfirm(true)}>清空密钥</button>)}
 </div>
}
