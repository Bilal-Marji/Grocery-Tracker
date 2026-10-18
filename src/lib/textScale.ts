// Bounded Dynamic Type: follow the iPhone's text-size setting, but only within a range that keeps
// every screen the same shape (PRODUCT.md: larger text must not cause big layout changes).
// Spacing is in fixed px (index.css), so only type grows.

const MIN_BODY_PX = 17 // iOS default Body size
const MAX_BODY_PX = 21 // about two steps larger, before layouts would need to reflow

export function clampBodySize(systemBodyPx: number): number {
  if (!Number.isFinite(systemBodyPx) || systemBodyPx <= 0) return MIN_BODY_PX
  return Math.min(MAX_BODY_PX, Math.max(MIN_BODY_PX, Math.round(systemBodyPx * 10) / 10))
}

function readSystemBodySize(): number {
  const probe = document.createElement('span')
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;font:-apple-system-body'
  document.body.appendChild(probe)
  const size = parseFloat(getComputedStyle(probe).fontSize)
  probe.remove()
  // Browsers without -apple-system-body ignore the declaration and report the inherited size.
  return probe.style.font ? size : MIN_BODY_PX
}

export function applyBoundedTextScale(): void {
  const apply = () => {
    document.documentElement.style.fontSize = `${clampBodySize(readSystemBodySize())}px`
  }
  apply()
  // iOS re-evaluates -apple-system-body when the user changes text size and returns to the app.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') apply()
  })
}
