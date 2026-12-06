import { useEffect } from 'react'

const popovers = '.saturday-dropdown-menu,.deadline-editor,.event-time-picker'
export function visibleElements(selector: string) {
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).filter(el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden')
}
const nestedClicks = new WeakMap<Event, boolean>()
/** Snapshot before React closes an inner popup; the same click cannot close its parent. */
export function installOutsideClicks(outside: (event: Event) => void) {
  const snapshot = (event: Event) => {
    if (!nestedClicks.has(event)) nestedClicks.set(event, visibleElements(popovers).length > 0)
  }
  const pointer = (event: Event) => {
    snapshot(event)
    if (!nestedClicks.get(event)) outside(event)
  }
  const native = (event: Event) => {
    snapshot(event)
    window.dispatchEvent(new Event('saturday-dismiss-popovers'))
    if (!nestedClicks.get(event)) outside(event)
  }
  window.addEventListener('pointerdown', snapshot, true)
  window.addEventListener('pointerdown', pointer)
  window.addEventListener('saturday-outside-click', native)
  return () => {
    window.removeEventListener('pointerdown', snapshot, true)
    window.removeEventListener('pointerdown', pointer)
    window.removeEventListener('saturday-outside-click', native)
  }
}
export function useNativePopoverDismiss(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    window.addEventListener('saturday-dismiss-popovers', close)
    return () => window.removeEventListener('saturday-dismiss-popovers', close)
  }, [open, close])
}
