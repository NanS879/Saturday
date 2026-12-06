import {useEffect,useRef,useState} from 'react'
export default function Dropdown({label,value,options,onChange}:{label:string;value:string;options:string[];onChange:(value:string)=>void}){
 const [open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null)
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false)};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close)},[])
 useEffect(()=>{if(open)root.current?.querySelector<HTMLButtonElement>('.saturday-dropdown-menu button[aria-pressed="true"]')?.focus()},[open])
 return <div className="saturday-dropdown" ref={root} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);root.current?.querySelector('button')?.focus()}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!open){setOpen(true);return}const buttons=Array.from(root.current?.querySelectorAll<HTMLButtonElement>('.saturday-dropdown-menu button')||[]);const index=buttons.indexOf(document.activeElement as HTMLButtonElement);buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus()}if(e.key==='Tab')setOpen(false)}}>
 <button className="saturday-dropdown-trigger" type="button" aria-label={label} aria-expanded={open} onClick={()=>setOpen(!open)}>{value}<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg></button>
 {open&&<div className="saturday-dropdown-menu" role="group" aria-label={label}>{options.map(option=><button type="button" key={option} aria-pressed={value===option} onClick={()=>{onChange(option);setOpen(false);root.current?.querySelector('button')?.focus()}}>{option}<span aria-hidden="true">{value===option?'✓':''}</span></button>)}</div>}
 </div>
}
