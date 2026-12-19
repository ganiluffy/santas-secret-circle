import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string
if (!url || !key) throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY — copy .env.example to .env.local')

export const supabase = createClient(url, key)

export interface Room {
  id: string; code: string; name: string; description: string | null; instructions: string | null
  budget: number; budget_min: number | null; budget_max: number | null
  exchange_date: string; join_deadline: string | null; max_participants: number
  status: 'open' | 'closed' | 'drawn'; drawn_at: string | null
}
export interface Participant {
  id: string; room_id: string; user_id: string | null; display_name: string
  nickname: string | null; intro: string | null; is_organizer: boolean; status: string; joined_at: string
  revealed_at: string | null; gift_status: GiftStatus
}
export type GiftStatus = 'pending' | 'bought' | 'wrapped' | 'given'
export interface WishItem { id: string; room_id: string; participant_id: string; title: string; note: string | null; url: string | null }
export interface Assignment { id: string; display_name: string; nickname: string | null; intro: string | null; thread_id: string; santa_thread_id: string }
export interface RoomPreview extends Pick<Room, 'id' | 'code' | 'name' | 'description' | 'budget' | 'budget_min' |
  'budget_max' | 'exchange_date' | 'join_deadline' | 'status' | 'max_participants'> {
  participant_count: number; organizer_name: string | null; is_member: boolean
}

// Anonymous Supabase session = this browser's identity. No email, phone or password.
let pending: Promise<string> | null = null
export function ensureSession(): Promise<string> {
  pending ??= (async () => {
    const { data } = await supabase.auth.getSession()
    if (data.session) return data.session.user.id
    const { data: d, error } = await supabase.auth.signInAnonymously()
    if (error) throw new Error(error.code === 'over_request_rate_limit'
      ? '🦌 Too many elves joined from this network in the last hour. Try again in a little while, or switch to mobile data.'
      : 'Could not start a session: ' + error.message)
    return d.user!.id
  })().catch((e) => { pending = null; throw e })
  return pending
}

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  await ensureSession()
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

// The raw access token is shown once by the server; we keep it on this device so the user can copy their private link.
const TOKENS = 'ssc:tokens'
export const tokens = {
  all: (): Record<string, string> => JSON.parse(localStorage.getItem(TOKENS) || '{}'),
  get: (code: string) => tokens.all()[code],
  set: (code: string, t: string) => localStorage.setItem(TOKENS, JSON.stringify({ ...tokens.all(), [code]: t })),
}
// Token travels in the #fragment, which browsers never send to servers.
// Always share the public address: Vercel's per-deployment URLs ask friends to log in to Vercel.
export const SITE = import.meta.env.PROD ? 'https://santas-secret-circle.vercel.app' : location.origin
export const privateLink = (code: string, token: string) => `${SITE}/access/${code}#${token}`
export const inviteLink = (code: string) => `${SITE}/room/${code}` // non-members are sent on to /join

/** Runs fn when the app is back on screen or the network returns: phones silently drop live connections while asleep. */
export function onWake(fn: () => void) {
  const seen = () => { if (!document.hidden) fn() }
  document.addEventListener('visibilitychange', seen); addEventListener('online', fn)
  return () => { document.removeEventListener('visibilitychange', seen); removeEventListener('online', fn) }
}

export const inr = (n: number) => '₹' + n.toLocaleString('en-IN')
export const fmtDate = (d: string) =>
  new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })

const q = encodeURIComponent
export const SHOPS: [string, (s: string) => string][] = [
  ['Amazon', (s) => `https://www.amazon.in/s?k=${q(s)}`],
  ['Flipkart', (s) => `https://www.flipkart.com/search?q=${q(s)}`],
  ['Meesho', (s) => `https://www.meesho.com/search?q=${q(s)}`],
  ['Myntra', (s) => `https://www.myntra.com/${q(s.trim().toLowerCase().replace(/\s+/g, '-'))}`],
]
// Shown behind "More stores". Each search URL was checked by hand (Dec 2026).
export const MORE_SHOPS: [string, (s: string) => string][] = [
  ['Ajio 👗', (s) => `https://www.ajio.com/search/?text=${q(s)}`],
  ['Nykaa 💄', (s) => `https://www.nykaa.com/search/result/?q=${q(s)}`],
  ['Snapdeal', (s) => `https://www.snapdeal.com/search?keyword=${q(s)}`],
  ['JioMart', (s) => `https://www.jiomart.com/search/${q(s)}`],
  ['FNP 💐', (s) => `https://www.fnp.com/search?q=${q(s)}`],
  ['IGP 🎁', (s) => `https://www.igp.com/search?q=${q(s)}`],
  ['Blinkit ⚡', (s) => `https://blinkit.com/s/?q=${q(s)}`],
  ['Zepto ⚡', (s) => `https://www.zepto.com/search?query=${q(s)}`],
]
