import { Component, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Bell, BellOff, Gift } from 'lucide-react'
import { setSound, soundOn } from '../lib/sound'

export function FairyLights() {
  const colors = ['#e0b354', '#b3324a', '#6c9bd2', '#f3d58b', '#e86a6a']
  return (
    <div aria-hidden className="pointer-events-none flex justify-between px-2 overflow-hidden">
      {Array.from({ length: 24 }, (_, i) => (
        <span key={i} className="light mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: colors[i % colors.length], boxShadow: `0 0 10px ${colors[i % colors.length]}`, animationDelay: `${(i % 5) * 0.3}s` }} />
      ))}
    </div>
  )
}

export function Header({ right }: { right?: ReactNode }) {
  return (
    <header className="relative z-10">
      <FairyLights />
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link to="/" className="flex items-center gap-2">
          <Gift className="h-7 w-7 text-gold-deep" />
          <span className="h-display text-lg sm:text-xl">Santa's Secret Circle</span>
        </Link>
        <div className="flex items-center gap-3">{right}<SoundToggle /></div>
      </div>
    </header>
  )
}

export function useCountdown(target: Date) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const ms = Math.max(0, target.getTime() - now)
  return { days: Math.floor(ms / 864e5), hours: Math.floor(ms / 36e5) % 24, minutes: Math.floor(ms / 6e4) % 60, seconds: Math.floor(ms / 1e3) % 60, done: ms === 0 }
}

export function Countdown({ target, label }: { target: Date; label: string }) {
  const c = useCountdown(target)
  if (c.done) return <p className="h-display text-2xl text-gold-deep glow-text">🎄 Merry Christmas! 🎄</p>
  return (
    <div>
      <p className="mb-3 text-sm uppercase tracking-[0.2em] text-snow/60">{label}</p>
      <div className="flex justify-center gap-2 sm:gap-4">
        {(['days', 'hours', 'minutes', 'seconds'] as const).map((k) => (
          <div key={k} className="card w-16 py-3 text-center sm:w-20">
            <motion.div key={c[k]} initial={{ y: -6, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }}
              className="h-display text-2xl text-gold-deep sm:text-3xl">{String(c[k]).padStart(2, '0')}</motion.div>
            <div className="text-[10px] uppercase tracking-widest text-snow/60 sm:text-xs">{k}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

// Tiny global toaster: toast('…') from anywhere.
export const toast = (msg: string) => window.dispatchEvent(new CustomEvent('ssc:toast', { detail: msg }))
export function Toaster() {
  const [items, setItems] = useState<{ id: number; msg: string }[]>([])
  useEffect(() => {
    const on = (e: Event) => {
      const id = Date.now() + Math.random()
      setItems((s) => [...s, { id, msg: (e as CustomEvent<string>).detail }])
      setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 4000)
    }
    window.addEventListener('ssc:toast', on)
    return () => window.removeEventListener('ssc:toast', on)
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-4" aria-live="polite">
      <AnimatePresence>
        {items.map((t) => (
          <motion.div key={t.id} initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -20, opacity: 0 }}
            className="card border-gold/40 bg-white/95 px-5 py-3 text-sm font-medium shadow-2xl">{t.msg}</motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function Spinner({ text = 'Santa is checking his list…' }: { text?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-24 text-snow/70">
      <motion.div animate={{ rotate: [0, -12, 12, -12, 0], y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 1.4 }}>
        <Gift className="h-12 w-12 text-gold-deep" />
      </motion.div>
      <p>{text}</p>
    </div>
  )
}

export function ErrorNote({ error }: { error: string | null }) {
  if (!error) return null
  return <p role="alert" className="rounded-xl border border-berry/25 bg-berry/10 px-4 py-3 text-sm text-berry">{error}</p>
}

export function SoundToggle() {
  // Music is on by default and starts on the first tap (see lib/sound); this just switches it off/on.
  const [on, setOn] = useState(soundOn)
  const flip = () => { setSound(!on); setOn(!on) }
  return (
    <button onClick={flip} aria-pressed={on} aria-label={on ? 'Turn off music' : 'Turn on Christmas music'} title={on ? 'Music on: tap to turn off' : 'Music off: tap to turn on'}
      className={`rounded-full border p-2 transition hover:bg-mist ${on ? 'border-gold/50 text-gold-deep' : 'border-black/10 text-snow/50'}`}>
      {on ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
    </button>
  )
}

// Big sleigh flies across the front for big moments, via sleigh(). (SkySanta loops in the background.)
export const sleigh = () => window.dispatchEvent(new Event('ssc:sleigh'))
export function Sleigh() {
  const [flight, setFlight] = useState(0)
  useEffect(() => {
    const fly = () => setFlight((f) => f + 1)
    window.addEventListener('ssc:sleigh', fly)
    return () => window.removeEventListener('ssc:sleigh', fly)
  }, [])
  if (!flight) return null
  return <div key={flight} aria-hidden className="sleigh">🦌🦌🦌🛷🎅<span className="text-base">✨✨</span></div>
}

/** If anything unexpected breaks a page, show a friendly reload card instead of a blank screen. */
export class CrashGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="relative z-10 mx-auto max-w-md p-6 pt-24 text-center">
        <div className="card p-6">
          <p className="text-4xl">🎅</p>
          <h1 className="h-display mt-2 text-2xl">Oops, Santa tripped over a reindeer</h1>
          <p className="mt-2 text-sm text-snow/70">Nothing is lost: your seat, wishlist and match are safe. Reload to carry on.</p>
          <button className="btn-gold mt-4" onClick={() => location.reload()}>Reload</button>
        </div>
      </div>
    )
  }
}
