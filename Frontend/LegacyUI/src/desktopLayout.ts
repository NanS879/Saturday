export type Point={x:number;y:number}
export const railKey='saturday-toolbar-position-v1',petKey='saturday-pet-position'
export function readPoint(key:string):Point|null {
  try {const p=JSON.parse(localStorage.getItem(key)||'null');return p&&typeof p.x==='number'&&typeof p.y==='number'&&Number.isFinite(p.x)&&Number.isFinite(p.y)?p:null}catch{return null}
}
export function savePoint(key:string,p:Point){try{localStorage.setItem(key,JSON.stringify(p))}catch{console.error('[layout] Position could not be saved')}}
export function installDesktopLayout(){
  const rail=document.querySelector<HTMLElement>('.prototype-layout')!,controls=rail.querySelector<HTMLElement>('.floating-controls')!,pet=document.querySelector<HTMLElement>('.companion-root')!
  let initial=true,frame=0,resetting=false
  const scale=()=>controls.getBoundingClientRect().width/controls.offsetWidth||.46
  const clamp=(n:number,max:number)=>Math.max(12,Math.min(Math.max(12,max-12),n))
  const petOffset=():Point=>{try{return JSON.parse(pet.dataset.offset||'{"x":0,"y":0}')}catch{return{x:0,y:0}}}
  const placePet=(x:number,y:number,persist:boolean)=>{
    const r=pet.getBoundingClientRect(),old=petOffset(),p={x:old.x+x-r.left,y:old.y+y-r.top}
    if(Math.abs(x-r.left)>.1||Math.abs(y-r.top)>.1)window.dispatchEvent(new CustomEvent('saturday-place-pet',{detail:p}))
    if(persist)savePoint(petKey,p)
  }
  const placeRail=(x:number,y:number,persist:boolean)=>{
    const s=scale(),p={x:x/s,y:y/s}
    const width=controls.getBoundingClientRect().width
    const dock=x<=28?'left':x+width>=innerWidth-28?'right':null
    window.dispatchEvent(new CustomEvent('saturday-place-rail',{detail:{...p,resetDock:true,dock}}))
    if(persist)savePoint(railKey,p)
  }
  const update=(reset=false)=>{
    const pr=pet.getBoundingClientRect(),rr=controls.getBoundingClientRect()
    const savedRail=readPoint(railKey),savedPet=readPoint(petKey)
    let px=pr.left,py=pr.top
    if(reset||initial&&!savedPet){px=innerWidth-pr.width-24;py=innerHeight-pr.height-24}
    px=clamp(px,innerWidth-pr.width);py=clamp(py,innerHeight-pr.height)
    placePet(px,py,reset||initial||Math.abs(px-pr.left)>.5||Math.abs(py-pr.top)>.5)
    let rx=rr.left,ry=rr.top
    if(reset||initial&&!savedRail){
      rx=innerWidth-rr.width-12
      ry=innerHeight*.16
      // Keep a valid old pet position; only initialize the missing toolbar around it.
      if(rx<px+pr.width&&rx+rr.width>px)ry=Math.min(ry,py-rr.height-24)
    }
    rx=clamp(rx,innerWidth-rr.width);ry=clamp(ry,innerHeight-rr.height)
    // Each surface corrects only its own viewport bounds. Popovers never move either anchor.
    if(reset||initial||Math.abs(rx-rr.left)>.5||Math.abs(ry-rr.top)>.5)placeRail(rx,ry,true)
    initial=false
  }
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>update())}
  const reset=()=>{if(resetting)return;resetting=true;update(true);window.dispatchEvent(new Event('saturday-layout-reset'));resetting=false}
  const resize=new ResizeObserver(schedule);resize.observe(controls);resize.observe(pet)
  window.addEventListener('resize',schedule);window.addEventListener('saturday-reset-layout',reset)
  update()
  return()=>{cancelAnimationFrame(frame);resize.disconnect();window.removeEventListener('resize',schedule);window.removeEventListener('saturday-reset-layout',reset)}
}
