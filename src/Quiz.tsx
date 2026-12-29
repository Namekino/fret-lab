import { useLayoutEffect, useState, useRef } from 'react'
import { X } from 'lucide-react'
import { useAdvance } from './useAdvance'
import { recallWait, useRecallDelay } from './useRecallDelay'
import { Board, PitchPair, Staff } from './Instruments'
import {
  board,
  correct,
  frets,
  location,
  labels,
  modes,
  nameOf,
  natural,
  pitch,
  positionPrompt,
  skills,
  type Mode,
  type Position,
  type Card,
} from './music.ts'
import {
  draw,
  curriculum,
  question,
  level,
  rate,
  record,
  reviews,
  sourceOf,
  type Profile,
  type Settings,
  type Attempt,
} from './learning.ts'
import { sound } from './audio'
import { Bar, Metrics } from './Shared'

export type Session = { mode: Mode; count: number; focus?: Position; review?: Card[] }
type Answer = Attempt & {
  hit: boolean
  combo: number
  xp: number
  badges: string[]
  up: boolean
  mission: boolean
  personal: boolean
  selected?: Position
  value: number | null
  /** The records as they were, to take the answer back. */
  before: Profile
}

type Props = {
  session: Session
  p: Profile
  s: Settings
  save: (next: Profile) => void
  exit: () => void
}
/** Ignore choices this long after they replace the reveal button, so a double tap is not an answer. */
const tapGuardMs = 300
/** Wrong taps on the fretboard, where the targets are small, can be taken back this many times. */
const undoLimit = 2
const titles = {
  fret: 'この位置の音名は？',
  read: '五線譜の音名は？',
  toBoard: '音符と同じ高さの音はどこですか？',
  toStaff: 'この位置の音符は？',
}
export function Quiz({ session, p, s, save, exit }: Props) {
  const { mode, count, focus, review } = session,
    inst = s.instrument
  const [history, setHistory] = useState<Answer[]>([])
  /** Questions whose answers were taken back. They are not asked again in this session. */
  const [undone, setUndone] = useState<Card[]>([])
  const prompt = (answers: Answer[]) =>
    review
      ? question(review[answers.length], curriculum(p, review[answers.length].skill).chromatic, p)
      : draw(inst, p, mode, answers, focus, undone)
  const [q, setQ] = useState(() => prompt([]))
  const [answer, setAnswer] = useState<Answer>()
  const [hint, setHint] = useState(false)
  const [paused, setPaused] = useState(false)
  const stopDialog = useRef<HTMLDialogElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const { skill, pos, flat } = q,
    n = pos.midi
  const combo = answer?.combo ?? history.at(-1)?.combo ?? 0
  const done = history.length === count
  const options = q.chromatic ? frets.slice(0, 12) : natural
  const matches = board(inst, p.strings, p.tuning).filter((x) => x.midi === n)
  const link = skill === 'toStaff' || skill === 'toBoard'
  const auto = !!answer?.hit && !!s.advance
  const { ready, reveal, elapsedMs } = useRecallDelay({
    question: q,
    delay: s.recallDelay,
    paused,
    answered: !!answer,
  })
  useAdvance(s.advance, auto, paused, nextQuestion)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [q, done])
  useLayoutEffect(() => {
    if (answer) feedback.current?.scrollIntoView({ block: 'nearest' })
  }, [answer])
  function choose(value: number) {
    if (recallWait(q, s.recallDelay) && elapsedMs() < tapGuardMs) return
    submit(value)
  }
  function submit(value: number | null, selected?: Position) {
    if (answer || !ready) return
    const hit = correct(q, value)
    const run = hit ? combo + 1 : 0
    const result = record(
      p,
      q,
      hit,
      hint,
      Math.round(elapsedMs()),
      run,
      s.goal,
      Date.now(),
      sourceOf(mode, !!review),
    )
    const { next, gained, badges, mission, personal, up } = result
    sound(s, hit, run, up || !!badges.length || mission)
    save(next)
    setAnswer({
      hit,
      solo: hit && !hint,
      card: q,
      combo: run,
      xp: gained,
      badges,
      mission,
      personal,
      up,
      selected,
      value,
      before: p,
    })
  }
  function nextQuestion() {
    if (!answer || stopDialog.current?.open) return
    const attempts = [...history, answer]
    setHistory(attempts)
    if (attempts.length < count) setQ(prompt(attempts))
    setAnswer(undefined)
    setHint(false)
  }
  const canUndo = !!answer?.selected && !answer.hit && undone.length < undoLimit
  function undo() {
    if (!answer || !canUndo || stopDialog.current?.open) return
    const { before } = answer
    const taken = [...undone, q]
    // Saving merges, so clear what the first answer may have added.
    save({ byMode: undefined, ...before })
    setUndone(taken)
    // The answer has been shown, so ask something else, outside a prepared review list.
    setQ(draw(inst, before, mode, history, focus, [...taken, ...(review ?? [])]))
    setAnswer(undefined)
    setHint(false)
  }
  function confirmStop() {
    setPaused(true)
    stopDialog.current?.showModal()
  }
  if (done) {
    const hits = history.filter((h) => h.hit).length
    const best = Math.max(...history.map((h) => h.combo))
    const badges = history.flatMap((h) => h.badges)
    const xp = history.reduce((sum, h) => sum + h.xp, 0)
    const due = reviews(inst, p).length
    const breakdown = skills
      .map((skill) => {
        const answers = history.filter(({ card }) => card.skill === skill)
        return { skill, total: answers.length, solo: answers.filter((a) => a.solo).length }
      })
      .filter(({ total }) => total > 0)
    return (
      <>
        <header>
          <button aria-label="閉じる" className="circle" onClick={exit}>
            <X />
          </button>
          {history.some((h) => h.personal) && <span className="accent">連続正解の記録を更新</span>}
        </header>
        <section className="result">
          <h1>{review ? '復習の結果' : mode === 'auto' ? 'おまかせの結果' : '個別練習の結果'}</h1>
          <p>
            {count}問中{history.filter((h) => h.solo).length}問を自力で正解
          </p>
          <div className="row score">
            <span>正解率</span>
            <b>{rate(hits, count)}</b>
          </div>
          <Bar value={hits / count} />
        </section>
        <Metrics
          items={[
            ['正解数', hits, '/' + count],
            ['最高連続正解', best, '問'],
            ['獲得XP', '+' + xp],
          ]}
        />
        {breakdown.length > 1 && (
          <section className="panel" aria-labelledby="breakdown-title">
            <div className="row">
              <b id="breakdown-title">今回の自力正解率</b>
              <small>分野別</small>
            </div>
            {breakdown.map(({ skill, solo, total }) => (
              <div className="recall-row" key={skill}>
                <span>{labels[skill]}</span>
                <small>
                  {solo}/{total}
                </small>
                <b>{rate(solo, total)}</b>
              </div>
            ))}
          </section>
        )}
        {history.some((h) => h.up) && (
          <div className="reward">
            <b>レベル{level(p.xp)}に到達</b>
          </div>
        )}
        {!!badges.length && (
          <div className="reward">
            <div>
              <b>今回の実績</b>
              <ul className="earned-list">
                {badges.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            </div>
          </div>
        )}
        <div className="panel">
          <div className="row">
            <b>復習待ち</b>
            <span>{due}問</span>
          </div>
          <p className="muted">
            {due ? 'おまかせと各分野の練習で復習できます。' : '復習日になると再び出題します。'}
          </p>
        </div>
        <button className="cta" onClick={exit}>
          練習メニューへ戻る
        </button>
      </>
    )
  }

  function state(value: number) {
    return !answer ? '' : correct(q, value) ? 'hit' : answer.value === value ? 'missed' : ''
  }
  const help =
    skill === 'toBoard'
      ? matches[0].string +
        '弦の ' +
        Math.max(0, matches[0].fret - 2) +
        '〜' +
        Math.min(12, matches[0].fret + 2) +
        'F にあります'
      : skill === 'fret'
        ? pos.fret
          ? '開放弦は ' + nameOf(n - pos.fret, flat, s.jp) + '。1フレットで半音ずつ上がります。'
          : '隣の半音上は ' + nameOf(n + 1, flat, s.jp)
        : skill === 'read'
          ? inst === 'guitar'
            ? '下から1本目の線が E（ミ）、2本目が G（ソ）です。'
            : '下から1本目の線が G（ソ）、2本目が B（シ）です。'
          : '記譜では ' +
            (n + 12 < (inst === 'guitar' ? 71 : 50)
              ? '五線の中央より下'
              : '五線の中央か、それより上') +
            ' の音です。'
  return (
    <section className={'quiz ' + (link ? 'link' : '')}>
      <header>
        <button className="stop" aria-haspopup="dialog" onClick={confirmStop}>
          <X size={17} /> 中止
        </button>
        <div className="bar">
          <i style={{ width: ((history.length + 1) / count) * 100 + '%' }} />
        </div>
        <b>
          {history.length + 1} / {count}
        </b>
      </header>
      <dialog
        ref={stopDialog}
        className="stop-dialog"
        aria-labelledby="stop-title"
        aria-describedby="stop-detail"
        onClose={() => setPaused(false)}
      >
        <h2 id="stop-title">練習を中止しますか？</h2>
        <p id="stop-detail" className="muted">
          {history.length || answer
            ? '回答済みの記録と獲得したXPは残ります。'
            : '未回答の問題は成績に含まれません。'}
        </p>
        <button className="cta" onClick={() => stopDialog.current?.close()}>
          練習を続ける
        </button>
        <button className="secondary" onClick={exit}>
          中止して練習メニューへ
        </button>
      </dialog>
      <div className="question">
        <div className="combo">
          {combo > 0
            ? combo + '問連続正解'
            : review
              ? '苦手な問題の復習'
              : link
                ? modes.link
                : modes[skill]}
        </div>
        <h1>{titles[skill]}</h1>
        {positionPrompt(skill) && <p className="muted">{location(pos)}</p>}
      </div>
      {!positionPrompt(skill) && <Staff inst={inst} midi={n} flat={flat} />}
      {skill !== 'read' && (
        <Board
          key={history.length}
          inst={inst}
          profile={p}
          lefty={s.lefty}
          flat={flat}
          target={skill === 'toBoard' && !answer ? undefined : pos}
          reveal={!!answer}
          selected={answer?.selected}
          pick={skill === 'toBoard' && !answer ? (x) => submit(x.midi, x) : undefined}
        />
      )}
      {skill !== 'toBoard' && (
        <div className="choices">
          <div className={skill === 'toStaff' ? 'staff-options' : 'options'} inert={!ready}>
            {(skill === 'toStaff' ? q.choices : options).map((v, i) => (
              <button
                key={v}
                disabled={!ready || !!answer}
                className={(skill === 'toStaff' ? 'staff-option ' : 'option ') + state(v)}
                onClick={() => choose(v)}
              >
                {skill === 'toStaff' ? (
                  <>
                    <b>{'ABC'[i]}</b>
                    <Staff small inst={inst} midi={v} flat={flat} />
                  </>
                ) : (
                  nameOf(v, flat, s.jp)
                )}
              </button>
            ))}
          </div>
          {!ready && (
            <button className="reveal" onClick={reveal}>
              すぐに表示
            </button>
          )}
        </div>
      )}
      {!answer ? (
        <>
          {hint && <p className="hint">{help}</p>}
          <div className={ready ? 'hint-row' : 'hint-row waiting'}>
            <button onClick={() => setHint(true)} disabled={!ready || hint}>
              ヒント
            </button>
            <button onClick={() => submit(null)} disabled={!ready}>
              わからない
            </button>
          </div>
        </>
      ) : (
        <div className="response" ref={feedback} role="status">
          <div
            className={
              'feedback ' +
              (answer.hit ? 'success' : 'retry') +
              ([3, 5, 10].includes(combo) ? ' bonus' : '')
            }
          >
            <div className="row">
              <strong>{answer.hit ? '正解' : '正しい答え'}</strong>
              <b className="earned">+{answer.xp} XP</b>
            </div>
            <b>
              {nameOf(n, flat)}（{nameOf(n, flat, true)}）<PitchPair midi={n} flat={flat} />
            </b>
            {link && (
              <p>
                {matches
                  .map((x) => x.string + '弦' + (x.fret ? x.fret + 'F' : '開放'))
                  .join(' ・ ')}
              </p>
            )}
            {answer.selected && !answer.hit && (
              <p>選んだ実音は {pitch(answer.selected.midi, flat)}</p>
            )}
            {answer.up && <b className="level-up">レベル{level(p.xp)}に到達</b>}
            {!!answer.badges.length && (
              <ul className="earned-list" aria-label="実績">
                {answer.badges.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            )}
            {answer.mission && !answer.badges.includes('デイリー達成') && <b>今日の目標を達成</b>}
          </div>
          <button className="cta advance" onClick={nextQuestion}>
            {auto && (
              <i
                aria-hidden="true"
                style={{
                  animationDuration: s.advance + 'ms',
                  animationPlayState: paused ? 'paused' : 'running',
                }}
              />
            )}
            {history.length + 1 === count ? '結果を見る' : '次の問題'}
          </button>
          {canUndo && (
            <button className="undo" onClick={undo}>
              押し間違えたので取り消す
            </button>
          )}
        </div>
      )}
    </section>
  )
}
