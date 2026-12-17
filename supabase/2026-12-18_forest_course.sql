-- コース2「けものみちの森」（2026-12-18）
-- Supabase の SQL Editor で、このファイルを丸ごと1回実行する（何度実行しても同じ結果になる）
-- 下限タイム 95秒：自動テストの上手な走り（約136秒）の7割。これより速いタイムは受け付けない

insert into public.course_limits (course_id, min_ms, active) values ('forest-trail-v1', 95000, true)
on conflict (course_id) do update set min_ms = excluded.min_ms, active = true;
