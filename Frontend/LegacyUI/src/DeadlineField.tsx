import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {useNativePopoverDismiss} from './panelLifecycle'
import {useAnchorVisibility,usePopoverPosition} from './ViewportPopover'
import './safe-popovers.css'
const dateText=(at?:number|null)=>at!=null&&Number.isFinite(at)?new Date(at-new Date(at).getTimezoneOffset()*60000).toISOString().slice(0,10):''
const timeText=(at?:number|null)=>at!=null&&Number.isFinite(at)?new Date(at).toTimeString().slice(0,5):''
export default function DeadlineField({value,onChange,onEditingChange}:{value?:number|null;onChange:(at:number|null)=>void;onEditingChange?:(editing:boolean)=>void}){
 const [open,setOpen]=useState(false),[date,setDate]=useState(''),[time,setTime]=useState(''),[error,setError]=useState(''),[month,setMonth]=useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1))
 const anchor=useRef<HTMLButtonElement>(null),editor=useRef<HTMLElement>(null),position=usePopoverPosition(open,anchor,400,560)
 const close=()=>{setOpen(false);onEditingChange?.(false)}
 useAnchorVisibility(open,anchor,close)
 const outsideClose=()=>{if(date!==dateText(value)||time!==timeText(value)){setError('请完成日期和时刻选择，或取消这次选择。');return}close()}
 useNativePopoverDismiss(open,outsideClose)
 useEffect(()=>{if(!open)return;const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();close()}};const outside=(e:PointerEvent)=>{if(!editor.current?.contains(e.target as Node)&&!anchor.current?.contains(e.target as Node))outsideClose()};window.addEventListener('keydown',escape,true);document.addEventListener('pointerdown',outside);return()=>{window.removeEventListener('keydown',escape,true);document.removeEventListener('pointerdown',outside)}},[open,date,time,value])
 const begin=()=>{if(open){close();return}setDate(dateText(value));setTime(timeText(value));const d=new Date(value??Date.now());setMonth(new Date(d.getFullYear(),d.getMonth(),1));setError('');setOpen(true);onEditingChange?.(true)}
 const days=new Date(month.getFullYear(),month.getMonth()+1,0).getDate(),pad=(n:number)=>String(n).padStart(2,'0')
 return <><span className="deadline-control"><span className="deadline-value">{dateText(value)?`${dateText(value)} ${timeText(value)}`:'未设置'}</span><button ref={anchor} type="button" className="deadline-day deadline-trigger" aria-expanded={open} onClick={begin}>{value!=null?'修改截止时间':'设置截止时间'}</button></span>{open&&createPortal(<section ref={editor} data-viewport-popover="true" className="deadline-editor safe-deadline" style={position} aria-label="选择截止时间" role="dialog">
 <strong>截止时间</strong><p>选择只改变本层草稿，点确定后回填；仍须保存任务或确认候选。</p>
 <div className="deadline-month"><button type="button" aria-label="截止上个月" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1))}>‹</button><span>{month.getFullYear()}年{month.getMonth()+1}月</span><button type="button" aria-label="截止下个月" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1))}>›</button></div>
 <div className="deadline-calendar">{['日','一','二','三','四','五','六'].map(x=><span key={x}>{x}</span>)}{Array.from({length:month.getDay()},(_,i)=><span key={'gap'+i}/>)}{Array.from({length:days},(_,i)=>{const d=`${month.getFullYear()}-${pad(month.getMonth()+1)}-${pad(i+1)}`;return <button type="button" key={d} aria-label={`截止日期 ${d}`} aria-pressed={date===d} onClick={()=>{setDate(d);setError('')}}>{i+1}</button>})}</div>
 <label>日期（年-月-日）<input type="text" inputMode="numeric" aria-label="截止日期" placeholder="YYYY-MM-DD" value={date} onChange={e=>{setDate(e.target.value);setError('')}}/></label><label>时刻（24小时）<input type="text" inputMode="numeric" aria-label="截止时刻" placeholder="HH:MM" value={time} onChange={e=>{setTime(e.target.value);setError('')}}/></label>
 <div className="deadline-hours" aria-label="截止小时">{Array.from({length:24},(_,h)=><button type="button" key={h} onClick={()=>{setTime(`${pad(h)}:${/^\d{2}:\d{2}$/.test(time)?time.slice(3):'--'}`);setError('')}}>{pad(h)}时</button>)}</div><div className="deadline-minutes" aria-label="截止分钟">{[0,15,30,45].map(m=><button type="button" key={m} onClick={()=>{setTime(`${/^\d{2}:/.test(time)?time.slice(0,2):'--'}:${pad(m)}`);setError('')}}>{pad(m)}分</button>)}</div>
 <p>草稿：{date||'日期未选'} {time||'时刻未选'}</p>{error&&<p role="alert">{error}</p>}<footer><button type="button" onClick={()=>{onChange(null);close()}}>清除截止</button><button type="button" onClick={close}>取消选择</button><button type="button" onClick={()=>{const at=new Date(date+'T'+time).getTime();if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!Number.isFinite(at)||dateText(at)!==date||timeText(at)!==time){setError('请补齐有效的完整日期和时刻，或取消这次选择。');return}onChange(at);close()}}>确定时间</button></footer>
 </section>,document.body)}</>
}
