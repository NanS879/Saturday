/** One boundary pass for panels and their nested popovers; all measurements are CSS pixels. */
export function installPopoverBounds(){
 let frame=0
 const shifts=new WeakMap<HTMLElement,{x:number;y:number}>()
 const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
 const rail=document.querySelector<HTMLElement>('.prototype-layout'),controls=rail?.querySelector<HTMLElement>('.floating-controls')
 if(!rail||!controls)return
 const scale=controls.getBoundingClientRect().width/controls.offsetWidth||.46
 const openLeft=String(controls.getBoundingClientRect().left+controls.getBoundingClientRect().width/2>innerWidth/2)
 rail.dataset.openLeft=openLeft
 document.querySelectorAll<HTMLElement>('.prototype-layout>section:not(.floating-controls),.event-time-picker,.deadline-editor,.saturday-dropdown-menu,.todo-detail-card,.chat-history-panel').forEach(el=>{
  if(el.dataset.viewportPopover==='true'||!el.getClientRects().length)return
  const layer=el.parentElement===rail
  const history=el.classList.contains('chat-history-panel')
  // The companion is not inside the toolbar's zoomed design canvas.
  const elementScale=el.closest('.prototype-layout')?scale:1
  if(history){
   if(el.dataset.openLeft!==openLeft)el.dataset.openLeft=openLeft
   const maxHeight=Math.max(80,Math.min(300,innerHeight-32))+'px'
   if(el.style.maxHeight!==maxHeight)el.style.maxHeight=maxHeight
  }
  if(layer){
   const maxHeight=Math.max(80,(innerHeight-32)/scale)+'px'
   if(el.style.maxHeight!==maxHeight)el.style.maxHeight=maxHeight
   const overflow=el.scrollHeight>el.clientHeight+1?'auto':'visible'
   if(el.style.overflowY!==overflow)el.style.overflowY=overflow
  }
  const old=shifts.get(el)||{x:0,y:0},r=el.getBoundingClientRect()
  const left=r.left-old.x*elementScale,top=r.top-old.y*elementScale
  const dx=Math.max(16-left,Math.min(0,innerWidth-16-left-r.width))
  const dy=Math.max(16-top,Math.min(0,innerHeight-16-top-r.height))
  const x=Math.round(dx/elementScale*100)/100,y=Math.round(dy/elementScale*100)/100
  if(Math.abs(x-old.x)>.1||Math.abs(y-old.y)>.1){el.style.translate=`${x}px ${y}px`;shifts.set(el,{x,y})}
 })})}
 const observer=new MutationObserver(update);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['style','class']})
 window.addEventListener('resize',update);window.addEventListener('pointerup',update)
 window.addEventListener('transitionend',update,true);window.addEventListener('animationend',update,true)
 update()
 return()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('resize',update);window.removeEventListener('pointerup',update);window.removeEventListener('transitionend',update,true);window.removeEventListener('animationend',update,true)}
}
