import assert from 'node:assert/strict'
import test from 'node:test'
import { board, id, type Card } from '../src/music.ts'
import {
  clearRecords,
  dayNumber,
  defaults,
  emptyRecall,
  intervals,
  load,
  rank,
  rate,
  recallGap,
  recallStats,
  recentLimit,
  record,
  reviewInterval,
  reviewQueue,
  reviews,
  type Profile,
} from '../src/learning.ts'

const card: Card = { skill: 'fret', pos: board('guitar', 6)[0] }
const key = id(card)
const hour = 3600000
const day = 24 * hour
// 2026-01-12 is a Monday.
const monday = new Date(2026, 0, 12, 20).getTime()

type Result = 'solo' | 'hint' | 'miss'
function answer(p: Profile, result: Result, now: number, c = card) {
  return record(p, c, result !== 'miss', result === 'hint', 1000, 1, 10, now).next
}
const memory = (p: Profile) => p.cards[key]
/** Answer on every due date and return the gaps in days. */
function follow(p: Profile, now: number, count: number) {
  const gaps: number[] = []
  for (let i = 0; i < count; i++) {
    p = answer(p, 'solo', now)
    const gap = memory(p).due - dayNumber(now)
    gaps.push(gap)
    now += gap * day
  }
  return { p, gaps, now }
}
function loadFrom(value: unknown) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => JSON.stringify(value) },
  })
  try {
    return load()
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
}

test('間隔は段階と直近の失敗数で決まり、1〜30日に収まる', () => {
  const days = (misses: number) =>
    intervals.map((_, i) => {
      const recent = Array.from({ length: recentLimit }, (_, j) => j >= misses)
      return reviewInterval(i + 1, recent)
    })
  assert.deepEqual(days(0), [1, 3, 7, 14, 30])
  assert.deepEqual(days(1), [1, 2, 5, 11, 23])
  for (const misses of [2, 3, 5]) assert.deepEqual(days(misses), [1, 2, 4, 7, 15])
  // Only the latest answers count.
  assert.equal(reviewInterval(5, [false, false, true, true, true, true, true]), 30)
  assert.equal(reviewInterval(5, []), 30)
})
test('すべて自力正解なら従来と同じ日程', () => {
  assert.deepEqual(follow(defaults().guitar, monday, 7).gaps, [1, 3, 7, 14, 30, 30, 30])
})
test('同じ段階でも失敗の履歴で次の復習日が変わり、正解を続けると回復する', () => {
  const missed = (n: number) => {
    let p = defaults().guitar
    for (let i = 0; i < n; i++) p = answer(p, 'miss', monday + i * 1000)
    return follow(p, monday + hour, 7).gaps
  }
  assert.deepEqual(missed(0), [1, 3, 7, 14, 30, 30, 30])
  assert.deepEqual(missed(1), [1, 2, 5, 11, 30, 30, 30])
  assert.deepEqual(missed(2), [1, 2, 4, 11, 30, 30, 30])
})
test('誤答とヒントは段階を戻して当日復習にし、次の自力正解は翌日', () => {
  for (const result of ['miss', 'hint'] as const) {
    const { p, now } = follow(defaults().guitar, monday, 3)
    const failed = answer(p, result, now)
    assert.deepEqual(
      [memory(failed).stage, memory(failed).due, memory(failed).delayed, rank(memory(failed))],
      [0, dayNumber(now), 0, 1],
    )
    assert.equal(memory(failed).recent.at(-1), false)
    assert.equal(reviews('guitar', failed, dayNumber(now)).length, 1)
    assert.deepEqual(reviewQueue('guitar', failed, now).map(id), [key])
    const again = answer(failed, 'solo', now + 1000)
    assert.deepEqual([memory(again).stage, memory(again).due], [1, dayNumber(now) + 1])
  }
})
test('期限前の追加正解は、予定日・段階・失敗履歴を変えない', () => {
  let p = answer(defaults().guitar, 'miss', monday)
  p = answer(p, 'solo', monday + 1000)
  const { due, stage, recent } = memory(p)
  assert.deepEqual(recent, [false, true])
  for (let i = 0; i < 10; i++) p = answer(p, 'solo', monday + 2000 + i)
  assert.deepEqual([memory(p).due, memory(p).stage, memory(p).recent], [due, stage, recent])
  // A miss before the review date does count.
  p = answer(p, 'miss', monday + 3000)
  assert.deepEqual(memory(p).recent, [false, true, false])
})
test('履歴は直近5件までで、元の記録は書き換えない', () => {
  let p = defaults().guitar
  for (let i = 0; i < 8; i++) p = answer(p, 'miss', monday + i)
  const before = structuredClone(p)
  const next = answer(p, 'solo', monday + 10)
  assert.deepEqual(memory(next).recent, [false, false, false, false, true])
  assert.deepEqual(p, before)
})
test('失敗歴があっても、時間を空けた自力正解で長期定着になる', () => {
  let p = answer(defaults().guitar, 'miss', monday)
  const ranks: number[] = []
  let now = monday + 1000
  for (let i = 0; i < 3; i++) {
    p = answer(p, 'solo', now)
    ranks.push(rank(memory(p)))
    now += (memory(p).due - dayNumber(now)) * day
  }
  assert.deepEqual(ranks, [2, 3, 4])
})

test('仕様の例：翌日は0/1、7日以上は1/1、全体は3/4', () => {
  const tuesday = new Date(2026, 0, 13, 9).getTime()
  let p = answer(defaults().guitar, 'solo', monday)
  p = answer(p, 'hint', tuesday)
  p = answer(p, 'solo', tuesday + 5 * 60000)
  assert.deepEqual(recallStats(p), {
    all: { solo: 2, total: 3 },
    nextDay: { solo: 0, total: 1 },
    afterWeek: { solo: 0, total: 0 },
  })
  p = answer(p, 'solo', tuesday + 5 * 60000 + 7 * day)
  assert.deepEqual(recallStats(p), {
    all: { solo: 3, total: 4 },
    nextDay: { solo: 0, total: 1 },
    afterWeek: { solo: 1, total: 1 },
  })
  // The existing accuracy still includes answers with hints.
  assert.deepEqual([p.hits, p.total], [4, 4])
})
test('翌日は暦の前日かつ12時間以上、7日以上は168時間以上', () => {
  const last = monday
  assert.equal(recallGap(last, last + 12 * hour - 1), undefined)
  assert.equal(recallGap(last, last + 12 * hour), 'nextDay')
  const early = new Date(2026, 0, 12, 1).getTime()
  // 12 hours later but still the same day, then the end of the next day, then two days on.
  assert.equal(recallGap(early, early + 13 * hour), undefined)
  assert.equal(recallGap(early, new Date(2026, 0, 13, 23, 59).getTime()), 'nextDay')
  assert.equal(recallGap(early, new Date(2026, 0, 14).getTime()), undefined)
  assert.equal(recallGap(last, last + 168 * hour - 1), undefined)
  assert.equal(recallGap(last, last + 168 * hour), 'afterWeek')
})
test('初出・時刻の逆転・無効な時刻は遅延区分に入れない', () => {
  for (const last of [undefined, 0, NaN, monday + 1])
    assert.equal(recallGap(last, monday), undefined)
  let p = answer(defaults().guitar, 'solo', monday)
  p = answer(p, 'solo', monday - 10 * day)
  assert.deepEqual(recallStats(p), { ...emptyRecall(), all: { solo: 2, total: 2 } })
})
test('遅延区分は同じ問題どうしで比べ、同日の再回答は最初の1回だけ数える', () => {
  const other: Card = { ...card, skill: 'read' }
  let p = answer(defaults().guitar, 'solo', monday)
  p = answer(p, 'solo', monday + day, other)
  assert.equal(recallStats(p).nextDay.total, 0)
  for (let i = 0; i < 3; i++) p = answer(p, 'miss', monday + day + i)
  assert.deepEqual(recallStats(p).nextDay, { solo: 0, total: 1 })
})
test('分母が0の区分は「—」と表示できる', () => {
  const { nextDay } = recallStats(defaults().guitar)
  assert.equal(rate(nextDay.solo, nextDay.total), '—')
})
test('集計と履歴はギターとベースで分かれ、削除は選んだ楽器だけに効く', () => {
  const data = defaults()
  data.settings.recallDelay = 2000
  data.guitar = answer(data.guitar, 'solo', monday)
  assert.deepEqual(data.bass, defaults().bass)
  data.bass = answer(data.bass, 'miss', monday)
  const next = clearRecords(data, 'guitar')
  assert.deepEqual(next.guitar, defaults().guitar)
  assert.equal(next.bass, data.bass)
  assert.equal(next.settings.recallDelay, 2000)
})

/** Data as saved before these features existed. */
function legacy() {
  const data = defaults()
  data.guitar = follow(data.guitar, monday, 3).p
  data.guitar.tuning = [64, 59, 55, 50, 45, 38]
  const { recallDelay: _d, ...settings } = data.settings
  const strip = ({ recall: _r, ...p }: Profile) => ({
    ...p,
    cards: Object.fromEntries(Object.entries(p.cards).map(([k, { recent: _, ...m }]) => [k, m])),
  })
  return { settings, guitar: strip(data.guitar), bass: strip(data.bass) }
}
test('旧データは不足項目だけを補い、復習日と記録を変えない', () => {
  const old = legacy()
  const data = loadFrom(old)
  assert.deepEqual(data.settings, { ...old.settings, recallDelay: 0 })
  assert.deepEqual(data.guitar, {
    ...old.guitar,
    cards: { [key]: { ...old.guitar.cards[key], recent: [] } },
    recall: emptyRecall(),
  })
  assert.deepEqual(loadFrom(data), data)
  // The saved time of the last answer is used from the first new answer on.
  const p = answer(data.guitar, 'solo', memory(data.guitar).last + 7 * day)
  assert.deepEqual(recallStats(p).afterWeek, { solo: 1, total: 1 })
  assert.deepEqual(recallStats(p).all, { solo: 1, total: 1 })
  assert.equal(memory(p).due, dayNumber(memory(p).last) + 14)
})
test('壊れた新項目だけを初期化し、ほかの記録は残す', () => {
  const good = defaults()
  good.settings.recallDelay = 1000
  good.guitar = follow(answer(good.guitar, 'miss', monday), monday + 1000, 3).p
  assert.deepEqual(loadFrom(good), good)
  for (const recallDelay of [500, '1000', null]) {
    const data = loadFrom({ ...good, settings: { ...good.settings, recallDelay } })
    assert.deepEqual(data, { ...good, settings: { ...good.settings, recallDelay: 0 } })
  }
  const all = { solo: 1, total: 2 }
  for (const recall of [null, 1, {}, { ...emptyRecall(), all: { solo: 3, total: 2 } }, { all }]) {
    const data = loadFrom({ ...good, guitar: { ...good.guitar, recall } })
    assert.deepEqual(data.guitar, { ...good.guitar, recall: emptyRecall() })
  }
  for (const recent of [null, 'x', [1], Array(6).fill(false)]) {
    const cards = { [key]: { ...memory(good.guitar), recent } }
    const data = loadFrom({ ...good, guitar: { ...good.guitar, cards } })
    assert.deepEqual(memory(data.guitar), { ...memory(good.guitar), recent: [] })
  }
})
