-- Phase 2: wishlists + gift progress. Phase 3: group chat + anonymous Santa chat.
-- Same rules as phase 1: reads through RLS, sensitive writes through SECURITY DEFINER functions.

-- ───────────────────────── Phase 2: progress ─────────────────────────
-- Progress is about the *giver* and reveals nothing about who they give to.
alter table public.participants
  add column revealed_at timestamptz,
  add column gift_status text not null default 'pending' check (gift_status in ('pending', 'bought', 'wrapped', 'given'));

create or replace function public.set_gift_status(p_room uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_user();
  if p_status not in ('pending', 'bought', 'wrapped', 'given') then raise exception 'Unknown gift status.'; end if;
  if (select status from public.rooms where id = p_room) is distinct from 'drawn' then
    raise exception 'Gift progress opens after the draw.';
  end if;
  update public.participants set gift_status = p_status where id = private.my_participant_id(p_room);
  if not found then raise exception 'You are not in this room.'; end if;
end $$;

-- Same as phase 1, plus: remembers that you opened your mission, and returns the thread where *you* are the recipient.
create or replace function public.get_my_assignment(p_room uuid) returns json
language plpgsql security definer set search_path = '' as $$
declare me uuid := private.my_participant_id(p_room); res json;
begin
  select json_build_object('id', p.id, 'display_name', p.display_name, 'nickname', p.nickname, 'intro', p.intro,
                           'thread_id', a.thread_id,
                           'santa_thread_id', (select s.thread_id from private.assignments s where s.recipient_id = me))
  into res
  from private.assignments a join public.participants p on p.id = a.recipient_id
  where a.giver_id = me;
  if res is not null then
    update public.participants set revealed_at = now() where id = me and revealed_at is null;
  end if;
  return res;
end $$;

-- ───────────────────────── Phase 2: wishlists ─────────────────────────
create table public.wishlist_items (
  id             uuid primary key default gen_random_uuid(),
  room_id        uuid not null references public.rooms(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  title          text not null check (char_length(btrim(title)) between 1 and 80),
  note           text check (char_length(note) <= 200),
  url            text check (char_length(url) <= 500 and url ~* '^https?://\S+$'), -- no javascript: links
  created_at     timestamptz not null default now()
);
create index wishlist_items_room on public.wishlist_items (room_id);

create or replace function private.wishlist_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.wishlist_items where participant_id = new.participant_id) >= 15 then
    raise exception 'Your wishlist is full (15 items max).';
  end if;
  return new;
end $$;
create trigger wishlist_limit before insert on public.wishlist_items
  for each row execute function private.wishlist_limit();

alter table public.wishlist_items enable row level security;
-- Everyone in the circle can read wishlists: that reveals nothing about who draws whom.
create policy "members read wishlists" on public.wishlist_items for select to authenticated
  using (private.is_member(room_id));
create policy "own wishlist insert" on public.wishlist_items for insert to authenticated
  with check (participant_id = private.my_participant_id(room_id));
create policy "own wishlist update" on public.wishlist_items for update to authenticated
  using (participant_id = private.my_participant_id(room_id))
  with check (participant_id = private.my_participant_id(room_id));
create policy "own wishlist delete" on public.wishlist_items for delete to authenticated
  using (participant_id = private.my_participant_id(room_id));

-- ───────────────────────── Phase 3: group chat ─────────────────────────
create table public.messages (
  id             bigint generated always as identity primary key,
  room_id        uuid not null references public.rooms(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  body           text not null check (char_length(btrim(body)) between 1 and 500),
  created_at     timestamptz not null default now()
);
create index messages_room on public.messages (room_id, id);
alter table public.messages enable row level security;
create policy "members read group chat" on public.messages for select to authenticated
  using (private.is_member(room_id));

create or replace function public.send_message(p_room uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid;
begin
  perform private.require_user();
  me := private.my_participant_id(p_room);
  if me is null then raise exception 'You are not in this room.'; end if;
  if (select count(*) from public.messages where participant_id = me and created_at > now() - interval '30 seconds') >= 10 then
    raise exception 'Whoa, slow down elf! Too many messages.';
  end if;
  insert into public.messages (room_id, participant_id, body) values (p_room, me, btrim(p_body));
end $$;

-- ───────────────────────── Phase 3: anonymous Santa chat ─────────────────────────
-- One thread per assignment. Rows carry no author id — only "from_santa" — so the recipient
-- can read and reply without ever learning who their Santa is.
create table public.santa_messages (
  id         bigint generated always as identity primary key,
  room_id    uuid not null references public.rooms(id) on delete cascade,
  thread_id  uuid not null references private.assignments(thread_id) on delete cascade,
  from_santa boolean not null,
  body       text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index santa_messages_thread on public.santa_messages (thread_id, id);

create or replace function private.in_thread(p_thread uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.assignments a
                 join public.participants p on p.id in (a.giver_id, a.recipient_id)
                 where a.thread_id = p_thread and p.user_id = auth.uid() and p.status = 'active')
$$;

alter table public.santa_messages enable row level security;
create policy "only the two ends read a santa thread" on public.santa_messages for select to authenticated
  using (private.in_thread(thread_id));

-- p_as_santa = true: write to your giftee. false: write to your own (unknown) Santa.
create or replace function public.send_santa_message(p_room uuid, p_as_santa boolean, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid; t uuid;
begin
  perform private.require_user();
  me := private.my_participant_id(p_room);
  if me is null then raise exception 'You are not in this room.'; end if;
  select thread_id into t from private.assignments
  where room_id = p_room and (case when p_as_santa then giver_id else recipient_id end) = me;
  if t is null then raise exception 'Santa chat opens after the draw.'; end if;
  if (select count(*) from public.santa_messages
      where thread_id = t and from_santa = p_as_santa and created_at > now() - interval '30 seconds') >= 10 then
    raise exception 'Whoa, slow down elf! Too many messages.';
  end if;
  insert into public.santa_messages (room_id, thread_id, from_santa, body) values (p_room, t, p_as_santa, btrim(p_body));
end $$;

-- ───────────────────────── privileges & realtime ─────────────────────────
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_member(uuid), private.is_organizer(uuid), private.my_participant_id(uuid),
  private.in_thread(uuid) to authenticated;

alter publication supabase_realtime add table public.wishlist_items, public.messages, public.santa_messages;
