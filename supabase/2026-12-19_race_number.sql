-- ゼッケン番号をプレイヤーに持たせる（2026-12-19）
-- Supabase の SQL Editor で、このファイルを丸ごと1回実行する（何度実行しても同じ結果になる）
--
-- ・番号は 0〜999 の数字を文字で持つ（「07」のような先頭の0もそのまま）。ほかの人と同じ番号でもよい
-- ・登録（register_player）と名前・色の変更（update_player）で番号も送れるようにする
-- ・ランキングのビューと引き継ぎの確認（check_player）で番号を返す
-- ・実行する前のゲームでも、実行したあとの古いゲームでも、そのまま動く（番号を送らない呼び方も受け付ける）

-- 1. 番号の列（なし＝まだ送っていない）
alter table public.players add column if not exists num text check (num is null or num ~ '^[0-9]{1,3}$');
grant select (id, name, color, num, created_at) on public.players to anon, authenticated;

-- 2. コース別ランキング：最後に num を足す（列の追加だけなので作り直さずに置き換えられる）
create or replace view public.course_ranking with (security_invoker = true) as
select
  rank() over (partition by t.course_id order by t.time_ms, t.created_at) as rank,
  t.course_id, t.player_id, p.name, p.color, t.time_ms, t.score, t.bike_id, t.created_at, p.num
from public.times t
join public.players p on p.id = t.player_id;

-- 3. 総合ランキング：num を足す（中身は 2026-12-18_overall_by_course.sql と同じ）
drop view if exists public.overall_ranking;
create view public.overall_ranking with (security_invoker = true) as
select
  rank() over (order by count(*) desc, sum(t.time_ms)) as rank,
  p.id as player_id, p.name, p.color,
  count(*)::int as courses,
  sum(t.time_ms)::bigint as total_ms,
  sum(t.score)::bigint as score,
  (array_agg(t.bike_id order by t.created_at desc))[1] as bike_id,
  max(t.created_at) as created_at,
  jsonb_object_agg(t.course_id, jsonb_build_object('ms', t.time_ms, 'bike', t.bike_id)) as by_course,
  p.num
from public.times t
join public.players p on p.id = t.player_id
join public.course_limits l on l.course_id = t.course_id and l.active
group by p.id, p.name, p.color, p.num;
grant select on public.course_ranking, public.overall_ranking to anon, authenticated;

-- 4. 登録：番号も受け取る（送られなければ null。形がおかしい番号は入れない）
drop function if exists public.register_player(uuid, text, text, int);
create or replace function public.register_player(p_id uuid, p_secret text, p_name text, p_color int, p_num text default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare err text := public.rr_name_error(p_name);
begin
  if err is not null then return json_build_object('ok', false, 'error', err); end if;
  if char_length(coalesce(p_secret, '')) < 16 then return json_build_object('ok', false, 'error', 'bad_secret'); end if;
  if exists (select 1 from public.players where id = p_id) then return json_build_object('ok', false, 'error', 'exists'); end if;
  insert into public.players (id, name, color, secret_hash, num)
  values (p_id, btrim(p_name), greatest(0, least(7, p_color)), crypt(p_secret, gen_salt('bf')),
          case when p_num ~ '^[0-9]{1,3}$' then p_num end);
  return json_build_object('ok', true);
exception when unique_violation then
  return json_build_object('ok', false, 'error', 'name_taken');
end $$;

-- 5. 名前・色・番号の変更（番号が送られなければ今の番号のまま）
drop function if exists public.update_player(uuid, text, text, int);
create or replace function public.update_player(p_id uuid, p_secret text, p_name text, p_color int, p_num text default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare err text := public.rr_name_error(p_name);
begin
  if not public.rr_check(p_id, p_secret) then return json_build_object('ok', false, 'error', 'auth'); end if;
  if err is not null then return json_build_object('ok', false, 'error', err); end if;
  update public.players
     set name = btrim(p_name), color = greatest(0, least(7, p_color)),
         num = coalesce(case when p_num ~ '^[0-9]{1,3}$' then p_num end, num)
   where id = p_id;
  return json_build_object('ok', true);
exception when unique_violation then
  return json_build_object('ok', false, 'error', 'name_taken');
end $$;

-- 6. 引き継ぎコードの確認：番号も返す
create or replace function public.check_player(p_id uuid, p_secret text)
returns json language plpgsql stable security definer set search_path = public, extensions as $$
declare r record;
begin
  if not public.rr_check(p_id, p_secret) then return json_build_object('ok', false, 'error', 'auth'); end if;
  select name, color, num into r from public.players where id = p_id;
  return json_build_object('ok', true, 'name', r.name, 'color', r.color, 'num', r.num);
end $$;

grant execute on function public.register_player(uuid, text, text, int, text) to anon, authenticated;
grant execute on function public.update_player(uuid, text, text, int, text) to anon, authenticated;
grant execute on function public.check_player(uuid, text) to anon, authenticated;

-- 7. 確かめる：num の列が出ればよい（まだ誰も送っていなければ空）
select id, name, color, num from public.players order by created_at desc limit 5;
