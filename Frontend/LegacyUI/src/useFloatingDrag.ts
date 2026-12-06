import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import {readPoint,savePoint,railKey} from './desktopLayout'
import { gsap } from 'gsap'

/** Coordinates are in the original design canvas; pointer deltas are CSS viewport pixels. */
export function useFloatingDrag(scale = 1, initial = {x: 24, y: 60}) {
  const [position, setPosition] = useState(()=>readPoint(railKey)||initial)
  const [dragging, setDragging] = useState(false)
  const [dock, setDock] = useState<'left'|'right'|null>(null)
  const elementRef = useRef<HTMLDivElement>(null)
  const livePosition = useRef(position)
  const pendingPosition = useRef(position)
  const frame = useRef<number|null>(null)
  const setLeft = useRef<((value:number)=>void)|null>(null)
  const setTop = useRef<((value:number)=>void)|null>(null)
  const moved = useRef(false)
  const anchor = useRef<{x:number;y:number;left:number;top:number}|null>(null)

  const constrain = (x:number,y:number) => ({
    x:Math.max(0,Math.min((window.innerWidth-(elementRef.current?.querySelector<HTMLElement>('.floating-controls')?.getBoundingClientRect().width??98*scale))/scale,x)),
    y:Math.max(0,Math.min((window.innerHeight-(elementRef.current?.querySelector<HTMLElement>('.floating-controls')?.getBoundingClientRect().height??655*scale))/scale,y)),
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
    const width=elementRef.current?.querySelector<HTMLElement>('.floating-controls')?.getBoundingClientRect().width??98*scale
    const side=current.x*scale<28?'left':current.x*scale+width>window.innerWidth-28?'right':null
    setDock(side)
    commit(constrain(side==='left'?12/scale:side==='right'?(window.innerWidth-12-width)/scale:current.x,current.y))
    savePoint(railKey,livePosition.current)
  }

  useLayoutEffect(()=>{const place=(event:Event)=>{const p=(event as CustomEvent).detail;anchor.current=null;setDragging(false);if(p.resetDock)setDock(p.dock??null);commit({x:p.x,y:p.y})};window.addEventListener('saturday-place-rail',place);return()=>window.removeEventListener('saturday-place-rail',place)},[])

  useEffect(()=>{
    if(!elementRef.current)return
    setLeft.current=gsap.quickSetter(elementRef.current,'left','px') as (value:number)=>void
    setTop.current=gsap.quickSetter(elementRef.current,'top','px') as (value:number)=>void
    return()=>{if(frame.current!==null)cancelAnimationFrame(frame.current);setLeft.current=null;setTop.current=null}
  },[])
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
        anchor.current={x:e.clientX,y:e.clientY,left:livePosition.current.x,top:livePosition.current.y}
        moved.current=false
        ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
      },
      onPointerMove(e:PointerEvent<HTMLElement>){
        const start=anchor.current;if(!start)return
        const dx=e.clientX-start.x,dy=e.clientY-start.y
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
