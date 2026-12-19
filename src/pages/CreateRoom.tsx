import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Gift } from 'lucide-react'
import { rpc, tokens } from '../lib/supabase'
import { ErrorNote, Header, toast } from '../components/ui'

// Shared by create + organizer settings: turns the room form into RPC args.
export function roomArgs(f: FormData) {
  const num = (k: string) => (f.get(k) ? Number(f.get(k)) : null)
  const deadline = f.get('join_deadline') as string
  return {
    p_name: f.get('name'), p_exchange_date: f.get('exchange_date'), p_budget: num('budget') ?? 500,
    p_budget_min: num('budget_min'), p_budget_max: num('budget_max'), p_max_participants: num('max_participants') ?? 30,
    p_description: f.get('description') || null, p_instructions: f.get('instructions') || null,
    p_join_deadline: deadline ? new Date(deadline).toISOString() : null,
  }
}

export function RoomFields({ d }: { d?: Partial<Record<string, string | number | null>> }) {
  const v = (k: string, fallback = '') => String(d?.[k] ?? fallback)
  return (
    <>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="name">Room name *</label>
        <input id="name" name="name" className="input" required minLength={2} maxLength={60} placeholder="Office Elves 2026" defaultValue={v('name')} />
      </div>
      <div>
        <label className="label" htmlFor="exchange_date">Gift exchange date</label>
        <input id="exchange_date" name="exchange_date" type="date" className="input" required defaultValue={v('exchange_date', '2026-12-25')} />
      </div>
      <div>
        <label className="label" htmlFor="max_participants">Max participants</label>
        <input id="max_participants" name="max_participants" type="number" min={3} max={100} className="input" defaultValue={v('max_participants', '30')} />
      </div>
      <div>
        <label className="label" htmlFor="budget">Gift budget (₹) *</label>
        <input id="budget" name="budget" type="number" min={0} max={1000000} required className="input" defaultValue={v('budget', '500')} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="budget_min">Min (₹)</label>
          <input id="budget_min" name="budget_min" type="number" min={0} className="input" placeholder="optional" defaultValue={v('budget_min')} />
        </div>
        <div>
          <label className="label" htmlFor="budget_max">Max (₹)</label>
          <input id="budget_max" name="budget_max" type="number" min={0} className="input" placeholder="optional" defaultValue={v('budget_max')} />
        </div>
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="join_deadline">Joining deadline (optional)</label>
        <input id="join_deadline" name="join_deadline" type="datetime-local" className="input" defaultValue={v('join_deadline')} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="description">Description (optional)</label>
        <textarea id="description" name="description" rows={2} maxLength={500} className="input" placeholder="Our annual friends' gift exchange 🎄" defaultValue={v('description')} />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="instructions">Gift exchange instructions (optional)</label>
        <textarea id="instructions" name="instructions" rows={2} maxLength={1000} className="input" placeholder="We'll exchange gifts at Rahul's place at 7pm." defaultValue={v('instructions')} />
      </div>
    </>
  )
}

export function validateBudget(f: FormData): string | null {
  const b = Number(f.get('budget')), lo = f.get('budget_min') ? Number(f.get('budget_min')) : null, hi = f.get('budget_max') ? Number(f.get('budget_max')) : null
  if (lo !== null && lo > b) return 'Minimum budget cannot be more than the gift budget.'
  if (hi !== null && hi < b) return 'Maximum budget cannot be less than the gift budget.'
  return null
}

export default function CreateRoom() {
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const bad = validateBudget(f)
    if (bad) return setError(bad)
    setBusy(true); setError(null)
    try {
      const res = await rpc<{ code: string; token: string }>('create_room', {
        ...roomArgs(f), p_organizer_name: f.get('organizer_name'), p_nickname: f.get('nickname') || null,
      })
      tokens.set(res.code, res.token)
      toast('🎄 Your Secret Santa room is ready!')
      nav(`/room/${res.code}`)
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
      <Header />
      <main className="relative z-10 mx-auto max-w-2xl px-4 pb-16 pt-4">
        <h1 className="h-display mb-2 text-3xl sm:text-4xl">Create a Secret Santa room</h1>
        <p className="mb-6 text-snow/70">You'll be the organizer — and you take part in the draw too.</p>
        <form onSubmit={submit} className="card grid gap-4 p-5 sm:grid-cols-2 sm:p-8">
          <div>
            <label className="label" htmlFor="organizer_name">Your name *</label>
            <input id="organizer_name" name="organizer_name" className="input" required maxLength={40} placeholder="Ganesh" autoComplete="given-name" />
          </div>
          <div>
            <label className="label" htmlFor="nickname">Nickname (optional)</label>
            <input id="nickname" name="nickname" className="input" maxLength={40} placeholder="Chief Elf" />
          </div>
          <RoomFields />
          <div className="sm:col-span-2"><ErrorNote error={error} /></div>
          <button className="btn-gold sm:col-span-2" disabled={busy}><Gift className="h-5 w-5" />{busy ? 'Wrapping it up…' : 'Create room'}</button>
        </form>
      </main>
    </>
  )
}
