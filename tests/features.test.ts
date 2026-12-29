import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import {
  board,
  correct,
  id,
  isNatural,
  tunings,
  validStrings,
  validTuning,
  type Card,
  type Instrument,
  type Mode,
} from '../src/music.ts'
import {
  clearRecords,
  dayNumber,
  defaults,
  draw,
  load,
  pool,
  question,
  record,
  reviewQueue,
  reviews,
  type Profile,
} from '../src/learning.ts'

const day = 86400000
const start = new Date(2026, 0, 10, 12).getTime()
const instruments: Instrument[] = ['guitar', 'bass']
const modes: Mode[] = ['auto', 'fret', 'read', 'link']

function seed(t: TestContext) {
  let x = 1234
  t.mock.method(Math, 'random', () => {
    x = (x * 1664525 + 1013904223) % 2 ** 32
    return x / 2 ** 32
  })
}
function loadFrom(value: unknown) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: () => (typeof value === 'string' ? value : JSON.stringify(value)) },
  })
  try {
    return load()
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
}
function legacy() {
  const { settings, guitar, bass } = defaults()
  const { lefty: _l, advance: _a, ...oldSettings } = settings
  const strip = ({ tuning: _t, activeStrings: _s, ...rest }: Profile) => rest
  const card: Card = { skill: 'fret', pos: board('guitar', 6)[0] }
  const used = strip(record(guitar, card, true, false, 2000, 1, 10, start).next)
  used.days = { [dayNumber(start)]: { total: 1, hits: 1 } }
  return { settings: { ...oldSettings, jp: true, volume: 20 }, guitar: used, bass: strip(bass) }
}

test('旧データに新しい設定を補い、学習記録は変えない', () => {
  const old = legacy()
  const data = loadFrom(old)
  assert.deepEqual(data.settings, { ...old.settings, lefty: false, advance: 0 })
  assert.deepEqual(data.guitar, { ...old.guitar, tuning: [], activeStrings: [] })
  assert.deepEqual(data.bass, { ...old.bass, tuning: [], activeStrings: [] })
})
test('保存済みの新しい設定を復元し、不正値だけ標準に戻す', () => {
  const data = defaults()
  data.settings.lefty = true
  data.settings.advance = 500
  data.guitar.tuning = [64, 59, 55, 50, 45, 38]
  data.guitar.activeStrings = [6]
  assert.deepEqual(loadFrom(data), data)
  const bad = {
    ...data,
    settings: { ...data.settings, lefty: 'yes', advance: 700 },
    guitar: { ...data.guitar, strings: 9, xp: 70, tuning: [1], activeStrings: [0] },
  }
  const fixed = loadFrom(bad)
  assert.equal(fixed.settings.lefty, false)
  assert.equal(fixed.settings.advance, 0)
  assert.deepEqual(fixed.guitar, { ...defaults().guitar, xp: 70 })
  assert.deepEqual(loadFrom('{broken'), defaults())
  assert.deepEqual(loadFrom('null'), defaults())
})
test('回答時間は新しい日だけ集計し、旧形式の日には付けない', () => {
  const card: Card = { skill: 'fret', pos: board('guitar', 6)[0] }
  const today = dayNumber(start)
  let p = defaults().guitar
  p = record(p, card, true, false, 2000, 1, 10, start).next
  p = record(p, card, false, false, 3000, 0, 10, start).next
  assert.deepEqual(p.days[today], { total: 2, hits: 1, ms: 5000 })
  p.days = { [today]: { total: 4, hits: 2 } }
  p = record(p, card, true, false, 2000, 1, 10, start).next
  assert.deepEqual(p.days[today], { total: 5, hits: 3 })
  p = record(p, card, true, false, 1500, 1, 10, start + day).next
  assert.deepEqual(p.days[today + 1], { total: 1, hits: 1, ms: 1500 })
})

test('チューニングを指板・出題・正解位置に反映する', () => {
  assert.deepEqual(board('guitar', 6, []), board('guitar', 6))
  const tuning = [64, 59, 55, 50, 45, 38]
  const all = board('guitar', 6, tuning)
  assert.equal(all.length, 78)
  assert.deepEqual(all[65], { string: 6, fret: 0, midi: 38 })
  const p = { ...defaults().guitar, tuning, activeStrings: [6], range: 12 }
  const cards = pool('guitar', p)
  assert.ok(cards.some((c) => c.pos.midi === 38))
  assert.ok(cards.every((c) => c.pos.string === 6))
  // Every position of the same pitch counts, including those on inactive strings.
  const d3 = cards.find((c) => c.skill === 'toBoard' && c.pos.midi === 50)!
  const right = all.filter((x) => correct(d3, x.midi))
  assert.deepEqual(
    right.map((x) => [x.string, x.fret]),
    [
      [4, 0],
      [5, 5],
      [6, 12],
    ],
  )
})
test('チューニングと弦の指定を検証する', () => {
  assert.ok(validTuning([], 6))
  assert.ok(validTuning([84, 60, 50, 12], 4))
  for (const bad of [
    [60, 60, 50, 40],
    [40, 50, 60, 70],
    [85, 60, 50, 40],
    [60, 50, 40, 11],
    [60, 50, 40.5, 30],
    [60, 50, 40],
    null,
  ])
    assert.equal(validTuning(bad, 4), false)
  assert.ok(validStrings([], 4))
  assert.ok(validStrings([4, 1], 4))
  for (const bad of [[0], [5], [1, 1], ['1'], null]) assert.equal(validStrings(bad, 4), false)
})
test('どの1弦だけを選んでも全モードで出題できる', () => {
  for (const inst of instruments) {
    for (const strings of Object.keys(tunings[inst]).map(Number)) {
      const high = Array.from({ length: strings }, (_, i) => 84 - i)
      const low = Array.from({ length: strings }, (_, i) => 11 + strings - i)
      for (const tuning of [[], high, low]) {
        for (const string of Array.from({ length: strings }, (_, i) => i + 1)) {
          for (const range of [0, 3, 12]) {
            const p = { ...defaults()[inst], strings, tuning, range, activeStrings: [string] }
            for (const mode of modes) {
              const first = draw(inst, p, mode, [])
              const next = draw(inst, p, mode, [{ card: first, solo: false }])
              for (const q of [first, next]) {
                assert.equal(q.pos.string, string)
                assert.equal(new Set(q.choices).size, 3)
                assert.ok(q.choices.includes(q.pos.midi) && Math.min(...q.choices) >= 0)
              }
            }
          }
        }
      }
    }
  }
  // Strings that no longer exist fall back to all of them.
  const stale = { ...defaults().guitar, activeStrings: [8] }
  assert.deepEqual(pool('guitar', stale), pool('guitar', defaults().guitar))
})
test('弦の絞り込みを復習にも反映する', () => {
  let p = defaults().guitar
  const cards = pool('guitar', p).filter((c) => c.skill === 'fret' && c.pos.fret === 0)
  for (const c of cards) p = record(p, c, false, false, 1000, 0, 10, start).next
  p.activeStrings = [2]
  for (const found of [reviews('guitar', p, dayNumber(start)), reviewQueue('guitar', p, start)]) {
    assert.equal(found.length, 1)
    assert.equal(found[0].pos.string, 2)
  }
})

test('五線譜の選択肢は正解の高さの順位が偏らず、時々オクターブ違いを含む', (t) => {
  seed(t)
  const n = 3000
  for (const chromatic of [false, true]) {
    for (const midi of [59, 60, 64, 65]) {
      const card: Card = { skill: 'toStaff', pos: { string: 3, fret: 5, midi } }
      const places = [0, 0, 0]
      let octaves = 0
      for (let i = 0; i < n; i++) {
        const q = question(card, chromatic)
        assert.equal(new Set(q.choices).size, 3)
        assert.equal(q.choices.filter((x) => correct(card, x)).length, 1)
        assert.ok(chromatic || (!q.flat && q.choices.every(isNatural)))
        places[q.choices.toSorted((a, b) => a - b).indexOf(midi)]++
        if (q.choices.some((x) => Math.abs(x - midi) === 12)) octaves++
      }
      for (const count of places) assert.ok(count > n * 0.25 && count < n * 0.42, String(places))
      assert.ok(octaves > n * 0.1 && octaves < n * 0.3, String(octaves))
    }
  }
})
test('苦手な音を誤答の選択肢に出やすくする', (t) => {
  seed(t)
  const card: Card = { skill: 'toStaff', pos: { string: 3, fret: 5, midi: 60 } }
  const missed: Card = { skill: 'read', pos: { string: 2, fret: 5, midi: 64 } }
  const p = record(defaults().guitar, missed, false, false, 1000, 0, 10).next
  const count = (profile?: Profile) =>
    Array.from({ length: 2000 }, () => question(card, false, profile)).filter((q) =>
      q.choices.includes(64),
    ).length
  const normal = count()
  assert.ok(count(p) > normal * 1.2)
})
test('派生音は範囲の設定にかかわらず半音の選択肢にする', () => {
  const q = question({ skill: 'toStaff', pos: { string: 1, fret: 2, midi: 66 } }, false)
  assert.equal(q.chromatic, true)
  assert.ok(q.choices.includes(66))
})

test('復習キューは誤答、期限切れ、正答率の低い問題の順', () => {
  let p = defaults().guitar
  const [due, missed, weak, fine, unseen] = pool('guitar', p)
  const now = start + 10 * day
  p = record(p, due, true, false, 1000, 1, 10, start).next
  p = record(p, missed, false, false, 1000, 0, 10, now).next
  for (const hit of [false, false, true]) p = record(p, weak, hit, false, 1000, 0, 10, now).next
  p = record(p, fine, true, false, 1000, 1, 10, now).next
  assert.deepEqual(reviewQueue('guitar', p, now).map(id), [missed, due, weak].map(id))
  assert.equal(p.cards[id(unseen)], undefined)
  assert.deepEqual(reviewQueue('guitar', defaults().guitar), [])
})
test('復習キューは重複なしで10問まで', () => {
  let p = defaults().bass
  for (const c of pool('bass', p)) p = record(p, c, false, false, 1000, 0, 10, start).next
  const queue = reviewQueue('bass', p, start)
  assert.equal(queue.length, 10)
  assert.equal(new Set(queue.map(id)).size, 10)
})

test('♯・♭の有無は範囲や進み具合より優先し、自動では従来どおり', () => {
  for (const inst of instruments) {
    for (const range of [0, 3, 5, 8, 12]) {
      const p = { ...defaults()[inst], range }
      const sharps = (accidentals: Profile['accidentals']) =>
        pool(inst, { ...p, accidentals }).some((c) => !isNatural(c.pos.midi))
      assert.equal(sharps('off'), false)
      assert.equal(sharps('on'), true)
      assert.equal(sharps('auto'), range >= 8)
      for (const mode of modes) {
        for (let i = 0; i < 40; i++) {
          const q = draw(inst, { ...p, accidentals: 'off' }, mode, [])
          assert.ok(!q.chromatic && !q.flat && q.choices.every(isNatural))
        }
      }
    }
  }
})
test('♯・♭なしでは弦を1本に絞っても出題でき、復習にも♯・♭が出ない', () => {
  let p: Profile = { ...defaults().guitar, range: 3, accidentals: 'on' }
  for (const c of pool('guitar', p)) p = record(p, c, false, false, 1000, 0, 10, start).next
  assert.ok(reviews('guitar', p).some((c) => !isNatural(c.pos.midi)))
  p.accidentals = 'off'
  assert.ok(reviews('guitar', p).every((c) => isNatural(c.pos.midi)))
  assert.ok(reviewQueue('guitar', p).every((c) => isNatural(c.pos.midi)))
  for (let string = 1; string <= 6; string++)
    assert.ok(pool('guitar', { ...p, activeStrings: [string] }).length > 0)
})
test('成績の削除は選んだ楽器の記録だけを消し、設定を残す', () => {
  const data = defaults()
  const kept = { tuning: [64, 59, 55, 50, 45, 38], activeStrings: [1, 6], range: 5 }
  data.guitar = { ...data.guitar, ...kept, accidentals: 'off' }
  for (const inst of instruments)
    data[inst] = record(data[inst], pool(inst, data[inst])[0], true, false, 1000, 1, 1).next
  const next = clearRecords(data, 'guitar')
  assert.deepEqual(next.guitar, { ...defaults().guitar, ...kept, accidentals: 'off' })
  assert.equal(next.bass, data.bass)
  assert.equal(next.settings, data.settings)
  assert.equal(data.guitar.total, 1)
})
test('設定がない・壊れている保存データは自動にする', () => {
  const data = defaults()
  const { accidentals: _, ...old } = data.guitar
  assert.equal(loadFrom({ ...data, guitar: old }).guitar.accidentals, 'auto')
  const broken = { ...data.guitar, accidentals: 'x' }
  assert.equal(loadFrom({ ...data, guitar: broken }).guitar.accidentals, 'auto')
})
