-- Santa's Secret Circle — Phase 1: rooms, participants, secure tokens, draw, private reveal.
-- Every sensitive operation is a SECURITY DEFINER function; tables are read through RLS only.
-- Sensitive tables (token hashes, assignments) live in the `private` schema, which the API never exposes.

create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
grant usage on schema private to authenticated; -- so RLS policies can call the helpers below

-- ───────────────────────── helpers ─────────────────────────

-- Uniform CSPRNG integer in [0, max_exclusive) — rejection sampling, no modulo bias.
create or replace function private.secure_random_int(max_exclusive int) returns int
language plpgsql volatile set search_path = '' as $$
declare v bigint; lim bigint;
begin
  if max_exclusive < 1 then raise exception 'secure_random_int: bad range'; end if;
  lim := 4294967296 - (4294967296 % max_exclusive);
  loop
    v := ('x' || lpad(encode(extensions.gen_random_bytes(4), 'hex'), 16, '0'))::bit(64)::bigint;
    if v < lim then return (v % max_exclusive)::int; end if;
  end loop;
end $$;

create or replace function private.random_code(len int default 6) returns text
language plpgsql volatile set search_path = '' as $$
declare alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; s text := '';
begin
  for i in 1..len loop
    s := s || substr(alphabet, private.secure_random_int(length(alphabet)) + 1, 1);
  end loop;
  return s;
end $$;

create or replace function private.name_key(t text) returns text
language sql immutable set search_path = '' as $$ select lower(regexp_replace(btrim(t), '\s+', ' ', 'g')) $$;

create or replace function private.hash_token(t text) returns text
language sql immutable set search_path = '' as $$ select encode(extensions.digest(t, 'sha256'), 'hex') $$;

create or replace function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if u is null then raise exception 'Your session expired — please refresh the page.' using errcode = '28000'; end if;
  return u;
end $$;

-- ───────────────────────── tables ─────────────────────────

create table public.rooms (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique,
  name             text not null check (char_length(name) between 2 and 60),
  description      text check (char_length(description) <= 500),
  instructions     text check (char_length(instructions) <= 1000),
  budget           int  not null default 500 check (budget between 0 and 1000000),
  budget_min       int  check (budget_min >= 0),
  budget_max       int  check (budget_max <= 1000000),
  exchange_date    date not null default '2026-12-25',
  join_deadline    timestamptz,
  max_participants int  not null default 30 check (max_participants between 3 and 100),
  status           text not null default 'open' check (status in ('open', 'closed', 'drawn')),
  created_by       uuid not null,
  drawn_at         timestamptz,
  created_at       timestamptz not null default now(),
  check (budget_min is null or budget_min <= budget),
  check (budget_max is null or budget_max >= budget)
);

create table public.participants (
  id           uuid primary key default gen_random_uuid(),
  room_id      uuid not null references public.rooms(id) on delete cascade,
  user_id      uuid references auth.users(id) on delete set null,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  name_key     text generated always as (private.name_key(display_name)) stored,
  nickname     text check (char_length(nickname) <= 40),
  intro        text check (char_length(intro) <= 200),
  is_organizer boolean not null default false,
  status       text not null default 'active' check (status in ('active', 'removed', 'left')),
  joined_at    timestamptz not null default now()
);
-- Case/space-insensitive unique names, and one seat per device session, among active members.
create unique index participants_unique_name on public.participants (room_id, name_key) where status = 'active';
create unique index participants_unique_user on public.participants (room_id, user_id) where status = 'active';
create index participants_user on public.participants (user_id);

-- Raw tokens are never stored; only SHA-256 hashes. Not reachable through the API.
create table private.participant_secrets (
  participant_id uuid primary key references public.participants(id) on delete cascade,
  token_hash     text not null unique
);

-- The draw. Not reachable through the API — only via get_my_assignment().
create table private.assignments (
  room_id      uuid not null references public.rooms(id) on delete cascade,
  giver_id     uuid not null unique references public.participants(id) on delete cascade,
  recipient_id uuid not null unique references public.participants(id) on delete cascade,
  thread_id    uuid not null unique default gen_random_uuid(), -- anonymous Santa chat channel (phase 3)
  created_at   timestamptz not null default now(),
  check (giver_id <> recipient_id)
);
create index assignments_room on private.assignments (room_id);

create or replace function private.assignments_immutable() returns trigger
language plpgsql as $$ begin raise exception 'Assignments are locked after the draw.'; end $$;
create trigger assignments_no_update before update on private.assignments
  for each row execute function private.assignments_immutable();

-- ───────────────────────── membership helpers (used by RLS) ─────────────────────────

create or replace function private.my_participant_id(p_room uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.participants where room_id = p_room and user_id = auth.uid() and status = 'active'
$$;

create or replace function private.is_member(p_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.my_participant_id(p_room) is not null
$$;

create or replace function private.is_organizer(p_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.participants
                 where room_id = p_room and user_id = auth.uid() and status = 'active' and is_organizer)
$$;

create or replace function private.issue_token(p_participant uuid) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare t text := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');
begin
  insert into private.participant_secrets (participant_id, token_hash) values (p_participant, private.hash_token(t))
  on conflict (participant_id) do update set token_hash = excluded.token_hash;
  return t;
end $$;

-- ───────────────────────── RLS ─────────────────────────

alter table public.rooms enable row level security;
alter table public.participants enable row level security;
alter table private.participant_secrets enable row level security;
alter table private.assignments enable row level security;

create policy "members read their room" on public.rooms for select to authenticated
  using (private.is_member(id));
create policy "members read their circle" on public.participants for select to authenticated
  using (private.is_member(room_id));
-- No insert/update/delete policies: all writes go through the functions below.
-- private.* tables have RLS on and no policies at all.

-- ───────────────────────── API functions ─────────────────────────

create or replace function public.create_room(
  p_name text, p_organizer_name text,
  p_exchange_date date default '2026-12-25', p_budget int default 500,
  p_budget_min int default null, p_budget_max int default null,
  p_max_participants int default 30, p_description text default null,
  p_instructions text default null, p_join_deadline timestamptz default null,
  p_nickname text default null
) returns json language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); r public.rooms; pid uuid; c text;
begin
  if (select count(*) from public.rooms where created_by = u and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Slow down, elf! You can create up to 5 rooms per hour.';
  end if;
  if char_length(btrim(coalesce(p_organizer_name, ''))) < 1 then raise exception 'Please enter your name.'; end if;
  loop
    c := private.random_code(6);
    exit when not exists (select 1 from public.rooms where code = c);
  end loop;
  insert into public.rooms (code, name, description, instructions, budget, budget_min, budget_max,
                            exchange_date, join_deadline, max_participants, created_by)
  values (c, btrim(p_name), nullif(btrim(p_description), ''), nullif(btrim(p_instructions), ''),
          coalesce(p_budget, 500), p_budget_min, p_budget_max, coalesce(p_exchange_date, date '2026-12-25'),
          p_join_deadline, coalesce(p_max_participants, 30), u)
  returning * into r;
  insert into public.participants (room_id, user_id, display_name, nickname, is_organizer)
  values (r.id, u, btrim(p_organizer_name), nullif(btrim(p_nickname), ''), true)
  returning id into pid;
  return json_build_object('room_id', r.id, 'code', r.code, 'participant_id', pid, 'token', private.issue_token(pid));
end $$;

-- What an invitee may see before joining (the code itself is the invitation secret).
create or replace function public.get_room_preview(p_code text) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'id', r.id, 'code', r.code, 'name', r.name, 'description', r.description,
    'budget', r.budget, 'budget_min', r.budget_min, 'budget_max', r.budget_max,
    'exchange_date', r.exchange_date, 'join_deadline', r.join_deadline, 'status', r.status,
    'max_participants', r.max_participants,
    'participant_count', (select count(*) from public.participants p where p.room_id = r.id and p.status = 'active'),
    'organizer_name', (select p.display_name from public.participants p where p.room_id = r.id and p.is_organizer and p.status = 'active'),
    'is_member', private.is_member(r.id))
  from public.rooms r where r.code = upper(btrim(p_code))
$$;

create or replace function public.join_room(p_code text, p_name text, p_nickname text default null, p_intro text default null)
returns json language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); r public.rooms; pid uuid; n int;
begin
  -- Row lock serialises concurrent joins, so capacity and name checks are race-free.
  select * into r from public.rooms where code = upper(btrim(p_code)) for update;
  if not found then raise exception 'Room not found — check your invitation link.'; end if;
  if exists (select 1 from public.participants where room_id = r.id and user_id = u and status = 'active') then
    raise exception 'You have already joined this room on this device.';
  end if;
  if r.status <> 'open' then raise exception 'Registration for this room is closed.'; end if;
  if r.join_deadline is not null and now() > r.join_deadline then raise exception 'The joining deadline has passed.'; end if;
  if char_length(btrim(coalesce(p_name, ''))) < 1 then raise exception 'Please enter your name.'; end if;
  select count(*) into n from public.participants where room_id = r.id and status = 'active';
  if n >= r.max_participants then raise exception 'This room is full (% people).', r.max_participants; end if;
  if exists (select 1 from public.participants
             where room_id = r.id and status = 'active' and name_key = private.name_key(p_name)) then
    raise exception 'Someone named "%" has already joined. Add an initial to stand out!', btrim(p_name);
  end if;
  insert into public.participants (room_id, user_id, display_name, nickname, intro)
  values (r.id, u, btrim(p_name), nullif(btrim(p_nickname), ''), nullif(btrim(p_intro), ''))
  returning id into pid;
  return json_build_object('room_id', r.id, 'code', r.code, 'participant_id', pid, 'token', private.issue_token(pid));
end $$;

-- Re-open your seat on any device with your private link. The token holder IS the participant.
create or replace function public.claim_access(p_code text, p_token text) returns json
language plpgsql security definer set search_path = '' as $$
declare u uuid := private.require_user(); p public.participants;
begin
  select pa.* into p
  from public.participants pa
  join public.rooms r on r.id = pa.room_id
  join private.participant_secrets s on s.participant_id = pa.id
  where r.code = upper(btrim(p_code)) and s.token_hash = private.hash_token(p_token) and pa.status = 'active'
  for update of pa;
  if not found then raise exception 'This private link is not valid (or you are no longer in this room).'; end if;
  if p.user_id is distinct from u then
    if exists (select 1 from public.participants where room_id = p.room_id and user_id = u and status = 'active') then
      raise exception 'This browser is already in this room as someone else.';
    end if;
    update public.participants set user_id = u where id = p.id;
  end if;
  return json_build_object('room_id', p.room_id, 'participant_id', p.id);
end $$;

create or replace function public.leave_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pid uuid; r public.rooms;
begin
  perform private.require_user();
  select * into r from public.rooms where id = p_room for update;
  pid := private.my_participant_id(p_room);
  if pid is null then raise exception 'You are not in this room.'; end if;
  if r.status = 'drawn' then raise exception 'The draw has happened — you cannot leave now.'; end if;
  if private.is_organizer(p_room) then raise exception 'The organizer cannot leave their own room.'; end if;
  update public.participants set status = 'left' where id = pid;
end $$;

create or replace function public.remove_participant(p_room uuid, p_participant uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  perform private.require_user();
  select * into r from public.rooms where id = p_room for update;
  if not private.is_organizer(p_room) then raise exception 'Only the organizer can remove people.'; end if;
  if r.status = 'drawn' then raise exception 'The draw has happened — the circle is locked.'; end if;
  update public.participants set status = 'removed'
  where id = p_participant and room_id = p_room and status = 'active' and not is_organizer;
  if not found then raise exception 'That participant cannot be removed.'; end if;
end $$;

create or replace function public.set_registration(p_room uuid, p_open boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  if not private.is_organizer(p_room) then raise exception 'Only the organizer can do that.'; end if;
  update public.rooms set status = case when p_open then 'open' else 'closed' end
  where id = p_room and status <> 'drawn';
  if not found then raise exception 'The draw has happened — registration is final.'; end if;
end $$;

create or replace function public.update_room(
  p_room uuid, p_name text, p_exchange_date date, p_budget int, p_budget_min int, p_budget_max int,
  p_max_participants int, p_description text, p_instructions text, p_join_deadline timestamptz
) returns void language plpgsql security definer set search_path = '' as $$
declare r public.rooms;
begin
  perform private.require_user();
  select * into r from public.rooms where id = p_room for update;
  if not private.is_organizer(p_room) then raise exception 'Only the organizer can change settings.'; end if;
  if r.status = 'drawn' then raise exception 'Settings are locked after the draw.'; end if;
  if p_max_participants < (select count(*) from public.participants where room_id = p_room and status = 'active') then
    raise exception 'Max participants cannot be lower than the number already joined.';
  end if;
  update public.rooms set
    name = btrim(p_name), exchange_date = p_exchange_date, budget = p_budget,
    budget_min = p_budget_min, budget_max = p_budget_max, max_participants = p_max_participants,
    description = nullif(btrim(p_description), ''), instructions = nullif(btrim(p_instructions), ''),
    join_deadline = p_join_deadline
  where id = p_room;
end $$;

-- ───────────────────────── the draw ─────────────────────────

-- Proves the stored draw is one cycle through every active participant (n >= 3 ⇒ no self, no reciprocal pairs).
create or replace function private.assert_valid_draw(p_room uuid) returns void
language plpgsql set search_path = '' as $$
declare n int; start uuid; cur uuid; steps int := 0;
begin
  select count(*) into n from public.participants where room_id = p_room and status = 'active';
  if n < 3
     or (select count(*) from private.assignments where room_id = p_room) <> n
     or exists (select 1 from private.assignments a
                left join public.participants g on g.id = a.giver_id and g.room_id = p_room and g.status = 'active'
                left join public.participants r on r.id = a.recipient_id and r.room_id = p_room and r.status = 'active'
                where a.room_id = p_room and (g.id is null or r.id is null or a.giver_id = a.recipient_id))
     or exists (select 1 from private.assignments a join private.assignments b
                on a.giver_id = b.recipient_id and a.recipient_id = b.giver_id where a.room_id = p_room)
  then raise exception 'Draw validation failed.'; end if;
  select giver_id into start from private.assignments where room_id = p_room limit 1;
  cur := start;
  loop
    select recipient_id into cur from private.assignments where giver_id = cur;
    steps := steps + 1;
    exit when cur = start or steps > n;
  end loop;
  if steps <> n then raise exception 'Draw validation failed: not a single cycle.'; end if;
end $$;

create or replace function public.start_draw(p_room uuid) returns json
language plpgsql security definer set search_path = '' as $$
declare r public.rooms; ids uuid[]; n int; j int; tmp uuid;
begin
  perform private.require_user();
  -- The row lock makes a second simultaneous request wait, then see status = 'drawn' and stop.
  select * into r from public.rooms where id = p_room for update;
  if not found or not private.is_organizer(p_room) then raise exception 'Only the organizer can start the draw.'; end if;
  if r.status = 'drawn' then raise exception 'The draw has already happened — it is locked.'; end if;

  select array_agg(id) into ids from public.participants where room_id = p_room and status = 'active';
  n := coalesce(array_length(ids, 1), 0);
  if n < 3 then raise exception 'You need at least 3 people for the draw (currently %).', n; end if;

  -- Fisher–Yates shuffle driven by pgcrypto's CSPRNG.
  for i in reverse n..2 loop
    j := private.secure_random_int(i) + 1;
    tmp := ids[i]; ids[i] := ids[j]; ids[j] := tmp;
  end loop;

  -- One cycle: everyone gives to the next person in the shuffled ring.
  insert into private.assignments (room_id, giver_id, recipient_id)
  select p_room, ids[i], ids[i % n + 1] from generate_series(1, n) as i;

  perform private.assert_valid_draw(p_room); -- raises ⇒ whole transaction rolls back
  update public.rooms set status = 'drawn', drawn_at = now() where id = p_room;
  return json_build_object('participants', n);
end $$;

-- Your recipient, and only yours. Identity comes from the session, never from a client-supplied id.
create or replace function public.get_my_assignment(p_room uuid) returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('id', p.id, 'display_name', p.display_name, 'nickname', p.nickname,
                           'intro', p.intro, 'thread_id', a.thread_id)
  from private.assignments a join public.participants p on p.id = a.recipient_id
  where a.giver_id = private.my_participant_id(p_room)
$$;

-- ───────────────────────── privileges & realtime ─────────────────────────

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_member(uuid), private.is_organizer(uuid), private.my_participant_id(uuid)
  to authenticated;

alter publication supabase_realtime add table public.rooms, public.participants;
