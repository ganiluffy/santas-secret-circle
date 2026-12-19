import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ExternalLink, ShoppingBag, Sparkles } from 'lucide-react'
import { inr, MORE_SHOPS, rpc, SHOPS, type Assignment, type GiftStatus, type Participant, type Room, type WishItem } from '../lib/supabase'
import { jingle } from '../lib/sound'
import { ErrorNote, toast } from './ui'

const cache = new Map<string, Assignment>()
export async function fetchAssignment(roomId: string) {
  const hit = cache.get(roomId)
  if (hit) return hit
  const res = await rpc<Assignment | null>('get_my_assignment', { p_room: roomId })
  if (!res) throw new Error('No assignment found for you in this room.')
  cache.set(roomId, res)
  return res
}

export const GIFT_STEPS: { key: GiftStatus; label: string }[] = [
  { key: 'pending', label: '⏳ Shopping' }, { key: 'bought', label: '🛍️ Bought' },
  { key: 'wrapped', label: '🎀 Wrapped' }, { key: 'given', label: '🎁 Given' },
]

const chip = 'rounded-full border border-black/10 bg-white px-3 py-1.5 text-xs font-medium hover:border-gold hover:text-gold-deep'
const links = (shops: typeof SHOPS, query: string) => shops.map(([name, url]) => (
  <a key={name} href={url(query)} target="_blank" rel="noopener noreferrer" className={chip}>{name}</a>
))

export function ShopLinks({ query }: { query: string }) {
  return (
    <details className="group">
      <summary className="flex list-none flex-wrap gap-2 [&::-webkit-details-marker]:hidden">
        {links(SHOPS, query)}
        <span className={`${chip} cursor-pointer text-gold-deep`}>
          <span className="group-open:hidden">+ {MORE_SHOPS.length} more stores</span><span className="hidden group-open:inline">− fewer</span>
        </span>
      </summary>
      <div className="mt-2 flex flex-wrap gap-2">{links(MORE_SHOPS, query)}</div>
    </details>
  )
}

const sparkles = Array.from({ length: 18 }, (_, i) => ({ i, a: (i / 18) * Math.PI * 2, d: 90 + (i % 3) * 40 }))

export function GiftBox({ open }: { open: boolean }) {
  return (
    <div className="relative mx-auto h-48 w-48 sm:h-56 sm:w-56">
      <AnimatePresence>
        {open && sparkles.map((s) => (
          <motion.span key={s.i} className="absolute left-1/2 top-1/3 h-2 w-2 rounded-full bg-gold-light"
            style={{ boxShadow: '0 0 12px #f3d58b' }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
            animate={{ x: Math.cos(s.a) * s.d, y: Math.sin(s.a) * s.d - 40, opacity: 0, scale: 0.3 }}
            transition={{ duration: 1.4, ease: 'easeOut' }} />
        ))}
      </AnimatePresence>
      {/* lid */}
      <motion.div className="absolute inset-x-0 top-6 z-20 mx-auto h-12 w-[92%] rounded-md bg-gradient-to-b from-berry-light to-berry shadow-lg"
        animate={open ? { y: -110, rotate: -25, x: -30, opacity: 0 } : { y: [0, -4, 0] }}
        transition={open ? { duration: 0.9, ease: 'easeOut' } : { repeat: Infinity, duration: 1.8 }}>
        <div className="absolute inset-y-0 left-1/2 w-6 -translate-x-1/2 bg-gold" />
        <div className="absolute -top-8 left-1/2 flex -translate-x-1/2 gap-0">
          <span className="block h-9 w-9 rotate-[-30deg] rounded-[60%_10%_60%_10%] border-[6px] border-gold" />
          <span className="block h-9 w-9 rotate-[30deg] rounded-[10%_60%_10%_60%] border-[6px] border-gold" />
        </div>
      </motion.div>
      {/* box */}
      <div className="absolute inset-x-0 bottom-0 z-10 mx-auto h-32 w-[82%] rounded-b-lg bg-gradient-to-b from-berry to-[#5e1420] shadow-2xl sm:h-36">
        <div className="absolute inset-y-0 left-1/2 w-6 -translate-x-1/2 bg-gold" />
        {open && <div className="absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-gold-light/80 to-transparent blur-sm" />}
      </div>
    </div>
  )
}

export default function Mission({ room, me, wishes }: { room: Room; me: Participant; wishes: WishItem[] }) {
  const drawn = room.status === 'drawn'
  const [a, setA] = useState<Assignment | null>(null)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Already opened before (this or another visit): show it straight away, no ceremony.
  useEffect(() => {
    if (drawn && me.revealed_at && !a && !opening) fetchAssignment(room.id).then(setA, (e) => setError(e.message))
  }, [drawn, me.revealed_at, a, opening, room.id])

  async function open() {
    setOpening(true); setError(null)
    try {
      const res = await fetchAssignment(room.id)
      jingle()
      setTimeout(() => setA(res), 900) // let the lid fly first
    } catch (e) { setError((e as Error).message); setOpening(false) }
  }

  if (!drawn) return (
    <div className="card p-8 text-center">
      <GiftBox open={false} />
      <h2 className="h-display mt-6 text-2xl">Santa is preparing something magical.</h2>
      <p className="mt-2 text-snow/70">Your secret mission appears here as soon as the organizer starts the draw.</p>
    </div>
  )

  if (!a) return (
    <div className="card overflow-hidden p-6 text-center sm:p-10">
      <h2 className="h-display mb-6 text-2xl sm:text-3xl">Santa has prepared a secret for you!</h2>
      <GiftBox open={opening} />
      {!opening && !me.revealed_at && (
        <button onClick={open} className="btn-gold mt-8 text-base"><Sparkles className="h-5 w-5" /> OPEN YOUR SECRET GIFT</button>
      )}
      <div className="mt-4"><ErrorNote error={error} /></div>
    </div>
  )

  const list = wishes.filter((w) => w.participant_id === a.id)
  return (
    <div className="grid gap-4">
      <motion.section initial={opening ? { opacity: 0, y: 20, scale: 0.9 } : false} animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', bounce: 0.4 }} className="card p-6 text-center sm:p-10">
        <p className="text-gold-deep">Ho Ho Ho! Your secret mission is ready!</p>
        <p className="mt-3 text-snow/70">You're gifting to</p>
        <p className="h-display glow-text mt-1 text-5xl text-berry sm:text-6xl">{a.display_name}</p>
        {a.nickname && <p className="mt-1 text-snow/60">“{a.nickname}”</p>}
        {a.intro && <p className="mx-auto mt-4 max-w-md text-snow/80">{a.intro}</p>}
        <p className="mt-4 text-sm text-snow/70">Budget: <b className="text-gold-deep">{inr(room.budget)}</b></p>
        <p className="mx-auto mt-4 max-w-sm rounded-full border border-gold/30 bg-gold/10 px-4 py-2 text-sm">🤫 Keep it a secret. Don't tell anyone!</p>
      </motion.section>

      <section className="card p-5 sm:p-7">
        <h2 className="h-display mb-3 text-xl">{a.display_name}'s wishlist</h2>
        {list.length ? (
          <ul className="grid gap-3">
            {list.map((w) => (
              <li key={w.id} className="rounded-xl bg-mist p-4">
                <p className="font-semibold">🎁 {w.title}</p>
                {w.note && <p className="mt-1 text-sm text-snow/70">{w.note}</p>}
                {w.url && <a href={w.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm text-gold-deep hover:underline">
                  <ExternalLink className="h-3.5 w-3.5" />Their link</a>}
                <div className="mt-3"><ShopLinks query={w.title} /></div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-xl bg-mist p-4">
            <p className="mb-3 text-sm text-snow/70">No wishes yet — send them an anonymous nudge in Chat, or browse ideas:</p>
            <ShopLinks query={`christmas gift under ${room.budget}`} />
          </div>
        )}
      </section>

      <GiftProgress room={room} me={me} />
    </div>
  )
}

function GiftProgress({ room, me }: { room: Room; me: Participant }) {
  const [error, setError] = useState<string | null>(null)
  const set = (s: GiftStatus) => rpc('set_gift_status', { p_room: room.id, p_status: s })
    .then(() => { setError(null); if (s === 'given') { toast('🎉 Mission accomplished, Santa!'); jingle() } }, (e) => setError(e.message))
  return (
    <section className="card p-5 sm:p-7">
      <h2 className="h-display mb-1 flex items-center gap-2 text-xl"><ShoppingBag className="h-5 w-5 text-gold-deep" />Your gift progress</h2>
      <p className="mb-3 text-sm text-snow/60">The circle sees your progress — never who it's for.</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {GIFT_STEPS.map((s) => (
          <button key={s.key} onClick={() => set(s.key)} aria-pressed={me.gift_status === s.key}
            className={`rounded-xl px-3 py-3 text-sm font-medium transition ${me.gift_status === s.key ? 'bg-gold text-forest' : 'bg-mist hover:bg-mist'}`}>{s.label}</button>
        ))}
      </div>
      <div className="mt-3"><ErrorNote error={error} /></div>
    </section>
  )
}
