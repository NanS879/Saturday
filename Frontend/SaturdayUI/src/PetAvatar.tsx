import { useEffect, useRef, useState } from 'react'
import './pet-avatar.css'


export type PetMood = 'calm' | 'focus' | 'happy' | 'thinking' | 'sleepy'
export const moodNames: Record<PetMood,string> = {calm:'平静',focus:'专注',happy:'开心',thinking:'思考',sleepy:'困倦'}

export default function PetAvatar({mood,moving,position}:{mood:PetMood;moving:boolean;position:{x:number;y:number}}) {
 const canvas=useRef<HTMLDivElement>(null)
 const values=useRef({mood,moving,position}); values.current={mood,moving,position}

 const leftEye=useRef<SVGPathElement>(null),rightEye=useRef<SVGPathElement>(null),mouth=useRef<SVGPathElement>(null),gaze=useRef<SVGGElement>(null)
 useEffect(()=>{
  const expressions:Record<PetMood,number[][]>={
   calm:[[39,44,39,49,39,53],[62,44,62,49,62,53],[47,59,51,63,55,59]],
   happy:[[34,47,39,39,44,47],[57,47,62,39,67,47],[44,57,51,69,57,57]],
   focus:[[35,47,39,47,43,47],[58,47,62,47,66,47],[48,60,51,60,54,60]],
   thinking:[[39,42,39,47,39,52],[62,39,62,44,62,49],[49,61,52,58,55,60]],
   sleepy:[[34,46,39,51,44,46],[57,46,62,51,67,46],[49,60,51,65,53,60]],
  }
  let shape=expressions[values.current.mood].map(p=>p.slice()),frame=0,last=0,x=0,y=0,tx=0,ty=0
  let pointer:{x:number;y:number}|null=null
  const onMove=(e:PointerEvent)=>{if(e.pointerType!=='touch')pointer={x:e.clientX,y:e.clientY}}
  const nativeMove=(e:Event)=>{const p=(e as CustomEvent<{x:number;y:number}>).detail;if(Number.isFinite(p?.x)&&Number.isFinite(p?.y))pointer=p}
  const reset=()=>{pointer=null}
  window.addEventListener('pointermove',onMove,{passive:true});window.addEventListener('saturday-pointer',nativeMove)
  document.documentElement.addEventListener('pointerleave',reset);window.addEventListener('blur',reset)
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  const animate=(now:number)=>{
   frame=requestAnimationFrame(animate);if(document.hidden||now-last<16)return
   const dt=Math.min((now-last)/1000,.05);last=now
   if(pointer&&pointer.x>=0&&pointer.y>=0&&pointer.x<=innerWidth&&pointer.y<=innerHeight){
    const r=canvas.current?.getBoundingClientRect()
    if(r){const dx=pointer.x-(r.left+r.width/2),dy=pointer.y-(r.top+r.height/2),distance=Math.hypot(dx,dy)
     const strength=Math.min(1,distance/180),divisor=Math.max(distance,1)
     tx=dx/divisor*strength*12;ty=dy/divisor*strength*9
    }
   }else{tx=0;ty=0}
   const factor=reduce.matches?1:1-Math.exp(-dt*12)
   const target=expressions[values.current.mood]
   shape=shape.map((p,i)=>p.map((v,j)=>v+(target[i][j]-v)*factor))
   ;[leftEye.current,rightEye.current,mouth.current].forEach((el,i)=>{const p=shape[i];el?.setAttribute('d',`M${p[0]} ${p[1]} Q${p[2]} ${p[3]} ${p[4]} ${p[5]}`)})
   x+=(tx-x)*factor*.45;y+=(ty-y)*factor*.45
   gaze.current?.setAttribute('transform',reduce.matches?'':`translate(${x} ${y})`)
  };frame=requestAnimationFrame(animate);return()=>{cancelAnimationFrame(frame);window.removeEventListener('pointermove',onMove);window.removeEventListener('saturday-pointer',nativeMove);document.documentElement.removeEventListener('pointerleave',reset);window.removeEventListener('blur',reset)}
 },[])
 return <div className={`pet-avatar mood-${mood} ${moving?'pet-moving':''}`}>
  <div ref={canvas} className="pet-body" aria-hidden="true" />
  <svg className="pet-face" viewBox="0 0 100 100" aria-hidden="true">
   <g ref={gaze}>
   <g className="pet-eyes">
    <path ref={leftEye} className="pet-eye" d="M39 44 Q39 49 39 53"/>
    <path ref={rightEye} className="pet-eye" d="M62 44 Q62 49 62 53"/>
   </g>
   <path ref={mouth} d="M47 59 Q51 63 55 59"/>
   </g>
  </svg>
 </div>
}
