import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, maxBackupSize, parseBackup } from '../src/backup.ts'
import { defaults, pool, record, type Data } from '../src/learning.ts'

function sample(): Data {
  const data = defaults()
  data.settings = { ...data.settings, lefty: true, advance: 1000, instrument: 'bass' }
  data.guitar.tuning = [64, 59, 55, 50, 45, 38]
  data.guitar.activeStrings = [1, 6]
  for (const inst of ['guitar', 'bass'] as const) {
    let combo = 0
    for (const [i, card] of pool(inst, data[inst]).entries()) {
      const hit = i % 3 !== 0
      combo = hit ? combo + 1 : 0
      data[inst] = record(data[inst], card, hit, i % 4 === 0, 1200 + i, combo, 5).next
    }
  }
  data.bass.days[100] = { total: 3, hits: 2 }
  return data
}
// Untyped so that tests can put anything anywhere.
type Loose = Record<string, any>
function altered(change: (root: Loose, data: Loose) => void) {
  const root = JSON.parse(makeBackup(sample()))
  change(root, root.data)
  return JSON.stringify(root)
}

test('両方の楽器と設定をそのまま復元する', () => {
  for (const data of [defaults(), sample()]) assert.deepEqual(parseBackup(makeBackup(data)), data)
})
test('♯・♭の設定がない以前のバックアップは自動として復元する', () => {
  const data = sample()
  const root = JSON.parse(makeBackup(data))
  delete root.data.guitar.accidentals
  delete root.data.bass.accidentals
  assert.deepEqual(parseBackup(JSON.stringify(root)), data)
  data.guitar.accidentals = 'off'
  assert.equal(parseBackup(makeBackup(data)).guitar.accidentals, 'off')
})
test('別形式・別バージョン・壊れたファイル・巨大なファイルを拒否する', () => {
  for (const json of ['', '{', 'null', '[]', '1', '{}', JSON.stringify(sample())])
    assert.throws(() => parseBackup(json), Error)
  assert.throws(() => parseBackup(altered((r) => (r.version = 2))), /バージョン/)
  assert.throws(() => parseBackup(altered((r) => (r.app = 'other'))), /FRET LAB/)
  assert.throws(() => parseBackup(' '.repeat(maxBackupSize + 1)), /大きすぎる/)
})
test('不足・余分・不正な値を拒否する', () => {
  const key = Object.keys(sample().guitar.cards)[0]
  const changes: Record<string, (root: Loose, data: Loose) => void> = {
    extraRoot: (r) => (r.extra = 1),
    noBass: (_, d) => delete d.bass,
    extraSetting: (_, d) => (d.settings.extra = 1),
    noSetting: (_, d) => delete d.settings.advance,
    advance: (_, d) => (d.settings.advance = 100),
    bool: (_, d) => (d.settings.lefty = 1),
    instrument: (_, d) => (d.settings.instrument = 'constructor'),
    volume: (_, d) => (d.settings.volume = 101),
    volumeType: (_, d) => (d.settings.volume = '55'),
    goal: (_, d) => (d.settings.goal = 0),
    strings: (_, d) => (d.bass.strings = 8),
    stringsType: (_, d) => (d.bass.strings = '4'),
    range: (_, d) => (d.bass.range = 4),
    accidentals: (_, d) => (d.bass.accidentals = 'some'),
    nullAccidentals: (_, d) => (d.bass.accidentals = null),
    tuning: (_, d) => (d.guitar.tuning = [40, 45, 50, 55, 59, 64]),
    tuningLength: (_, d) => (d.guitar.tuning = [64]),
    active: (_, d) => (d.guitar.activeStrings = [7]),
    hits: (_, d) => (d.guitar.hits = d.guitar.total + 1),
    nullNumber: (_, d) => (d.guitar.xp = null),
    negative: (_, d) => (d.guitar.ms = -1),
    badge: (_, d) => (d.guitar.badges = ['<img src=x>']),
    badgeTwice: (_, d) => (d.guitar.badges = ['3日継続', '3日継続']),
    cardsArray: (_, d) => (d.guitar.cards = []),
    noMemoryField: (_, d) => delete d.guitar.cards[key].due,
    extraMemoryField: (_, d) => (d.guitar.cards[key].extra = 1),
    attempts: (_, d) => (d.guitar.cards[key].attempts = 0),
    stage: (_, d) => (d.guitar.cards[key].stage = 6),
    fraction: (_, d) => (d.guitar.cards[key].due = 1.5),
    dayHits: (_, d) => (d.bass.days[100].hits = 4),
    dayMs: (_, d) => (d.bass.days[100].ms = null),
    dayExtra: (_, d) => (d.bass.days[100].extra = 1),
    dayKey: (_, d) => (d.bass.days['01'] = { total: 1, hits: 1 }),
    dayName: (_, d) => (d.bass.days.today = { total: 1, hits: 1 }),
  }
  for (const [name, change] of Object.entries(changes))
    assert.throws(() => parseBackup(altered(change)), Error, name)
})
test('存在しない問題のキーを拒否する', () => {
  const memory = Object.values(sample().guitar.cards)[0]
  const add = (key: string) => altered((_, d) => (d.bass.cards[key] = memory))
  for (const key of ['fret/43/1-0', 'toStaff/84/1-0', 'read/28/', 'toBoard/96/'])
    assert.ok(parseBackup(add(key)).bass.cards[key])
  for (const key of [
    'constructor',
    'other/43/1-0',
    'fret/43/',
    'read/43/1-0',
    'fret/043/1-0',
    'fret/43/1-00',
    'fret/43/7-0',
    'fret/43/0-0',
    'fret/43/1-13',
    'fret/12/1-1',
    'fret/85/1-0',
    'read/11/',
    'read/97/',
  ])
    assert.throws(() => parseBackup(add(key)), Error, key)
})
test('__proto__を含むファイルを拒否し、プロトタイプを汚さない', () => {
  const json = makeBackup(defaults())
  for (const part of ['"settings":{', '"cards":{', '"days":{', '"data":{']) {
    assert.ok(json.includes(part))
    const comma = json.includes(part + '}') ? '' : ','
    const hostile = json.replace(part, part + '"__proto__":{"polluted":true}' + comma)
    JSON.parse(hostile)
    assert.throws(() => parseBackup(hostile), Error)
  }
  assert.equal(({} as Loose).polluted, undefined)
})
test('復元できないデータはバックアップしない', () => {
  const data = defaults()
  data.guitar.xp = NaN
  assert.throws(() => makeBackup(data), Error)
})
