import { readPreferences } from './preferences'

export function displayPercent(value: unknown, minimum: number, maximum: number) {
  const parsed = typeof value === 'string' && /^\d+%?$/.test(value) ? Number(value.replace('%', '')) : NaN
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, Math.round(parsed / 5) * 5)) : 100
}
export const interfaceScale = () => displayPercent(readPreferences()['界面大小'], 80, 130) / 100

/** Font sizes in the imported design use px. Measure their unscaled values so
 * text can grow independently without recursively multiplying inherited fonts. */
export function installDisplaySettings() {
  const style = document.createElement('style')
  style.dataset.saturdayDisplay = 'true'
  style.textContent = '[data-saturday-font]{font-size:calc(var(--saturday-font-base) * var(--saturday-font-scale,1))!important}'
  document.head.appendChild(style)
  let fontScale = 1, frame = 0, previousInterface = -1
  const refreshFonts = () => {
    frame = 0
    if (!style.sheet) return
    style.sheet.disabled = true
    // Only text-bearing elements; inherited containers keep the original geometry.
    const elements = Array.from(document.body.querySelectorAll<HTMLElement>('*')).filter(element =>
      element.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
      !['SCRIPT', 'STYLE', 'CANVAS'].includes(element.tagName) &&
      (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'OPTION'].includes(element.tagName) ||
        Array.from(element.childNodes).some(node => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim())),
    )
    const sizes = fontScale === 1 ? [] : elements.map(element => getComputedStyle(element).fontSize)
    elements.forEach((element, index) => {
      if (fontScale === 1) { element.removeAttribute('data-saturday-font'); return }
      if (element.style.getPropertyValue('--saturday-font-base') !== sizes[index]) element.style.setProperty('--saturday-font-base', sizes[index])
      if (!element.hasAttribute('data-saturday-font')) element.setAttribute('data-saturday-font', '')
    })
    style.sheet.disabled = false
    document.documentElement.style.setProperty('--saturday-font-scale', String(fontScale))
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(refreshFonts) }
  const apply = () => {
    const preferences = readPreferences()
    fontScale = displayPercent(preferences['字体大小'], 85, 140) / 100
    const scale = interfaceScale()
    if (previousInterface !== scale) {
      previousInterface = scale
      const bridge = (window as unknown as { webkit?: { messageHandlers?: { saturday?: { postMessage: (body: unknown) => void } } } }).webkit?.messageHandlers?.saturday
      bridge?.postMessage({ action: 'displayScale', value: scale })
      document.documentElement.dataset.interfaceScale = String(scale)
    }
    schedule()
  }
  const observer = new MutationObserver(schedule)
  // Do not observe our own font attributes or style writes.
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] })
  window.addEventListener('saturday-preferences', apply)
  window.addEventListener('resize', schedule)
  apply()
  return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('saturday-preferences', apply); window.removeEventListener('resize', schedule); style.remove() }
}
