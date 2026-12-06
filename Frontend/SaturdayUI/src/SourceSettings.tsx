import {useEffect,useState} from 'react'
export default function SourceSettings(){
 const [config,setConfig]=useState(()=>{try{return JSON.parse(localStorage.getItem('saturday-source')||'null')||{url:'https://courses.cuc.edu.cn/user/index#/',keywords:'作业,截止,提交',minutes:60}}catch{return {url:'https://courses.cuc.edu.cn/user/index#/',keywords:'作业,截止,提交',minutes:60}}})
 const [status,setStatus]=useState('仅检查指定页面，不自动点击或提交。登录请在来源窗口内完成。')
 useEffect(()=>{const handler=(e:Event)=>setStatus((e as CustomEvent<string>).detail);window.addEventListener('saturday-source-status',handler);return()=>window.removeEventListener('saturday-source-status',handler)},[])
 const post=(action:string,extra={})=>{const bridge=(window as any).webkit?.messageHandlers?.saturday;if(!bridge){setStatus('请在桌面应用内使用此功能。');return}bridge.postMessage({action,...config,...extra})}
 const save=(enabled:boolean,show=false)=>{try{const u=new URL(config.url);if(u.protocol!=='https:')throw Error()}catch{setStatus('请输入有效的 HTTPS 网址。');return}localStorage.setItem('saturday-source',JSON.stringify(config));post('sourceConfigure',{enabled,show})}
 return <div className="source-settings">
 <label>作业页面网址<input value={config.url} onChange={e=>setConfig({...config,url:e.target.value})}/></label>
 <label>筛选关键词（逗号分隔）<input value={config.keywords} onChange={e=>setConfig({...config,keywords:e.target.value})}/></label>
 <label>检查间隔<select value={config.minutes} onChange={e=>setConfig({...config,minutes:Number(e.target.value)})}><option value={15}>每 15 分钟</option><option value={60}>每小时</option><option value={180}>每 3 小时</option><option value={1440}>每天</option></select></label>
 <div className="source-actions"><button onClick={()=>save(false,true)}>打开并登录</button><button onClick={()=>save(true)}>开启定时检查</button><button onClick={()=>post('sourceCheck')}>立即检查</button><button onClick={()=>post('sourcePause')}>暂停</button></div>
 <p role="status">{status}</p><p>仅在软件运行时检查，重启后需重新开启。结果先放入对话输入框，检查后再发送整理；不向外部 AI 上传。</p>
 </div>
}
