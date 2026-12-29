import {
  board,
  id,
  isNatural,
  positionPrompt,
  skills,
  tunings,
  validStrings,
  validTuning,
  type Card,
  type Skill,
  type Position,
  type Instrument,
  type Mode,
} from './music.ts'

/** Milliseconds before moving on after a correct answer. 0 is manual. */
export type Advance = 0 | 500 | 1000
export const advances: readonly Advance[] = [0, 500, 1000]
/** Milliseconds to recall the answer before the choices appear. 0 shows them at once. */
export type RecallDelay = 0 | 1000 | 2000
export const recallDelays: readonly RecallDelay[] = [0, 1000, 2000]
/** Whether sharps and flats are asked. 'auto' adds them as the learner progresses. */
export type Accidentals = 'auto' | 'off' | 'on'
export const accidentals: readonly Accidentals[] = ['off', 'auto', 'on']
export type Settings = {
  lefty: boolean
  advance: Advance
  recallDelay: RecallDelay
  instrument: Instrument
  light: boolean
  jp: boolean
  mute: boolean
  volume: number
  reduced: boolean
  vibration: boolean
  goal: number
  started: boolean
}
export type Memory = {
  attempts: number
  hits: number
  hints: number
  ms: number
  run: number
  best: number
  last: number
  due: number
  stage: number
  delayed: number
  retry: boolean
  /** Latest answers that count towards the interval, oldest first. True is unaided. */
  recent: boolean[]
  /** Day number of the latest unaided answer to a question that was due. */
  reviewed?: number
}
/** Where an answer came from. A review session is not an automatic one, whatever its mode. */
export type Source = 'auto' | 'individual' | 'review'
export const sources: readonly Source[] = ['auto', 'individual', 'review']
export const sourceOf = (mode: Mode, review: boolean): Source =>
  review ? 'review' : mode === 'auto' ? 'auto' : 'individual'
export type ModeScore = { total: number; hits: number; solo: number }
export type ModeScores = Record<Source, ModeScore>
/** Unaided correct answers out of all answers. */
export type Recall = { solo: number; total: number }
export type RecallStats = {
  all: Recall
  /** Last answered on the previous calendar day, at least 12 hours ago. */
  nextDay: Recall
  /** Last answered at least 168 hours ago. */
  afterWeek: Recall
}
/** ms is present only when it covers every answer of that day. */
export type Day = { total: number; hits: number; ms?: number }
export type Profile = {
  strings: number
  /** Open MIDI notes, high string first. Empty means standard. */
  tuning: number[]
  /** 1-based string numbers to practise. Empty means all. */
  activeStrings: number[]
  range: number
  accidentals: Accidentals
  xp: number
  best: number
  total: number
  hits: number
  ms: number
  days: Record<number, Day>
  cards: Record<string, Memory>
  badges: string[]
  /** Counted from when this was added, so all.total can be less than total. */
  recall: RecallStats
  /** Absent until the first answer with a known source. Earlier answers are not guessed. */
  byMode?: ModeScores
}
export type Data = { settings: Settings; guitar: Profile; bass: Profile }
export const storageKey = 'fret-lab.v1'
export function emptyRecall(): RecallStats {
  return {
    all: { solo: 0, total: 0 },
    nextDay: { solo: 0, total: 0 },
    afterWeek: { solo: 0, total: 0 },
  }
}
function fresh(strings: number): Profile {
  return {
    strings,
    tuning: [],
    activeStrings: [],
    range: 0,
    accidentals: 'off',
    xp: 0,
    best: 0,
    total: 0,
    hits: 0,
    ms: 0,
    days: {},
    cards: {},
    badges: [],
    recall: emptyRecall(),
  }
}
export function defaults(): Data {
  return {
    settings: {
      lefty: false,
      advance: 0,
      recallDelay: 0,
      instrument: 'guitar',
      light: false,
      jp: false,
      mute: false,
      volume: 55,
      reduced: false,
      vibration: false,
      goal: 10,
      started: false,
    },
    guitar: fresh(6),
    bass: fresh(4),
  }
}
/** Erase the learning records of one instrument, keeping its practice settings. */
export function clearRecords(data: Data, inst: Instrument): Data {
  const { strings, tuning, activeStrings, range, accidentals } = data[inst]
  return {
    ...data,
    [inst]: { ...fresh(strings), tuning, activeStrings, range, accidentals },
  }
}
type Counts = Pick<Memory, 'attempts' | 'hits'>
/** Latest day number accepted in saved data. */
export const maxDay = 100_000
export function validRecent(value: unknown, { attempts, hits }: Counts): value is boolean[] {
  return (
    Array.isArray(value) &&
    value.length <= Math.min(recentLimit, attempts) &&
    value.every((x) => typeof x === 'boolean') &&
    value.filter(Boolean).length <= hits
  )
}
export function validRecall(
  value: unknown,
  { total, hits }: Pick<Profile, 'total' | 'hits'>,
): value is RecallStats {
  const stats = value as RecallStats | null | undefined
  const { all, nextDay, afterWeek } = stats ?? {}
  if (!all || !nextDay || !afterWeek) return false
  const groups = [all, nextDay, afterWeek]
  const missed = ({ solo, total }: Recall) => total - solo
  return (
    groups.every(
      (g) =>
        Number.isSafeInteger(g.solo) &&
        Number.isSafeInteger(g.total) &&
        g.solo >= 0 &&
        g.solo <= g.total,
    ) &&
    all.total <= total &&
    all.solo <= hits &&
    // An answer is in at most one of the two delayed groups.
    nextDay.solo + afterWeek.solo <= all.solo &&
    missed(nextDay) + missed(afterWeek) <= missed(all)
  )
}
export function validByMode(
  value: unknown,
  { total, hits }: Pick<Profile, 'total' | 'hits'>,
): value is ModeScores {
  const scores = sources.map((source) => (value as ModeScores | null | undefined)?.[source])
  let answers = 0
  let right = 0
  for (const s of scores) {
    if (!s || ![s.total, s.hits, s.solo].every((n) => Number.isSafeInteger(n) && n >= 0))
      return false
    if (s.solo > s.hits || s.hits > s.total) return false
    answers += s.total
    right += s.hits
  }
  return answers <= total && right <= hits
}
export const validReviewed = (value: unknown, { hits }: Counts): value is number =>
  Number.isInteger(value) && Number(value) >= 0 && Number(value) <= maxDay && hits > 0
// Fill in fields added since the data was saved, keeping all learning records.
function upgrade(inst: Instrument, saved: Partial<Profile>): Profile {
  const base = defaults()[inst]
  const p: Profile = { ...base, ...saved }
  if (!Object.hasOwn(tunings[inst], p.strings)) p.strings = base.strings
  if (!validTuning(p.tuning, p.strings)) p.tuning = []
  if (!validStrings(p.activeStrings, p.strings)) p.activeStrings = []
  if (!accidentals.includes(p.accidentals)) p.accidentals = base.accidentals
  if (!validRecall(p.recall, p)) p.recall = base.recall
  if (!validByMode(p.byMode, p)) delete p.byMode
  p.cards = Object.fromEntries(
    Object.entries(p.cards).map(([key, saved]) => {
      if (!saved) return [key, saved]
      const m = { ...saved }
      if (!validRecent(m.recent, m)) m.recent = []
      if (!validReviewed(m.reviewed, m)) delete m.reviewed
      return [key, m]
    }),
  )
  return p
}
export function load(): Data {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (data?.settings && data.guitar?.cards && data.bass?.cards) {
      const settings: Settings = { ...defaults().settings, ...data.settings }
      settings.lefty = settings.lefty === true
      if (!advances.includes(settings.advance)) settings.advance = 0
      if (!recallDelays.includes(settings.recallDelay)) settings.recallDelay = 0
      return {
        ...data,
        settings,
        guitar: upgrade('guitar', data.guitar),
        bass: upgrade('bass', data.bass),
      }
    }
  } catch {
    /* Allow practice with storage disabled. */
  }
  return defaults()
}

const dayMs = 86400000
// Local calendar dates, including across daylight saving transitions.
export function dayNumber(now = Date.now()) {
  const date = new Date(now)
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / dayMs
}
export function streak(p: Profile, day = dayNumber()) {
  if (!p.days[day]) day--
  let count = 0
  while (p.days[day - count]) count++
  return count
}
export const rate = (hits: number, n: number) => (n ? Math.round((hits * 100) / n) + '%' : '—')
export const level = (xp: number) => Math.floor(xp / 200) + 1
export const intervals = [1, 3, 7, 14, 30]
/** How many recent answers set the pace of a question, and the share of the interval kept
 *  after 0, 1, or 2 and more misses among them. Starting values to tune, not measured optima. */
export const recentLimit = 5
export const missFactors = [1, 0.75, 0.5]
/** Days until the next review. Stages start at 1; recent holds true for unaided answers. */
export function reviewInterval(stage: number, recent: readonly boolean[]) {
  const misses = recent.slice(-recentLimit).filter((solo) => !solo).length
  const days =
    intervals[Math.min(stage, intervals.length) - 1] *
    missFactors[Math.min(misses, missFactors.length - 1)]
  return Math.min(30, Math.max(1, Math.round(days)))
}
/** Which delayed group an answer belongs to, given when the question was last answered. */
export function recallGap(last: number | undefined, now: number) {
  if (!last || last > now) return
  const elapsed = now - last
  if (elapsed >= dayMs * 7) return 'afterWeek'
  if (elapsed >= dayMs * 0.5 && dayNumber(now) - dayNumber(last) === 1) return 'nextDay'
}
function countRecall(stats: RecallStats, gap: ReturnType<typeof recallGap>, solo: boolean) {
  const add = (r: Recall): Recall => ({ solo: r.solo + Number(solo), total: r.total + 1 })
  const next = { ...stats, all: add(stats.all) }
  if (gap) next[gap] = add(stats[gap])
  return next
}
function countMode(scores: ModeScores | undefined, source: Source, hit: boolean, solo: boolean) {
  const zero = { total: 0, hits: 0, solo: 0 }
  const next: ModeScores = { auto: zero, individual: zero, review: zero, ...scores }
  const { total, hits, solo: alone } = next[source]
  next[source] = { total: total + 1, hits: hits + Number(hit), solo: alone + Number(solo) }
  return next
}
/** Different questions whose review was finished unaided on this day. */
export const reviewedOn = (p: Profile, day = dayNumber()) =>
  Object.values(p.cards).filter((m) => m.reviewed === day).length
/** Pass each group to rate(solo, total), which gives '—' when nothing was counted. */
export const recallStats = (p: Profile): RecallStats => p.recall
export const ranks = ['未学習', '苦手', '学習中', '習得中', '長期定着']
export function rank(m?: Memory) {
  if (!m) return 0
  if (m.retry || m.hits / m.attempts < 0.5) return 1
  if (m.delayed >= 2 && m.run >= 3 && m.stage >= 3) return 4
  return m.run >= 2 ? 3 : 2
}

export const badgeNames = [
  '初めの一歩',
  '3問連続正解',
  '5問連続正解',
  '10問連続正解',
  'デイリー達成',
  '3日継続',
  '100問達成',
  '苦手を克服',
  '長期定着',
] as const

/** The app always passes source. Without it the answer is left out of the scores by mode. */
export function record(
  p: Profile,
  card: Card,
  hit: boolean,
  hint: boolean,
  ms: number,
  combo: number,
  goal: number,
  now = Date.now(),
  source?: Source,
) {
  const key = id(card),
    today = dayNumber(now)
  const past = p.cards[key]
  const m: Memory = {
    ...(past ?? {
      attempts: 0,
      hits: 0,
      hints: 0,
      ms: 0,
      run: 0,
      best: 0,
      last: 0,
      due: 0,
      stage: 0,
      delayed: 0,
      retry: false,
      recent: [],
    }),
  }
  const solo = hit && !hint
  const recall = countRecall(p.recall, recallGap(past?.last, now), solo)
  // Extra correct answers before the review date must not push out earlier misses.
  const counts = !solo || !m.stage || today >= m.due
  if (counts) m.recent = [...m.recent, solo].slice(-recentLimit)
  m.attempts++
  m.ms += ms
  if (hit) m.hits++
  if (hint) m.hints++
  m.run = solo ? m.run + 1 : 0
  m.best = Math.max(m.best, m.run)
  m.retry = !solo
  if (!solo) {
    m.stage = 0
    m.delayed = 0
    m.due = today
  } else if (counts) {
    // Early drills don't move the review date or count as delayed recall.
    if (m.stage && now - m.last >= dayMs * 0.5) m.delayed++
    m.stage = Math.min(intervals.length, m.stage + 1)
    m.due = today + reviewInterval(m.stage, m.recent)
  }
  if (past && past.due <= today && solo) m.reviewed = today
  m.last = now
  const day: Day = p.days[today] ?? { total: 0, hits: 0, ms: 0 }
  const daily: Day = { total: day.total + 1, hits: day.hits + Number(hit) }
  // A day started before times were kept has no reliable total, so leave it out.
  if (day.ms !== undefined) daily.ms = day.ms + ms
  const gained = solo ? 10 : 3
  const next: Profile = {
    ...p,
    total: p.total + 1,
    hits: p.hits + Number(hit),
    xp: p.xp + gained,
    ms: p.ms + ms,
    best: Math.max(p.best, combo),
    recall,
    cards: { ...p.cards, [key]: m },
    days: { ...p.days, [today]: daily },
  }
  if (source) next.byMode = countMode(p.byMode, source, hit, solo)
  const checks: Record<(typeof badgeNames)[number], boolean> = {
    初めの一歩: p.total === 0,
    '3問連続正解': combo >= 3,
    '5問連続正解': combo >= 5,
    '10問連続正解': combo >= 10,
    デイリー達成: daily.total >= goal,
    '3日継続': streak(next, today) >= 3,
    '100問達成': next.total >= 100,
    苦手を克服: !!past?.retry && solo,
    長期定着: rank(m) === 4,
  }
  const badges: string[] = badgeNames.filter((k) => checks[k] && !p.badges.includes(k))
  next.badges = [...p.badges, ...badges]
  return {
    next,
    gained,
    badges,
    up: level(next.xp) > level(p.xp),
    mission: daily.total === goal,
    personal: combo > p.best && p.best > 0,
  }
}

type Course = { stage: number; max: number; chromatic: boolean }
const stageFrets = [3, 5, 8, 12]
const stagePoints = [8, 20, 40]
/** Up to 3 points for each question, by its longest run of unaided answers. */
const maxPoints = 3
const allowsSharps = (p: Profile, stage: number) =>
  p.accidentals === 'on' || (p.accidentals !== 'off' && (stage >= 2 || p.range >= 8))
function cardsAt(inst: Instrument, p: Profile, skill: Skill, course: Course): Card[] {
  const all = board(inst, p.strings, p.tuning)
  const active = all.filter((x) => p.activeStrings.includes(x.string))
  let positions = (active.length ? active : all)
    .filter((x) => x.fret <= course.max && (course.chromatic || isNatural(x.midi)))
    .sort((a, b) => a.fret - b.fret)
  if (skill !== 'fret' && course.stage === 0 && !p.range) {
    // Keep initial written notes near the staff, unless the chosen strings have none there.
    const [low, high] = inst === 'guitar' ? [48, 65] : [29, 47]
    const near = positions.filter((x) => x.midi >= low && x.midi <= high)
    if (near.length) positions = near
  }
  if (!positionPrompt(skill))
    positions = positions.filter((x, i) => positions.findIndex((y) => y.midi === x.midi) === i)
  return positions.map((pos) => ({ skill, pos }))
}
/** Points needed to leave a stage. With few strings there may not be enough questions to earn
 *  the usual number, so knowing all of them is enough. */
function pointsToLeave(p: Profile, skill: Skill, stage: number) {
  const course = {
    stage,
    max: stageFrets[stage],
    chromatic: allowsSharps({ ...p, range: 0 }, stage),
  }
  // A profile does not name its instrument. Six strings fit both, so use the smaller count.
  const counts = (Object.keys(tunings) as Instrument[])
    .filter((inst) => Object.hasOwn(tunings[inst], p.strings))
    .map((inst) => cardsAt(inst, { ...p, range: 0 }, skill, course).length)
  return Math.min(stagePoints[stage], maxPoints * Math.min(...counts))
}
/** Each skill advances on its own answers, so practising one leaves the others as they are. */
export function curriculum(p: Profile, skill: Skill): Course {
  let points = 0
  for (const [key, m] of Object.entries(p.cards))
    if (key.startsWith(skill + '/')) points += Math.min(maxPoints, m.best)
  let stage = 0
  while (stage < stagePoints.length && points >= pointsToLeave(p, skill, stage)) stage++
  return { stage, max: p.range || stageFrets[stage], chromatic: allowsSharps(p, stage) }
}
export const pool = (inst: Instrument, p: Profile) =>
  skills.flatMap((skill) => cardsAt(inst, p, skill, curriculum(p, skill)))
export function reviews(inst: Instrument, p: Profile, day = dayNumber()) {
  return pool(inst, p)
    .filter((c) => p.cards[id(c)]?.due <= day)
    .sort((a, b) => p.cards[id(a)].due - p.cards[id(b)].due)
}
/** Up to 10 weak or due cards in the current practice range, most pressing first. */
export function reviewQueue(inst: Instrument, p: Profile, now = Date.now()): Card[] {
  const today = dayNumber(now)
  const score = (c: Card) => priority(p.cards[id(c)], now)
  return pool(inst, p)
    .filter((c) => {
      const m: Memory | undefined = p.cards[id(c)]
      return !!m && (rank(m) === 1 || m.due <= today)
    })
    .sort((a, b) => score(b) - score(a))
    .slice(0, 10)
}
/** Why the automatic mode asks a question. Every question is in exactly one group. */
export type Kind = 'due' | 'weak' | 'fresh' | 'check' | 'learning'
export function kindOf(m: Memory | undefined, today = dayNumber()): Kind {
  if (!m) return 'fresh'
  if (rank(m) === 1) return 'weak'
  if (m.due <= today) return 'due'
  return rank(m) >= 3 ? 'check' : 'learning'
}
/** Questions of each kind per 10 in the automatic mode. Starting values to tune, not measured
 *  optima. Kinds at 0 are used only when the others run out. The busy mix applies when more than
 *  busyAt questions are weak or due, and the rest mix when none is weak, due or fresh. */
export const autoMix: Record<'usual' | 'busy' | 'rest', Record<Kind, number>> & { busyAt: number } =
  {
    usual: { due: 4, weak: 3, fresh: 2, check: 1, learning: 0 },
    busy: { due: 5, weak: 4, fresh: 1, check: 0, learning: 0 },
    rest: { due: 0, weak: 0, fresh: 0, check: 1, learning: 3 },
    busyAt: 20,
  }
/** The available kind furthest behind its share. Any number of questions keeps the proportions,
 *  and the share of a missing kind is split among the rest. */
export function nextKind(used: readonly Kind[], available: ReadonlySet<Kind>, busy = false) {
  const pressing = (['due', 'weak', 'fresh'] as const).some((kind) => available.has(kind))
  const mix = !pressing ? autoMix.rest : busy ? autoMix.busy : autoMix.usual
  let best: Kind | undefined
  let top = -1
  for (const kind of Object.keys(mix) as Kind[]) {
    if (!available.has(kind)) continue
    const need = mix[kind] / (used.filter((k) => k === kind).length + 0.5)
    if (need > top) {
      top = need
      best = kind
    }
  }
  return best
}
/** kind is kept from when the question was drawn, as answering it changes its group. */
export type Attempt = { card: Card & { kind?: Kind }; solo: boolean }
export type Question = Card & {
  flat: boolean
  chromatic: boolean
  choices: number[]
  kind?: Kind
}

function weighted(notes: number[], weight: (n: number) => number) {
  let left = Math.random() * notes.reduce((sum, n) => sum + weight(n), 0)
  return notes.find((n) => (left -= weight(n)) < 0) ?? notes[notes.length - 1]
}
// Vary which side the wrong notes are on so the middle note is not a giveaway.
function distractors(midi: number, chromatic: boolean, p?: Profile) {
  const weak = new Set<number>()
  for (const [key, m] of Object.entries(p?.cards ?? {})) {
    if (rank(m) === 1) weak.add(Number(key.split('/')[1]))
  }
  const sides = [
    [1, 1],
    [-1, -1],
    [-1, 1],
  ][Math.floor(Math.random() * 3)]
  const octave = Math.random() < 0.2 ? Math.floor(Math.random() * 2) : -1
  const picked: number[] = []
  sides.forEach((side, i) => {
    if (i === octave) {
      picked.push(midi + 12 * side)
      return
    }
    // Five semitones always include at least two natural notes.
    const near = [1, 2, 3, 4, 5]
      .map((n) => midi + n * side)
      .filter((n) => (chromatic || isNatural(n)) && !picked.includes(n))
    picked.push(weighted(near, (n) => (weak.has(n) ? 4 : 1) / Math.abs(n - midi)))
  })
  return picked
}
/** Pass the profile to favour the learner's weak notes as wrong choices. */
export function question(card: Card, allowChromatic: boolean, p?: Profile): Question {
  const { midi } = card.pos
  const chromatic = allowChromatic || !isNatural(midi)
  const choices = [midi, ...distractors(midi, chromatic, p)]
  for (let i = 2; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[choices[i], choices[j]] = [choices[j], choices[i]]
  }
  return { ...card, chromatic, flat: chromatic && Math.random() < 0.5, choices }
}
function priority(m: Memory | undefined, now: number) {
  if (!m) return 50
  const days = dayNumber(now) - m.due
  const age = (now - m.last) / dayMs
  return (
    (m.retry ? 115 : days >= 0 ? 80 : 0) +
    Math.min(12, Math.max(0, days)) +
    12 * (1 - m.hits / m.attempts) +
    (6 * m.hints) / m.attempts +
    Math.min(6, m.ms / m.attempts / 2000) +
    Math.min(6, age) -
    Math.min(m.best, 5)
  )
}
type Candidate = { card: Card; m?: Memory; kind: Kind; gap: number; retry: boolean }
/** Narrow the automatic mode down to the questions that may come next. */
function autoCandidates(all: Candidate[], history: Attempt[]) {
  const repeated = (i: number) =>
    i > 0 && history.slice(0, i).some((h) => id(h.card) === id(history[i].card))
  // A missed question returns after two others. Two repeats in a row make room for another one.
  const n = history.length
  const retries = all.filter((c) => c.retry)
  if (retries.length && !(repeated(n - 1) && repeated(n - 2))) {
    const longest = Math.max(...retries.map((c) => c.gap))
    return retries.filter((c) => c.gap === longest)
  }
  // Repeat a question within a session only when there are too few to choose from.
  let open = all
  for (const gap of [Infinity, 3, 2]) {
    const rested = all.filter((c) => c.gap >= gap)
    if (rested.length) {
      open = rested
      break
    }
  }
  const waiting = all.filter((c) => c.kind === 'weak' || c.kind === 'due').length
  const used = history.flatMap((h) => h.card.kind ?? [])
  const kind = nextKind(used, new Set(open.map((c) => c.kind)), waiting > autoMix.busyAt)
  return open.filter((c) => c.kind === kind)
}
const basics: Skill[] = [
  ...(['fret', 'fret', 'read', 'fret', 'read'] as const),
  ...(['toBoard', 'toStaff', 'fret', 'read', 'toBoard'] as const),
]
function autoSkill(p: Profile) {
  // Only automatic answers move this on, across sessions and reloads.
  const done = p.byMode?.auto.total ?? 0
  const beginner = !curriculum(p, 'fret').stage || !curriculum(p, 'read').stage
  const rotation = beginner ? basics : skills
  // The extra step every 10 stops the same skill meeting the same slot of the mix each session.
  return rotation[(done + Math.floor(done / 10)) % rotation.length]
}
/** Questions in skip are avoided while there are others to ask. */
export function draw(
  inst: Instrument,
  p: Profile,
  mode: Mode,
  history: Attempt[],
  focus?: Position,
  skip: readonly Card[] = [],
): Question {
  const ask = (card: Card) => question(card, curriculum(p, card.skill).chromatic, p)
  const i = history.length
  const skipped = new Set(skip.map(id))
  if (focus && i < 2) {
    const card: Card = { pos: focus, skill: i === 0 ? 'toBoard' : 'toStaff' }
    if (!skipped.has(id(card))) return ask(card)
  }
  const allowed: Skill[] =
    mode === 'auto' ? skills : mode === 'link' ? ['toBoard', 'toStaff'] : [mode]
  const target = mode === 'auto' ? autoSkill(p) : allowed[i % allowed.length]
  const now = Date.now()
  const cards = pool(inst, p)
  // Keep a note chosen explicitly in the explorer eligible for a retry,
  // even when it falls outside the automatic beginner range.
  if (focus) {
    for (const attempt of history.slice(0, 2)) {
      if (!attempt.solo && !cards.some((c) => id(c) === id(attempt.card))) cards.push(attempt.card)
    }
  }
  let candidates = cards
    .filter((card) => allowed.includes(card.skill))
    .map((card): Candidate => {
      const key = id(card)
      const m: Memory | undefined = p.cards[key]
      const last = history.findLastIndex((h) => id(h.card) === key)
      const gap = last === -1 ? Infinity : i - last
      const retry = last >= 0 && gap >= 3 && !history[last].solo
      return { card, m, kind: kindOf(m, dayNumber(now)), gap, retry }
    })
  const others = candidates.filter((c) => !skipped.has(id(c.card)))
  if (others.length) candidates = others
  if (mode === 'auto') candidates = autoCandidates(candidates, history)
  const opening = new Set(skills.filter((skill) => curriculum(p, skill).stage === 0))
  let best = candidates[0]
  let top = -Infinity
  for (const candidate of candidates) {
    const { card, m, gap, retry } = candidate
    let score = priority(m, now) + Math.random() * 8
    if (card.skill === target) score += 28
    if (retry) score += 100
    if (mode === 'link' && history.at(-1)?.card.skill === card.skill && !retry) score -= 145
    if (gap <= 2) score -= 300
    else if (gap < Infinity && !retry) score -= 80
    if (history.at(-1)?.card.pos.midi === card.pos.midi) score -= 18
    if (!m && card.pos.fret === 0 && opening.has(card.skill)) score += 6
    if (score > top) {
      top = score
      best = candidate
    }
  }
  const q = ask({ skill: best.card.skill, pos: best.card.pos })
  return mode === 'auto' ? { ...q, kind: best.kind } : q
}
