import assert from 'node:assert/strict'
import test from 'node:test'
import {
  board,
  correct,
  id,
  isNatural,
  notation,
  pitch,
  skills,
  written,
  type Instrument,
  type Card,
} from '../src/music.ts'
import {
  curriculum,
  dayNumber,
  defaults,
  draw,
  intervals,
  rank,
  record,
  reviews,
  streak,
  type Attempt,
} from '../src/learning.ts'

const guitar = board('guitar', 6)
const g3 = guitar.filter((x) => x.midi === 55)
const card: Card = { pos: g3[0], skill: 'fret' }
const day = 86400000
const start = new Date(2026, 0, 10, 12).getTime()

test('全弦の開放音と12F、記譜と実音、異名同音', () => {
  const configs: [Instrument, number, string][] = [
    ['guitar', 6, 'E4 B3 G3 D3 A2 E2'],
    ['guitar', 7, 'E4 B3 G3 D3 A2 E2 B1'],
    ['guitar', 8, 'E4 B3 G3 D3 A2 E2 B1 F♯1'],
    ['bass', 4, 'G2 D2 A1 E1'],
    ['bass', 5, 'G2 D2 A1 E1 B0'],
    ['bass', 6, 'C3 G2 D2 A1 E1 B0'],
  ]
  for (const [inst, strings, names] of configs) {
    const positions = board(inst, strings)
    assert.equal(
      positions
        .filter((x) => !x.fret)
        .map((x) => pitch(x.midi))
        .join(' '),
      names,
    )
    for (const pos of positions) {
      assert.equal(pos.midi, positions[(pos.string - 1) * 13].midi + pos.fret)
      for (const flat of [true, false]) {
        const { key, accidental } = notation(pos.midi, flat)
        const [letter, oct] = key.split('/')
        const midi =
          (+oct + 1) * 12 +
          'c d ef g a b'.indexOf(letter) +
          (accidental === 'b' ? -1 : accidental ? 1 : 0)
        assert.equal(midi, pos.midi + 12)
      }
    }
  }
  assert.equal(pitch(written(55)), 'G4')
  assert.equal(pitch(written(28)), 'E2')
})
test('G3の全位置のみ正解、逆方向もオクターブを区別', () => {
  assert.deepEqual(
    g3.map((x) => [x.string, x.fret]),
    [
      [3, 0],
      [4, 5],
      [5, 10],
    ],
  )
  for (const skill of skills) {
    const c = { ...card, skill }
    assert.equal(correct(c, null), false)
    for (const x of guitar)
      assert.equal(
        correct(c, x.midi),
        skill === 'read' || skill === 'fret' ? x.midi % 12 === 7 : x.midi === 55,
      )
  }
  assert.equal(id({ ...card, skill: 'toBoard' }), id({ pos: g3[2], skill: 'toBoard' }))
  assert.notEqual(id(card), id({ pos: g3[2], skill: 'fret' }))
  assert.equal(new Set(skills.map((skill) => id({ ...card, skill }))).size, 4)
})
test('同日の正解は間隔を延長せず、遅延復習で定着', () => {
  let p = defaults().guitar
  let now = start
  for (const [i, d] of intervals.entries()) {
    p = record(p, card, true, false, 2500, 1, 10, now).next
    assert.equal(p.cards[id(card)].due, dayNumber(now) + d)
    assert.equal(rank(p.cards[id(card)]) === 4, i >= 2)
    for (let j = 2; j < 6; j++) p = record(p, card, true, false, 50, j, 10, now).next
    assert.equal(p.cards[id(card)].stage, i + 1)
    assert.equal(rank(p.cards[id(card)]) === 4, i >= 2)
    now += d * day
  }
  const res = record(p, card, true, true, 1200, 1, 10, now)
  assert.equal(res.gained, 3)
  assert.equal(res.next.cards[id(card)].stage, 0)
  assert.equal(reviews('guitar', res.next, dayNumber(now)).length, 1)
  assert.equal(record(p, card, false, false, 1100, 0, 10, now).gained, 3)
})
test('誤答の2問後と次回の再出題、XP・コンボ・学習日', () => {
  let p = defaults().guitar
  const history: Attempt[] = []
  for (let i = 0; i < 4; i++) {
    const q = draw('guitar', p, 'auto', history)
    const solo = i !== 0
    if (i > 0) assert.equal(id(q) === id(history[0].card), i === 3)
    history.push({ card: q, solo })
    p = record(p, q, solo, false, 3000, i, 3).next
    if (i === 0) assert.equal(id(draw('guitar', p, 'auto', [])), id(q))
  }
  assert.equal(p.xp, 33)
  assert.ok(p.badges.includes('3問連続正解'))
  assert.ok(p.badges.includes('デイリー達成'))
  assert.equal(p.best, 3)
  const tomorrow = Date.now() + day
  p = record(p, card, true, false, 2000, 1, 10, tomorrow).next
  assert.equal(streak(p, dayNumber(tomorrow)), 2)
})
test('低フレットと自然音から混合練習、調整後も0〜12Fが常に有効', () => {
  for (const inst of ['bass', 'guitar'] as const) {
    let p = defaults()[inst]
    const seen = new Set<string>()
    // Each skill needs its own 40 points, so this takes longer than one shared range.
    for (let i = 0; i < 400; i++) {
      const q = draw(inst, p, 'auto', [])
      const c = curriculum(p, q.skill)
      if (i < 8) {
        assert.equal(c.max, 3)
        assert.ok(isNatural(q.pos.midi))
      }
      assert.ok(q.pos.fret <= c.max)
      seen.add(q.skill)
      p = record(p, q, true, false, 2800, 1, 10, Date.now(), 'auto').next
    }
    for (const skill of skills) assert.equal(curriculum(p, skill).max, 12)
    assert.equal(seen.size, 4)
    assert.equal(curriculum({ ...p, range: 5 }, 'read').max, 5)
    assert.equal(board(inst, p.strings).length, p.strings * 13)
  }
})
