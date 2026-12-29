import { useEffect, useLayoutEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, Check, ChartColumn, House, Settings as Gear, Target } from 'lucide-react'
import { load, storageKey, level, dayNumber, type Profile, type Settings } from './learning.ts'
import { instruments, type Instrument } from './music.ts'
import { Quiz, type Session } from './Quiz'
import { Start, Switcher } from './Shared'
import { Config, Explore, Home, Practice, Stats } from './Screens'
import { unlock } from './audio'
import './style.css'
import './polish.css'

const pages = { home: 'ホーム', practice: '練習メニュー', stats: '学習記録', explore: '指板を確認' }
const nav = [
  ['home', House],
  ['practice', Target],
  ['stats', ChartColumn],
] as const

function App() {
  const [data, setData] = useState(load)
  const [page, setPage] = useState<keyof typeof pages>('home')
  const [config, setConfig] = useState(false)
  const [session, setSession] = useState<Session>()
  const [storageError, setStorageError] = useState(false)
  const [, setDay] = useState(() => dayNumber())
  useEffect(() => {
    const refresh = () => setDay(dayNumber())
    const timer = window.setInterval(refresh, 60000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const s = data.settings,
    inst = s.instrument,
    p = data[inst]
  const welcome = !s.started
  const edit = (v: Partial<Settings>) =>
    setData((old) => ({ ...old, settings: { ...old.settings, ...v } }))
  const update = (v: Partial<Profile>) =>
    setData((old) => ({ ...old, [inst]: { ...old[inst], ...v } }))
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(data))
    } catch {
      setStorageError(true)
    }
  }, [data])
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('light', s.light)
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', s.light ? '#f8f9f7' : '#202124')
  }, [s.light])
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [config, page, session])
  function start(session: Session) {
    unlock(s)
    edit({ started: true })
    setSession(session)
  }
  const finish = (destination: 'home' | 'practice') => {
    setPage(destination)
    setSession(undefined)
  }
  const gear = (
    <button className="circle" aria-label="設定" onClick={() => setConfig(true)}>
      <Gear />
    </button>
  )
  const brand = (
    <div className="wordmark">
      <img src="./logo.svg" alt="" width={28} height={28} />
      FRET LAB
    </div>
  )
  const remaining = s.goal - (p.days[dayNumber()]?.total ?? 0)
  const showNav = !config && !session && !welcome && page !== 'explore'
  return (
    <div className={inst + (s.reduced ? ' reduced' : '')}>
      <main className={showNav ? 'with-nav' : ''}>
        {storageError && <p role="alert">このブラウザでは学習記録を保存できません。</p>}
        {config ? (
          <Config
            p={p}
            s={s}
            back={() => setConfig(false)}
            edit={edit}
            update={update}
            data={data}
            restore={(restored) => {
              localStorage.setItem(storageKey, JSON.stringify(restored))
              setStorageError(false)
              setData(restored)
              setPage('home')
            }}
          />
        ) : session ? (
          <Quiz
            session={session}
            p={p}
            s={s}
            save={update}
            exit={() => finish('home')}
            practice={() => finish('practice')}
          />
        ) : welcome ? (
          <>
            <header>
              {brand}
              {gear}
            </header>
            <section className="intro">
              <h1>指板と五線譜の練習</h1>
              <p>練習する楽器を選んでください。</p>
              <div className="instruments" role="group" aria-label="楽器の選択">
                {(Object.keys(instruments) as Instrument[]).map((i) => (
                  <button key={i} aria-pressed={i === inst} onClick={() => edit({ instrument: i })}>
                    <svg
                      aria-hidden="true"
                      width="64"
                      height="36"
                      viewBox="0 0 64 36"
                      stroke="currentColor"
                    >
                      <path d="M4 2V34" strokeWidth="2" />
                      <path d="M24 2V34 M44 2V34 M63 2V34" opacity=".6" />
                      {Array.from({ length: data[i].strings }, (_, j) => (
                        <path
                          key={j}
                          d={'M0 ' + (4 + (28 * j) / (data[i].strings - 1)) + 'H64'}
                          strokeWidth={1 + j * 0.12}
                        />
                      ))}
                    </svg>
                    <span>
                      {instruments[i]}
                      <small>{data[i].strings}弦</small>
                    </span>
                    {i === inst && <Check size={20} />}
                  </button>
                ))}
              </div>
              <Start text="3問の練習を始める" go={() => start({ mode: 'auto', count: 3 })} />
              <p className="caption">約30秒</p>
            </section>
          </>
        ) : (
          <>
            <header>
              {page === 'explore' && (
                <button className="circle" aria-label="戻る" onClick={() => setPage('practice')}>
                  <ArrowLeft />
                </button>
              )}
              {page === 'home' ? brand : <h1>{pages[page]}</h1>}
              {page === 'stats' && <span className="muted">Lv. {level(p.xp)}</span>}
              {gear}
            </header>
            <Switcher inst={inst} change={(instrument) => edit({ instrument })} />
            {page === 'home' && (
              <Home
                p={p}
                s={s}
                start={() =>
                  start({ mode: 'auto', count: remaining > 0 ? Math.min(10, remaining) : 10 })
                }
              />
            )}
            {page === 'practice' && (
              <Practice
                p={p}
                start={(mode) =>
                  mode === 'explore' ? setPage('explore') : start({ mode, count: 10 })
                }
                settings={() => setConfig(true)}
              />
            )}
            {page === 'stats' && (
              <Stats
                p={p}
                s={s}
                start={(review) => start({ mode: 'auto', count: review.length, review })}
              />
            )}
            {page === 'explore' && (
              <Explore
                key={inst + p.strings + '/' + p.tuning.join('-')}
                s={s}
                p={p}
                start={(focus) => start({ mode: 'link', count: 10, focus })}
              />
            )}
          </>
        )}
      </main>
      {showNav && (
        <nav>
          {nav.map(([key, Icon]) => (
            <button
              key={key}
              aria-current={key === page ? 'page' : undefined}
              onClick={() => setPage(key)}
            >
              <Icon />
              {key === 'stats' ? '記録' : pages[key]}
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
