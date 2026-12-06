import type { ReactNode } from 'react'
declare const Shredder: <T extends { id: string | number }>(props: {
  items: T[]
  renderItem: (item: T, index: number) => ReactNode
  onShred?: (item: T) => void
  onReorder?: (items: T[]) => void
  width?: number
  height?: number
  feedSpeed?: number
  bite?: number
  noShred?: boolean
  gap?: number
  inset?: number
  stripWidth?: number
  curl?: number
  autoAnimate?: boolean
  loop?: boolean
  loopAfterDelete?: boolean
  fallHeight?: number
  className?: string
}) => ReactNode
export default Shredder
