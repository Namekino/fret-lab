import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { Question, RecallDelay } from './learning.ts'

type Page = Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>
type ClockOptions = {
  delay: number
  page: Page
  /** Called at most once, and never when there is no delay. */
  onReady: () => void
  now?: () => number
}
export type RecallClock = ReturnType<typeof startRecallClock>

/**
 * Times one question: first the wait before the choices appear, then the answer.
 * Both stop while paused or hidden and carry on from where they were.
 */
export function startRecallClock({
  delay,
  page,
  onReady,
  now = () => performance.now(),
}: ClockOptions) {
  let ready = delay <= 0
  let paused = false
  let stopped = false
  /** Time spent in the current phase, up to `since` when running. */
  let spent = 0
  let since: number | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  function halt() {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    if (since !== undefined) spent += now() - since
    since = undefined
  }
  // Pausing and hiding both end up here, so overlapping stops count once.
  function sync() {
    const run = !stopped && !paused && !page.hidden
    if (run === (since !== undefined)) return
    if (!run) return halt()
    since = now()
    if (!ready) timer = setTimeout(reveal, Math.max(0, delay - spent))
  }
  function reveal() {
    if (ready || stopped) return
    halt()
    ready = true
    spent = 0
    sync()
    onReady()
  }
  page.addEventListener('visibilitychange', sync)
  sync()
  return {
    reveal,
    setPaused(value: boolean) {
      paused = value
      sync()
    },
    /** Milliseconds since an answer became possible, or 0 while waiting. */
    elapsedMs() {
      if (!ready) return 0
      return spent + (since === undefined ? 0 : now() - since)
    },
    /** Drops the timer and listener. The time measured so far stays readable. */
    stop() {
      stopped = true
      halt()
      page.removeEventListener('visibilitychange', sync)
    },
  }
}

/** Questions answered on the fretboard have no choices to hold back. */
export const recallWait = ({ skill }: Pick<Question, 'skill'>, delay: RecallDelay): RecallDelay =>
  skill === 'toBoard' ? 0 : delay

type Options = {
  /** The object held in state. A new object is a new question, even with equal contents. */
  question: Question
  delay: RecallDelay
  paused: boolean
  answered: boolean
}
export function useRecallDelay({ question, delay, paused, answered }: Options) {
  const wait = recallWait(question, delay)
  // Remember which question was revealed, so a new one is never ready for a frame.
  const [revealed, setRevealed] = useState<Question>()
  const current = useRef<{ question: Question; clock: RecallClock }>(undefined)
  useLayoutEffect(() => {
    const clock = startRecallClock({
      delay: wait,
      page: document,
      onReady: () => setRevealed(question),
    })
    current.current = { question, clock }
    return () => clock.stop()
  }, [question, wait])
  useLayoutEffect(() => {
    current.current?.clock.setPaused(paused)
  }, [question, wait, paused])
  useLayoutEffect(() => {
    if (answered) current.current?.clock.stop()
  }, [question, wait, answered])
  // Callbacks kept from an earlier question must not act on the current one.
  const reveal = useCallback(() => {
    if (current.current?.question === question) current.current.clock.reveal()
  }, [question])
  const elapsedMs = useCallback(
    () => (current.current?.question === question ? current.current.clock.elapsedMs() : 0),
    [question],
  )
  return { ready: !wait || answered || revealed === question, reveal, elapsedMs }
}
