import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { recallWait, startRecallClock } from '../src/useRecallDelay.ts'

class FakePage extends EventTarget {
  hidden = false
  listeners = 0
  addEventListener(...args: Parameters<EventTarget['addEventListener']>) {
    this.listeners++
    super.addEventListener(...args)
  }
  removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) {
    this.listeners--
    super.removeEventListener(...args)
  }
  show(visible: boolean) {
    this.hidden = !visible
    this.dispatchEvent(new Event('visibilitychange'))
  }
}
function setup(t: TestContext, delay: number, hidden = false) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const page = new FakePage()
  page.hidden = hidden
  const state = { ready: 0 }
  const start = () =>
    startRecallClock({
      delay,
      page: page as unknown as Document,
      onReady: () => state.ready++,
      now: () => Date.now(),
    })
  return { page, state, start, clock: start(), tick: (ms: number) => t.mock.timers.tick(ms) }
}

test('待機中の経過時間は0で、待ち終わってから回答時間を数える', (t) => {
  const { clock, state, tick } = setup(t, 1000)
  tick(999)
  assert.deepEqual([state.ready, clock.elapsedMs()], [0, 0])
  tick(1)
  assert.deepEqual([state.ready, clock.elapsedMs()], [1, 0])
  tick(700)
  assert.deepEqual([state.ready, clock.elapsedMs()], [1, 700])
})
test('待ち時間なしでは最初から数え、表示の通知はしない', (t) => {
  const { clock, state, tick } = setup(t, 0)
  tick(300)
  clock.reveal()
  tick(200)
  assert.deepEqual([state.ready, clock.elapsedMs()], [0, 500])
})
test('早く表示しても通知は一度だけで、その時点から数える', (t) => {
  const { clock, state, tick } = setup(t, 2000)
  tick(400)
  clock.reveal()
  clock.reveal()
  assert.deepEqual([state.ready, clock.elapsedMs()], [1, 0])
  tick(5000)
  assert.deepEqual([state.ready, clock.elapsedMs()], [1, 5000])
})
test('待機中も回答中も、一時停止の間は止まり続きから数える', (t) => {
  const { clock, state, tick } = setup(t, 1000)
  tick(600)
  clock.setPaused(true)
  tick(9000)
  clock.setPaused(false)
  tick(399)
  assert.equal(state.ready, 0)
  tick(1)
  assert.equal(state.ready, 1)
  tick(250)
  clock.setPaused(true)
  tick(9000)
  assert.equal(clock.elapsedMs(), 250)
  clock.setPaused(false)
  tick(50)
  assert.equal(clock.elapsedMs(), 300)
})
test('中止確認と非表示が重なっても二重に数えず、両方が解けるまで動かない', (t) => {
  for (const pauseFirst of [true, false]) {
    for (const resumeFirst of [true, false]) {
      const { clock, page, tick } = setup(t, 0)
      const stop = [() => clock.setPaused(true), () => page.show(false)]
      const go = [() => clock.setPaused(false), () => page.show(true)]
      tick(100)
      stop[pauseFirst ? 0 : 1]()
      tick(1000)
      stop[pauseFirst ? 1 : 0]()
      tick(1000)
      go[resumeFirst ? 0 : 1]()
      tick(1000)
      assert.equal(clock.elapsedMs(), 100)
      go[resumeFirst ? 1 : 0]()
      tick(20)
      assert.equal(clock.elapsedMs(), 120)
      clock.stop()
      t.mock.timers.reset()
    }
  }
})
test('同じ停止や再開の通知が続いても計測は変わらない', (t) => {
  const { clock, page, state, tick } = setup(t, 1000)
  tick(500)
  clock.setPaused(false)
  page.show(true)
  tick(499)
  assert.equal(state.ready, 0)
  tick(1)
  assert.equal(state.ready, 1)
  clock.setPaused(true)
  clock.setPaused(true)
  tick(100)
  clock.setPaused(false)
  tick(10)
  assert.equal(clock.elapsedMs(), 10)
})
test('非表示のまま始まった場合は、表示されてから待ち始める', (t) => {
  const { page, state, tick } = setup(t, 1000, true)
  tick(5000)
  page.show(true)
  tick(999)
  assert.equal(state.ready, 0)
  tick(1)
  assert.equal(state.ready, 1)
})
test('一時停止中に表示しても、再開するまで回答時間は進まない', (t) => {
  const { clock, state, tick } = setup(t, 1000)
  clock.setPaused(true)
  clock.reveal()
  tick(3000)
  assert.deepEqual([state.ready, clock.elapsedMs()], [1, 0])
  clock.setPaused(false)
  tick(40)
  assert.equal(clock.elapsedMs(), 40)
})
test('終了後はタイマーとイベントが残らず、計測値は固定される', (t) => {
  const { clock, page, state, tick } = setup(t, 1000)
  tick(500)
  clock.stop()
  assert.equal(page.listeners, 0)
  page.show(false)
  page.show(true)
  clock.setPaused(true)
  clock.setPaused(false)
  clock.reveal()
  tick(5000)
  assert.deepEqual([state.ready, clock.elapsedMs()], [0, 0])
})
test('回答後は計測値が増えない', (t) => {
  const { clock, tick } = setup(t, 0)
  tick(800)
  clock.stop()
  clock.setPaused(true)
  clock.setPaused(false)
  tick(5000)
  assert.equal(clock.elapsedMs(), 800)
})
test('続けて出題しても、次の問題は待ち時間を最初から数える', (t) => {
  const { clock, page, state, start, tick } = setup(t, 1000)
  tick(900)
  clock.stop()
  const next = start()
  tick(999)
  assert.deepEqual([state.ready, page.listeners], [0, 1])
  tick(1)
  tick(5)
  assert.deepEqual([state.ready, clock.elapsedMs(), next.elapsedMs()], [1, 0, 5])
})
test('指板をタップする問題だけは待ち時間なし', () => {
  for (const skill of ['fret', 'read', 'toStaff'] as const)
    assert.equal(recallWait({ skill }, 2000), 2000)
  assert.equal(recallWait({ skill: 'toBoard' }, 2000), 0)
  assert.equal(recallWait({ skill: 'fret' }, 0), 0)
})
