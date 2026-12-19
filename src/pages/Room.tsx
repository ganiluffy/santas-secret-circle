import { useState, type FormEvent } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import { CalendarDays, Copy, Crown, Gift, IndianRupee, KeyRound, ListChecks, Lock, LogOut, MessageCircle, QrCode, Share2, Shuffle, Unlock, UserMinus, Users, Settings } from 'lucide-react'
import { fmtDate, inr, inviteLink, privateLink, rpc, tokens, type Participant, type Room, type WishItem } from '../lib/supabase'
import { useRoom, type LiveState } from '../lib/useRoom'
import { ErrorNote, Header, Spinner, toast } from '../components/ui'
import Mission, { GIFT_STEPS } from '../components/GiftReveal'
import Wishlist from '../components/Wishlist'
import ChatTab from '../components/Chat'
import { RoomFields, roomArgs, validateBudget } from './CreateRoom'
import { renderSVG } from 'uqr'

const TABS = [
  { key: 'circle', label: 'Circle', icon: Users },
  { key: 'wishlist', label: 'Wishlist', icon: ListChecks },
  { key: 'mission', label: 'My Mission', icon: Gift },
  { key: 'chat', label: 'Chat', icon: MessageCircle },
] as const
type Tab = (typeof TABS)[number]['key']

const copy = async (text: string, what: string) => {
  try { await navigator.clipboard.writeText(text); toast(`📋 ${what} copied!`) } catch { prompt('Copy this:', text) }
}

function LiveBadge({ live }: { live: LiveState }) {
  const c = { live: ['bg-berry-light', 'Live'], connecting: ['bg-gold', 'Connecting…'], offline: ['bg-berry-light', 'Reconnecting…'] }[live]
  return <span className="flex items-center gap-2 text-xs text-snow/70"><span className={`h-2 w-2 rounded-full ${c[0]} ${live === 'live' ? 'animate-pulse' : ''}`} />{c[1]}</span>
}

export default function RoomPage() {
  const code = useParams().code!.toUpperCase()
  const { room, people, me, wishes, state, error, live, reload } = useRoom(code)
  const [params, setParams] = useSearchParams()
  const tab = (params.get('tab') as Tab) || 'circle'
  const setTab = (t: Tab) => setParams(t === 'circle' ? {} : { tab: t }, { replace: true })

  if (state === 'missing') return <Navigate to={`/join/${code}`} replace />
  if (state === 'not-member') return <Navigate to={`/join/${code}`} replace />

  return (
    <>
      <Header right={<LiveBadge live={live} />} />
      {!room || !me ? (error ? <div className="relative z-10 mx-auto max-w-md p-4"><ErrorNote error={error} /></div> : <Spinner />) : (
        <div className="relative z-10 mx-auto max-w-6xl px-4 md:flex md:gap-6">
          <aside className="sticky top-4 hidden h-fit w-56 shrink-0 md:block">
            <nav className="card flex flex-col gap-1 p-2">
              {TABS.map((t) => (
                <button key={t.key} onClick={() => setTab(t.key)}
                  className={`flex items-center gap-3 rounded-xl px-4 py-3 text-left transition ${tab === t.key ? 'bg-gold text-forest font-semibold' : 'hover:bg-mist'}`}>
                  <t.icon className="h-5 w-5" />{t.label}
                </button>
              ))}
            </nav>
          </aside>
          <motion.main key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="min-w-0 flex-1 pb-28 md:pb-12">
            {tab === 'circle' && <Circle room={room} people={people} me={me} wishes={wishes} />}
            {tab === 'wishlist' && <Wishlist room={room} me={me} wishes={wishes} reload={reload} />}
            {tab === 'mission' && <Mission room={room} me={me} wishes={wishes} />}
            {tab === 'chat' && <ChatTab room={room} me={me} people={people} />}
          </motion.main>
          <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-black/10 bg-white/95 backdrop-blur md:hidden">
            <div className="flex">
              {TABS.map((t) => (
                <button key={t.key} onClick={() => setTab(t.key)}
                  className={`flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-xs ${tab === t.key ? 'text-gold-deep' : 'text-snow/60'}`}>
                  <t.icon className="h-5 w-5" />{t.label}
                </button>
              ))}
            </div>
          </nav>
        </div>
      )}
    </>
  )
}

function Circle({ room, people, me, wishes }: { room: Room; people: Participant[]; me: Participant; wishes: WishItem[] }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const org = me.is_organizer, drawn = room.status === 'drawn'
  const token = tokens.get(room.code)
  const wishCount = (id: string) => wishes.filter((w) => w.participant_id === id).length
  const count = (f: (p: Participant) => boolean) => people.filter(f).length

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true); setError(null)
    try { await fn(); if (ok) toast(ok) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const startDraw = () => {
    if (!confirm(`Start the Secret Santa draw for ${people.length} people?\n\nThis happens once and cannot be undone.`)) return
    act(() => rpc('start_draw', { p_room: room.id }), '✨ The Christmas magic is officially in motion!')
  }
  const invite = `🎅 Join our Secret Santa "${room.name}" on Santa's Secret Circle! Budget ${inr(room.budget)}, exchange on ${fmtDate(room.exchange_date)}.\n\n👉 ${inviteLink(room.code)}\n🔑 Room code: ${room.code}\n\n📲 Open it in Chrome or Safari and tap “Install” to keep it on your phone!`
  const whatsapp = () => window.open(`https://wa.me/?text=${encodeURIComponent(invite)}`, '_blank', 'noopener')
  // Phone's own share sheet (Instagram, Telegram, SMS, Gmail…); falls back to copying the message.
  const share = async () => {
    if (!navigator.share) return copy(invite, 'Invite message')
    try { await navigator.share({ title: room.name, text: invite }) }
    catch (e) { if ((e as Error).name !== 'AbortError') copy(invite, 'Invite message') }
  }
  const qr = `data:image/svg+xml;utf8,${encodeURIComponent(renderSVG(inviteLink(room.code), { border: 2, blackColor: '#3a1d24', whiteColor: '#ffffff' }))}`

  return (
    <div className="grid gap-4">
      <section className="card p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-gold-deep">Room {room.code}</p>
            <h1 className="h-display text-3xl sm:text-4xl">{room.name}</h1>
            <p className="mt-1 text-snow/70">Hi {me.display_name}{org && ' — you are the organizer 👑'}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${drawn ? 'bg-gold text-forest' : room.status === 'open' ? 'bg-berry/10 text-berry' : 'bg-mist text-snow/70'}`}>
            {drawn ? 'Draw complete' : room.status === 'open' ? 'Registration open' : 'Registration closed'}
          </span>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl bg-mist p-4">
            <p className="flex items-center gap-2 text-sm text-snow/60"><IndianRupee className="h-4 w-4 text-gold-deep" />Christmas Gift Budget</p>
            <p className="h-display text-3xl text-gold-deep">{inr(room.budget)}</p>
            {(room.budget_min !== null || room.budget_max !== null) && (
              <p className="text-sm text-snow/60">Range: {room.budget_min !== null ? inr(room.budget_min) : '—'} to {room.budget_max !== null ? inr(room.budget_max) : '—'}</p>
            )}
          </div>
          <div className="rounded-xl bg-mist p-4">
            <p className="flex items-center gap-2 text-sm text-snow/60"><CalendarDays className="h-4 w-4 text-gold-deep" />Gift exchange</p>
            <p className="h-display text-2xl">{fmtDate(room.exchange_date)}</p>
            {room.join_deadline && !drawn && <p className="text-sm text-snow/60">Join by {new Date(room.join_deadline).toLocaleString('en-IN')}</p>}
          </div>
        </div>
        <p className="mt-4 text-sm text-snow/70">🎁 Remember to keep your gift within the group's agreed budget.</p>
        {room.description && <p className="mt-3 text-snow/80">{room.description}</p>}
        {room.instructions && <p className="mt-3 rounded-xl border border-gold/20 bg-gold/5 p-3 text-sm"><b className="text-gold-deep">Exchange instructions: </b>{room.instructions}</p>}
        <p className="h-display mt-5 text-center text-xl text-berry">
          {drawn ? 'The Christmas magic is officially in motion! Open “My Mission”.' : 'Santa is preparing something magical.'}
        </p>
      </section>

      {!drawn && (
        <section className="card p-5 sm:p-7">
          <h2 className="h-display mb-1 text-xl">Invite friends</h2>
          <p className="mb-3 text-sm text-snow/60">Share the link, or the room code — friends only need their name to join.</p>
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-mist px-4 py-3">
            <div>
              <p className="text-xs uppercase tracking-widest text-snow/60">Room code</p>
              <p className="h-display text-2xl tracking-[0.2em] text-gold-deep sm:text-3xl sm:tracking-[0.25em]">{room.code}</p>
            </div>
            <button className="btn-ghost shrink-0 px-4" onClick={() => copy(room.code, 'Room code')}><Copy className="h-4 w-4" />Copy</button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={inviteLink(room.code)} className="input text-sm" onFocus={(e) => e.target.select()} aria-label="Invitation link" />
            <button className="btn-ghost shrink-0" onClick={() => copy(inviteLink(room.code), 'Invite link')}><Copy className="h-4 w-4" />Copy link</button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button className="btn-berry" onClick={whatsapp}><MessageCircle className="h-4 w-4" />WhatsApp</button>
            <button className="btn-gold" onClick={share}><Share2 className="h-4 w-4" />Share to any app</button>
          </div>
          <details className="group mt-3 rounded-xl bg-mist">
            <summary className="flex cursor-pointer list-none items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-gold-deep">
              <QrCode className="h-4 w-4" />Show QR code to scan <span className="transition group-open:rotate-180">▾</span>
            </summary>
            <div className="flex flex-col items-center gap-2 px-4 pb-4">
              <img src={qr} alt={`QR code for joining room ${room.code}`} className="h-52 w-52 rounded-xl shadow-md" />
              <p className="text-center text-xs text-snow/60">Friends scan this with their phone camera to join. Long-press to save it.</p>
            </div>
          </details>
        </section>
      )}

      {drawn && (
        <section className="card p-5 sm:p-7">
          <h2 className="h-display mb-3 text-xl">Santa's workshop progress</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['📦 Missions opened', count((p) => !!p.revealed_at)],
              ['🛍️ Gifts bought', count((p) => p.gift_status !== 'pending')],
              ['🎀 Gifts wrapped', count((p) => p.gift_status === 'wrapped' || p.gift_status === 'given')],
              ['🎁 Gifts given', count((p) => p.gift_status === 'given')],
            ].map(([label, n]) => (
              <div key={label} className="rounded-xl bg-mist p-3 text-center">
                <p className="h-display text-2xl text-gold-deep">{n}<span className="text-base text-snow/50">/{people.length}</span></p>
                <p className="text-xs text-snow/70">{label}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card p-5 sm:p-7">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="h-display text-xl">Friends who have joined Santa's circle</h2>
          <span className="text-sm text-gold-deep">{people.length}/{room.max_participants}</span>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {people.map((p, i) => (
            <motion.li key={p.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 10) * 0.03 }}
              className="flex items-center gap-3 rounded-xl bg-mist p-3 transition hover:-translate-y-0.5 hover:bg-white hover:shadow-md">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-berry-light to-berry text-white font-display text-lg font-bold">
                {p.display_name[0].toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{p.display_name}{p.id === me.id && <span className="text-snow/50"> (you)</span>}
                  {p.is_organizer && <Crown className="ml-1 inline h-4 w-4 text-gold-deep" aria-label="Organizer" />}</p>
                {(p.nickname || p.intro) && <p className="truncate text-xs text-snow/60">{p.nickname}{p.nickname && p.intro && ' · '}{p.intro}</p>}
                <p className="mt-0.5 text-xs text-snow/50">
                  {wishCount(p.id) ? `📝 ${wishCount(p.id)} wish${wishCount(p.id) > 1 ? 'es' : ''}` : '📝 no wishlist yet'}
                  {drawn && (p.revealed_at ? ` · ${GIFT_STEPS.find((s) => s.key === p.gift_status)!.label}` : ' · 📦 mission unopened')}
                </p>
              </div>
              {org && !drawn && !p.is_organizer && (
                <button aria-label={`Remove ${p.display_name}`} className="rounded-full p-2 text-snow/50 hover:bg-berry/10 hover:text-snow" disabled={busy}
                  onClick={() => confirm(`Remove ${p.display_name} from the circle?`) && act(() => rpc('remove_participant', { p_room: room.id, p_participant: p.id }))}>
                  <UserMinus className="h-4 w-4" />
                </button>
              )}
            </motion.li>
          ))}
        </ul>
        {people.length < 3 && <p className="mt-4 text-center text-sm text-snow/60">At least 3 people are needed for the draw — invite {3 - people.length} more!</p>}
      </section>

      {org && !drawn && (
        <section className="card border-gold/30 p-5 sm:p-7">
          <h2 className="h-display mb-1 flex items-center gap-2 text-xl"><Crown className="h-5 w-5 text-gold-deep" />Organizer controls</h2>
          <p className="mb-4 text-sm text-snow/60">You'll only get a confirmation — nobody, including you, can see the full list of pairs.</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button className="btn-ghost" disabled={busy} onClick={() => act(() => rpc('set_registration', { p_room: room.id, p_open: room.status !== 'open' }))}>
              {room.status === 'open' ? <><Lock className="h-4 w-4" />Close registration</> : <><Unlock className="h-4 w-4" />Reopen registration</>}
            </button>
            <button className="btn-gold" disabled={busy || people.length < 3} onClick={startDraw}><Shuffle className="h-5 w-5" />Start the Secret Santa draw</button>
          </div>
          <RoomSettings room={room} onSave={(args) => act(() => rpc('update_room', args), '⚙️ Settings saved')} busy={busy} />
        </section>
      )}

      <ErrorNote error={error} />

      <section className="card p-5 sm:p-7">
        <h2 className="h-display mb-1 flex items-center gap-2 text-xl"><KeyRound className="h-5 w-5 text-gold-deep" />Your private access link</h2>
        {token ? (
          <>
            <p className="mb-3 text-sm text-snow/60">Use it to open your seat on another phone or laptop. It's like a key — never share it.</p>
            <button className="btn-ghost" onClick={() => copy(privateLink(room.code, token), 'Private link')}><Copy className="h-4 w-4" />Copy my private link</button>
          </>
        ) : <p className="text-sm text-snow/60">This device was opened with your private link — keep that link safe to come back.</p>}
        {!org && !drawn && (
          <button className="mt-4 flex items-center gap-2 text-sm text-snow/50 hover:text-snow" disabled={busy}
            onClick={() => confirm('Leave this Secret Santa room?') && act(() => rpc('leave_room', { p_room: room.id }))}>
            <LogOut className="h-4 w-4" />Leave this room
          </button>
        )}
      </section>
    </div>
  )
}

const toLocalInput = (iso: string | null) => {
  if (!iso) return null
  const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

function RoomSettings({ room, onSave, busy }: { room: Room; onSave: (a: Record<string, unknown>) => void; busy: boolean }) {
  const [err, setErr] = useState<string | null>(null)
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const bad = validateBudget(f); setErr(bad)
    if (!bad) onSave({ p_room: room.id, ...roomArgs(f) })
  }
  return (
    <details className="mt-4 rounded-xl bg-mist p-4">
      <summary className="flex cursor-pointer items-center gap-2 font-medium"><Settings className="h-4 w-4" />Edit room settings</summary>
      <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2">
        <RoomFields d={{ ...room, join_deadline: toLocalInput(room.join_deadline) }} />
        <div className="sm:col-span-2"><ErrorNote error={err} /></div>
        <button className="btn-gold sm:col-span-2" disabled={busy}>Save settings</button>
      </form>
    </details>
  )
}
