import {
  curriculum,
  reviewedOn,
  type ModeScore,
  type ModeScores,
  type Profile,
} from './learning.ts'
import type { Skill } from './music.ts'

export type { ModeScore }
export type ProgressView = {
  ranges: Record<Skill, Pick<ReturnType<typeof curriculum>, 'max' | 'chromatic'>>
  byMode?: ModeScores
  reviewedToday?: number
}

/** Counts are left out until answers have been measured. Earlier answers have no mode tag. */
export function progressView(p: Profile): ProgressView {
  const range = (skill: Skill) => {
    const { max, chromatic } = curriculum(p, skill)
    return { max, chromatic }
  }
  const view: ProgressView = {
    ranges: {
      fret: range('fret'),
      read: range('read'),
      toBoard: range('toBoard'),
      toStaff: range('toStaff'),
    },
  }
  return p.byMode ? { ...view, byMode: p.byMode, reviewedToday: reviewedOn(p) } : view
}
