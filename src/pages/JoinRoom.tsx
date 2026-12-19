import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { CalendarDays, IndianRupee, Users } from 'lucide-react'
import { fmtDate, inr, rpc, tokens, type RoomPreview } from '../lib/supabase'
import { ErrorNote, Header, Spinner } from '../components/ui'

export default function JoinRoom() {
  const code = useParams().code!.toUpperCase()
  const nav = useNavigate()
  const [room, setRoom] = useState<RoomPreview | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [joined, setJoined] = useState<string | null>(null)

  useEffect(() => { rpc<RoomPreview | null>('get_room_preview', { p_code: code }).then(setRoom, (e) => setError(e.message)) }, [code])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true); setError(null)
    try {
      const res = await rpc<{ token: string }>('join_room', {
        p_code: code, p_name: f.get('name'), p_nickname: f.get('nickname') || null, p_intro: f.get('intro') || null,
      })
      tokens.set(code, res.token)
      setJoined(String(f.get('name')))
      setTimeout(() => nav(`/room/${code}`), 2200)
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  if (room?.is_member) return <Navigate to={`/room/${code}`} replace />

  return (
    <>
      <Header />
      <main className="relative z-10 mx-auto max-w-xl px-4 pb-16 pt-4">
        {joined ? (
          <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="card p-10 text-center">
            <motion.div animate={{ rotate: [0, -10, 10, 0], scale: [1, 1.2, 1] }} transition={{ duration: 1, repeat: 1 }} className="text-6xl">🎁</motion.div>
            <h1 className="h-display glow-text mt-4 text-3xl">Welcome to Santa's Secret Circle!</h1>
            <p className="mt-2 text-snow/70">You're in, {joined}. Taking you to the circle…</p>
          </motion.div>
        ) : room === undefined && !error ? <Spinner /> : room === null ? (
          <div className="card p-8 text-center">
            <h1 className="h-display text-2xl">Room not found</h1>
            <p className="mt-2 text-snow/70">Check the code <b>{code}</b> or ask your organizer for the link again.</p>
          </div>
        ) : (
          <>
            <p className="text-sm uppercase tracking-[0.2em] text-gold-deep">You're invited{room?.organizer_name ? ` by ${room.organizer_name}` : ''}</p>
            <h1 className="h-display mb-4 text-3xl sm:text-4xl">{room?.name}</h1>
            {room && (
              <div className="mb-6 flex flex-wrap gap-2 text-sm">
                <span className="card flex items-center gap-1.5 px-3 py-2"><IndianRupee className="h-4 w-4 text-gold-deep" />Budget {inr(room.budget)}</span>
                <span className="card flex items-center gap-1.5 px-3 py-2"><CalendarDays className="h-4 w-4 text-gold-deep" />{fmtDate(room.exchange_date)}</span>
                <span className="card flex items-center gap-1.5 px-3 py-2"><Users className="h-4 w-4 text-gold-deep" />{room.participant_count} joined</span>
              </div>
            )}
            {room?.description && <p className="mb-6 text-snow/80">{room.description}</p>}
            {room && room.status !== 'open' ? (
              <div className="card p-6 text-center text-snow/80">
                {room.status === 'drawn' ? 'The draw has already happened for this room.' : 'Registration is closed for this room.'}
                <p className="mt-2 text-sm text-snow/60">Already a member on another device? Open your private link.</p>
              </div>
            ) : (
              <form onSubmit={submit} className="card grid gap-4 p-5 sm:p-8">
                <div>
                  <label className="label" htmlFor="name">Your name *</label>
                  <input id="name" name="name" className="input" required maxLength={40} placeholder="William" autoFocus autoComplete="given-name" />
                </div>
                <div>
                  <label className="label" htmlFor="nickname">Nickname (optional)</label>
                  <input id="nickname" name="nickname" className="input" maxLength={40} placeholder="The Gadget Guy" />
                </div>
                <div>
                  <label className="label" htmlFor="intro">A short intro (optional)</label>
                  <textarea id="intro" name="intro" className="input" rows={2} maxLength={200} placeholder="Loves coffee, cricket and anything blue." />
                </div>
                <ErrorNote error={error} />
                <button className="btn-gold" disabled={busy}>{busy ? 'Joining…' : '🎅 Join the circle'}</button>
                <p className="text-center text-xs text-snow/50">No email, phone number or password needed.</p>
              </form>
            )}
          </>
        )}
        {error && room === undefined && <ErrorNote error={error} />}
      </main>
    </>
  )
}
