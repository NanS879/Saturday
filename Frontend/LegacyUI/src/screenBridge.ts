/** Only painted floating surfaces accept mouse input; the desktop stays clickable. */
export function installScreenBridge() {
  const bridge=(window as Window & {webkit?:{messageHandlers?:{saturday?:{postMessage:(body:unknown)=>void}}}}).webkit?.messageHandlers?.saturday
  if(!bridge)return()=>{}
  let frame=0
  const observed=new WeakSet<Element>()
  const resize=new ResizeObserver(()=>schedule())
  const collect=()=>{
    frame=0
    const regions=Array.from(document.querySelectorAll<HTMLElement>('.floating-controls,.prototype-layout>section:not(.floating-controls),.todo-panel,.todo-detail-card,.event-time-picker,.deadline-editor,.saturday-dropdown-menu,.companion-speech,.companion-pet,.companion-composer,.chat-history-panel,.composer-hide,[aria-label="任务存储状态"],.task-prototype>button')).flatMap(el=>{
      if(!observed.has(el)){observed.add(el);resize.observe(el)}
      if(!el.getClientRects().length)return[]
      const style=getComputedStyle(el);if(style.display==='none'||style.visibility==='hidden'||style.pointerEvents==='none')return[]
      const r=el.getBoundingClientRect();return r.width&&r.height?[{x:r.x,y:r.y,width:r.width,height:r.height}]:[]
    })
    bridge.postMessage({action:'hitRegions',regions})
  }
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(collect)}
  const mutation=new MutationObserver(schedule)
  mutation.observe(document.body,{subtree:true,childList:true,attributes:true,characterData:true})
  const down=()=>bridge.postMessage({action:'pointerActive',value:true})
  const up=()=>{bridge.postMessage({action:'pointerActive',value:false});schedule()}
  window.addEventListener('pointerdown',down,true);window.addEventListener('pointerup',up,true);window.addEventListener('pointercancel',up,true);window.addEventListener('resize',schedule)
  window.addEventListener('transitionend',schedule,true);window.addEventListener('animationend',schedule,true)
  schedule()
  return()=>{cancelAnimationFrame(frame);resize.disconnect();mutation.disconnect();window.removeEventListener('pointerdown',down,true);window.removeEventListener('pointerup',up,true);window.removeEventListener('pointercancel',up,true);window.removeEventListener('resize',schedule);window.removeEventListener('transitionend',schedule,true);window.removeEventListener('animationend',schedule,true)}
}
