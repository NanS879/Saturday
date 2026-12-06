import { useEffect, useRef, useState } from 'react'
import './pet-avatar.css'
import { PetFluid } from './petFluid'

export type PetMood = 'calm' | 'focus' | 'happy' | 'thinking' | 'sleepy'
export const moodNames: Record<PetMood,string> = {calm:'平静',focus:'专注',happy:'开心',thinking:'思考',sleepy:'困倦'}

const vertex = `attribute vec2 position; varying vec2 uv;
void main(){uv=position;gl_Position=vec4(position,0.,1.);}`
// Ray-marched fluid solid: animated geometry and lighting, not a static sprite.
const fragment = `precision highp float;
varying vec2 uv;uniform float time;uniform float mood;uniform vec2 inertia;uniform sampler2D fluid;
float shape(vec3 p){
 p.xy-=inertia*.16;
 p.x*=1.+inertia.x*.1;p.y*=1.+inertia.y*.1;
 float n=2.15; vec3 q=abs(p/vec3(.74,.70,.63));
 float density=texture2D(fluid,clamp(p.xy*.55+.5,vec2(.02),vec2(.98))).r;
 return (pow(pow(q.x,n)+pow(q.y,n)+pow(q.z,n),1./n)-1.)*.58
 -.21*(density-.35);
}
void main(){
 vec2 u=uv*1.05; vec3 ro=vec3(u,2.8),rd=vec3(0.,0.,-1.);float t=0.;bool hit=false;
 for(int i=0;i<44;i++){float d=shape(ro+rd*t);if(d<.002){hit=true;break;}t+=d;if(t>4.)break;}
 if(!hit){gl_FragColor=vec4(0.);return;}
 vec3 p=ro+rd*t;vec2 e=vec2(.003,0.);vec3 normal=normalize(vec3(shape(p+e.xyy)-shape(p-e.xyy),shape(p+e.yxy)-shape(p-e.yxy),shape(p+e.yyx)-shape(p-e.yyx)));
 vec3 light=normalize(vec3(-.7,1.,1.6));float diffuse=max(dot(normal,light),0.);
 vec2 st=clamp((p.xy-inertia*.2)*.55+.5,vec2(.02),vec2(.98));
 float cloud=texture2D(fluid,st).r;
 float base=.83-(.18+mood*.025)*smoothstep(.04,.8,cloud);
 float c=base*(.96+.04*diffuse);
 float opacity=smoothstep(.015,.18,cloud)*smoothstep(0.,.35,normal.z);
 gl_FragColor=vec4(vec3(c),opacity);
}`

export default function PetAvatar({mood,moving,position}:{mood:PetMood;moving:boolean;position:{x:number;y:number}}) {
 const canvas=useRef<HTMLCanvasElement>(null)
 const values=useRef({mood,moving,position}); values.current={mood,moving,position}
 const [fallback,setFallback]=useState(false)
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
 useEffect(()=>{
  const element=canvas.current;if(!element)return
  const gl=element.getContext('webgl',{alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:'low-power'})
  if(!gl){setFallback(true);return}
  const shaders:WebGLShader[]=[]
  const compile=(type:number,source:string)=>{const s=gl.createShader(type)!;gl.shaderSource(s,source);gl.compileShader(s);shaders.push(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error('Pet shader compilation failed');return s}
  const program=gl.createProgram()!;let buffer:WebGLBuffer|null=null;let frame=0;let texture:WebGLTexture|null=null
  try{
   gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));gl.linkProgram(program)
   if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Pet shader link failed')
   gl.useProgram(program);buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW)
   const pos=gl.getAttribLocation(program,'position');gl.enableVertexAttribArray(pos);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0)
   const state=gl.getUniformLocation(program,'mood'),deform=gl.getUniformLocation(program,'inertia')
   const simulation=new PetFluid();texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,simulation.size,simulation.size,0,gl.RGBA,gl.UNSIGNED_BYTE,simulation.pixels)
   gl.uniform1i(gl.getUniformLocation(program,'fluid'),0)
   let prior={...values.current.position},vx=0,vy=0,sx=0,sy=0,svx=0,svy=0
   const reduce=window.matchMedia('(prefers-reduced-motion: reduce)');let last=0;let shade=0
   const render=(now:number)=>{frame=requestAnimationFrame(render);if(document.hidden){last=now;prior={...values.current.position};return}if(now-last<33)return;const dt=Math.min((now-last)/1000,.04);last=now
    const size=Math.round(164*Math.min(window.devicePixelRatio||1,2));if(element.width!==size){element.width=size;element.height=size;gl.viewport(0,0,size,size)}
    shade+=((values.current.mood==='focus'?.8:values.current.mood==='sleepy'?.5:0)-shade)*.08
    const current=values.current.position
    const nvx=Math.max(-1200,Math.min(1200,(current.x-prior.x)/dt)),nvy=Math.max(-1200,Math.min(1200,(current.y-prior.y)/dt))
    // World acceleration drives an inertial force in the pet's local fluid frame.
    // Fixed time steps below keep drag impulses independent of render cadence.
    const ax=Math.max(-180,Math.min(180,(nvx-vx)/dt*.008)),ay=Math.max(-180,Math.min(180,(nvy-vy)/dt*.008))
    prior={...current};vx=nvx;vy=nvy
    if(!reduce.matches){
     const steps=Math.max(1,Math.ceil(dt/(1/90))),h=dt/steps
     for(let i=0;i<steps;i++){
      simulation.step(h,-ax,-ay,values.current.mood==='sleepy'?.7:values.current.mood==='happy'?3:1.6)
      svx+=(-28*sx-4.8*svx-ax*.25)*h;svy+=(-28*sy-4.8*svy+ay*.25)*h
      sx=Math.max(-.5,Math.min(.5,sx+svx*h));sy=Math.max(-.5,Math.min(.5,sy+svy*h))
     }
    }else{sx=0;sy=0}
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,simulation.size,simulation.size,gl.RGBA,gl.UNSIGNED_BYTE,simulation.pixels)
    gl.uniform2f(deform,sx,sy);gl.uniform1f(state,shade);gl.drawArrays(gl.TRIANGLES,0,6)
   };frame=requestAnimationFrame(render)
  }catch{setFallback(true)}
  const lost=(e:Event)=>{e.preventDefault();setFallback(true);cancelAnimationFrame(frame)};element.addEventListener('webglcontextlost',lost)
  return()=>{cancelAnimationFrame(frame);element.removeEventListener('webglcontextlost',lost);if(buffer)gl.deleteBuffer(buffer);if(texture)gl.deleteTexture(texture);shaders.forEach(s=>gl.deleteShader(s));gl.deleteProgram(program)}
 },[])
 return <div className={`pet-avatar mood-${mood} ${moving?'pet-moving':''} ${fallback?'pet-fallback':''}`}>
  <canvas ref={canvas} aria-hidden="true" />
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
