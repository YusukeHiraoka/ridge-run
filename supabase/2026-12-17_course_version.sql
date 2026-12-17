-- コースのバージョン対応（2026-12-17）
-- コースID にバージョンを入れる（ridge-trial-v2）。地形を変えたら新しいIDの行を足し、古いIDは active = false にする。
-- Supabase の SQL Editor で、このファイルを丸ごと1回実行する（何度実行しても同じ結果になる）

-- 1. 今のコースかどうかの印
alter table public.course_limits add column if not exists active boolean not null default true;

-- 2. 新しいコースID の下限タイム（60秒より速いタイムは受け付けない）
insert into public.course_limits (course_id, min_ms, active) values ('ridge-trial-v2', 60000, true)
on conflict (course_id) do update set min_ms = excluded.min_ms, active = true;

-- 3. 古いコースID は「古いバージョン」にする（新しいタイムを受け付けない・総合ランキングに数えない）
insert into public.course_limits (course_id, min_ms, active) values ('ridge-trial', 50000, false), ('ridge-trial-2', 80000, false)
on conflict (course_id) do update set active = false;

-- 4. 総合ランキングは今のコースだけで数える
create or replace view public.overall_ranking with (security_invoker = true) as
select
  rank() over (order by count(*) desc, sum(t.time_ms)) as rank,
  p.id as player_id, p.name, p.color,
  count(*)::int as courses,
  sum(t.time_ms)::bigint as total_ms,
  sum(t.score)::bigint as score,
  (array_agg(t.bike_id order by t.created_at desc))[1] as bike_id,
  max(t.created_at) as created_at
from public.times t
join public.players p on p.id = t.player_id
join public.course_limits l on l.course_id = t.course_id and l.active
group by p.id, p.name, p.color;

-- 5. 古いバージョンのコースへの送信は断る（古い画面のまま遊んでいる端末から届いても混ざらない）
create or replace function public.submit_time(
  p_id uuid, p_secret text, p_course text, p_time_ms int, p_score int, p_bike text, p_ghost text
) returns json language plpgsql security definer set search_path = public, extensions as $$
declare
  lim int;
  act boolean;
  best int;
begin
  if not public.rr_check(p_id, p_secret) then return json_build_object('ok', false, 'error', 'auth'); end if;
  select min_ms, active into lim, act from public.course_limits where course_id = p_course;
  if act = false then return json_build_object('ok', false, 'error', 'old_course'); end if;
  if p_time_ms is null or p_time_ms < coalesce(lim, 30000) or p_time_ms > 3600000 then
    return json_build_object('ok', false, 'error', 'bad_time');
  end if;
  insert into public.times as t (player_id, course_id, time_ms, score, bike_id, ghost, created_at)
  values (p_id, p_course, p_time_ms, greatest(0, coalesce(p_score, 0)), coalesce(p_bike, 'trail'), p_ghost, now())
  on conflict (player_id, course_id) do update
    set time_ms = excluded.time_ms, score = excluded.score, bike_id = excluded.bike_id, ghost = excluded.ghost, created_at = now()
    where excluded.time_ms < t.time_ms;
  select time_ms into best from public.times where player_id = p_id and course_id = p_course;
  return json_build_object('ok', true, 'best_ms', best, 'improved', best = p_time_ms);
end $$;

grant select on public.overall_ranking to anon, authenticated;
grant execute on function public.submit_time(uuid, text, text, int, int, text, text) to anon, authenticated;
