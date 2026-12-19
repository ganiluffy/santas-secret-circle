import { useState, type FormEvent } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Gift, Users, Shuffle, Lock, ListChecks, IndianRupee, MessageCircleHeart } from 'lucide-react'
import { Countdown, Header } from '../components/ui'

const CHRISTMAS = new Date('2026-12-25T00:00:00')

function Tree({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 140" className={className} aria-hidden>
      <polygon points="50,8 88,70 12,70" fill="#d0435b" />
      <polygon points="50,35 95,105 5,105" fill="#a3243a" />
      <rect x="43" y="105" width="14" height="22" fill="#5b3a22" />
      <polygon points="50,0 54,9 63,9 56,15 59,24 50,18 41,24 44,15 37,9 46,9" fill="#e0b354" />
      {[[38, 58, '#fdf8f2'], [62, 62, '#e0b354'], [30, 92, '#e0b354'], [55, 88, '#fdf8f2'], [72, 95, '#f3d58b']].map(([x, y, c], i) => (
        <circle key={i} cx={x} cy={y} r="4" fill={c as string} className="light" style={{ animationDelay: `${i * 0.3}s` }} />
      ))}
    </svg>
  )
}

const steps = [
  { icon: Gift, title: 'Create a room', text: 'Set the budget, the exchange date and share one invitation link on WhatsApp.' },
  { icon: Users, title: 'Friends join', text: 'Just a name — no email, phone or password. Watch the circle fill up live.' },
  { icon: Shuffle, title: 'The secret draw', text: 'One tap and everyone is matched in a single random circle.' },
  { icon: Gift, title: 'Open your gift', text: 'Each person privately unwraps who they are gifting to.' },
]

export default function Home() {
  const nav = useNavigate()
  const [code, setCode] = useState('')
  const join = (e: FormEvent) => { e.preventDefault(); const c = code.trim().toUpperCase(); if (c) nav(`/join/${c}`) }

  return (
    <>
      <Header />
      <main className="relative z-10">
        <section className="relative mx-auto max-w-5xl px-4 pb-16 pt-8 text-center sm:pt-16">
          <Tree className="absolute -left-4 top-24 hidden w-28 opacity-80 md:block lg:w-36" />
          <Tree className="absolute -right-4 top-40 hidden w-24 opacity-70 md:block lg:w-32" />
          <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
            className="mb-3 text-sm uppercase tracking-[0.3em] text-gold-deep">Christmas Gift Exchange 2026</motion.p>
          <motion.h1 initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1 }}
            className="h-display glow-text text-4xl leading-tight sm:text-6xl lg:text-7xl">
            SANTA'S SECRET<br /><span className="text-gold-deep">CIRCLE</span>
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}
            className="mx-auto mt-4 max-w-xl text-lg text-snow/80 sm:text-xl">
            A little mystery. A lot of Christmas magic.<br />
            <span className="text-snow/60">Make someone's Christmas magical.</span>
          </motion.p>

          <div className="mt-10"><Countdown target={CHRISTMAS} label="Christmas morning in" /></div>

          <div className="mx-auto mt-10 flex max-w-md flex-col gap-3 sm:max-w-none sm:flex-row sm:justify-center">
            <Link to="/create" className="btn-gold text-base"><Gift className="h-5 w-5" /> CREATE A SECRET SANTA ROOM</Link>
          </div>
          <form onSubmit={join} className="mx-auto mt-4 flex max-w-md gap-2">
            <input className="input text-center uppercase tracking-widest" placeholder="Room code" aria-label="Room code"
              value={code} onChange={(e) => setCode(e.target.value)} maxLength={8} />
            <button className="btn-ghost shrink-0">JOIN</button>
          </form>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12">
          <h2 className="h-display mb-8 text-center text-3xl">How it works</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((s, i) => (
              <motion.div key={s.title} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
                transition={{ delay: i * 0.08 }} className="card p-6">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-berry/10 text-berry"><s.icon className="h-5 w-5" /></div>
                <p className="mb-1 text-xs text-gold-deep">Step {i + 1}</p>
                <h3 className="h-display mb-2 text-xl">{s.title}</h3>
                <p className="text-sm text-snow/70">{s.text}</p>
              </motion.div>
            ))}
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-16 md:grid-cols-3">
          {[
            { icon: Lock, title: 'Truly anonymous matching', text: 'The draw runs on the server with a cryptographically secure shuffle, forming one big circle — nobody gets themselves, and no two people simply swap. Not even the organizer can see the list.' },
            { icon: ListChecks, title: 'Wishlists', text: 'Add gift ideas with prices, sizes and colours. Only your Secret Santa sees them — unless you choose to share with the whole group.' },
            { icon: IndianRupee, title: 'A budget everyone knows', text: 'The organizer sets the gift budget (₹500 by default) so every gift feels fair and fun.' },
          ].map((f) => (
            <div key={f.title} className="card p-6">
              <f.icon className="mb-3 h-6 w-6 text-gold-deep" />
              <h3 className="h-display mb-2 text-xl">{f.title}</h3>
              <p className="text-sm text-snow/70">{f.text}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="relative z-10 border-t border-black/10 bg-mist py-8 text-center text-sm text-snow/60">
        <MessageCircleHeart className="mx-auto mb-2 h-5 w-5 text-gold-deep" />
        Santa's Secret Circle · Made with festive cheer for friends · 2026
      </footer>
    </>
  )
}
