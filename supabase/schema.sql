-- RIDGE RUN のオンラインランキング（Supabase の SQL Editor で、この内容をまるごと1回実行する）
-- 何度実行しても同じ状態になるように書いてある（作り直しても既存のデータは消えない）
--
-- しくみ
--   ・ログインはなし。端末ごとにプレイヤーID（UUID）と「合言葉」（ランダムな秘密の文字列）を作って保存する
--   ・読むのは誰でもOK。書き込みは下の関数だけが行い、関数の中で合言葉を確かめる
--     （テーブルへの直接の insert / update / delete は誰にも許可しない＝自分の行しか変えられない）
--   ・引き継ぎコード＝プレイヤーID＋合言葉。別の端末で入力すると同じプレイヤーとして続けられる

create extension if not exists pgcrypto with schema extensions;

-- ───────── テーブル ─────────

-- プレイヤー：名前は1〜12文字で重複不可（大文字小文字・前後の空白は区別しない）、色は8色から
create table if not exists public.players (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 12 and name = btrim(name)),
  color smallint not null default 0 check (color between 0 and 7),
  secret_hash text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists players_name_unique on public.players (lower(name));

-- タイム：1人1コース1行（ベストだけ残す）
create table if not exists public.times (
  player_id uuid not null references public.players (id) on delete cascade,
  course_id text not null check (char_length(course_id) between 1 and 40),
  time_ms integer not null check (time_ms > 0),
  score integer not null default 0 check (score >= 0),
  bike_id text not null default 'trail' check (char_length(bike_id) <= 20),
  ghost text check (ghost is null or char_length(ghost) <= 700000),
  created_at timestamptz not null default now(),
  primary key (player_id, course_id)
);
create index if not exists times_course_time on public.times (course_id, time_ms);

-- コースごとの「ありえないタイム」の下限（これより速いタイムは受け付けない）。行がないコースは30秒
-- コースID にはバージョンが入る（ridge-trial-v2）。地形を変えたら新しいIDの行を足し、古いIDは active = false にする
create table if not exists public.course_limits (
  course_id text primary key,
  min_ms integer not null,
  active boolean not null default true -- false：古いバージョン（送信を断り、総合ランキングに数えない）
);
alter table public.course_limits add column if not exists active boolean not null default true;
insert into public.course_limits (course_id, min_ms, active) values
  ('ridge-trial', 50000, false),
  ('ridge-trial-2', 80000, false),
  ('ridge-trial-v2', 80000, true),
  ('forest-trail-v1', 95000, true)
on conflict (course_id) do update set min_ms = excluded.min_ms, active = excluded.active;

-- ───────── 読み取りの権限（RLS） ─────────

alter table public.players enable row level security;
alter table public.times enable row level security;
alter table public.course_limits enable row level security;

revoke all on public.players, public.times, public.course_limits from anon, authenticated;
-- 合言葉（secret_hash）の列は誰にも見せない
grant select (id, name, color, created_at) on public.players to anon, authenticated;
grant select on public.times to anon, authenticated;
grant select on public.course_limits to anon, authenticated;

drop policy if exists players_read on public.players;
create policy players_read on public.players for select using (true);
drop policy if exists times_read on public.times;
create policy times_read on public.times for select using (true);
drop policy if exists limits_read on public.course_limits;
create policy limits_read on public.course_limits for select using (true);

-- ───────── ランキングのビュー（読む人の権限で動く） ─────────

-- コース別：そのコースのベストタイム順（同タイムは先に出した人が上）
create or replace view public.course_ranking with (security_invoker = true) as
select
  rank() over (partition by t.course_id order by t.time_ms, t.created_at) as rank,
  t.course_id, t.player_id, p.name, p.color, t.time_ms, t.score, t.bike_id, t.created_at
from public.times t
join public.players p on p.id = t.player_id;

-- 総合：走ったコース数が多い順 → 今のバージョンの全コースのベストの合計が短い順。by_course はコースごとのタイムとバイク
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
  jsonb_object_agg(t.course_id, jsonb_build_object('ms', t.time_ms, 'bike', t.bike_id)) as by_course
from public.times t
join public.players p on p.id = t.player_id
join public.course_limits l on l.course_id = t.course_id and l.active
group by p.id, p.name, p.color;

grant select on public.course_ranking, public.overall_ranking to anon, authenticated;

-- ───────── 書き込みの関数（合言葉を確かめてから書く） ─────────

-- 名前のチェック：1〜12文字・簡単なNGワード
create or replace function public.rr_name_error(p_name text) returns text
language plpgsql immutable set search_path = public as $$
declare
  n text := lower(coalesce(btrim(p_name), ''));
  w text;
begin
  if char_length(n) < 1 or char_length(n) > 12 then return 'name_length'; end if;
  foreach w in array array['fuck', 'shit', 'sex', 'nigger', 'admin', 'うんこ', 'ちんこ', 'まんこ', 'しね', '死ね', 'ころす', '殺す'] loop
    if position(w in n) > 0 then return 'name_ng'; end if;
  end loop;
  return null;
end $$;

-- 合言葉が正しいか
create or replace function public.rr_check(p_id uuid, p_secret text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from public.players where id = p_id and secret_hash = crypt(p_secret, secret_hash));
$$;

-- プレイヤー登録（初めてランキングに送るとき）
create or replace function public.register_player(p_id uuid, p_secret text, p_name text, p_color int)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare err text := public.rr_name_error(p_name);
begin
  if err is not null then return json_build_object('ok', false, 'error', err); end if;
  if char_length(coalesce(p_secret, '')) < 16 then return json_build_object('ok', false, 'error', 'bad_secret'); end if;
  if exists (select 1 from public.players where id = p_id) then return json_build_object('ok', false, 'error', 'exists'); end if;
  insert into public.players (id, name, color, secret_hash)
  values (p_id, btrim(p_name), greatest(0, least(7, p_color)), crypt(p_secret, gen_salt('bf')));
  return json_build_object('ok', true);
exception when unique_violation then
  return json_build_object('ok', false, 'error', 'name_taken');
end $$;

-- 名前・色の変更（過去のタイムの表示名もIDで結びついているので全部変わる）
create or replace function public.update_player(p_id uuid, p_secret text, p_name text, p_color int)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare err text := public.rr_name_error(p_name);
begin
  if not public.rr_check(p_id, p_secret) then return json_build_object('ok', false, 'error', 'auth'); end if;
  if err is not null then return json_build_object('ok', false, 'error', err); end if;
  update public.players set name = btrim(p_name), color = greatest(0, least(7, p_color)) where id = p_id;
  return json_build_object('ok', true);
exception when unique_violation then
  return json_build_object('ok', false, 'error', 'name_taken');
end $$;

-- 引き継ぎコードの確認：正しければ名前と色を返す
create or replace function public.check_player(p_id uuid, p_secret text)
returns json language plpgsql stable security definer set search_path = public, extensions as $$
declare r record;
begin
  if not public.rr_check(p_id, p_secret) then return json_build_object('ok', false, 'error', 'auth'); end if;
  select name, color into r from public.players where id = p_id;
  return json_build_object('ok', true, 'name', r.name, 'color', r.color);
end $$;

-- タイムの送信：ベストより速いときだけ書き換える。ありえないタイムは受け付けない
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

revoke all on function public.rr_check(uuid, text) from public, anon, authenticated;
grant execute on function public.register_player(uuid, text, text, int) to anon, authenticated;
grant execute on function public.update_player(uuid, text, text, int) to anon, authenticated;
grant execute on function public.check_player(uuid, text) to anon, authenticated;
grant execute on function public.submit_time(uuid, text, text, int, int, text, text) to anon, authenticated;
