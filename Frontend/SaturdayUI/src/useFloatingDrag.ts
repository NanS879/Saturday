import {interfaceScale} from './displaySettings'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { gsap } from 'gsap'

/** Coordinates are in the original design canvas; pointer deltas are screen pixels. */
export function useFloatingDrag(scale = 1, initial = {x: 24, y: 60}) {
  const [position, setPosition] = useState(initial)
  const [dragging, setDragging] = useState(false)
  const [dock, setDock] = useState<'left'|'right'|null>(null)
  const elementRef = useRef<HTMLDivElement>(null)
  const livePosition = useRef(initial)
  const pendingPosition = useRef(initial)
  const frame = useRef<number|null>(null)
  const setLeft = useRef<((value:number)=>void)|null>(null)
  const setTop = useRef<((value:number)=>void)|null>(null)
  const moved = useRef(false)
  const anchor = useRef<{x:number;y:number;left:number;top:number}|null>(null)

  const constrain = (x:number,y:number) => ({
    x:Math.max(0,Math.min((window.innerWidth-98*scale)/scale,x)),
    y:Math.max(0,Math.min((window.innerHeight-655*scale)/scale,y)),
  })
  const paint = (next:{x:number;y:number}) => {
    livePosition.current=next
    pendingPosition.current=next
    if(frame.current!==null)return
    frame.current=requestAnimationFrame(()=>{
      frame.current=null
      setLeft.current?.(pendingPosition.current.x)
      setTop.current?.(pendingPosition.current.y)
    })
  }
  const commit = (next:{x:number;y:number}) => {
    livePosition.current=next
    pendingPosition.current=next
    if(frame.current!==null){cancelAnimationFrame(frame.current);frame.current=null}
    setLeft.current?.(next.x)
    setTop.current?.(next.y)
    setPosition(next)
  }
  const finish = () => {
    if(!anchor.current)return
    anchor.current=null
    setDragging(false)
    if(!moved.current)return
    const current=livePosition.current
    const side=current.x*scale<28?'left':(current.x+98)*scale>window.innerWidth-28?'right':null
    setDock(side)
    commit(constrain(side==='left'?12/scale:side==='right'?(window.innerWidth-12-98*scale)/scale:current.x,current.y))
  }

  useEffect(()=>{
    if(!elementRef.current)return
    setLeft.current=gsap.quickSetter(elementRef.current,'left','px') as (value:number)=>void
    setTop.current=gsap.quickSetter(elementRef.current,'top','px') as (value:number)=>void
    return()=>{if(frame.current!==null)cancelAnimationFrame(frame.current);setLeft.current=null;setTop.current=null}
  },[])
  useEffect(()=>{
    const resize=()=>{
      const current=livePosition.current
      commit(constrain(dock==='left'?12/scale:dock==='right'?(window.innerWidth-110*scale)/scale:current.x,current.y))
    }
    window.addEventListener('resize',resize)
    return()=>window.removeEventListener('resize',resize)
  },[dock,scale])
  useEffect(()=>{
    const onFinish=()=>finish()
    window.addEventListener('pointerup',onFinish)
    window.addEventListener('mouseup',onFinish)
    window.addEventListener('blur',onFinish)
    return()=>{window.removeEventListener('pointerup',onFinish);window.removeEventListener('mouseup',onFinish);window.removeEventListener('blur',onFinish)}
  },[scale])

  return {position,dragging,moved,dock,elementRef,
    handlers:{
      onPointerDown(e:PointerEvent<HTMLElement>){
        if(e.button!==0||(e.target as HTMLElement).closest('input,textarea,select,.slider-control'))return
        anchor.current={x:e.screenX,y:e.screenY,left:livePosition.current.x,top:livePosition.current.y}
        moved.current=false
      },
      onPointerMove(e:PointerEvent<HTMLElement>){
        const start=anchor.current;if(!start)return
        const dx=(e.screenX-start.x)/interfaceScale(),dy=(e.screenY-start.y)/interfaceScale()
        if(Math.hypot(dx,dy)<=4&&!moved.current)return
        if(!moved.current){moved.current=true;setDragging(true)}
        e.preventDefault()
        if(!e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId)
        paint(constrain(start.left+dx/scale,start.top+dy/scale))
      },
      onPointerUp(e:PointerEvent<HTMLElement>){
        finish()
        if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId)
      },
      onClickCapture(e:React.MouseEvent<HTMLElement>){if(moved.current){e.preventDefault();e.stopPropagation();moved.current=false}},
      onPointerCancel(){finish()},
    },
  }
}
