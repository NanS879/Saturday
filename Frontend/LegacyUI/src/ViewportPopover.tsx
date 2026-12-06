import {useEffect,useLayoutEffect,useState,type RefObject} from 'react'
export function usePopoverPosition(open:boolean,anchor:RefObject<HTMLElement|null>,width:number,height:number){
 const [position,setPosition]=useState({left:16,top:16,width:320,maxHeight:400})
 useLayoutEffect(()=>{if(!open)return;const update=()=>{const r=anchor.current?.getBoundingClientRect();if(!r)return;const w=Math.min(width,innerWidth-32),h=Math.min(height,innerHeight-32);setPosition({left:Math.max(16,Math.min(innerWidth-w-16,r.right>innerWidth/2?r.right-w:r.left)),top:Math.max(16,Math.min(innerHeight-h-16,innerHeight-r.bottom-16>=h?r.bottom+6:r.top-h-6)),width:w,maxHeight:h})};update();window.addEventListener('resize',update);window.addEventListener('scroll',update,true);return()=>{window.removeEventListener('resize',update);window.removeEventListener('scroll',update,true)}},[open,width,height,anchor]);return position
}

export function useAnchorVisibility(open:boolean,anchor:RefObject<HTMLElement|null>,close:()=>void){useEffect(()=>{if(!open)return;const check=()=>{if(!anchor.current?.getClientRects().length)close()};const observer=new MutationObserver(check);observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['style','class']});return()=>observer.disconnect()},[open,anchor,close])}
