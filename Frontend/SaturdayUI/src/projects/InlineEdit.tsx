import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

export function InlineEdit({ value, onSave, children, multiline = false, className = '', popOnSave = false, fit = false }: { value: string; onSave: (value: string) => void; children: ReactNode; multiline?: boolean; className?: string; popOnSave?: boolean; fit?: boolean }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [popping, setPopping] = useState(false)
  const rootRef = useRef<HTMLSpanElement>(null)
  const save = () => { const next = draft.trim(); if (next && next !== value) { onSave(next); if (popOnSave) { setPopping(false); requestAnimationFrame(() => setPopping(true)) } } setEditing(false) }
  // fit：文字太多时逐级缩小字号，保证不超出所在栏目
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!fit || !el) return
    const run = () => {
      el.style.fontSize = ''
      let size = parseFloat(getComputedStyle(el).fontSize)
      while (el.scrollHeight > el.clientHeight + 1 && size > 10) {
        size -= 1
        el.style.fontSize = `${size}px`
      }
    }
    run()
    const observer = new ResizeObserver(run)
    observer.observe(el)
    return () => observer.disconnect()
  }, [fit, editing, draft, value])
  const common = { autoFocus: true, className: 'pp-inline-edit-input', value: draft, onChange: (event: { target: { value: string } }) => setDraft(event.target.value), onBlur: save, onPointerDown: (event: { stopPropagation: () => void }) => event.stopPropagation(), onKeyDown: (event: { key: string; preventDefault: () => void; stopPropagation: () => void }) => { event.stopPropagation(); if (event.key === 'Escape') { setEditing(false); return } if (event.key === 'Enter' && !multiline) { event.preventDefault(); save() } } }
  return <span ref={rootRef} className={`pp-inline-edit ${fit ? 'is-fit' : ''} ${className} ${popping ? 'is-save-pop' : ''}`} onAnimationEnd={() => setPopping(false)} onDoubleClick={(event) => { event.stopPropagation(); setDraft(value); setEditing(true) }}>
    <span className={editing ? 'pp-inline-edit-original is-editing' : 'pp-inline-edit-original'}>{editing && fit ? <span className="pp-inline-edit-mirror">{draft || ' '}</span> : children}</span>
    {editing && (multiline ? <textarea {...common} rows={1} /> : <input {...common} />)}
  </span>
}
