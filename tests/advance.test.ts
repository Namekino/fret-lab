import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { scheduleAdvance } from '../src/useAdvance.ts'

class FakePage extends EventTarget {
  hidden = false
  show(visible: boolean) {
    this.hidden = !visible
    this.dispatchEvent(new Event('visibilitychange'))
  }
}
function setup(t: TestContext, hidden = false) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const page = new FakePage()
  page.hidden = hidden
  const state = { calls: 0 }
  const stop = scheduleAdvance(500, page as unknown as Document, () => state.calls++)
  return { page, state, stop, tick: (ms: number) => t.mock.timers.tick(ms) }
}

test('待ち時間の後に一度だけ進む', (t) => {
  const { page, state, tick } = setup(t)
  tick(499)
  assert.equal(state.calls, 0)
  tick(1)
  assert.equal(state.calls, 1)
  page.show(false)
  page.show(true)
  tick(2000)
  assert.equal(state.calls, 1)
})
test('手動で進んだ時や終了時は取り消す', (t) => {
  const { page, state, stop, tick } = setup(t)
  tick(300)
  stop()
  page.show(true)
  tick(2000)
  assert.equal(state.calls, 0)
})
test('非表示の間は止まり、戻ると待ち時間を最初から数える', (t) => {
  const { page, state, tick } = setup(t)
  tick(400)
  page.show(false)
  tick(5000)
  assert.equal(state.calls, 0)
  page.show(true)
  tick(499)
  assert.equal(state.calls, 0)
  tick(1)
  assert.equal(state.calls, 1)
})
test('非表示で始まった場合は表示されるまで待つ', (t) => {
  const { page, state, tick } = setup(t, true)
  tick(5000)
  assert.equal(state.calls, 0)
  page.show(true)
  tick(500)
  assert.equal(state.calls, 1)
})
