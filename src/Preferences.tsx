import { useRef, useState } from 'react'
import { Download, Upload, RotateCcw, ChevronDown, Trash2 } from 'lucide-react'
import { makeBackup, parseBackup } from './backup'
import { instruments, openRange, pitch, tunings, type Instrument } from './music'
import type { Data, Profile, Settings } from './learning'

type Props = { p: Profile; s: Settings; update: (changes: Partial<Profile>) => void }
export function Strings({ p, s, update }: Props) {
  const standard = tunings[s.instrument][p.strings]
  const opens = p.tuning.length ? p.tuning : standard
  const active = p.activeStrings.length ? p.activeStrings : opens.map((_, i) => i + 1)
  return (
    <>
      <details className="tuning">
        <summary>
          <span>{p.tuning.length ? 'カスタム' : '標準'}チューニング</span>
          <ChevronDown size={16} />
          <small>
            {opens.map((n, i) => (
              <span key={i}>{pitch(n)}</span>
            ))}
          </small>
        </summary>
        <div className="tuners">
          {opens.map((note, i) => {
            const low = (opens[i + 1] ?? openRange.min - 1) + 1
            const high = (opens[i - 1] ?? openRange.max + 1) - 1
            return (
              <label key={i}>
                {i + 1}弦
                <select
                  aria-label={i + 1 + '弦の開放音'}
                  value={note}
                  onChange={(e) => {
                    const tuning = opens.map((v, k) => (i === k ? +e.target.value : v))
                    update({ tuning: tuning.every((v, k) => v === standard[k]) ? [] : tuning })
                  }}
                >
                  {Array.from({ length: high - low + 1 }, (_, j) => (
                    <option key={j} value={low + j}>
                      {pitch(low + j)}
                    </option>
                  ))}
                </select>
              </label>
            )
          })}
        </div>
        <button
          className="reset-tuning"
          disabled={!p.tuning.length}
          onClick={() => update({ tuning: [] })}
        >
          <RotateCcw size={16} />
          標準に戻す
        </button>
      </details>
      <div className="string-filter">
        <div className="row">
          <b>出題する弦</b>
          <button disabled={!p.activeStrings.length} onClick={() => update({ activeStrings: [] })}>
            全弦を選択
          </button>
        </div>
        <div
          className="string-keys"
          style={{ gridTemplateColumns: 'repeat(' + (p.strings > 6 ? 4 : p.strings) + ',1fr)' }}
        >
          {opens.map((n, i) => {
            const enabled = active.includes(i + 1)
            return (
              <button
                key={i}
                disabled={enabled && active.length === 1}
                aria-pressed={enabled}
                onClick={() => {
                  const next = enabled
                    ? active.filter((k) => k !== i + 1)
                    : [...active, i + 1].sort((a, b) => a - b)
                  update({ activeStrings: next.length === opens.length ? [] : next })
                }}
              >
                {i + 1}弦<small>{pitch(n)}</small>
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

export function Backup({ data, restore }: { data: Data; restore: (v: Data) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [candidate, setCandidate] = useState<Data>()
  const [message, setMessage] = useState('')
  function download() {
    let json
    try {
      json = makeBackup(data)
    } catch {
      setMessage('記録を確認できなかったため書き出しを中止しました。')
      return
    }
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
    const link = document.createElement('a')
    link.download = 'FRET-LAB-' + new Date().toISOString().slice(0, 10) + '.json'
    link.href = url
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    setMessage('')
  }
  async function prepare(file?: File) {
    if (!file) return
    setMessage('')
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error()
      const parsed = parseBackup(await file.text())
      setCandidate(parsed)
      dialog.current?.showModal()
    } catch {
      setMessage('読み込めませんでした。FRET LABのバックアップを選んでください。')
    }
  }
  return (
    <section>
      <h2>バックアップ</h2>
      <div className="panel">
        <p className="muted">両方の楽器の学習記録と設定をまとめて保存します。</p>
        <div className="backup-buttons">
          <button className="secondary" onClick={download}>
            <Download size={16} />
            書き出す
          </button>
          <button className="secondary" onClick={() => input.current?.click()}>
            <Upload size={16} />
            復元する
          </button>
        </div>
        <input
          hidden
          type="file"
          accept=".json,application/json"
          ref={input}
          onChange={(e) => {
            void prepare(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {message && (
          <p role="status" className="caption">
            {message}
          </p>
        )}
      </div>
      <dialog
        ref={dialog}
        className="stop-dialog"
        aria-labelledby="restore-title"
        onClose={() => setCandidate(undefined)}
      >
        <h2 id="restore-title">記録を復元しますか？</h2>
        {candidate && (
          <p className="backup-count">
            ギター {candidate.guitar.total}問 ・ ベース {candidate.bass.total}問
          </p>
        )}
        <p className="muted">
          現在の学習記録と設定がすべて置き換わります。元に戻すには、先に書き出してください。
        </p>
        <button className="cta" onClick={() => dialog.current?.close()}>
          キャンセル
        </button>
        <button
          className="secondary"
          onClick={() => {
            if (!candidate) return
            dialog.current?.close()
            try {
              restore(candidate)
              setMessage('記録と設定を復元しました。')
            } catch {
              setMessage('保存できなかったため復元を中止しました。')
            }
          }}
        >
          置き換えて復元
        </button>
      </dialog>
    </section>
  )
}

export function Clear({ data, clear }: { data: Data; clear: (inst: Instrument) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [target, setTarget] = useState<Instrument>()
  const [message, setMessage] = useState('')
  return (
    <section>
      <h2>成績の削除</h2>
      <div className="panel">
        <p className="muted">楽器ごとに成績を消して、最初からやり直せます。設定は残ります。</p>
        <div className="backup-buttons">
          {(Object.keys(instruments) as Instrument[]).map((inst) => (
            <button
              key={inst}
              className="danger"
              disabled={!data[inst].total}
              onClick={() => {
                setMessage('')
                setTarget(inst)
                dialog.current?.showModal()
              }}
            >
              <Trash2 size={16} />
              {instruments[inst]}の成績を削除
            </button>
          ))}
        </div>
        {message && (
          <p role="status" className="caption">
            {message}
          </p>
        )}
      </div>
      <dialog
        ref={dialog}
        className="stop-dialog"
        aria-labelledby="clear-title"
        aria-describedby="clear-detail"
        onClose={() => setTarget(undefined)}
      >
        {target && (
          <>
            <h2 id="clear-title">{instruments[target]}の成績を削除しますか？</h2>
            <p className="backup-count">
              回答 {data[target].total}問 ・ {data[target].xp} XP
            </p>
            <p id="clear-detail" className="muted">
              正解率、習熟度、復習の予定、連続日数、レベル、実績がすべて消えます。元に戻せないため、残したい場合は先にバックアップしてください。
            </p>
            <button className="cta" onClick={() => dialog.current?.close()}>
              キャンセル
            </button>
            <button
              className="danger"
              onClick={() => {
                clear(target)
                setMessage(instruments[target] + 'の成績を削除しました。')
                dialog.current?.close()
              }}
            >
              削除する
            </button>
          </>
        )}
      </dialog>
    </section>
  )
}
