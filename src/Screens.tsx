import { useState } from 'react'
import { ArrowLeft, ChevronRight, Check, Minus } from 'lucide-react'
import { Backup, Clear, Strings } from './Preferences'
import { Board, PitchPair, Staff } from './Instruments'
import { Bar, Metrics } from './Shared'
import { Art } from './Art'
import { progressView, type ProgressView } from './ProgressView'
import {
  board,
  id,
  instruments,
  labels,
  location,
  modes,
  nameOf,
  pitch,
  positionPrompt,
  skills,
  tunings,
  type Instrument,
  type Mode,
  type Position,
  type Card,
} from './music.ts'
import {
  badgeNames,
  dayNumber,
  level,
  rank,
  ranks,
  rate,
  recallDelays,
  recallStats,
  reviews,
  reviewQueue,
  type Accidentals,
  type Data,
  streak,
  type Profile,
  type Recall,
  type RecallDelay,
  type Settings,
} from './learning.ts'

type Props = { p: Profile; s: Settings }
const menu = [
  ['fret', '位置から', '音名を答える'],
  ['read', '音符から', '音名を答える'],
  ['link', '音符と位置を', '交互に答える'],
  ['explore', '音の並びを', '自由に調べる'],
] as const

function rangeText(ranges: ProgressView['ranges']) {
  const sameMax = skills.every((skill) => ranges[skill].max === ranges.fret.max)
  const sameNotes = skills.every((skill) => ranges[skill].chromatic === ranges.fret.chromatic)
  return {
    frets: sameMax ? '0〜' + ranges.fret.max + 'F' : '分野別',
    notes: sameNotes ? (ranges.fret.chromatic ? 'あり' : 'なし') : '分野別',
  }
}

export function Practice({
  p,
  s,
  autoCount,
  start,
  settings,
}: Props & {
  autoCount: number
  start: (mode: Mode | 'explore') => void
  settings: () => void
}) {
  const count = p.days[dayNumber()]?.total ?? 0
  const achieved = count >= s.goal
  const due = reviews(s.instrument, p).length
  const range = rangeText(progressView(p).ranges)
  return (
    <>
      <section className={achieved ? 'daily complete' : 'daily'}>
        <div className="row">
          <h1>今日の練習</h1>
          <span>
            {count} / {s.goal}問
          </span>
        </div>
        <Bar value={count / s.goal} />
        <div className="row muted">
          <span>{streak(p)}日連続</span>
          <span className="accent">{achieved ? '目標達成' : 'あと' + (s.goal - count) + '問'}</span>
        </div>
      </section>
      <button className="mode auto" onClick={() => start('auto')}>
        <Art mode="auto" />
        <span className="mode-text">
          <span className="row">
            <b>{modes.auto}</b>
            <span className="batch">
              {autoCount}問 <ChevronRight size={16} />
            </span>
          </span>
          <span className="tag">
            {due ? '復習待ち ' + due + '問・苦手な問題を優先' : '指板と読譜を組み合わせて出題'}
          </span>
        </span>
      </button>
      <section className="menu" aria-labelledby="individual-title">
        <div className="row">
          <h2 id="individual-title">個別練習と確認</h2>
          <small>おまかせと履歴を共有</small>
        </div>
        {menu.map(([mode, subject, action]) => (
          <button key={mode} className="mode" onClick={() => start(mode)}>
            <Art mode={mode} />
            <span className="mode-text">
              <b>{modes[mode]}</b>
              <span className="tag">
                {subject}
                <span>{action}</span>
              </span>
            </span>
          </button>
        ))}
      </section>
      <button className="row range" onClick={settings}>
        <span>
          出題範囲　{range.frets}
          {p.range ? '' : '（自動）'}
          <small>
            ♯・♭ {range.notes}
            {p.accidentals === 'auto' && '（自動）'}
          </small>
          {!!p.activeStrings.length && <small>対象は{p.activeStrings.join('・')}弦</small>}
        </span>
        <span className="accent">変更</span>
      </button>
    </>
  )
}
export function Explore({ p, s, start }: Props & { start: (pos: Position) => void }) {
  const all = board(s.instrument, p.strings, p.tuning)
  const [pos, setPos] = useState(
    () => all.find((x) => x.midi === (s.instrument === 'guitar' ? 55 : 43)) ?? all[0],
  )
  const same = all.filter((x) => x.midi === pos.midi)
  return (
    <>
      <div className="question">
        <h1>
          {nameOf(pos.midi)}（{nameOf(pos.midi, false, true)}）
        </h1>
        <p className="muted">
          <PitchPair midi={pos.midi} />
        </p>
      </div>
      <Staff inst={s.instrument} midi={pos.midi} />
      <Board
        inst={s.instrument}
        profile={p}
        lefty={s.lefty}
        explore
        target={pos}
        reveal
        pick={setPos}
      />
      <div className="panel">
        <div className="row">
          <b>同じ高さの音</b>
          <span className="muted">{same.length}箇所</span>
        </div>
        {same.map((x) => (
          <div className="row pitch" key={x.string}>
            {location(x)}
            <b className="accent">{pitch(x.midi)}</b>
          </div>
        ))}
      </div>
      <button className="cta" onClick={() => start(pos)}>
        この音を練習する
      </button>
    </>
  )
}
const modeNames = [
  ['auto', 'おまかせ'],
  ['individual', '個別練習'],
  ['review', '復習'],
] as const

function ModeScores({ scores }: { scores: NonNullable<ProgressView['byMode']> }) {
  return (
    <section className="panel" aria-labelledby="mode-title">
      <div className="row">
        <b id="mode-title">モード別の成績</b>
        <small>集計開始以降</small>
      </div>
      <table className="mode-scores">
        <thead>
          <tr>
            <th>練習</th>
            <th>回答数</th>
            <th>正解率</th>
            <th>自力正解率</th>
          </tr>
        </thead>
        <tbody>
          {modeNames.map(([key, label]) => {
            const { total, hits, solo } = scores[key]
            return (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{total}問</td>
                <td>{rate(hits, total)}</td>
                <td>{rate(solo, total)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

export function Stats({ s, p, start }: Props & { start: (cards: Card[]) => void }) {
  const today = dayNumber()
  const due = reviewQueue(s.instrument, p)
  const pending = reviews(s.instrument, p, today)
  const { ranges, byMode, reviewedToday } = progressView(p)
  const all = board(s.instrument, p.strings, p.tuning)
  const recall = recallStats(p)
  const recallRows: [string, Recall][] = [
    ['全回答', recall.all],
    ['翌日', recall.nextDay],
    ['7日以上あけた復習', recall.afterWeek],
  ]
  const records = Object.entries(p.cards)
  const [speed, setSpeed] = useState(false)
  const week = Array.from({ length: 7 }, (_, i) => p.days[today + i - 6])
  const longest = Math.max(1, ...week.map((d) => (d?.ms ? d.ms / d.total : 0)))
  return (
    <>
      <Metrics
        items={[
          ['正解率', rate(p.hits, p.total), '', 'accent'],
          ['平均回答', p.total ? (p.ms / p.total / 1000).toFixed(1) : '—', '秒'],
          ['継続', streak(p, today), '日'],
        ]}
      />
      <div className="panel level">
        <div className="row">
          <h2>レベル {level(p.xp)}</h2>
          <span>{p.xp} XP</span>
        </div>
        <Bar value={(p.xp % 200) / 200} />
        <p className="muted">次のレベルまであと{200 - (p.xp % 200)} XP</p>
      </div>
      <div className="panel">
        <div className="chart-tabs">
          <button aria-pressed={!speed} onClick={() => setSpeed(false)}>
            正解率の推移
          </button>
          <button aria-pressed={speed} onClick={() => setSpeed(true)}>
            回答時間
          </button>
          <small>7日間</small>
        </div>
        <div className="chart">
          {week.map((data, i) => {
            const day = today + i - 6
            const mean = data?.ms === undefined ? undefined : data.ms / data.total
            const fraction = speed
              ? mean === undefined
                ? null
                : mean / longest
              : data
                ? data.hits / data.total
                : null
            return (
              <div key={day}>
                <b>
                  {speed
                    ? mean === undefined
                      ? '—'
                      : (mean / 1000).toFixed(1)
                    : data
                      ? rate(data.hits, data.total)
                      : '—'}
                </b>
                <i style={{ height: fraction === null ? 0 : fraction * 58 + 2 }} />
                <small>{'日月火水木金土'[new Date(day * 86400000).getUTCDay()]}</small>
              </div>
            )
          })}
        </div>
        {speed && <small>1問あたりの平均回答時間（秒）</small>}
        <div className="row muted">
          <span>累計回答 {p.total}問</span>
          <span>最高連続正解 {p.best}問</span>
        </div>
      </div>
      <section className="panel" aria-labelledby="recall-title">
        <div className="row">
          <b id="recall-title">自力での正解率</b>
          <small>計測開始以降</small>
        </div>
        {recallRows.map(([label, { solo, total }]) => (
          <div className="recall-row" key={label}>
            <span>{label}</span>
            <small>{total ? solo + '/' + total : ''}</small>
            <b>{rate(solo, total)}</b>
          </div>
        ))}
      </section>
      {byMode && <ModeScores scores={byMode} />}
      <section className="panel review-panel" aria-labelledby="review-title">
        <div className="row">
          <b id="review-title">復習待ち</b>
          <span className="accent">{pending.length}問</span>
        </div>
        {reviewedToday !== undefined && (
          <small>今日、自力で復習を終えた問題 {reviewedToday}問</small>
        )}
        {due.length ? (
          <>
            <details>
              <summary>
                今回の復習（苦手を含む{due.length}問）
                <ChevronRight size={15} />
              </summary>
              <div className="review-list">
                {due.map((c) => (
                  <div key={id(c)} className="row muted">
                    <span>{labels[c.skill]}</span>
                    <b>{positionPrompt(c.skill) ? location(c.pos) : '実音 ' + pitch(c.pos.midi)}</b>
                  </div>
                ))}
              </div>
            </details>
            <button className="secondary review-start" onClick={() => start(due)}>
              苦手な問題を復習する
            </button>
          </>
        ) : (
          <p className="muted">現在の範囲に復習する問題はありません。</p>
        )}
      </section>
      <div className="panel">
        <div className="row">
          <b>指板の習熟マップ</b>
          <span className="accent">
            {all.filter((pos) => rank(p.cards[id({ skill: 'fret', pos })]) >= 3).length} /{' '}
            {all.length}
          </span>
        </div>
        <Board inst={s.instrument} profile={p} lefty={s.lefty} heat={p} />
        <div className="legend">
          {ranks.map((name, i) => (
            <span key={name}>
              <i className={'r' + i} />
              {name}
            </span>
          ))}
        </div>
      </div>
      <section className="panel" aria-labelledby="skills-title">
        <div className="row">
          <b id="skills-title">分野別の習熟度</b>
          <small>全モード合計</small>
        </div>
        {skills.map((skill) => {
          const range = ranges[skill]
          const waiting = pending.filter((card) => card.skill === skill).length
          const mem = records.filter(([key]) => key.startsWith(skill + '/')).map(([, v]) => v)
          const mastered = mem.filter((m) => rank(m) >= 3).length
          const hits = mem.reduce((sum, m) => sum + m.hits, 0),
            total = mem.reduce((sum, m) => sum + m.attempts, 0)
          return (
            <div className="skill-summary" key={skill}>
              <div className="row">
                <b>{labels[skill]}</b>
                <small>
                  0〜{range.max}F{range.chromatic ? '・♯♭あり' : ''}
                </small>
              </div>
              <div className="row">
                <small>
                  正解率 {rate(hits, total)} ・ 習得 {mastered}/{mem.length}
                </small>
                {waiting > 0 && <small className="accent">復習待ち {waiting}問</small>}
              </div>
              <Bar value={mastered / (mem.length || 1)} />
            </div>
          )
        })}
      </section>
      <div className="panel">
        <div className="row">
          <b>実績</b>
          <span className="muted">
            {p.badges.length} / {badgeNames.length}
          </span>
        </div>
        <div className="badges">
          {badgeNames.map((name) => {
            const earned = p.badges.includes(name)
            return (
              <span className={'badge' + (earned ? ' unlocked' : '')} key={name}>
                {earned ? <Check size={16} /> : <Minus size={16} />}
                {name}
                <span className="sr-only">{earned ? '獲得済み' : '未獲得'}</span>
              </span>
            )
          })}
        </div>
      </div>
    </>
  )
}
type ConfigProps = Props & {
  data: Data
  restore: (v: Data) => void
  clear: (inst: Instrument) => void
  back: () => void
  edit: (v: Partial<Settings>) => void
  update: (v: Partial<Profile>) => void
}
export function Config({ p, s, back, edit, update, data, restore, clear }: ConfigProps) {
  const inst = s.instrument
  return (
    <>
      <header>
        <button onClick={back} className="circle" aria-label="戻る">
          <ArrowLeft />
        </button>
        <h1>設定</h1>
      </header>
      <section>
        <h2>楽器</h2>
        <div className="settings">
          <label>
            楽器
            <select
              value={inst}
              onChange={(e) => edit({ instrument: e.target.value as Instrument })}
            >
              <option value="guitar">{instruments.guitar}</option>
              <option value="bass">{instruments.bass}</option>
            </select>
          </label>
          <label>
            弦数
            <select
              value={p.strings}
              onChange={(e) => update({ strings: +e.target.value, activeStrings: [], tuning: [] })}
            >
              {Object.keys(tunings[inst]).map((n) => (
                <option key={n} value={n}>
                  {n}弦
                </option>
              ))}
            </select>
          </label>
          {!!(p.tuning.length || p.activeStrings.length) && (
            <p className="change-strings">弦数を変更すると標準チューニング・全弦に戻ります。</p>
          )}
          <label>
            左利き用の指板
            <input type="checkbox" checked={s.lefty} onChange={() => edit({ lefty: !s.lefty })} />
          </label>
          <Strings p={p} s={s} update={update} />
        </div>
      </section>
      <section>
        <h2>サウンド・演出</h2>
        <div className="settings">
          <label>
            効果音
            <input type="checkbox" checked={!s.mute} onChange={() => edit({ mute: !s.mute })} />
          </label>
          <label>
            音量
            <input
              type="range"
              value={s.volume}
              disabled={s.mute}
              onChange={(e) => edit({ volume: +e.target.value })}
            />
          </label>
          <label>
            バイブレーション
            {'vibrate' in navigator ? (
              <input
                type="checkbox"
                checked={s.vibration}
                onChange={() => edit({ vibration: !s.vibration })}
              />
            ) : (
              <small>端末非対応</small>
            )}
          </label>
          <label>
            画面演出を軽減
            <input
              type="checkbox"
              checked={s.reduced}
              onChange={() => edit({ reduced: !s.reduced })}
            />
          </label>
        </div>
      </section>
      <section>
        <h2>学習・表示</h2>
        <div className="settings">
          <label>
            選択肢の表示
            <select
              value={s.recallDelay}
              onChange={(e) => edit({ recallDelay: +e.target.value as RecallDelay })}
            >
              {recallDelays.map((delay) => (
                <option key={delay} value={delay}>
                  {delay ? delay / 1000 + '秒後' : 'すぐ'}
                </option>
              ))}
            </select>
          </label>
          <label>
            正解後の進み方
            <select
              value={s.advance}
              onChange={(e) => edit({ advance: +e.target.value as Settings['advance'] })}
            >
              <option value={0}>手動</option>
              <option value={1000}>自動（1秒）</option>
              <option value={500}>高速（0.5秒）</option>
            </select>
          </label>
          <label>
            出題範囲
            <select value={p.range} onChange={(e) => update({ range: +e.target.value })}>
              <option value={0}>
                自動（{rangeText(progressView({ ...p, range: 0 }).ranges).frets}）
              </option>
              {[3, 5, 8, 12].map((f) => (
                <option key={f} value={f}>
                  0〜{f}F
                </option>
              ))}
            </select>
          </label>
          <label>
            ♯・♭の音
            <select
              value={p.accidentals}
              onChange={(e) => update({ accidentals: e.target.value as Accidentals })}
            >
              <option value="off">なし</option>
              <option value="auto">
                自動（今は{rangeText(progressView({ ...p, accidentals: 'auto' }).ranges).notes}）
              </option>
              <option value="on">あり</option>
            </select>
          </label>
          <label>
            音名表記
            <select value={+s.jp} onChange={(e) => edit({ jp: !!+e.target.value })}>
              <option value={0}>C / D / E</option>
              <option value={1}>ド / レ / ミ</option>
            </select>
          </label>
          <label>
            テーマ
            <select value={+s.light} onChange={(e) => edit({ light: !!+e.target.value })}>
              <option value={0}>ダーク</option>
              <option value={1}>ライト</option>
            </select>
          </label>
          <label>
            1日の目標
            <select value={s.goal} onChange={(e) => edit({ goal: +e.target.value })}>
              {[5, 10, 15, 20].map((n) => (
                <option key={n} value={n}>
                  {n}問
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
      <Backup data={data} restore={restore} />
      <Clear data={data} clear={clear} />
      <p className="caption">学習記録は楽器ごとに保存されます。</p>
    </>
  )
}
