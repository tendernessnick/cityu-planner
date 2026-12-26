import { memo, useEffect, useRef, useState } from 'react'

export type Appearance = { motion: boolean; gull: boolean }
const preferenceKey = 'cityu-planner:appearance:v1'
function readVisuals(): Appearance {
  try {
    const a = JSON.parse(localStorage.getItem(preferenceKey) || '{}')
    return { motion: a.motion !== false, gull: a.gull !== false }
  } catch {
    return { motion: true, gull: true }
  }
}
export function useAppearance() {
  const [settings, setSettings] = useState(readVisuals)
  const [reduced, setReduced] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    const read = (ev: StorageEvent) => {
      if (ev.key === preferenceKey || ev.key === null) setSettings(readVisuals())
    }
    media.addEventListener('change', update)
    window.addEventListener('storage', read)
    return () => {
      media.removeEventListener('change', update)
      window.removeEventListener('storage', read)
    }
  }, [])
  const setOption = (key: keyof Appearance, enabled: boolean) => {
    const next = { ...settings, [key]: enabled }
    setSettings(next)
    try {
      localStorage.setItem(preferenceKey, JSON.stringify(next))
    } catch {
      /* session-only preference */
    }
  }
  useEffect(() => {
    document.documentElement.classList.toggle('gull-pointer', settings.gull)
    return () => document.documentElement.classList.remove('gull-pointer')
  }, [settings.gull])
  return { settings, setOption, reduced, animate: settings.motion && !reduced }
}
function Gull({ scale, delay, x, y }: { scale: number; delay: number; x: number; y: number }) {
  return (
    <svg
      viewBox="0 0 36 20"
      className="sky-gull"
      style={
        { left: x + '%', top: y + '%', width: scale + 'px', '--lag': delay + 's' } as React.CSSProperties
      }
    >
      <path className="gull-wing wing-left" d="M18 12 Q12 3 2 8 Q11.5 1.1 18.1 10.5Z" />
      <path className="gull-wing wing-right" d="M18 12 Q23.5 3.5 34 8 Q25.5 1.1 17.9 10.5Z" />
      <path d="M16.6 10.7 18.2 9.2 20.6 10.5 18.6 10.8 18 12.1Z" />
    </svg>
  )
}
function Ferry() {
  return (
    <svg viewBox="0 0 116 40" className="mini-ferry" fill="none">
      <g className="wake" stroke="#efffff" strokeLinecap="round">
        <path d="M38 28 Q68 28 113 34M37 29 91 36" opacity=".7" />
        <path d="M40 26 99 27" opacity=".5" />
      </g>
      <g className="ferry-hull">
        <path d="M5 23H47L42 30H14Z" fill="#286892" />
        <path d="M6 23H46L44.5 25H8Z" fill="#FBFCF6" />
        <path d="m10 22 4-7h24l6 7Z" fill="#F9FBF9" />
        <path d="M16 15 20 10H33L36 15Z" fill="#FBFCFC" />
        <path d="M25 10V5" stroke="#385B72" />
        <path d="M25 5h6l-2 1.5 2 1.5h-6Z" fill="#ED9059" />
        <path d="M14 20 16 17H38L40 20Z" fill="#5287A9" />
        <path d="M19 14 21 12H32L33 14Z" fill="#7A9FB6" />
        <path d="M18 17V20M22 17V20M26 17V20M30 17V20M34 17V20M37 17V20" stroke="#fff" strokeWidth="1.2" />
      </g>
      <path
        d="M18 31H44M13 33H35M20 36H40"
        stroke="#d8f1fc"
        opacity=".52"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}
// These SVG layers follow the horizon in the project's own harbour illustration.
export const Harbour = memo(function Harbour({ animate }: { animate: boolean }) {
  const scenery = useRef<HTMLDivElement>(null)
  const light = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState(document.hidden)
  useEffect(() => {
    const change = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])
  useEffect(() => {
    const root = scenery.current,
      halo = light.current
    if (!animate || hidden || !root || !halo) return
    let frame = 0,
      px = 0,
      py = 0
    const paint = () => {
      frame = 0
      root.style.setProperty('--pan-x', (px / innerWidth - 0.5) * -8 + 'px')
      root.style.setProperty('--pan-y', (py / innerHeight - 0.5) * -6 + 'px')
      halo.style.setProperty('--light-x', px + 'px')
      halo.style.setProperty('--light-y', py + 'px')
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      px = e.clientX
      py = e.clientY
      if (!frame) frame = requestAnimationFrame(paint)
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => {
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(frame)
      for (const k of ['--pan-x', '--pan-y']) root.style.removeProperty(k)
      for (const k of ['--light-x', '--light-y']) halo.style.removeProperty(k)
    }
  }, [animate, hidden])
  return (
    <>
      <div
        ref={scenery}
        aria-hidden="true"
        className={'backdrop harbour' + (!animate ? ' is-still' : '') + (hidden ? ' is-hidden' : '')}
      >
        <div className="sun-halo" />
        <div className="cloud-veil">
          <i />
          <i />
          <i />
        </div>
        <div className="birds birds-a">
          <Gull scale={27} x={45} y={2} delay={-1.4} />
          <Gull scale={17} x={8} y={30} delay={-2.7} />
          <Gull scale={22} x={75} y={43} delay={-0.4} />
          <Gull scale={13} x={91} y={22} delay={-1.9} />
        </div>
        <div className="birds birds-b">
          <Gull scale={19} x={15} y={46} delay={-1.2} />
          <Gull scale={25} x={48} y={20} delay={-3.1} />
          <Gull scale={12} x={80} y={39} delay={-2.3} />
        </div>
        <div className="water-light">
          {Array.from({ length: 42 }, (_, i) => (
            <i
              key={i}
              style={{
                top: (i < 21 ? 81 + ((i * 73) % 190) / 10 : ((i * 317) % 955) / 10) + '%',
                left:
                  (i < 21
                    ? (i * 137) % 99
                    : i % 2 === 0
                      ? ((i * 17) % 65) / 10
                      : 92 + ((i * 53) % 74) / 10) + '%',
                width: 10 + ((i * 17) % 52) + 'px',
                animationDuration: 2.8 + ((i * 61) % 47) / 10 + 's',
                animationDelay: -((i * 37) % 69) / 10 + 's',
              }}
            />
          ))}
        </div>
        <div className="ferry-route">
          <Ferry />
        </div>
      </div>
      <div ref={light} className="ambient" aria-hidden="true" />
    </>
  )
})
