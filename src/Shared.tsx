import { instruments, type Instrument } from './music.ts'

export function Switcher({ inst, change }: { inst: Instrument; change: (i: Instrument) => void }) {
  return (
    <div className="switcher">
      {(Object.keys(instruments) as Instrument[]).map((i) => (
        <button key={i} aria-pressed={inst === i} onClick={() => change(i)}>
          {instruments[i]}
        </button>
      ))}
    </div>
  )
}
export function Metrics({ items }: { items: [string, string | number, string?, string?][] }) {
  return (
    <div className="metrics">
      {items.map(([label, value, unit, cls]) => (
        <div key={label}>
          <small>{label}</small>
          <strong className={cls}>
            {value}
            <span>{unit}</span>
          </strong>
        </div>
      ))}
    </div>
  )
}
export function Start({ text, go }: { text: string; go: () => void }) {
  return (
    <button onClick={go} className="cta">
      {text}
    </button>
  )
}
export function Bar({ value }: { value: number }) {
  return (
    <div className="bar">
      <i style={{ width: Math.min(1, value) * 100 + '%' }} />
    </div>
  )
}
