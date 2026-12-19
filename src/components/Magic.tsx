import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { dropSound, tinkle } from '../lib/sound'

// Decorative only, so Math.random is fine everywhere in this file.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const COLORS = ['#e3b452', '#d0435b', '#6c9bd2', '#9fb4cc']

/** Snow on a canvas: flakes drift away from your finger/cursor, and a tap bursts into sparkles. */
export function TouchSnow() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (calm()) return
    const cv = ref.current!, g = cv.getContext('2d')!
    let w = 0, h = 0, raf = 0, t = 0, px = -1e4, py = -1e4
    const size = () => {
      const dpr = Math.min(devicePixelRatio, 2)
      w = innerWidth; h = innerHeight; cv.width = w * dpr; cv.height = h * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    size()
    const flake = (y = Math.random() * h) =>
      ({ x: Math.random() * w, y, r: 1.2 + Math.random() * 3, vx: 0, vy: 0, o: 0.45 + Math.random() * 0.5, ph: Math.random() * 7, fall: 0.35 + Math.random() * 0.7 })
    const flakes = Array.from({ length: Math.round(Math.min(130, (w * h) / 11000)) }, () => flake())
    const sparks: { x: number; y: number; vx: number; vy: number; life: number; c: string; s: number; ch: string }[] = []

    const push = (x: number, y: number, radius: number, force: number) => {
      for (const f of flakes) {
        const dx = f.x - x, dy = f.y - y, d = Math.hypot(dx, dy)
        if (d < radius && d > 0.1) { const k = (1 - d / radius) * force; f.vx += (dx / d) * k; f.vy += (dy / d) * k }
      }
    }
    const move = (e: PointerEvent) => { px = e.clientX; py = e.clientY }
    const away = () => { px = py = -1e4 }
    const tap = (e: PointerEvent) => {
      push(e.clientX, e.clientY, 170, 7)
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + Math.random() * 0.4, sp = 2 + Math.random() * 3.5
        sparks.push({ x: e.clientX, y: e.clientY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 1, life: 1,
          c: COLORS[i % 4], s: 10 + Math.random() * 9, ch: ['❄', '✦', '✧', '•'][i % 4] })
      }
      tinkle()
    }

    const tick = () => {
      t++
      g.clearRect(0, 0, w, h)
      push(px, py, 110, 0.9)
      g.fillStyle = '#9fb4cc'
      for (const f of flakes) {
        f.vx *= 0.93; f.vy *= 0.93
        f.x += f.vx + Math.sin(t * 0.012 + f.ph) * 0.45
        f.y += f.vy + f.fall + f.r * 0.12
        if (f.y > h + 6) Object.assign(f, flake(-6))
        if (f.x < -6) f.x = w + 6; else if (f.x > w + 6) f.x = -6
        g.globalAlpha = f.o
        g.beginPath(); g.arc(f.x, f.y, f.r, 0, 6.283); g.fill()
      }
      g.textAlign = 'center'; g.textBaseline = 'middle'
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i]
        s.life -= 0.022; s.vx *= 0.97; s.vy = s.vy * 0.97 + 0.06; s.x += s.vx; s.y += s.vy
        if (s.life <= 0) { sparks.splice(i, 1); continue }
        g.globalAlpha = s.life; g.fillStyle = s.c; g.font = `${s.s}px system-ui`
        g.fillText(s.ch, s.x, s.y)
      }
      raf = requestAnimationFrame(tick)
    }
    tick()
    addEventListener('resize', size)
    addEventListener('pointermove', move, { passive: true })
    addEventListener('pointerdown', tap, { passive: true })
    document.addEventListener('pointerleave', away)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', size); removeEventListener('pointermove', move); removeEventListener('pointerdown', tap)
      document.removeEventListener('pointerleave', away)
    }
  }, [])
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0 h-full w-full" />
}

/** The moon, and Santa's sleigh looping slowly across the sky behind everything. */
export function SkySanta() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="moon" />
      <div className="sky-sleigh"><span>🦌🦌🛷🎅<span className="sky-trail">✨</span></span></div>
    </div>
  )
}

// Santa lowers himself through a hole in the ceiling and drops a gift: dropGift('🎁', 'Ho ho ho!')
type Drop = { id: number; gift: string; say: string; x: number; land: number; left: boolean }
export const dropGift = (gift = '🎁', say = 'Ho ho ho!') =>
  window.dispatchEvent(new CustomEvent('ssc:drop', { detail: { gift, say } }))

const SECS = 3.75 // gift timeline length
const at = (...s: number[]) => s.map((x) => x / SECS)

export function SantaDrop() {
  const [d, setD] = useState<Drop | null>(null)
  useEffect(() => {
    if (calm()) return
    const on = (e: Event) => {
      const { gift, say } = (e as CustomEvent<{ gift: string; say: string }>).detail
      setD((cur) => {
        if (cur) return cur // one Santa at a time
        const x = innerWidth * (0.2 + Math.random() * 0.6)
        return { id: Date.now(), gift, say, x, land: innerHeight - 150, left: x > innerWidth / 2 }
      })
    }
    addEventListener('ssc:drop', on)
    return () => removeEventListener('ssc:drop', on)
  }, [])
  useEffect(() => {
    if (!d) return
    dropSound()
    const t = setTimeout(() => setD(null), 4800)
    return () => clearTimeout(t)
  }, [d])
  if (!d) return null
  const hold = 120, L = d.land
  return (
    <div key={d.id} aria-hidden className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {/* hole in the ceiling */}
      <motion.div className="ceiling-hole" style={{ left: d.x - 55 }}
        initial={{ scale: 0 }} animate={{ scale: [0, 1.15, 1, 1, 0] }}
        transition={{ duration: 3.3, times: [0, 0.07, 0.11, 0.88, 1] }} />
      {/* Santa on his rope */}
      <motion.div className="absolute top-0 text-5xl" style={{ left: d.x - 24 }}
        initial={{ y: -90 }}
        animate={{ y: [-90, -90, 70, 60, 70, 70, -130], rotate: [0, 0, 0, -10, 10, 0, 0] }}
        transition={{ duration: 3, times: [0, 0.08, 0.35, 0.43, 0.5, 0.7, 0.93], ease: 'easeInOut' }}>
        <span className="absolute bottom-[80%] left-1/2 h-[60vh] w-0.5 -translate-x-1/2 bg-gold-deep/70" />
        🎅
        <motion.span initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: [0, 0, 1, 1, 0], scale: [0.6, 0.6, 1, 1, 0.8] }}
          transition={{ duration: 2.2, times: [0, 0.45, 0.55, 0.9, 1] }}
          className={`card absolute top-1 whitespace-nowrap bg-white/95 px-3 py-1.5 font-sans text-sm font-semibold text-berry ${d.left ? 'right-full mr-2' : 'left-full ml-2'}`}>
          {d.say}
        </motion.span>
      </motion.div>
      {/* the gift: carried, dropped, bounces, pops */}
      <motion.div className="absolute top-0 text-4xl" style={{ left: d.x - 18 }}
        initial={{ y: -40 }}
        animate={{
          y: [-40, -40, hold, hold - 10, hold, L, L - 40, L, L - 12, L, L, L],
          rotate: [0, 0, 0, -10, 10, 340, 360, 360, 360, 360, 360, 360],
          scale: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.6, 0],
        }}
        transition={{ duration: SECS, times: at(0, 0.25, 1.05, 1.3, 1.5, 2.35, 2.55, 2.75, 2.88, 3, 3.45, 3.75),
          ease: ['linear', 'easeInOut', 'easeInOut', 'easeInOut', 'easeIn', 'easeOut', 'easeIn', 'easeOut', 'easeIn', 'easeOut', 'easeIn'] }}>
        {d.gift}
      </motion.div>
      {/* sparkle burst where it lands */}
      {Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2
        return (
          <motion.span key={i} className="absolute top-0 text-xl" style={{ left: d.x - 10 }}
            initial={{ x: 0, y: L, opacity: 0 }}
            animate={{ x: Math.cos(a) * 90, y: L + Math.sin(a) * 70 - 20, opacity: [0, 1, 0] }}
            transition={{ delay: 3.4, duration: 0.9, ease: 'easeOut' }}>
            {['✨', '⭐', '❄️', '🎉', '💫'][i % 5]}
          </motion.span>
        )
      })}
    </div>
  )
}

// What Santa brings on each page / room tab.
function pageGift(path: string, tab: string | null): [string, string] {
  if (path.startsWith('/create')) return ['📜', 'Make it magical!']
  if (path.startsWith('/join')) return ['🎟️', 'Come join the fun!']
  if (path.startsWith('/access')) return ['🔑', 'Welcome back!']
  if (path.startsWith('/room')) return ({
    wishlist: ['📝', 'Make a wish!'], mission: ['🎁', 'Your mission awaits!'], chat: ['💌', 'Psst… secret notes!'],
  } as Record<string, [string, string]>)[tab ?? ''] ?? ['🎄', 'Ho ho ho! Your circle!']
  return ['🎁', 'Ho ho ho! Merry Christmas!']
}

/** Santa visits every page and tab you open. */
export function PageMagic() {
  const { pathname, search } = useLocation()
  useEffect(() => {
    const t = setTimeout(() => dropGift(...pageGift(pathname, new URLSearchParams(search).get('tab'))), 900)
    return () => clearTimeout(t)
  }, [pathname, search])
  return null
}
