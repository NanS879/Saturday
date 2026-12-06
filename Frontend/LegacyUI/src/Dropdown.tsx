import {createPortal} from 'react-dom'
import {useAnchorVisibility,usePopoverPosition} from './ViewportPopover'
import './safe-popovers.css'
import {useEffect,useRef,useState} from 'react'
import {useNativePopoverDismiss} from './panelLifecycle'
export default function Dropdown({label,value,options,onChange}:{label:string;value:string;options:string[];onChange:(value:string)=>void}){
 const [open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null),menu=useRef<HTMLDivElement>(null)
 const position=usePopoverPosition(open,root,240,280)
 useAnchorVisibility(open,root,()=>setOpen(false))
 useNativePopoverDismiss(open,()=>setOpen(false))
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node)&&!menu.current?.contains(e.target as Node))setOpen(false)};document.addEventListener('pointerdown',close);return()=>document.removeEventListener('pointerdown',close)},[])
 useEffect(()=>{if(open)menu.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus()},[open])
 return <div className="saturday-dropdown" ref={root} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);root.current?.querySelector('button')?.focus()}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!open){setOpen(true);return}const buttons=Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button')||[]);const index=buttons.indexOf(document.activeElement as HTMLButtonElement);buttons[(index+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus()}if(e.key==='Tab')setOpen(false)}}>
 <button className="saturday-dropdown-trigger" type="button" aria-label={label} aria-expanded={open} onClick={()=>setOpen(!open)}>{value}<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 8 5 5 5-5"/></svg></button>
 {open&&createPortal(<div ref={menu} data-viewport-popover="true" style={position} className="saturday-dropdown-menu viewport-menu" role="group" aria-label={label}>{options.map(option=><button type="button" key={option} aria-pressed={value===option} onClick={()=>{onChange(option);setOpen(false);root.current?.querySelector('button')?.focus()}}>{option}<span aria-hidden="true">{value===option?'✓':''}</span></button>)}</div>,document.body)}
 </div>
}
