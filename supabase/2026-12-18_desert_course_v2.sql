-- コース3「夕陽の砂丘ラリー」v2：流砂ゾーンを追加（2026-12-18）
-- Supabase の SQL Editor で、このファイルを丸ごと1回実行する（何度実行しても同じ結果になる）
-- 流砂ゾーンのぶんコースが約5秒長くなったので、下限タイムも 35秒 → 38秒 にする（ゆるめの値。実際の記録が出たら見直す）
-- 古い v1 は地形が違うので、新しい記録を受け付けない（v1 の記録は消さずに残る）

insert into public.course_limits (course_id, min_ms, active) values ('desert-rally-v2', 38000, true)
on conflict (course_id) do update set min_ms = excluded.min_ms, active = true;

update public.course_limits set active = false where course_id = 'desert-rally-v1';
