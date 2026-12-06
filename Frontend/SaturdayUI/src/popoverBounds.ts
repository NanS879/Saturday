/** Repositions external popovers inside the actual screen, preserving 16px spacing. */
export function installPopoverBounds(){
 let frame=0
 const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
 document.querySelectorAll<HTMLElement>('.event-time-picker,.deadline-editor,.saturday-dropdown-menu,.todo-detail-card').forEach(el=>{
  el.style.translate='none';const r=el.getBoundingClientRect();let dx=0,dy=0
  if(r.right>innerWidth-16){const panel=el.closest('.calendar-panel,.add-todo-panel,.todo-dialog-layer,.course-review-deck')?.getBoundingClientRect();dx=panel?panel.left-16-r.width-r.left:innerWidth-16-r.right}
  if(r.left+dx<16)dx=16-r.left
  if(r.bottom>innerHeight-16)dy=innerHeight-16-r.bottom
  if(r.top+dy<16)dy=16-r.top
  el.style.translate=`${dx/.46}px ${dy/.46}px`
 })})}
 // Watching attributes here also observes the translate written by update(),
 // creating a perpetual reposition loop. The visible popup and the native
 // click-through hit region could then disagree for a frame during a click.
 const observer=new MutationObserver(update);observer.observe(document.body,{childList:true,subtree:true})
 window.addEventListener('resize',update);window.addEventListener('pointerup',update)
 window.addEventListener('transitionend',update,true)
 window.addEventListener('animationend',update,true)
 update()
 return()=>{observer.disconnect();cancelAnimationFrame(frame);window.removeEventListener('resize',update);window.removeEventListener('pointerup',update);window.removeEventListener('transitionend',update,true);window.removeEventListener('animationend',update,true)}
}
