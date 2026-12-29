import { type Mode } from './music.ts'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

function Lines({ x, w, y, gap, n }: { x: number; w: number; y: number; gap: number; n: number }) {
  return (
    <path
      className="art-line"
      d={range(n)
        .map((i) => `M${x} ${y + gap * i}h${w}`)
        .join('')}
    />
  )
}
function Frets({ xs, y, h }: { xs: number[]; y: number; h: number }) {
  return <path className="art-fret" d={xs.map((x) => `M${x} ${y}v${h}`).join('')} />
}
function Note({ x, y, on, down }: { x: number; y: number; on?: boolean; down?: boolean }) {
  return (
    <g className={on ? 'art-on' : 'art-note'}>
      <ellipse cx={x} cy={y} rx="7" ry="5" transform={`rotate(-20 ${x} ${y})`} />
      <path d={down ? `M${x - 6} ${y + 1}v32` : `M${x + 6} ${y - 1}v-32`} />
    </g>
  )
}
function Dot({ x, y, text, on = true }: { x: number; y: number; text?: string; on?: boolean }) {
  return (
    <g className={on ? 'art-on' : 'art-note'}>
      <circle cx={x} cy={y} r="10" />
      {text && (
        <text x={x} y={y + 4.5} textAnchor="middle">
          {text}
        </text>
      )}
    </g>
  )
}

const art = {
  // 五線がそのまま弦になり、音符と指板がつながる
  auto: (
    <>
      <Lines x={0} w={176} y={28} gap={16} n={5} />
      <Note x={44} y={76} />
      <Note x={88} y={60} />
      <Note x={132} y={52} on down />
      <g className="art-wood">
        <rect className="art-neck" x="176" y="20" width="184" height="80" />
        <Frets xs={[176, 222, 268, 314]} y={20} h={80} />
        <Lines x={176} w={184} y={28} gap={16} n={5} />
        <Dot x={199} y={76} on={false} />
        <Dot x={245} y={60} on={false} />
        <Dot x={291} y={44} />
      </g>
    </>
  ),
  fret: (
    <>
      <g className="art-wood">
        <rect className="art-neck" x="16" y="12" width="144" height="72" />
        <Frets xs={[16, 56, 96, 136]} y={12} h={72} />
        <Lines x={16} w={144} y={18} gap={12} n={6} />
        <Dot x={76} y={42} text="?" />
      </g>
    </>
  ),
  read: (
    <>
      <Lines x={12} w={136} y={24} gap={12} n={5} />
      <Note x={40} y={66} />
      <Note x={80} y={54} on />
      <Note x={120} y={42} down />
    </>
  ),
  link: (
    <>
      <Lines x={8} w={56} y={28} gap={10} n={5} />
      <Note x={34} y={58} on />
      <path className="art-arrow" d="M72 48h16m-4-4 4 4-4 4m-8-8-4 4 4 4" />
      <g className="art-wood">
        <rect className="art-neck" x="96" y="20" width="56" height="56" />
        <Frets xs={[96, 124, 152]} y={20} h={56} />
        <Lines x={96} w={56} y={28} gap={10} n={5} />
        <Dot x={138} y={48} />
      </g>
    </>
  ),
  // 5弦10FのG、オクターブ上の3弦12FのG、1弦10FのD
  explore: (
    <>
      <g className="art-wood">
        <rect className="art-neck" x="16" y="12" width="144" height="72" />
        <Frets xs={[16, 56, 96, 136]} y={12} h={72} />
        <Lines x={16} w={144} y={18} gap={12} n={6} />
        <Dot x={36} y={66} text="G" />
        <Dot x={36} y={18} text="D" on={false} />
        <Dot x={116} y={42} text="G" />
      </g>
    </>
  ),
}

/** 練習カードの挿絵。色はテーマに追従する。 */
export function Art({ mode }: { mode: Mode | 'explore' }) {
  return (
    <svg
      className="art"
      viewBox={mode === 'auto' ? '0 0 360 120' : '0 0 160 96'}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {art[mode]}
    </svg>
  )
}
