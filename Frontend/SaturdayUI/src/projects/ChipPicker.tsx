import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export type ChipOption = { id: string; label: string }

// 小胶囊 + 弹出选项，用在待确认事项和任务行（选项目、选分工）
export function ChipPicker({ options, current, label, onPick, className = '', empty, clearLabel, disabled }: { options: ChipOption[]; current: string; label: string; onPick: (id: string) => void; className?: string; empty?: string; clearLabel?: string; disabled?: boolean }) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const anchor = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!pos) return
    const close = (e: PointerEvent) => { const t = e.target as Node; if (!menu.current?.contains(t) && !anchor.current?.contains(t)) setPos(null) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPos(null) }
    const away = (e: Event) => { if (!menu.current?.contains(e.target as Node)) setPos(null) }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', key)
    window.addEventListener('scroll', away, true)
    window.addEventListener('resize', away)
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); window.removeEventListener('scroll', away, true); window.removeEventListener('resize', away) }
  }, [pos])
  return <>
    <button ref={anchor} type="button" disabled={disabled} className={`pp-chip-pick ${className}`} aria-expanded={!!pos}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); const r = anchor.current?.getBoundingClientRect(); if (r) setPos(pos ? null : { left: r.left, top: r.bottom + 6 }) }}>
      <span className="pp-chip-pick-text">{label}</span><span className="pp-chip-pick-caret" aria-hidden="true">⌄</span>
    </button>
    {pos && createPortal(<div ref={menu} className="pp-inbox-picker" style={{ left: pos.left, top: pos.top }} role="menu" onPointerDown={(e) => e.stopPropagation()}>
      {options.length === 0 && empty && <p className="pp-picker-empty">{empty}</p>}
      {options.map((o) => <button key={o.id} type="button" role="menuitem" aria-pressed={o.id === current} onClick={() => { setPos(null); onPick(o.id) }}>{o.label}</button>)}
      {clearLabel && <button type="button" role="menuitem" className="is-none" onClick={() => { setPos(null); onPick('') }}>{clearLabel}</button>}
    </div>, document.body)}
  </>
}
