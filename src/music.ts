export const instruments = { guitar: 'ギター', bass: 'ベース' }
export type Instrument = keyof typeof instruments
export const tunings: Record<Instrument, Record<number, number[]>> = {
  guitar: {
    6: [64, 59, 55, 50, 45, 40],
    7: [64, 59, 55, 50, 45, 40, 35],
    8: [64, 59, 55, 50, 45, 40, 35, 30],
  },
  bass: {
    4: [43, 38, 33, 28],
    5: [43, 38, 33, 28, 23],
    6: [48, 43, 38, 33, 28, 23],
  },
}
export const frets = Array.from({ length: 13 }, (_, i) => i)
export type Position = { string: number; fret: number; midi: number }
export const openRange = { min: 12, max: 84 }
/** Open strings from high to low. An empty tuning means standard. */
export function validTuning(value: unknown, strings: number): value is number[] {
  return (
    Array.isArray(value) &&
    (value.length === 0 || value.length === strings) &&
    value.every(
      (n, i) =>
        Number.isInteger(n) &&
        n >= openRange.min &&
        n <= openRange.max &&
        (i === 0 || n < value[i - 1]),
    )
  )
}
/** Unique 1-based string numbers. An empty list means all strings. */
export function validStrings(value: unknown, strings: number): value is number[] {
  return (
    Array.isArray(value) &&
    new Set(value).size === value.length &&
    value.every((n) => Number.isInteger(n) && n >= 1 && n <= strings)
  )
}
export function board(
  instrument: Instrument,
  strings: number,
  tuning: number[] = [],
): Position[] {
  const opens = tuning.length === strings ? tuning : tunings[instrument][strings]
  return opens.flatMap((open, index) =>
    frets.map((fret) => ({ string: index + 1, fret, midi: open + fret })),
  )
}
export function location(p: Position) {
  return p.string + '弦・' + (p.fret ? p.fret + 'フレット' : '開放弦')
}
export const natural = [0, 2, 4, 5, 7, 9, 11]
export const isNatural = (midi: number) => natural.includes(midi % 12)
const letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
const kana = ['ド', 'レ', 'ミ', 'ファ', 'ソ', 'ラ', 'シ']
export function nameOf(midi: number, flat = false, jp = false) {
  const sign = isNatural(midi) ? '' : flat ? '♭' : '♯'
  const base = (midi % 12) + (sign ? (flat ? 1 : -1) : 0)
  return (jp ? kana : letters)[natural.indexOf(base)] + sign
}
export const written = (midi: number) => midi + 12
export const pitch = (midi: number, flat = false) =>
  nameOf(midi, flat) + (Math.floor(midi / 12) - 1)
export function notation(midi: number, flat = false) {
  const note = written(midi)
  const [letter, sign] = nameOf(note, flat)
  return {
    key: letter.toLowerCase() + '/' + (Math.floor(note / 12) - 1),
    accidental: sign === '♭' ? 'b' : sign ? '#' : '',
  }
}
export const clef = (instrument: Instrument) => (instrument === 'guitar' ? 'ト音記号' : 'ヘ音記号')
export type Skill = 'fret' | 'read' | 'toBoard' | 'toStaff'
export const skills: Skill[] = ['fret', 'read', 'toBoard', 'toStaff']
export const labels = {
  fret: '指板 → 音名',
  read: '五線譜 → 音名',
  toBoard: '五線譜 → 指板',
  toStaff: '指板 → 五線譜',
}
export type Mode = 'auto' | 'fret' | 'read' | 'link'
export const modes = {
  auto: 'おまかせトレーニング',
  fret: '指板トレーニング',
  read: '読譜トレーニング',
  link: '指板 × 五線譜',
  explore: '指板を確認',
}
export const positionPrompt = (skill: Skill) => skill === 'toStaff' || skill === 'fret'
export type Card = { skill: Skill; pos: Position }
export function id({ skill, pos: p }: Card) {
  // Include tuning in position keys. A six-string bass adds a high C.
  return [skill, p.midi, positionPrompt(skill) ? p.string + '-' + p.fret : ''].join('/')
}
export function correct({ skill, pos }: Card, answer: number | null) {
  if (answer === null) return false
  return skill === 'fret' || skill === 'read' ? answer % 12 === pos.midi % 12 : answer === pos.midi
}
