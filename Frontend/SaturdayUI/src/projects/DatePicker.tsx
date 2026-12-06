import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export function DatePicker({value,onChange,label='截止时间'}:{value:string;onChange:(value:string)=>void;label?:string}) {
 const [open,setOpen]=useState(false),[position,setPosition]=useState({left:0,top:0}),anchor=useRef<HTMLButtonElement>(null),list=useRef<HTMLDivElement>(null)
 const date=value?new Date(`${value}T12:00:00`):new Date()
 const [year,setYear]=useState(date.getFullYear()),[month,setMonth]=useState(date.getMonth())
 useEffect(()=>{if(!open)return;const outside=(e:PointerEvent)=>{const t=e.target as Element;if(!t.closest('.project-date-popover,.project-date-trigger'))setOpen(false)};const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};window.addEventListener('pointerdown',outside);window.addEventListener('keydown',key);return()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',key)}},[open])
 useEffect(()=>{if(open)list.current?.querySelector('.is-selected')?.scrollIntoView({block:'nearest'})},[open,year,month])
 const choose=()=>{const r=anchor.current?.getBoundingClientRect();if(!r)return;setYear(date.getFullYear());setMonth(date.getMonth());setPosition({left:Math.max(12,Math.min(window.innerWidth-232,r.right+12)),top:Math.max(12,Math.min(window.innerHeight-225,r.top))});setOpen(v=>!v)}
 const dates=Array.from({length:new Date(year,month+1,0).getDate()},(_,i)=>{const d=i+1,key=`${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;return {key,label:`${month+1}月${d}日`}})
 const step=(n:number)=>{const d=new Date(year,month+n,1);setYear(d.getFullYear());setMonth(d.getMonth())}
 return <><button ref={anchor} type="button" className="project-date-trigger pp-btn" aria-label={label} aria-expanded={open} onClick={choose}>{value?`${date.getFullYear()}年${date.getMonth()+1}月${date.getDate()}日`:'选择日期'}</button>{open&&createPortal(<section className="deadline-editor project-date-popover" style={{position:'fixed',left:position.left,top:position.top}} aria-label={`选择${label}`}><div className="deadline-editor-date"><div className="project-date-month"><button type="button" aria-label="上个月" onClick={()=>step(-1)}>‹</button><span>{year}年{month+1}月</span><button type="button" aria-label="下个月" onClick={()=>step(1)}>›</button></div><div className="deadline-days project-date-days" ref={list}>{dates.map(day=><button key={day.key} type="button" className={value===day.key?'is-selected':''} onClick={()=>{onChange(day.key);setOpen(false)}}>{day.label}</button>)}</div></div></section>,document.body)}</>
}
