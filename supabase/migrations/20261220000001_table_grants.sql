-- Explicit table privileges. Newer hosted Supabase projects no longer auto-grant public tables to
-- anon/authenticated, so without this the app (and Realtime, which checks SELECT) sees nothing.
-- Start from zero everywhere so local and hosted behave the same; RLS still decides which rows.

revoke all on public.rooms, public.participants, public.wishlist_items, public.messages, public.santa_messages
  from anon, authenticated;

-- Members read their room's data (RLS: private.is_member / private.in_thread).
grant select on public.rooms, public.participants, public.wishlist_items, public.messages, public.santa_messages
  to authenticated;

-- Wishlists are edited directly (RLS: only your own items). Everything else changes through RPCs.
grant insert, update, delete on public.wishlist_items to authenticated;
