# 🎅 Santa's Secret Circle

*A little mystery. A lot of Christmas magic.* — Christmas Gift Exchange 2026

An anonymous Secret Santa web app for friends: one invitation link, join with just a name, a
cryptographically random single-cycle draw, and a private gift reveal.

## Architecture

```
Browser (React + Vite + Tailwind + Framer Motion)      ── Vercel (static, free Hobby plan)
   │  supabase-js (anon public key only)
   ▼
Supabase (free plan)
   ├─ Auth: anonymous sign-in → every browser gets its own session (no email/phone/password)
   ├─ PostgREST: tables readable only through Row Level Security
   ├─ RPC: SECURITY DEFINER Postgres functions for every write and every secret
   ├─ Realtime: postgres_changes (RLS-filtered) for live circle, draw status, chat
   └─ private schema (never exposed by the API): token hashes, assignments
```

**Why Postgres functions instead of Edge Functions?** The draw must be atomic and race-free.
Doing it inside one Postgres transaction with a row lock (`SELECT … FOR UPDATE`) gives that for
free; an Edge Function would need the service-role key and still call the database to lock. So the
service-role key is never used anywhere — not even server-side.

### Identity

| Concept | How |
|---|---|
| Who you are | Supabase anonymous session (JWT) stored by supabase-js in the browser |
| Your seat in a room | `participants.user_id = auth.uid()` |
| Moving to another device | Private link `/access/CODE#token` — 256-bit random token, only its SHA-256 hash is stored. The `#fragment` is never sent to any server. Opening it re-binds the seat to the new session (the old device loses access). |
| Organizer | `participants.is_organizer` on your seat — same token mechanism |

### The draw (`public.start_draw`)

1. Lock the room row (`FOR UPDATE`) → simultaneous requests queue; the second sees `status = 'drawn'` and stops.
2. Collect active participant IDs (≥ 3).
3. Fisher–Yates shuffle using `pgcrypto.gen_random_bytes` with rejection sampling (no modulo bias, no `random()`).
4. Ring assignment: `ids[i] → ids[i+1]`, last → first. One cycle through everyone ⇒ no self-gifting, and with n ≥ 3 no reciprocal pairs.
5. `assert_valid_draw` re-verifies counts, membership, no self, no reciprocal, single cycle — any failure rolls back the whole transaction.
6. Room becomes `drawn`; assignments are immutable (trigger), and joins / removals / settings are locked.

The organizer gets only `{ participants: n }` back.

### Database (Phase 1)

| Table | Exposed? | Notes |
|---|---|---|
| `public.rooms` | RLS: members read | code (unique), name, budget (+min/max), exchange date, deadline, max participants, status |
| `public.participants` | RLS: members of the room read | unique normalized name per room (`name_key`), one active seat per session per room |
| `private.participant_secrets` | **never** | `token_hash` (SHA-256) |
| `private.assignments` | **never** | giver unique, recipient unique, `thread_id` for anonymous chat |

Phase 2–3 (`20261219000002_wishlists_chat.sql`):

| Table | Read | Write |
|---|---|---|
| `public.wishlist_items` | members of the room | RLS: only your own items (`http(s)` links only, 15 max) |
| `public.messages` (group chat) | members of the room | `send_message` (rate-limited) |
| `public.santa_messages` | only the giver and recipient of that thread | `send_santa_message` — rows hold `from_santa`, never the Santa's id |

`participants.revealed_at` / `gift_status` power the progress dashboard; they describe the giver only, never the pair.

All writes go through functions: `create_room`, `get_room_preview`, `join_room`, `claim_access`,
`leave_room`, `remove_participant`, `set_registration`, `update_room`, `start_draw`, `get_my_assignment`.

### Honest limits

- Anyone with **database-owner access** (the Supabase project owner, via the dashboard/SQL editor)
  can read `private.assignments` and stored messages. RLS protects against every *app* user,
  including the organizer, but not against the person who owns the database.
- Per-participant encrypted assignments were evaluated and **not** implemented: the server has to
  know the pairs to verify anonymous Santa chat, so a DB owner could still reconstruct them, and a
  lost device key would lose the assignment. If the organizer is also the DB owner and that matters,
  have a neutral friend own the Supabase project.

## Local development

Requires Node 20+ and Docker Desktop (for the local Supabase stack).

```powershell
npm install
npx supabase start          # first run downloads images; prints API URL + anon key
npx supabase status -o env  # copy API_URL and ANON_KEY into .env.local (see .env.example)
npm run dev                 # http://localhost:5173
```

Reset the database (re-applies all migrations): `npx supabase db reset`.

## Tests

```powershell
npm run test:security
```
Eight independent anonymous sessions: concurrent joins, duplicate names, realtime events, room
isolation, hidden tables, non-organizer draw, three simultaneous draws, self/once/single-cycle/
no-reciprocal checks, repeat reveals, post-draw locks, token guessing and device hand-over.

```powershell
Get-Content tests/draw_distribution.sql | docker exec -i supabase_db_santas-secret-circle psql -U postgres
```
600 draws of a 4-person room; all 6 possible cycles should appear roughly uniformly.

## Build status

- [x] Phase 1 — core: rooms, joining, sessions, secure draw, private reveal, live circle
- [x] Phase 2 — wishlists, shopping links (Amazon/Flipkart/Meesho/Myntra), gift progress dashboard
- [x] Phase 3 — group chat, anonymous Santa chat (both directions)
- [x] Phase 4 — sleigh flyovers, synthesised Jingle Bells music & chimes, installable PWA
- [ ] Phase 5 — deployment (Supabase + Vercel) and production verification
