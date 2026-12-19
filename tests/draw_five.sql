-- Fairness check for a 5-person room: 2,400 real draws through public.start_draw().
-- A single circle through 5 people can be arranged (5-1)! = 24 ways, so a fair draw hits each ~100 times,
-- and every person gives to each of the other 4 people ~25% of the time.
-- Run: docker exec -i supabase_db_santas-secret-circle psql -U postgres < tests/draw_five.sql
begin;
insert into auth.users (id, instance_id, aud, role)
values ('00000000-0000-0000-0000-0000000000bb', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000bb","role":"authenticated"}', true);
create temp table pairs (draw int, giver text, recipient text);

do $$
declare r uuid;
begin
  for k in 1..2400 loop
    insert into public.rooms (code, name, created_by) values ('F' || k, 'five test', '00000000-0000-0000-0000-0000000000bb') returning id into r;
    insert into public.participants (room_id, user_id, display_name, is_organizer) values
      (r, '00000000-0000-0000-0000-0000000000bb', 'Ganesh', true), (r, null, 'Aditya', false),
      (r, null, 'Vikram', false), (r, null, 'Rahul', false), (r, null, 'Kiran', false);
    perform public.start_draw(r); -- runs assert_valid_draw: no self, no reciprocal, one single circle
    insert into pairs
    select k, g.display_name, rc.display_name
    from private.assignments a
    join public.participants g on g.id = a.giver_id
    join public.participants rc on rc.id = a.recipient_id
    where a.room_id = r;
  end loop;
end $$;

\echo '── 1. Who gives to whom (% of 2,400 draws; fair = 25%, self = 0%) ──'
select giver as "giver ↓  recipient →",
  round(100.0 * count(*) filter (where recipient = 'Ganesh') / 2400, 1) as "Ganesh",
  round(100.0 * count(*) filter (where recipient = 'Aditya') / 2400, 1) as "Aditya",
  round(100.0 * count(*) filter (where recipient = 'Vikram') / 2400, 1) as "Vikram",
  round(100.0 * count(*) filter (where recipient = 'Rahul')  / 2400, 1) as "Rahul",
  round(100.0 * count(*) filter (where recipient = 'Kiran')  / 2400, 1) as "Kiran"
from pairs group by giver order by array_position(array['Ganesh','Aditya','Vikram','Rahul','Kiran'], giver);

-- Write each draw as its circle starting from Ganesh: Ganesh → x → y → z → w → Ganesh
create temp table circles as
with recursive walk(draw, person, path, steps) as (
  select draw, recipient, 'Ganesh → ' || recipient, 1 from pairs where giver = 'Ganesh'
  union all
  select w.draw, p.recipient, w.path || ' → ' || p.recipient, w.steps + 1
  from walk w join pairs p on p.draw = w.draw and p.giver = w.person
  where w.steps < 5
)
select draw, path as circle from walk where steps = 5;

\echo '── 2. How often each of the 24 possible circles came up (fair ≈ 100 each) ──'
select circle, count(*) as times from circles group by circle order by circle;

\echo '── 3. Verdict ──'
select count(*) as circles_seen,
       min(c) as least, max(c) as most,
       round(sum((c - 100.0) ^ 2 / 100.0), 1) as chi_square,
       case when count(*) = 24 and sum((c - 100.0) ^ 2 / 100.0) < 41.6 -- 99% critical value, 23 degrees of freedom
              and (select count(*) from pairs where giver = recipient) = 0
              and (select count(*) from pairs a join pairs b on a.draw = b.draw and a.giver = b.recipient and a.recipient = b.giver) = 0
            then 'PASS: all 24 circles, statistically uniform, no self-gifts, no swaps'
            else 'FAIL' end as result
from (select count(*) c from circles group by circle) t;
rollback;
