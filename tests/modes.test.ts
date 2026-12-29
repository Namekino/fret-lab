import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import {
  board,
  id,
  isNatural,
  skills,
  tunings,
  type Card,
  type Instrument,
  type Skill,
} from '../src/music.ts'
import {
  autoMix,
  clearRecords,
  curriculum,
  dayNumber,
  defaults,
  draw,
  kindOf,
  load,
  nextKind,
  pool,
  record,
  reviewQueue,
  reviews,
  sourceOf,
  type Attempt,
  type Kind,
  type Memory,
  type Profile,
  type Source,
} from '../src/learning.ts'
import { progressView } from '../src/ProgressView.ts'

const day = 86400000
const start = new Date(2026, 0, 12, 12).getTime()
const today = dayNumber(start)
const instruments: Instrument[] = ['guitar', 'bass']

/** Fix the clock and make Math.random repeatable. */
function control(t: TestContext, now = start) {
  t.mock.timers.enable({ apis: ['Date'], now })
  let x = 1234
  t.mock.method(Math, 'random', () => {
    x = (x * 1664525 + 1013904223) % 2 ** 32
    return x / 2 ** 32
  })
}
const base: Memory = {
  ...{ attempts: 3, hits: 3, hints: 0, ms: 3000, run: 1, best: 1 },
  ...{ last: start - day, due: today + 5, stage: 1, delayed: 0, retry: false, recent: [true] },
}
const states: Record<Exclude<Kind, 'fresh'>, Memory> = {
  due: { ...base, due: today },
  weak: { ...base, retry: true, run: 0, due: today },
  check: { ...base, run: 2, best: 2 },
  learning: base,
}
/** A full-range profile with this many questions in each state and the rest unseen. */
function filled(counts: Partial<Record<Kind, number>>, inst: Instrument = 'guitar') {
  const p: Profile = { ...defaults()[inst], range: 12 }
  const cards = pool(inst, p)
  // Spread the states over all four skills.
  const order = cards
    .map((c, i) => ({ c, at: (i * 37) % cards.length }))
    .sort((a, b) => a.at - b.at)
    .map(({ c }) => c)
  for (const kind of ['due', 'weak', 'check', 'learning'] as const)
    for (const c of order.splice(0, counts[kind] ?? 0)) p.cards[id(c)] = states[kind]
  return p
}
/** Play an automatic session. Answers are right unless listed in misses. */
function play(p: Profile, count: number, misses: number[] = [], inst: Instrument = 'guitar') {
  const history: Attempt[] = []
  for (let i = 0; i < count; i++) {
    const q = draw(inst, p, 'auto', history)
    const solo = !misses.includes(i)
    history.push({ card: q, solo })
    p = record(p, q, solo, false, 1000, 1, 10, Date.now(), 'auto').next
  }
  return { p, history, kinds: history.map((h) => h.card.kind!) }
}
const tally = (kinds: Kind[]) =>
  (['due', 'weak', 'fresh', 'check', 'learning'] as const).map(
    (kind) => kinds.filter((k) => k === kind).length,
  )
function answered(skill: Skill, count: number, best = 3): Profile['cards'] {
  const spots = board('guitar', 6)
  return Object.fromEntries(
    spots.slice(0, count).map((pos, i) => {
      const card = { skill, pos: { ...pos, midi: skill === 'fret' ? pos.midi : 40 + i } }
      return [id(card), { ...base, best }]
    }),
  )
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

test('分野ごとに自分の履歴だけで段階と範囲が決まる', () => {
  const p: Profile = { ...defaults().guitar, accidentals: 'auto' }
  for (const [count, max, chromatic] of [
    [2, 3, false],
    [3, 5, false],
    [7, 8, true],
    [14, 12, true],
  ] as const) {
    p.cards = answered('fret', count)
    assert.deepEqual(progressView(p).ranges, {
      fret: { max, chromatic },
      read: { max: 3, chromatic: false },
      toBoard: { max: 3, chromatic: false },
      toStaff: { max: 3, chromatic: false },
    })
    const cards = pool('guitar', p)
    const highest = (skill: Skill) =>
      Math.max(...cards.filter((c) => c.skill === skill).map((c) => c.pos.fret))
    assert.equal(highest('fret'), max)
    assert.equal(highest('read'), 3)
    const sharp = (skill: Skill) => cards.some((c) => c.skill === skill && !isNatural(c.pos.midi))
    assert.deepEqual([sharp('fret'), sharp('read')], [chromatic, false])
  }
})
test('分野の名前が似ていても混ざらない', () => {
  const p = { ...defaults().guitar, cards: answered('toBoard', 14) }
  assert.deepEqual(
    skills.map((skill) => curriculum(p, skill).max),
    [3, 3, 12, 3],
  )
})
test('弦を絞って問題が少なくても、全問できれば次の範囲へ進む', () => {
  for (const inst of instruments) {
    for (const strings of Object.keys(tunings[inst]).map(Number)) {
      for (let string = 1; string <= strings; string++) {
        let p: Profile = { ...defaults()[inst], strings, activeStrings: [string] }
        const maxes: number[][] = []
        for (let round = 0; round < 4; round++) {
          maxes.push(skills.map((skill) => curriculum(p, skill).max))
          for (const c of pool(inst, p))
            for (let i = 0; i < 3; i++) p = record(p, c, true, false, 1, 1, 10, start).next
        }
        assert.deepEqual(maxes[0], [3, 3, 3, 3])
        assert.deepEqual(maxes[3], [12, 12, 12, 12], inst + strings + '/' + string)
      }
    }
  }
})
test('固定範囲と♯・♭の指定は全分野で優先し、表示用の一時的な上書きも反映する', () => {
  const p: Profile = { ...defaults().guitar, cards: answered('fret', 14) }
  for (const range of [3, 5, 8, 12])
    for (const { max } of Object.values(progressView({ ...p, range }).ranges))
      assert.equal(max, range)
  const notes = (over: Partial<Profile>) =>
    Object.values(progressView({ ...p, ...over }).ranges).map((r) => r.chromatic)
  assert.deepEqual(notes({ accidentals: 'on' }), [true, true, true, true])
  assert.deepEqual(notes({ accidentals: 'off', range: 12 }), [false, false, false, false])
  assert.deepEqual(notes({ accidentals: 'auto' }), [true, false, false, false])
  assert.deepEqual(notes({ accidentals: 'auto', range: 8 }), [true, true, true, true])
})
test('範囲を狭めると候補から外れ、戻すと同じ復習予定で戻る', () => {
  const p = filled({ due: 60 })
  const before = structuredClone(p.cards)
  const all = reviews('guitar', p, today).map(id)
  assert.ok(reviews('guitar', { ...p, range: 3 }, today).length < all.length)
  assert.deepEqual(p.cards, before)
  assert.deepEqual(reviews('guitar', p, today).map(id), all)
})

test('問題は必ず1つの分類に入る', () => {
  assert.equal(kindOf(undefined, today), 'fresh')
  for (const [kind, m] of Object.entries(states)) assert.equal(kindOf(m, today), kind)
  // Weak wins over due, and due over mastered.
  assert.equal(kindOf({ ...states.check, due: today }, today), 'due')
  assert.equal(kindOf({ ...base, attempts: 9, due: today - 3 }, today), 'weak')
})
test('配分はどの問題数でも比率に沿い、10問で4・3・2・1になる', () => {
  const all = new Set<Kind>(['due', 'weak', 'fresh', 'check', 'learning'])
  const used: Kind[] = []
  const results: number[][] = []
  for (let i = 0; i < 20; i++) {
    used.push(nextKind(used, all)!)
    results.push(tally(used))
  }
  assert.deepEqual(results[2], [1, 1, 1, 0, 0])
  assert.deepEqual(results[4], [2, 2, 1, 0, 0])
  assert.deepEqual(results[6], [3, 2, 1, 1, 0])
  assert.deepEqual(results[9], [4, 3, 2, 1, 0])
  assert.deepEqual(results[19], [8, 6, 4, 2, 0])
  const share = (available: Kind[], busy = false) => {
    const kinds: Kind[] = []
    for (let i = 0; i < 10; i++) kinds.push(nextKind(kinds, new Set(available), busy)!)
    return tally(kinds)
  }
  assert.deepEqual(share([...all], true), [5, 4, 1, 0, 0])
  assert.deepEqual(share(['fresh', 'learning']), [0, 0, 10, 0, 0])
  assert.deepEqual(share(['due', 'fresh', 'check']), [6, 0, 3, 1, 0])
  assert.deepEqual(share(['learning']), [0, 0, 0, 0, 10])
  assert.deepEqual(share(['check', 'learning']), [0, 0, 0, 3, 7])
  assert.equal(nextKind([], new Set()), undefined)
})
test('おまかせ10問は4・3・2・1で、同じ問題を繰り返さない', (t) => {
  control(t)
  for (const inst of instruments) {
    const { history, kinds } = play(
      filled({ due: 9, weak: 9, check: 9, learning: 9 }, inst),
      10,
      [],
      inst,
    )
    assert.deepEqual(tally(kinds), [4, 3, 2, 1, 0])
    assert.equal(new Set(history.map((h) => id(h.card))).size, 10)
  }
})
test('短いセッション・復習が多い日・候補の不足でも埋まる', (t) => {
  control(t)
  const many = { due: 9, weak: 9, check: 9 }
  assert.deepEqual(tally(play(filled(many), 3).kinds), [1, 1, 1, 0, 0])
  assert.deepEqual(tally(play(filled(many), 1).kinds), [1, 0, 0, 0, 0])
  const busy = filled({ due: autoMix.busyAt + 10, weak: 10, check: 9 })
  assert.deepEqual(tally(play(busy, 10).kinds), [5, 4, 1, 0, 0])
  assert.deepEqual(tally(play(defaults().guitar, 10).kinds), [0, 0, 10, 0, 0])
  assert.deepEqual(tally(play(filled({ learning: 500, check: 1 }), 5).kinds).slice(0, 3), [0, 0, 0])
})
test('分類は出題時のまま数え、回答で変わっても配分は崩れない', (t) => {
  control(t)
  const { p, history } = play(filled({ due: 9, weak: 9, check: 9 }), 10)
  const now = history.map((h) => kindOf(p.cards[id(h.card)], today))
  assert.notDeepEqual(tally(now), [4, 3, 2, 1, 0])
  assert.deepEqual(tally(history.map((h) => h.card.kind!)), [4, 3, 2, 1, 0])
})
test('間違えた問題は、別の2問を挟んで配分より先に出す', (t) => {
  control(t)
  const start = filled({ due: 9, weak: 9, check: 9 })
  for (const miss of [0, 1, 4, 6]) {
    const { history } = play(start, 10, [miss])
    const again = history.map((h) => id(h.card) === id(history[miss].card))
    assert.deepEqual(
      again.flatMap((same, i) => (same ? [i] : [])),
      [miss, miss + 3],
    )
  }
})
test('間違いが続いても、同じ3問だけの繰り返しにならない', (t) => {
  control(t)
  const { history } = play(filled({ due: 9, weak: 9, check: 9 }), 15, [...Array(15).keys()])
  const keys = history.map((h) => id(h.card))
  assert.ok(new Set(keys).size >= 6, keys.join(' '))
  keys.forEach((key, i) => assert.ok(!keys.slice(Math.max(0, i - 2), i).includes(key)))
})
test('期限切れの苦手な問題は、長く過ぎたものを優先する', (t) => {
  control(t)
  t.mock.method(Math, 'random', () => 0)
  const p: Profile = { ...defaults().guitar, range: 12 }
  const cards = pool('guitar', p).filter((c) => c.skill === 'fret' && c.pos.fret === 5)
  cards.forEach((c, i) => (p.cards[id(c)] = { ...states.weak, due: today - i }))
  assert.equal(id(draw('guitar', p, 'auto', [])), id(cards.at(-1)!))
  assert.equal(id(reviewQueue('guitar', p, start)[0]), id(cards.at(-1)!))
})
test('どの弦構成・調弦・1弦だけでも、長いおまかせが止まらず続けて同じ問題を出さない', (t) => {
  control(t)
  for (const inst of instruments) {
    for (const strings of Object.keys(tunings[inst]).map(Number)) {
      const low = Array.from({ length: strings }, (_, i) => 11 + strings - i)
      for (const tuning of [[], low]) {
        for (const activeStrings of [[], [1], [strings]]) {
          const p = { ...defaults()[inst], strings, tuning, activeStrings, range: 3 }
          const { history } = play(p, 30, [1, 2, 3, 8], inst)
          history.forEach(({ card }, i) => {
            if (activeStrings.length) assert.equal(card.pos.string, activeStrings[0])
            if (i) assert.notEqual(id(card), id(history[i - 1].card))
          })
        }
      }
    }
  }
})

test('初心者は基本の2分野を多めに、4分野すべてを出す', (t) => {
  control(t)
  const { history } = play(defaults().guitar, 10)
  const count = (skill: Skill) => history.filter((h) => h.card.skill === skill).length
  assert.deepEqual(skills.map(count), [4, 3, 2, 1])
  assert.deepEqual(
    history.slice(0, 3).map((h) => h.card.skill),
    ['fret', 'fret', 'read'],
  )
})
test('おまかせの順番は個別練習と専用復習では進まない', (t) => {
  control(t)
  const next = (p: Profile) => draw('guitar', p, 'auto', []).skill
  let p = play(defaults().guitar, 2).p
  assert.equal(next(p), 'read')
  const cards = pool('guitar', p).filter((c) => c.skill === 'toBoard')
  for (const source of ['individual', 'review'] as const)
    for (const c of cards.slice(0, 3))
      p = record(p, c, true, false, 1000, 1, 10, start, source).next
  assert.equal(p.total, 8)
  assert.equal(next(p), 'read')
})
test('復習が続いても、新規の枠で4分野すべてに順番が回る', (t) => {
  control(t)
  const seen = new Set<Skill>()
  let p = filled({ due: 9, weak: 9, check: 9 })
  for (let session = 0; session < 10; session++) {
    const { history, p: after } = play(p, 10)
    for (const { card } of history) if (card.kind === 'fresh') seen.add(card.skill)
    // Bring back the same amount of reviews while keeping the automatic progress.
    p = { ...filled({ due: 9, weak: 9, check: 9 }), byMode: after.byMode, total: after.total }
  }
  assert.equal(seen.size, 4)
})
test('個別と自動で苦手・復習を共有する', (t) => {
  control(t)
  for (const [from, to] of [
    ['fret', 'auto'],
    ['auto', 'fret'],
  ] as const) {
    const q = draw('guitar', defaults().guitar, from, [])
    const p = record(defaults().guitar, q, false, false, 1000, 0, 10, start, sourceOf(from, false))
    assert.equal(id(draw('guitar', p.next, to, [])), id(q))
    assert.deepEqual(reviewQueue('guitar', p.next, start).map(id), [id(q)])
    assert.equal(Object.keys(p.next.cards).length, 1)
  }
  // Practising one skill never asks another.
  const p = filled({ due: 9, weak: 9, check: 9 })
  for (const skill of ['fret', 'read'] as const)
    for (let i = 0; i < 20; i++) assert.equal(draw('guitar', p, skill, []).skill, skill)
})
test('取り消した問題は、ほかに問題がある限り出さない', (t) => {
  control(t)
  const p = filled({ weak: 1 })
  const weak = draw('guitar', p, 'auto', [])
  assert.equal(weak.kind, 'weak')
  for (const mode of ['auto', weak.skill === 'toBoard' ? 'link' : 'auto'] as const)
    for (let i = 0; i < 20; i++)
      assert.notEqual(id(draw('guitar', p, mode, [], undefined, [weak])), id(weak))
  const pos = board('guitar', 6)[3]
  const first = draw('guitar', p, 'link', [], pos)
  assert.notEqual(id(draw('guitar', p, 'link', [], pos, [first])), id(first))
  // Skipping everything still leaves a question to ask.
  assert.ok(draw('guitar', p, 'auto', [], undefined, pool('guitar', p)))
})
test('確認画面で選んだ範囲外の音を出題し、間違えたら再出題する', (t) => {
  control(t)
  const pos = board('guitar', 6).find((x) => x.string === 3 && x.fret === 11)!
  const p = defaults().guitar
  const first = draw('guitar', p, 'link', [], pos)
  assert.deepEqual([first.skill, first.pos, first.chromatic], ['toBoard', pos, true])
  const history: Attempt[] = [{ card: first, solo: false }]
  history.push({ card: draw('guitar', p, 'link', history, pos), solo: true })
  history.push({ card: draw('guitar', p, 'link', history, pos), solo: true })
  assert.equal(id(draw('guitar', p, 'link', history, pos)), id(first))
})

const card: Card = { skill: 'fret', pos: board('guitar', 6)[0] }
function answer(
  p: Profile,
  result: 'solo' | 'hint' | 'miss',
  now: number,
  source: Source = 'auto',
  c = card,
) {
  return record(p, c, result !== 'miss', result === 'hint', 1000, 1, 10, now, source).next
}
test('出題元は専用復習を最優先に区別する', () => {
  assert.equal(sourceOf('auto', true), 'review')
  assert.equal(sourceOf('auto', false), 'auto')
  for (const mode of ['fret', 'read', 'link'] as const)
    assert.equal(sourceOf(mode, false), 'individual')
})
test('モード別の成績は1回答につき1回だけ数え、最初の計測からゼロ件も返す', () => {
  let p = defaults().guitar
  assert.equal(progressView(p).byMode, undefined)
  assert.equal(progressView(p).reviewedToday, undefined)
  const zero = { total: 0, hits: 0, solo: 0 }
  p = answer(p, 'hint', start, 'auto')
  assert.deepEqual(progressView(p).byMode, {
    auto: { total: 1, hits: 1, solo: 0 },
    individual: zero,
    review: zero,
  })
  p = answer(p, 'solo', start, 'review')
  p = answer(p, 'miss', start, 'individual')
  p = answer(p, 'solo', start, 'individual')
  assert.deepEqual(progressView(p).byMode, {
    auto: { total: 1, hits: 1, solo: 0 },
    individual: { total: 2, hits: 1, solo: 1 },
    review: { total: 1, hits: 1, solo: 1 },
  })
  assert.deepEqual([p.total, p.hits, p.days[today].total], [4, 3, 4])
})
test('今日の復習は、期限が来た問題を自力で解いた時に1回だけ数え、翌日は0に戻る', (t) => {
  control(t)
  const done = (p: Profile) => progressView(p).reviewedToday
  let p = answer(defaults().guitar, 'solo', start)
  assert.equal(done(p), 0)
  p = answer(p, 'solo', start + 1)
  assert.equal(done(p), 0)
  // A new question missed today becomes due today.
  const other: Card = { ...card, skill: 'read' }
  p = answer(p, 'miss', start, 'individual', other)
  p = answer(p, 'hint', start, 'individual', other)
  assert.equal(done(p), 0)
  p = answer(p, 'solo', start, 'review', other)
  assert.equal(done(p), 1)
  p = answer(p, 'miss', start, 'auto', other)
  p = answer(p, 'solo', start, 'auto', other)
  assert.equal(done(p), 1)
  t.mock.timers.setTime(start + day)
  assert.equal(done(p), 0)
  p = answer(p, 'solo', start + day)
  p = answer(p, 'solo', start + day, 'individual', other)
  assert.equal(done(p), 2)
  assert.equal(done(loadFrom({ ...defaults(), guitar: p }).guitar), 2)
})
test('楽器ごとに分かれ、成績の削除は片方だけに効く', () => {
  const data = defaults()
  data.guitar = answer(data.guitar, 'solo', start, 'auto')
  assert.equal(data.bass.byMode, undefined)
  data.bass = answer(data.bass, 'miss', start, 'review')
  const next = clearRecords(data, 'guitar')
  assert.deepEqual(next.guitar, defaults().guitar)
  assert.equal(progressView(next.guitar).byMode, undefined)
  assert.equal(next.bass, data.bass)
})
test('旧データからは成績を推測せず、範囲だけ分野ごとに計算し直す', () => {
  const data = defaults()
  data.guitar = { ...data.guitar, total: 50, hits: 40, xp: 400, cards: answered('read', 7) }
  const loaded = loadFrom(data)
  assert.deepEqual(loaded, data)
  const { ranges, byMode, reviewedToday } = progressView(loaded.guitar)
  assert.deepEqual(
    [byMode, reviewedToday, ranges.fret.max, ranges.read.max],
    [undefined, undefined, 3, 8],
  )
})
test('保存データの不正な成績と達成日だけを除く', () => {
  const data = defaults()
  data.guitar = answer(answer(data.guitar, 'miss', start), 'solo', start, 'review')
  assert.deepEqual(loadFrom(data), data)
  const { byMode, ...rest } = data.guitar
  const wrong = { ...byMode!, auto: { total: 9, hits: 9, solo: 9 } }
  for (const bad of [null, 'x', {}, { auto: byMode!.auto }, wrong])
    assert.deepEqual(loadFrom({ ...data, guitar: { ...rest, byMode: bad } }).guitar, rest)
  const { reviewed, ...memory } = data.guitar.cards[id(card)]
  assert.equal(reviewed, today)
  for (const bad of [null, '1', -1, 0.5]) {
    const cards = { [id(card)]: { ...memory, reviewed: bad } }
    const { guitar } = loadFrom({ ...data, guitar: { ...data.guitar, cards } })
    assert.deepEqual(guitar, { ...data.guitar, cards: { [id(card)]: memory } })
  }
})
