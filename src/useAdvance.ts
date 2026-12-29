import { useLayoutEffect, useRef } from 'react'

type Page = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>

/**
 * Call onNext once after the delay, counting only while the page is visible.
 * Returning to the page restarts the full delay so the answer can be read again.
 */
export function scheduleAdvance(delay: number, page: Page, onNext: () => void) {
  let timer: ReturnType<typeof setTimeout> | undefined
  function clear() {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  function stop() {
    clear()
    page.removeEventListener('visibilitychange', sync)
  }
  function sync() {
    clear()
    if (page.hidden) return
    timer = setTimeout(() => {
      timer = undefined
      stop()
      onNext()
    }, delay)
  }
  page.addEventListener('visibilitychange', sync)
  sync()
  return stop
}

export function useAdvance(
  delay: 0 | 500 | 1000,
  enabled: boolean,
  paused: boolean,
  onNext: () => void,
): void {
  const latest = useRef(onNext)
  // Rerenders update the callback without restarting the timer.
  useLayoutEffect(() => {
    latest.current = onNext
  })
  useLayoutEffect(() => {
    if (!delay || !enabled || paused) return
    return scheduleAdvance(delay, document, () => latest.current())
  }, [delay, enabled, paused])
}
