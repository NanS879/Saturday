import { type ReactNode, useEffect, useState } from 'react'
import { Icon } from './icons'

export function Chip({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'green' | 'yellow' | 'red' | 'dark' | 'soft'
}) {
  return <span className={`pp-chip pp-chip-${tone}`}>{children}</span>
}

export function Empty({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="pp-empty">
      <span className="pp-empty-mark" aria-hidden="true" />
      <strong>{title}</strong>
      <p>{body}</p>
      {action}
    </div>
  )
}

export function Loading({ title, steps, interval = 650 }: { title: string; steps: string[]; interval?: number }) {
  const [step, setStep] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setStep((s) => Math.min(s + 1, steps.length - 1)), interval)
    return () => window.clearInterval(timer)
  }, [steps.length, interval])
  return (
    <div className="pp-loading" role="status">
      <span className="pp-lattice" aria-hidden="true">{Array.from({length:9},(_,index)=><i key={index}/>)}</span>
      <strong>{title}</strong>
      <ol>
        {steps.map((item, index) => (
          <li key={item} className={index < step ? 'is-done' : index === step ? 'is-current' : ''}>
            {item}
          </li>
        ))}
      </ol>
    </div>
  )
}

export function SectionHead({
  title,
  hint,
  actions,
}: {
  title: string
  hint?: string
  actions?: ReactNode
}) {
  return (
    <header className="pp-section-head">
      <div>
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
      </div>
      {actions && <div className="pp-section-actions">{actions}</div>}
    </header>
  )
}

export function Check({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: () => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`pp-check ${checked ? 'is-checked' : ''}`}
      onClick={(event) => {
        event.stopPropagation()
        onChange()
      }}
    />
  )
}

export function Dots({ total, done, onChange }: { total: number; done: number; max?: number; onChange?: (value: number) => void }) {
  const count = 5
  const filled = total ? Math.round((done / total) * count) : 0
  return (
    <span className={`pp-dots ${onChange ? 'is-interactive' : ''}`} role={onChange ? 'slider' : undefined} tabIndex={onChange ? 0 : undefined} aria-label={`已完成 ${done} / ${total} 项`} aria-valuemin={onChange ? 0 : undefined} aria-valuemax={onChange ? total : undefined} aria-valuenow={onChange ? done : undefined} onClick={onChange ? (event) => event.stopPropagation() : undefined} onPointerDown={onChange ? (event) => event.stopPropagation() : undefined} onKeyDown={onChange ? (event) => { if (event.key === 'ArrowRight' || event.key === 'ArrowUp') { event.preventDefault(); onChange(Math.min(total, done + 1)) } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') { event.preventDefault(); onChange(Math.max(0, done - 1)) } } : undefined}>
      {Array.from({ length: count }, (_, index) => (
        <i key={index} className={index < filled ? 'is-on' : ''} onClick={onChange ? (event) => { event.stopPropagation(); onChange(Math.round((index + 1) / count * total)) } : undefined} />
      ))}
    </span>
  )
}

export function Tile({
  tone = 'white',
  notch,
  className = '',
  label,
  onClick,
  children,
}: {
  tone?: 'white' | 'black' | 'gray'
  notch?: { label: string; onClick: () => void }
  className?: string
  label?: string
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <div
      className={`pp-tile pp-tile-${tone} ${notch ? 'has-notch' : ''} ${onClick ? 'is-clickable' : ''} ${className}`}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={label}
      onClick={onClick}
      onKeyDown={onClick ? (event) => event.key === 'Enter' && event.target === event.currentTarget && onClick() : undefined}
    >
      <span className="pp-tile-bg" aria-hidden="true" />
      {notch && (
        <button
          type="button"
          className="pp-tile-notch"
          aria-label={notch.label}
          onClick={(event) => {
            event.stopPropagation()
            notch.onClick()
          }}
        >
          <Icon name="arrow" size={15} />
        </button>
      )}
      <div className="pp-tile-body">{children}</div>
    </div>
  )
}
