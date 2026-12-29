import { Fragment, useLayoutEffect, useRef, useState } from 'react'
import { ZoomIn, ZoomOut } from 'lucide-react'
import { Accidental, Renderer, Stave, StaveNote, TickContext } from 'vexflow/bravura'
import {
  board,
  clef,
  frets,
  id,
  isNatural,
  location,
  nameOf,
  notation,
  pitch,
  written,
  type Instrument,
  type Position,
} from './music.ts'
import { rank, ranks, type Profile } from './learning.ts'

type StaffProps = { inst: Instrument; midi: number; flat?: boolean; small?: boolean }
export function Staff({ inst, midi, flat = false, small = false }: StaffProps) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.replaceChildren()
    const renderer = new Renderer(el, Renderer.Backends.SVG)
    const ctx = renderer.getContext()
    const symbol = inst === 'guitar' ? 'treble' : 'bass'
    const stave = new Stave(4, 46, 240).addClef(symbol)
    const ink = getComputedStyle(el).color
    ctx.setFillStyle(ink).setStrokeStyle(ink)
    stave.setContext(ctx).draw()
    const { key, accidental } = notation(midi, flat)
    const note = new StaveNote({ clef: symbol, keys: [key], duration: 'q', auto_stem: true })
    if (accidental) note.addModifier(new Accidental(accidental), 0)
    const palette = getComputedStyle(el)
    const color = palette.getPropertyValue('--accent').trim()
    note.setStyle({ fillStyle: color, strokeStyle: color })
    note.setStave(stave)
    new TickContext().addTickable(note).preFormat().setX(103)
    note.setContext(ctx).draw()
    // Include the entire clef, stems and ledger lines for extended tunings.
    const svg = el.querySelector('svg')!
    svg.style.removeProperty('height')
    svg.style.removeProperty('width')
    el.style.removeProperty('width')
    const box = svg.getBBox()
    svg.classList.toggle('extended', box.height > 90)
    svg.setAttribute('viewBox', [0, box.y - 6, 250, box.height + 12].join(' '))
    svg.removeAttribute('width')
    svg.removeAttribute('height')
  }, [inst, midi, flat])
  return (
    <div
      className={'staff ' + (small ? 'mini' : '')}
      role="img"
      aria-label={clef(inst) + 'の五線譜'}
    >
      <div ref={ref} />
      {!small && <small>{clef(inst)}</small>}
    </div>
  )
}

function FretNumbers({ duplicate = false }: { duplicate?: boolean }) {
  return (
    <>
      <span className="string-label" />
      {frets.map((f) => (
        <small
          key={f}
          className={f === 0 ? 'fret-number nut-label' : 'fret-number'}
          aria-hidden={duplicate}
        >
          {f}
        </small>
      ))}
    </>
  )
}

type BoardProps = {
  inst: Instrument
  profile: Profile
  lefty: boolean
  target?: Position
  reveal?: boolean
  flat?: boolean
  pick?: (p: Position) => void
  selected?: Position
  explore?: boolean
  heat?: Profile
}
export function Board({
  inst,
  profile,
  lefty,
  target,
  reveal,
  flat,
  pick,
  selected,
  explore,
  heat,
}: BoardProps) {
  const [zoom, setZoom] = useState(false)
  const { strings, tuning } = profile
  const big = zoom && !!pick
  const scroller = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    el.scrollLeft = 0
    if (big && explore && target) {
      const offset = target.fret * 46 - el.clientWidth / 2 + 48
      el.scrollLeft = (lefty ? -1 : 1) * Math.max(0, offset)
    }
    // Center the selected fret only when entering zoom, never while tapping.
  }, [big, lefty])
  const dots = [Math.round(strings / 3), Math.round((strings * 2) / 3)]
  return (
    <div className={'board-box ' + (heat ? 'heat' : pick || selected ? 'playable' : '')}>
      {pick && (
        <div className="row board-tools">
          <b>指板</b>
          <button className="zoom" aria-pressed={big} onClick={() => setZoom(!zoom)}>
            {zoom ? <ZoomOut /> : <ZoomIn />}
            {zoom ? '全体表示' : '拡大'}
          </button>
        </div>
      )}
      <div className="scroll" ref={scroller} dir={lefty ? 'rtl' : 'ltr'}>
        <div className={'board ' + (big ? 'zoomed' : '')}>
          <FretNumbers />
          {!heat && <div className="wood" style={{ gridRow: '2 / span ' + strings }} />}
          {board(inst, strings, tuning).map((p) => {
            const { string: s, fret: f, midi: n } = p
            const match = target?.string === s && target.fret === f
            const same = target?.midi === n
            const octave = target && target.midi % 12 === n % 12 && !same
            const wrong = selected?.string === s && selected.fret === f && !same
            const dot =
              f === 12
                ? dots.includes(s)
                : s === Math.floor(strings / 2) && [3, 5, 7, 9].includes(f)
            const marker =
              match && !reveal
                ? '?'
                : wrong
                  ? '×'
                  : (same && reveal) || (explore && (isNatural(n) || profile.accidentals !== 'off'))
                    ? nameOf(n, flat)
                    : ''
            const touched = selected?.string === s && selected.fret === f
            const cls =
              'fret ' +
              (!f ? 'open ' : '') +
              (dot ? 'dot ' : '') +
              (touched || (explore && match) ? 'picked' : '')
            const content = (
              <>
                <i style={{ height: 0.85 + (s - 1) * 0.35 + 'px' }} />
                {marker && (
                  <em
                    className={
                      wrong ? 'bad' : !reveal ? 'ask' : same ? 'lit' : octave ? 'octave' : 'note'
                    }
                  >
                    {marker}
                  </em>
                )}
              </>
            )
            const grade = heat ? rank(heat.cards[id({ skill: 'fret', pos: p })]) : 0
            return (
              <Fragment key={s + '-' + f}>
                {f === 0 && <small className="string-label">{s}弦</small>}
                {heat ? (
                  <span title={location(p) + ' ' + ranks[grade]} className={'cell r' + grade}>
                    {grade ? nameOf(n) : '·'}
                  </span>
                ) : pick ? (
                  <button aria-label={location(p)} className={cls} onClick={() => pick(p)}>
                    {content}
                  </button>
                ) : (
                  <div className={cls}>{content}</div>
                )}
              </Fragment>
            )
          })}
          <FretNumbers duplicate />
        </div>
      </div>
      {pick && (
        <p className="caption">
          {explore
            ? '下線は同じ音名の別のオクターブです。'
            : big
              ? '横にスクロールして位置をタップ'
              : '同じ高さの音を1か所タップしてください。'}
        </p>
      )}
    </div>
  )
}

export function PitchPair({ midi, flat }: { midi: number; flat?: boolean }) {
  return (
    <>
      実音 {pitch(midi, flat)} ・ 記譜 {pitch(written(midi), flat)}
    </>
  )
}
