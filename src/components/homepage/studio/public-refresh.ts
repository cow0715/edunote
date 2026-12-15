// Back/forward cache restoration can trigger both events before the next paint.
export function onSiteReturn(refresh: () => void) {
  let frame: number | undefined
  function schedule() {
    if (frame !== undefined) return
    frame = window.requestAnimationFrame(() => {
      frame = undefined
      refresh()
    })
  }
  function visible() {
    if (document.visibilityState === 'visible') schedule()
  }
  function restored(event: PageTransitionEvent) {
    if (event.persisted) schedule()
  }
  document.addEventListener('visibilitychange', visible)
  window.addEventListener('pageshow', restored)
  return () => {
    if (frame !== undefined) window.cancelAnimationFrame(frame)
    document.removeEventListener('visibilitychange', visible)
    window.removeEventListener('pageshow', restored)
  }
}
