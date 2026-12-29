import {
  accidentals,
  advances,
  badgeNames,
  emptyRecall,
  intervals,
  maxDay,
  recallDelays,
  sources,
  validByMode,
  validRecall,
  validRecent,
  validReviewed,
  type Data,
  type Day,
  type Memory,
  type ModeScores,
  type Profile,
  type RecallStats,
  type Settings,
} from './learning.ts'
import {
  frets,
  id,
  openRange,
  positionPrompt,
  tunings,
  validStrings,
  validTuning,
  type Instrument,
  type Skill,
} from './music.ts'

const app = 'fret-lab'
const version = 1
// Browsers allow about five million characters of local storage.
export const maxBackupSize = 5_000_000
const maxCount = 1e9
const maxMs = 1e15

function check(ok: boolean): asserts ok {
  if (!ok) throw new Error('バックアップの内容が正しくありません。')
}
function object(value: unknown): Record<string, unknown> {
  check(typeof value === 'object' && value !== null && !Array.isArray(value))
  return value as Record<string, unknown>
}
/** An object with exactly these keys, apart from any optional ones. */
function fields(value: unknown, names: string[], optional: string[] = []) {
  const o = object(value)
  check(names.every((k) => Object.hasOwn(o, k)))
  check(Object.keys(o).every((k) => names.includes(k) || optional.includes(k)))
  return o
}
function number(value: unknown, min: number, max: number) {
  check(typeof value === 'number' && value >= min && value <= max)
  return value as number
}
function integer(value: unknown, min = 0, max = maxCount) {
  check(Number.isInteger(value))
  return number(value, min, max)
}
function bool(value: unknown) {
  check(typeof value === 'boolean')
  return value as boolean
}
function oneOf<T>(value: unknown, allowed: readonly T[]) {
  check(allowed.includes(value as T))
  return value as T
}

function settings(value: unknown): Settings {
  const names = [
    'instrument',
    'light',
    'jp',
    'mute',
    'volume',
    'reduced',
    'vibration',
    'goal',
    'started',
    'lefty',
    'advance',
  ]
  const o = fields(value, names, ['recallDelay'])
  return {
    instrument: oneOf<Instrument>(o.instrument, ['guitar', 'bass']),
    light: bool(o.light),
    jp: bool(o.jp),
    mute: bool(o.mute),
    volume: number(o.volume, 0, 100),
    reduced: bool(o.reduced),
    vibration: bool(o.vibration),
    goal: integer(o.goal, 1, 100),
    started: bool(o.started),
    lefty: bool(o.lefty),
    advance: oneOf(o.advance, advances),
    recallDelay: Object.hasOwn(o, 'recallDelay') ? oneOf(o.recallDelay, recallDelays) : 0,
  }
}
function memory(value: unknown): Memory {
  const names = [
    'attempts',
    'hits',
    'hints',
    'ms',
    'run',
    'best',
    'last',
    'due',
    'stage',
    'delayed',
    'retry',
  ]
  const o = fields(value, names, ['recent', 'reviewed'])
  const attempts = integer(o.attempts, 1)
  const hits = integer(o.hits, 0, attempts)
  const best = integer(o.best, 0, hits)
  const recent = Object.hasOwn(o, 'recent') ? o.recent : []
  check(validRecent(recent, { attempts, hits }))
  const result: Memory = {
    attempts,
    hits,
    hints: integer(o.hints, 0, attempts),
    ms: number(o.ms, 0, maxMs),
    run: integer(o.run, 0, best),
    best,
    last: integer(o.last, 0, (maxDay + 1) * 86400000),
    due: integer(o.due, 0, maxDay + 31),
    stage: integer(o.stage, 0, intervals.length),
    delayed: integer(o.delayed, 0, hits),
    retry: bool(o.retry),
    recent: [...recent],
  }
  if (Object.hasOwn(o, 'reviewed')) {
    check(validReviewed(o.reviewed, { attempts, hits }))
    result.reviewed = o.reviewed
  }
  return result
}
function recall(value: unknown, total: number, hits: number): RecallStats {
  const o = fields(value, ['all', 'nextDay', 'afterWeek'])
  const [all, nextDay, afterWeek] = [o.all, o.nextDay, o.afterWeek].map((group) => {
    const g = fields(group, ['solo', 'total'])
    const count = integer(g.total)
    return { solo: integer(g.solo, 0, count), total: count }
  })
  const stats = { all, nextDay, afterWeek }
  check(validRecall(stats, { total, hits }))
  return stats
}
function byMode(value: unknown, total: number, hits: number): ModeScores {
  const o = fields(value, [...sources])
  const [auto, individual, review] = sources.map((source) => {
    const g = fields(o[source], ['total', 'hits', 'solo'])
    return { total: integer(g.total), hits: integer(g.hits), solo: integer(g.solo) }
  })
  const scores = { auto, individual, review }
  check(validByMode(scores, { total, hits }))
  return scores
}
function day(value: unknown): Day {
  const o = fields(value, ['total', 'hits'], ['ms'])
  const total = integer(o.total, 1)
  const result: Day = { total, hits: integer(o.hits, 0, total) }
  if (Object.hasOwn(o, 'ms')) result.ms = number(o.ms, 0, maxMs)
  return result
}
function cardKey(key: string, inst: Instrument) {
  const match = /^(fret|read|toBoard|toStaff)\/(\d{1,3})\/(?:(\d)-(\d{1,2}))?$/.exec(key)
  check(match !== null)
  const skill = match[1] as Skill
  const midi = Number(match[2])
  const highest = frets[frets.length - 1]
  integer(midi, openRange.min, openRange.max + highest)
  const pos = { string: Number(match[3] ?? 0), fret: Number(match[4] ?? 0), midi }
  if (positionPrompt(skill)) {
    integer(pos.string, 1, Math.max(...Object.keys(tunings[inst]).map(Number)))
    integer(pos.fret, 0, highest)
    integer(midi - pos.fret, openRange.min, openRange.max)
  }
  // Also rejects leading zeros and positions on skills that do not use them.
  check(id({ skill, pos }) === key)
}
function dayKey(key: string) {
  check(/^(0|[1-9]\d{0,5})$/.test(key))
  integer(Number(key), 0, maxDay)
}
function map<T>(value: unknown, key: (k: string) => void, item: (v: unknown) => T) {
  return Object.fromEntries(
    Object.entries(object(value)).map(([k, v]) => {
      key(k)
      return [k, item(v)]
    }),
  ) as Record<string, T>
}
function profile(value: unknown, inst: Instrument): Profile {
  const names = [
    'strings',
    'tuning',
    'activeStrings',
    'range',
    'xp',
    'best',
    'total',
    'hits',
    'ms',
    'days',
    'cards',
    'badges',
  ]
  // Backups made before these existed do not have them.
  const o = fields(value, names, ['accidentals', 'recall', 'byMode'])
  const strings = oneOf(o.strings, Object.keys(tunings[inst]).map(Number))
  const { tuning, activeStrings, badges } = o
  check(validTuning(tuning, strings))
  check(validStrings(activeStrings, strings))
  check(Array.isArray(badges) && new Set(badges).size === badges.length)
  const total = integer(o.total)
  const hits = integer(o.hits, 0, total)
  const result: Profile = {
    strings,
    tuning: [...(tuning as number[])],
    activeStrings: [...(activeStrings as number[])],
    range: oneOf(o.range, [0, 3, 5, 8, 12]),
    accidentals: Object.hasOwn(o, 'accidentals') ? oneOf(o.accidentals, accidentals) : 'off',
    xp: integer(o.xp),
    best: integer(o.best),
    total,
    hits,
    ms: number(o.ms, 0, maxMs),
    days: map(o.days, dayKey, day),
    cards: map(o.cards, (key) => cardKey(key, inst), memory),
    badges: (badges as unknown[]).map((name) => oneOf(name, badgeNames)),
    recall: Object.hasOwn(o, 'recall') ? recall(o.recall, total, hits) : emptyRecall(),
  }
  if (Object.hasOwn(o, 'byMode')) result.byMode = byMode(o.byMode, total, hits)
  return result
}

/** Throws an Error with a message for the user unless the whole backup is valid. */
export function parseBackup(json: string): Data {
  if (typeof json !== 'string' || json.length > maxBackupSize)
    throw new Error('バックアップファイルが大きすぎるか、読み込めない形式です。')
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    throw new Error('バックアップファイルを読み込めません。')
  }
  const root = object(value)
  if (root.app !== app) throw new Error('FRET LABのバックアップファイルではありません。')
  if (root.version !== version)
    throw new Error('このバージョンのバックアップには対応していません。')
  fields(root, ['app', 'version', 'data'])
  const data = fields(root.data, ['settings', 'guitar', 'bass'])
  return {
    settings: settings(data.settings),
    guitar: profile(data.guitar, 'guitar'),
    bass: profile(data.bass, 'bass'),
  }
}
/** Throws rather than producing a backup that could not be restored. */
export function makeBackup(data: Data): string {
  const json = JSON.stringify({ app, version, data })
  parseBackup(json)
  return json
}
