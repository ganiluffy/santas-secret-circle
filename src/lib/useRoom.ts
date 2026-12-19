import { useCallback, useEffect, useRef, useState } from 'react'
import { ensureSession, onWake, rpc, supabase, type Participant, type Room, type RoomPreview, type WishItem } from './supabase'
import { sleigh, toast } from '../components/ui'
import { jingle } from './sound'

export type LiveState = 'connecting' | 'live' | 'offline'

// Loads a room the current session belongs to and keeps it live via Supabase Realtime.
export function useRoom(code: string) {
  const [room, setRoom] = useState<Room | null>(null)
  const [people, setPeople] = useState<Participant[]>([])
  const [me, setMe] = useState<Participant | null>(null)
  const [wishes, setWishes] = useState<WishItem[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'not-member' | 'missing'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [live, setLive] = useState<LiveState>('connecting')
  const prev = useRef<Map<string, string> | null>(null)
  const prevStatus = useRef<string | null>(null)

  const reload = useCallback(async (roomId: string) => {
    const uid = await ensureSession()
    // ponytail: refetches the whole room on any change; fine for a friends-sized circle.
    const [r, p, w] = await Promise.all([
      supabase.from('rooms').select('*').eq('id', roomId).maybeSingle(),
      supabase.from('participants').select('*').eq('room_id', roomId).eq('status', 'active').order('joined_at'),
      supabase.from('wishlist_items').select('*').eq('room_id', roomId).order('created_at'),
    ])
    const err = r.error || p.error || w.error
    if (err) { setError(err.message); return }
    if (!r.data) { setState('not-member'); return }
    const list = p.data as Participant[]
    // Friendly join/leave notifications (skipped on first load).
    const names = new Map(list.map((x) => [x.id, x.display_name]))
    if (prev.current) {
      for (const [id, n] of names) if (!prev.current.has(id)) toast(`🎉 ${n} joined Santa's circle!`)
      for (const [id, n] of prev.current) if (!names.has(id)) toast(`👋 ${n} left the circle`)
    }
    prev.current = names
    if (prevStatus.current && prevStatus.current !== 'drawn' && r.data.status === 'drawn') {
      toast('🦌 The reindeer are ready! The secret draw has happened!'); sleigh(); jingle()
    }
    prevStatus.current = r.data.status
    setRoom(r.data as Room)
    setPeople(list)
    setWishes(w.data as WishItem[])
    const mine = list.find((x) => x.user_id === uid) ?? null
    setMe(mine)
    setState(mine ? 'ready' : 'not-member')
  }, [])

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null
    let cancelled = false, roomId: string | null = null
    const offWake = onWake(() => { if (roomId) reload(roomId) }) // catch up after sleep / network change
    ;(async () => {
      try {
        const preview = await rpc<RoomPreview | null>('get_room_preview', { p_code: code })
        if (cancelled) return
        if (!preview) return setState('missing')
        if (!preview.is_member) return setState('not-member')
        await reload(preview.id)
        const id = preview.id
        roomId = id
        channel = supabase.channel(`room:${id}`)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'participants', filter: `room_id=eq.${id}` }, () => reload(id))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${id}` }, () => reload(id))
          .on('postgres_changes', { event: '*', schema: 'public', table: 'wishlist_items', filter: `room_id=eq.${id}` }, () => reload(id))
          .subscribe((s) => {
            setLive(s === 'SUBSCRIBED' ? 'live' : s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED' ? 'offline' : 'connecting')
            if (s === 'SUBSCRIBED') reload(id) // catch anything missed while reconnecting
          })
      } catch (e) {
        if (!cancelled) setError((e as Error).message)
      }
    })()
    return () => { cancelled = true; offWake(); if (channel) supabase.removeChannel(channel) }
  }, [code, reload])

  return { room, people, me, wishes, state, error, live, reload: () => room && reload(room.id) }
}
