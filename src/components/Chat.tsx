import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Send } from 'lucide-react'
import { onWake, rpc, supabase, type Assignment, type Participant, type Room } from '../lib/supabase'
import { chime } from '../lib/sound'
import { fetchAssignment } from './GiftReveal'
import { ErrorNote } from './ui'

interface Msg { id: number; body: string; created_at: string; participant_id?: string; from_santa?: boolean }

function useMessages(table: 'messages' | 'santa_messages', col: 'room_id' | 'thread_id', val: string) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  useEffect(() => {
    let alive = true
    setMsgs([])
    const load = async () => {
      const { data } = await supabase.from(table).select('*').eq(col, val).order('id', { ascending: false }).limit(200)
      if (alive && data) setMsgs((data as Msg[]).reverse())
    }
    const ch = supabase.channel(`${table}:${val}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table, filter: `${col}=eq.${val}` },
        (p) => setMsgs((m) => (m.some((x) => x.id === p.new.id) ? m : [...m, p.new as Msg])))
      .subscribe((s) => { if (s === 'SUBSCRIBED') load() }) // (re)load on every (re)connect
    const offWake = onWake(load)
    return () => { alive = false; offWake(); supabase.removeChannel(ch) }
  }, [table, col, val])
  return msgs
}

function ChatBox({ msgs, mine, who, send, placeholder }: {
  msgs: Msg[]; mine: (m: Msg) => boolean; who: (m: Msg) => string; send: (body: string) => Promise<unknown>; placeholder: string
}) {
  const [error, setError] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const last = msgs.at(-1)
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight }) // only the list, never the page
    if (last && !mine(last) && Date.now() - new Date(last.created_at).getTime() < 10_000) chime()
  }, [last?.id])

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const input = e.currentTarget.elements.namedItem('body') as HTMLInputElement
    const body = input.value.trim()
    if (!body) return
    try { await send(body); input.value = ''; setError(null) } catch (err) { setError((err as Error).message) }
  }

  return (
    <div className="flex flex-col">
      <div ref={box} className="flex h-[55dvh] flex-col gap-2 overflow-y-auto rounded-xl bg-mist p-3 md:h-[60vh]" aria-live="polite">
        {!msgs.length && <p className="m-auto text-sm text-snow/50">No messages yet — say ho ho ho! 🎄</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`max-w-[85%] rounded-2xl px-4 py-2 ${mine(m) ? 'self-end rounded-br-sm bg-gold/90 text-forest' : 'self-start rounded-bl-sm bg-white'}`}>
            <p className={`text-[11px] font-semibold ${mine(m) ? 'text-forest/70' : 'text-gold-deep'}`}>
              {who(m)} · {new Date(m.created_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</p>
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
          </div>
        ))}
      </div>
      <form onSubmit={submit} className="mt-3 flex gap-2">
        <input name="body" maxLength={500} autoComplete="off" className="input" placeholder={placeholder} aria-label="Message" />
        <button className="btn-gold px-4" aria-label="Send"><Send className="h-5 w-5" /></button>
      </form>
      <div className="mt-2"><ErrorNote error={error} /></div>
    </div>
  )
}

function GroupChat({ room, me, people }: { room: Room; me: Participant; people: Participant[] }) {
  const msgs = useMessages('messages', 'room_id', room.id)
  const names = new Map(people.map((p) => [p.id, p.display_name]))
  return <ChatBox msgs={msgs} mine={(m) => m.participant_id === me.id} placeholder="Message the whole circle…"
    who={(m) => (m.participant_id === me.id ? 'You' : names.get(m.participant_id!) ?? 'A former elf')}
    send={(body) => rpc('send_message', { p_room: room.id, p_body: body })} />
}

function SantaChat({ room, thread, asSanta, giftee }: { room: Room; thread: string; asSanta: boolean; giftee: string }) {
  const msgs = useMessages('santa_messages', 'thread_id', thread)
  const mine = (m: Msg) => m.from_santa === asSanta
  return <ChatBox msgs={msgs} mine={mine}
    who={(m) => (mine(m) ? 'You' : asSanta ? giftee : '🎅 Your Secret Santa')}
    placeholder={asSanta ? `Ask ${giftee} a sneaky question…` : 'Write to your Secret Santa…'}
    send={(body) => rpc('send_santa_message', { p_room: room.id, p_as_santa: asSanta, p_body: body })} />
}

type Channel = 'group' | 'giftee' | 'santa'

export default function ChatTab({ room, me, people }: { room: Room; me: Participant; people: Participant[] }) {
  const [ch, setCh] = useState<Channel>('group')
  const [a, setA] = useState<Assignment | null>(null)
  const unlocked = room.status === 'drawn' && !!me.revealed_at
  useEffect(() => { if (unlocked) fetchAssignment(room.id).then(setA, () => {}) }, [unlocked, room.id])

  const tabs: [Channel, string][] = [['group', '🔔 Everyone'], ...(a ? [['giftee', `🎁 ${a.display_name}`], ['santa', '🎅 My Santa']] as [Channel, string][] : [])]
  return (
    <section className="card p-4 sm:p-6">
      <div className="mb-3 flex gap-1 overflow-x-auto rounded-full bg-mist p-1" role="tablist">
        {tabs.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={ch === k} onClick={() => setCh(k)}
            className={`min-h-10 flex-1 whitespace-nowrap rounded-full px-2 text-xs font-medium sm:px-3 sm:text-sm ${ch === k ? 'bg-gold text-forest' : 'text-snow/70 hover:text-snow'}`}>{label}</button>
        ))}
      </div>
      {ch !== 'group' && <p className="mb-3 text-center text-xs text-snow/60">
        {ch === 'giftee' ? `🤫 You're anonymous here — ${a?.display_name} only sees “Your Secret Santa”.` : 'Your Santa is anonymous. Drop hints about what you’d love!'}</p>}
      {room.status === 'drawn' && !a && <p className="mb-3 text-center text-xs text-snow/60">🔒 Open your mission to unlock anonymous chat with your giftee and your Santa.</p>}
      {ch === 'group' && <GroupChat room={room} me={me} people={people} />}
      {ch === 'giftee' && a && <SantaChat key="g" room={room} thread={a.thread_id} asSanta giftee={a.display_name} />}
      {ch === 'santa' && a && <SantaChat key="s" room={room} thread={a.santa_thread_id} asSanta={false} giftee={a.display_name} />}
    </section>
  )
}
