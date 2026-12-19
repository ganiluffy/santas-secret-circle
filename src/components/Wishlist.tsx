import { useState, type FormEvent } from 'react'
import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import { inr, supabase, type Participant, type Room, type WishItem } from '../lib/supabase'
import { ErrorNote } from './ui'
import { dropGift } from './Magic'

export default function Wishlist({ room, me, wishes, reload }: { room: Room; me: Participant; wishes: WishItem[]; reload: () => void }) {
  const mine = wishes.filter((w) => w.participant_id === me.id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (q: PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true)
    const { error } = await q
    setError(error?.message ?? null); setBusy(false)
    if (!error) reload() // realtime doesn't deliver filtered DELETEs, so refresh ourselves
    return !error
  }
  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, f = new FormData(form)
    const val = (k: string) => String(f.get(k) ?? '').trim() || null
    if (await run(supabase.from('wishlist_items').insert({ room_id: room.id, participant_id: me.id, title: val('title'), note: val('note'), url: val('url') })))
      { form.reset(); dropGift('🎁', 'Wish added to my list!') }
  }

  return (
    <div className="grid gap-4">
      <section className="card p-5 sm:p-7">
        <h1 className="h-display text-2xl sm:text-3xl">My wishlist</h1>
        <p className="mt-1 text-sm text-snow/70">Help your Secret Santa out! Ideas within {inr(room.budget)} work best. Only people in this circle can see it.</p>
        {mine.length > 0 && (
          <ul className="mt-4 grid gap-2">
            {mine.map((w) => (
              <li key={w.id} className="flex items-start gap-3 rounded-xl bg-mist p-3 transition hover:bg-white hover:shadow-md">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">🎁 {w.title}</p>
                  {w.note && <p className="text-sm text-snow/70">{w.note}</p>}
                  {w.url && <a href={w.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 truncate text-sm text-gold-deep hover:underline">
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />{new URL(w.url).hostname}</a>}
                </div>
                <button aria-label={`Remove ${w.title}`} disabled={busy} onClick={() => run(supabase.from('wishlist_items').delete().eq('id', w.id))}
                  className="rounded-full p-2 text-snow/50 hover:bg-berry/10 hover:text-snow"><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-5 sm:p-7">
        <h2 className="h-display mb-3 text-xl">Add a wish</h2>
        <form onSubmit={add} className="grid gap-4">
          <div><label className="label" htmlFor="w-title">What would you love? *</label>
            <input id="w-title" name="title" required maxLength={80} className="input" placeholder="Fuzzy winter socks" /></div>
          <div><label className="label" htmlFor="w-note">Details (size, colour, favourite brand…)</label>
            <input id="w-note" name="note" maxLength={200} className="input" placeholder="Size M, anything red" /></div>
          <div><label className="label" htmlFor="w-url">Shopping link (optional)</label>
            <input id="w-url" name="url" type="url" maxLength={500} pattern="https?://.+" className="input" placeholder="https://www.amazon.in/…" /></div>
          <ErrorNote error={error} />
          <button className="btn-gold" disabled={busy || mine.length >= 15}><Plus className="h-5 w-5" />Add to my wishlist</button>
        </form>
      </section>
    </div>
  )
}
