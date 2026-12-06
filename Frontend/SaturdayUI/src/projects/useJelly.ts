import { createElement, type ReactNode, useEffect, useLayoutEffect, useRef } from 'react'
import { animate, motionValue, useReducedMotion, type MotionValue } from 'motion/react'

// 与「全部 / 进行中 / 已完成」JellyRadio 相同的果冻弹簧：选中项鼓起，其余让开并略缩，按距离错开
type Mv = { x: MotionValue<number>; sx: MotionValue<number>; sy: MotionValue<number> }
type Options = { axis?: 'x' | 'y'; swell?: number; barge?: number; shrink?: number; jelly?: number; bounce?: number; stagger?: number; stiffness?: number }

const spring = (k: number, m: number, bounce: number) => ({ type: 'spring' as const, stiffness: k, damping: 2 * Math.sqrt(k * m) * (1 - bounce), mass: m })

export function useJelly(count: number, active: number, options: Options = {}) {
  const { axis = 'x', swell = 0.2, barge = 6, shrink = 0.05, jelly = 1, bounce = 0.25, stagger = 22, stiffness = 580 } = options
  const reduce = useReducedMotion()
  const mvs = useRef<Mv[]>([])
  const els = useRef<(HTMLElement | null)[]>([])
  const applied = useRef(active)
  const mvFor = (i: number) => (mvs.current[i] ??= { x: motionValue(0), sx: motionValue(1), sy: motionValue(1) })

  const apply = (sel: number, instant: boolean) => {
    const el = els.current[sel]
    const size = el ? (axis === 'x' ? el.offsetWidth : el.offsetHeight) : 0
    const push = (size * swell) / 2 + barge
    for (let i = 0; i < count; i++) {
      const mv = mvFor(i)
      const far = Math.abs(i - sel)
      const offset = sel < 0 ? 0 : Math.sign(i - sel) * push
      const s = sel < 0 ? 1 : i === sel ? 1 + swell : 1 - shrink
      if (instant || reduce) { mv.x.jump(offset); mv.sx.jump(s); mv.sy.jump(s); continue }
      const k = stiffness * (1 - 0.12 * Math.min(far, 3))
      const delay = (far * stagger) / 1000
      animate(mv.x, offset, { ...spring(k, 0.9, bounce), delay })
      animate(mv.sx, s, { ...spring(k * (1 + 0.24 * jelly), 0.9 - 0.1 * jelly, Math.min(0.85, bounce + 0.3 * jelly)), delay })
      animate(mv.sy, s, { ...spring(k * (1 - 0.14 * jelly), 0.9 + 0.05 * jelly, bounce), delay: delay + 0.05 * jelly })
    }
  }

  useLayoutEffect(() => {
    for (let i = 0; i < count; i++) mvFor(i)
    const unsubs = mvs.current.slice(0, count).flatMap((mv, i) => {
      const write = () => {
        const el = els.current[i]
        if (!el) return
        const t = axis === 'x' ? `translateX(${mv.x.get()}px)` : `translateY(${mv.x.get()}px)`
        el.style.transform = `${t} scale(${mv.sx.get()}, ${mv.sy.get()})`
      }
      write()
      return [mv.x.on('change', write), mv.sx.on('change', write), mv.sy.on('change', write)]
    })
    apply(applied.current, true)
    return () => unsubs.forEach((u) => u())
  }, [count, axis]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (applied.current === active) return
    applied.current = active
    apply(active, false)
  }, [active]) // eslint-disable-line react-hooks/exhaustive-deps

  return (i: number) => (el: HTMLElement | null) => {
    els.current[i] = el
    const mv = mvs.current[i]
    if (el && mv) el.style.transform = `${axis === 'x' ? 'translateX' : 'translateY'}(${mv.x.get()}px) scale(${mv.sx.get()}, ${mv.sy.get()})`
  }
}

// 点击时整块果冻回弹：按下压扁，松开后横竖两向错开回弹几下；悬停无效果
export function JellyPress({ className = '', children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const sx = useRef(motionValue(1)).current
  const sy = useRef(motionValue(1)).current
  useLayoutEffect(() => {
    const write = () => { if (ref.current) ref.current.style.transform = `scale(${sx.get()}, ${sy.get()})` }
    const a = sx.on('change', write)
    const b = sy.on('change', write)
    return () => { a(); b() }
  }, [sx, sy])
  const press = () => {
    if (reduce) return
    animate(sx, 0.95, { type: 'spring', stiffness: 900, damping: 40 })
    animate(sy, 0.95, { type: 'spring', stiffness: 900, damping: 40 })
  }
  const release = () => {
    if (reduce) return
    sx.set(sx.get()); animate(sx, 1, { ...spring(520, 0.9, 0.55), velocity: 1.6 })
    animate(sy, 1, { ...spring(420, 0.95, 0.6), delay: 0.04 })
  }
  return createElement('div', { ref, className: `pp-jelly-press ${className}`, onPointerDown: press, onPointerUp: release, onPointerLeave: (e: { buttons: number }) => { if (e.buttons) release() } }, children)
}
