export function requestAI<T>(prompt: string, image?: string): Promise<T> {
 const bridge=(window as any).webkit?.messageHandlers?.saturday
 if(!bridge) return Promise.reject(new Error('请在桌面应用中配置 API 密钥后使用。'))
 return new Promise((resolve,reject)=>{
  const id=crypto.randomUUID();const timer=window.setTimeout(()=>{bridge.postMessage({action:'aiCancel',id});finish(undefined,'请求超时，请重试。')},95000)
  function finish(value?: T,error?: string){window.clearTimeout(timer);window.removeEventListener('saturday-project-ai',receive);error?reject(new Error(error)):resolve(value as T)}
  function receive(e:Event){const d=(e as CustomEvent).detail;if(d?.id===id)finish(d.result,d.error)}
  window.addEventListener('saturday-project-ai',receive)
  bridge.postMessage({action:image?'projectOCR':'projectAI',id,prompt,image,model:localStorage.getItem('saturday-ai-model')||'deepseek-flash'})
 })
}
