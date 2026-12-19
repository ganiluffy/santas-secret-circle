// End-to-end functional + security test against a running Supabase (local or hosted).
// Uses 8 independent anonymous sessions. Run: npm run test:security
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
  .split('\n').filter((l) => l.includes('=')).map((l) => l.trim().split(/=(.*)/s).slice(0, 2)))
const URL_ = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL
const KEY = process.env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY

let passed = 0
const ok = (cond, msg) => { if (!cond) { console.error('✗ FAIL:', msg); process.exit(1) } passed++; console.log('✓', msg) }
const rejects = async (p, msg) => { const { error } = await p; ok(!!error, `${msg} → rejected (${error?.message ?? 'no error!'})`) }

async function session() {
  const c = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data, error } = await c.auth.signInAnonymously()
  if (error) throw error
  c.uid = data.user.id
  return c
}
const rpc = async (c, fn, args) => { const { data, error } = await c.rpc(fn, args); if (error) throw new Error(`${fn}: ${error.message}`); return data }

const [org, ...guests] = await Promise.all(Array.from({ length: 8 }, session))
const [aditya, vikram, rahul, william, kiran, outsider, thief] = guests

// ── Create + join ──
const created = await rpc(org, 'create_room', { p_name: 'Test Circle', p_organizer_name: 'Ganesh', p_budget: 500 })
ok(/^[A-Z2-9]{6}$/.test(created.code) && created.token.length >= 40, 'room created with code + random token')
const code = created.code, roomId = created.room_id

// Realtime: organizer listens for joins.
let joinEvents = 0
const ch = org.channel('t').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'participants', filter: `room_id=eq.${roomId}` }, () => joinEvents++)
await new Promise((res) => ch.subscribe((s) => s === 'SUBSCRIBED' && res()))

const names = ['Aditya', 'Vikram', 'Rahul', 'William', 'Kiran']
const joins = await Promise.all([aditya, vikram, rahul, william, kiran].map((c, i) => rpc(c, 'join_room', { p_code: code, p_name: names[i] })))
ok(joins.every((j) => j.room_id === roomId), '5 concurrent joins succeeded')
await rejects(outsider.rpc('join_room', { p_code: code, p_name: '  aDiTyA ' }), 'duplicate name (case/space-insensitive)')
await rejects(aditya.rpc('join_room', { p_code: code, p_name: 'Aditya Two' }), 'same session joining twice')

await new Promise((r) => setTimeout(r, 1500))
ok(joinEvents >= 5, `realtime delivered join events (${joinEvents})`)
await org.removeChannel(ch)

const { data: seen } = await william.from('participants').select('id, display_name').eq('room_id', roomId)
ok(seen.length === 6, 'member sees all 6 participants')

// ── Isolation ──
const { data: outRoom } = await outsider.from('rooms').select('*').eq('id', roomId)
const { data: outPeople } = await outsider.from('participants').select('*').eq('room_id', roomId)
ok(outRoom.length === 0 && outPeople.length === 0, 'non-member cannot read room or participants')
await rejects(outsider.from('assignments').select('*'), 'assignments table not exposed via API')
await rejects(outsider.schema('private').from('assignments').select('*'), 'private schema not exposed via API')
await rejects(org.schema('private').from('participant_secrets').select('*'), 'token hashes not exposed via API')
await rejects(org.from('rooms').update({ status: 'drawn' }).eq('id', roomId).select().then((r) => (r.data?.length ? r : { error: { message: 'no rows changed' } })), 'direct room update blocked by RLS')
await rejects(org.from('participants').insert({ room_id: roomId, display_name: 'Ghost' }), 'direct participant insert blocked')

// ── Draw authorization + concurrency ──
await rejects(aditya.rpc('start_draw', { p_room: roomId }), 'non-organizer start_draw')
const draws = await Promise.allSettled([rpc(org, 'start_draw', { p_room: roomId }), rpc(org, 'start_draw', { p_room: roomId }), rpc(org, 'start_draw', { p_room: roomId })])
ok(draws.filter((d) => d.status === 'fulfilled').length === 1, 'three simultaneous draw requests → exactly one draw')
await rejects(org.rpc('start_draw', { p_room: roomId }), 'second draw after lock')

// ── Assignments ──
const everyone = [org, aditya, vikram, rahul, william, kiran]
const ids = Object.fromEntries(seen.map((p) => [p.id, p.display_name]))
const me = {}; for (const p of seen) me[p.display_name] = p.id
const map = {}, asg = {}
for (const [i, c] of everyone.entries()) {
  const a = await rpc(c, 'get_my_assignment', { p_room: roomId })
  const myName = ['Ganesh', ...names][i]
  ok(a && a.id !== me[myName], `${myName} has a recipient who is not themselves`)
  const again = await rpc(c, 'get_my_assignment', { p_room: roomId })
  ok(again.id === a.id, `${myName}: repeated reveal returns the same person`)
  map[me[myName]] = a.id; asg[myName] = { ...a, client: c }
}
const givers = Object.keys(map), recips = Object.values(map)
ok(givers.length === 6 && new Set(recips).size === 6, 'everyone gives once and receives once')
ok(givers.every((g) => map[map[g]] !== g), 'no reciprocal pairs')
let cur = givers[0], steps = 0; do { cur = map[cur]; steps++ } while (cur !== givers[0] && steps < 10)
ok(steps === 6, 'assignments form one single cycle')
console.log('   (draw:', givers.map((g) => `${ids[g]}→${ids[map[g]]}`).join(', '), ')')

ok((await rpc(outsider, 'get_my_assignment', { p_room: roomId })) === null, 'outsider gets no assignment')

// ── Post-draw locks ──
await rejects(outsider.rpc('join_room', { p_code: code, p_name: 'Late Larry' }), 'join after draw')
await rejects(org.rpc('remove_participant', { p_room: roomId, p_participant: me.Kiran }), 'remove participant after draw')
await rejects(kiran.rpc('leave_room', { p_room: roomId }), 'leave after draw')
await rejects(org.rpc('update_room', { p_room: roomId, p_name: 'x', p_exchange_date: '2026-12-25', p_budget: 1, p_budget_min: null, p_budget_max: null, p_max_participants: 10, p_description: null, p_instructions: null, p_join_deadline: null }), 'settings change after draw')

// ── Phase 2: wishlists + progress ──
const { data: revealed } = await org.from('participants').select('revealed_at').eq('room_id', roomId)
ok(revealed.every((p) => p.revealed_at), 'opening a mission is recorded (revealed_at)')
const { error: wErr } = await aditya.from('wishlist_items').insert({ room_id: roomId, participant_id: me.Aditya, title: 'Socks', url: 'https://example.com/socks' })
ok(!wErr, 'participant adds to own wishlist')
await rejects(aditya.from('wishlist_items').insert({ room_id: roomId, participant_id: me.Rahul, title: 'Forged' }), 'adding to someone else’s wishlist')
await rejects(aditya.from('wishlist_items').insert({ room_id: roomId, participant_id: me.Aditya, title: 'x', url: 'javascript:alert(1)' }), 'javascript: link in wishlist')
await vikram.from('wishlist_items').delete().eq('participant_id', me.Aditya)
const { data: wl } = await org.from('wishlist_items').select('*').eq('room_id', roomId)
ok(wl.length === 1, 'members read wishlists; others cannot delete them')
const { data: wlOut } = await outsider.from('wishlist_items').select('*').eq('room_id', roomId)
ok(wlOut.length === 0, 'outsider cannot read wishlists')
await rpc(aditya, 'set_gift_status', { p_room: roomId, p_status: 'bought' })
await rejects(aditya.rpc('set_gift_status', { p_room: roomId, p_status: 'stolen' }), 'invalid gift status')

// ── Phase 3: group chat ──
await rpc(aditya, 'send_message', { p_room: roomId, p_body: 'Ho ho ho!' })
await rejects(outsider.rpc('send_message', { p_room: roomId, p_body: 'spam' }), 'outsider posting in group chat')
await rejects(outsider.from('messages').insert({ room_id: roomId, participant_id: me.Aditya, body: 'fake' }), 'direct chat insert (impersonation)')
const { data: gm } = await william.from('messages').select('*').eq('room_id', roomId)
const { data: gmOut } = await outsider.from('messages').select('*').eq('room_id', roomId)
ok(gm.length === 1 && gmOut.length === 0, 'group chat readable by members only')

// ── Phase 3: anonymous Santa chat ──
const rahul_ = asg.Rahul
const santaName = Object.keys(asg).find((n) => asg[n].id === me.Rahul)
const santa = asg[santaName]
ok(santa.thread_id === rahul_.santa_thread_id, 'Santa and giftee share one thread id')
const bystanderName = Object.keys(asg).find((n) => n !== santaName && n !== 'Rahul' && asg[n].id !== me[santaName])
const bystander = asg[bystanderName].client
let leaked = 0
const spy = bystander.channel('spy').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'santa_messages', filter: `thread_id=eq.${santa.thread_id}` }, () => leaked++)
await new Promise((res) => spy.subscribe((s) => s === 'SUBSCRIBED' && res()))
await rpc(santa.client, 'send_santa_message', { p_room: roomId, p_as_santa: true, p_body: 'What is your favourite colour?' })
await rpc(rahul, 'send_santa_message', { p_room: roomId, p_as_santa: false, p_body: 'Green!' })
const { data: rThread } = await rahul.from('santa_messages').select('*').eq('thread_id', rahul_.santa_thread_id).order('id')
ok(rThread.length === 2 && rThread[0].from_santa && !rThread[1].from_santa, 'giftee reads the anonymous thread')
ok(!JSON.stringify(rThread).includes(me[santaName]), 'thread rows never contain the Santa’s id')
const { data: sThread } = await santa.client.from('santa_messages').select('*').eq('thread_id', santa.thread_id)
ok(sThread.length === 2, 'Santa reads the reply')
const { data: bThread } = await bystander.from('santa_messages').select('*').eq('thread_id', santa.thread_id)
ok(bThread.length === 0, `bystander (${bystanderName}) cannot read someone else’s Santa thread`)
await rejects(bystander.from('santa_messages').insert({ room_id: roomId, thread_id: santa.thread_id, from_santa: true, body: 'fake' }), 'direct santa-message insert')
await new Promise((r) => setTimeout(r, 1500))
ok(leaked === 0, 'realtime does not leak Santa messages to bystanders')
await bystander.removeChannel(spy)

// ── Impersonation ──
await rejects(thief.rpc('claim_access', { p_code: code, p_token: 'guess-' + 'x'.repeat(40) }), 'claim with a guessed token')
const kiranToken = joins[4].token
await rpc(thief, 'claim_access', { p_code: code, p_token: kiranToken })
const moved = await rpc(thief, 'get_my_assignment', { p_room: roomId })
ok(moved.id === map[me.Kiran], 'private link moves Kiran’s seat to a new device (same assignment)')
ok((await rpc(kiran, 'get_my_assignment', { p_room: roomId })) === null, 'old device loses access after the link is used elsewhere')

console.log(`\nAll ${passed} checks passed 🎄`)
process.exit(0)
