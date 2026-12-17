-- コース2「けものみちの森」（2026-12-18）
-- Supabase の SQL Editor で、このファイルを丸ごと1回実行する（何度実行しても同じ結果になる）
-- 下限タイム 55秒（実際の最速 1:16.58 の約7割。決め方は docs/GAME_DESIGN.md）。これより速いタイムは受け付けない

insert into public.course_limits (course_id, min_ms, active) values ('forest-trail-v1', 55000, true)
on conflict (course_id) do update set min_ms = excluded.min_ms, active = true;
