// A real 5-person Secret Santa, end to end, then one direct link per person so you can open each view yourself.
// Run: npm run test:five   (needs the local stack: npx supabase start, and npm run dev for the links)
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
  .split('\n').filter((l) => l.includes('=')).map((l) => l.trim().split(/=(.*)/s).slice(0, 2)))
const URL_ = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL
const KEY = process.env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
const APP = process.env.APP_PORT || '5173'

let passed = 0
const ok = (cond, msg) => { if (!cond) { console.error('✗ FAIL:', msg); process.exit(1) } passed++; console.log('  ✓', msg) }
const rpc = async (c, fn, args) => { const { data, error } = await c.rpc(fn, args); if (error) throw new Error(`${fn}: ${error.message}`); return data }
async function person(name) {
  const c = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await c.auth.signInAnonymously()
  if (error) throw error
  c.name = name
  return c
}

const NAMES = ['Ganesh', 'Aditya', 'Vikram', 'Rahul', 'Kiran']
const WISHES = {
  Ganesh: ['Dark chocolate box', 'Coffee mug'], Aditya: ['Noise-cancelling earbuds'], Vikram: ['Cricket ball', 'Chocolate cookies'],
  Rahul: ['Board game'], Kiran: ['Scented candles', 'Cosy socks'],
}
const people = await Promise.all(NAMES.map(person))
const [ganesh] = people
const byName = Object.fromEntries(people.map((p) => [p.name, p]))

console.log('\n1) Room + joining')
const room = await rpc(ganesh, 'create_room', { p_name: 'Five Friends Test', p_organizer_name: 'Ganesh', p_budget: 500, p_instructions: 'Exchange at Rahul’s place, 7pm on the 25th.' })
const seat = { Ganesh: room }
for (const p of people.slice(1)) seat[p.name] = await rpc(p, 'join_room', { p_code: room.code, p_name: p.name, p_intro: `Hi, I'm ${p.name}!` })
const { data: circle } = await ganesh.from('participants').select('id, display_name').eq('room_id', room.room_id).eq('status', 'active')
ok(circle.length === 5, `room ${room.code} has 5 people: ${circle.map((c) => c.display_name).join(', ')}`)

console.log('\n2) Wishlists + group chat (before the draw)')
for (const p of people) for (const title of WISHES[p.name]) {
  const { error } = await p.from('wishlist_items').insert({ room_id: room.room_id, participant_id: seat[p.name].participant_id, title })
  if (error) throw error
}
const { data: wl } = await byName.Kiran.from('wishlist_items').select('id').eq('room_id', room.room_id)
ok(wl.length === 8, 'all 8 wishes saved and visible to the circle')
for (const p of people) await rpc(p, 'send_message', { p_room: room.room_id, p_body: `${p.name} is in! 🎅` })
const { data: group } = await byName.Rahul.from('messages').select('body').eq('room_id', room.room_id)
ok(group.length === 5, 'group chat: 5 messages, everyone sees them')

console.log('\n3) The draw')
const res = await rpc(ganesh, 'start_draw', { p_room: room.room_id })
ok(res.participants === 5 && Object.keys(res).length === 1, 'organizer only gets a count back, never the pairs')
const mission = {}
for (const p of people) mission[p.name] = await rpc(p, 'get_my_assignment', { p_room: room.room_id })
const gives = Object.fromEntries(NAMES.map((n) => [n, mission[n].display_name]))
ok(NAMES.every((n) => gives[n] !== n), 'nobody got themselves')
ok(new Set(Object.values(gives)).size === 5, 'everyone receives exactly one gift')
ok(NAMES.every((n) => gives[gives[n]] !== n), 'no two people swapped with each other')
let at = 'Ganesh', path = ['Ganesh']
for (let i = 0; i < 5; i++) { at = gives[at]; path.push(at) }
ok(at === 'Ganesh' && new Set(path).size === 5, `one single circle: ${path.join(' → ')}`)

console.log('\n4) Anonymous Santa chat (every Santa ↔ every giftee)')
for (const n of NAMES) await rpc(byName[n], 'send_santa_message', { p_room: room.room_id, p_as_santa: true, p_body: `Hey ${gives[n]}, chocolate or something else? 🤫` })
for (const n of NAMES) await rpc(byName[n], 'send_santa_message', { p_room: room.room_id, p_as_santa: false, p_body: `Thanks Santa! ${WISHES[n][0]} would be lovely.` })
for (const n of NAMES) {
  const p = byName[n], m = mission[n]
  const { data: fromMySanta } = await p.from('santa_messages').select('*').eq('thread_id', m.santa_thread_id).order('id')
  const { data: toGiftee } = await p.from('santa_messages').select('*').eq('thread_id', m.thread_id).order('id')
  const { data: all } = await p.from('santa_messages').select('id').eq('room_id', room.room_id)
  const santa = NAMES.find((x) => gives[x] === n)
  ok(fromMySanta.length === 2 && toGiftee.length === 2 && all.length === 4 &&
     !JSON.stringify(fromMySanta).includes(seat[santa].participant_id),
     `${n.padEnd(6)} sees only their 2 threads (4 msgs of 10); Santa stays anonymous`)
}

console.log(`\nAll ${passed} checks passed 🎄`)
console.log('\nThe secret circle (test only — real users never see this list):')
for (const n of NAMES) console.log(`  ${n.padEnd(6)} → ${gives[n]}`)

console.log(`\nOpen each person directly (each address is its own browser identity; dev server must be running):`)
for (const n of NAMES) {
  const host = n === 'Ganesh' ? 'localhost' : `${n.toLowerCase()}.localhost`
  console.log(`  ${n.padEnd(6)} http://${host}:${APP}/access/${room.code}#${seat[n].token}`)
}
process.exit(0)
