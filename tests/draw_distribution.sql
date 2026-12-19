-- Randomness check for the draw engine: 600 draws of a 4-person room.
-- There are exactly (4-1)! = 6 possible single cycles; a fair draw hits each ~100 times.
-- Run: docker exec -i supabase_db_santas-secret-circle psql -U postgres < tests/draw_distribution.sql
begin;
insert into auth.users (id, instance_id, aud, role)
values ('00000000-0000-0000-0000-0000000000aa', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000aa","role":"authenticated"}', true);
create temp table sigs (sig text);

do $$
declare r uuid;
begin
  for k in 1..600 loop
    insert into public.rooms (code, name, created_by) values ('T' || k, 'dist test', '00000000-0000-0000-0000-0000000000aa') returning id into r;
    insert into public.participants (room_id, user_id, display_name, is_organizer) values
      (r, '00000000-0000-0000-0000-0000000000aa', 'A', true), (r, null, 'B', false), (r, null, 'C', false), (r, null, 'D', false);
    perform public.start_draw(r); -- also runs assert_valid_draw
    insert into sigs
    select string_agg(g.display_name || '>' || rc.display_name, ' ' order by g.display_name)
    from private.assignments a
    join public.participants g on g.id = a.giver_id
    join public.participants rc on rc.id = a.recipient_id
    where a.room_id = r;
  end loop;
end $$;

select sig as cycle, count(*) as times from sigs group by sig order by sig;
select case when count(*) = 6 and min(c) > 60 and max(c) < 140 then 'PASS: all 6 cycles, roughly uniform'
            else 'FAIL: distribution looks off' end as result
from (select count(*) c from sigs group by sig) t;
rollback;
