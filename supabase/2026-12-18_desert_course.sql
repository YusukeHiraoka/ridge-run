-- コース3「夕陽の砂丘ラリー」（2026-12-18）
-- Supabase の SQL Editor で、このファイルを丸ごと1回実行する（何度実行しても同じ結果になる）
-- 下限タイム 35秒。まだ人の記録がないので、速さを上げた自動運転（55.2秒）と、尾根・森での「人の最速 ÷ 同じ自動運転」（0.86〜0.91）から
-- 人の最速を約48秒と見積もり、その約7割にした（ゆるめ）。実際の記録が出たら見直す。これより速いタイムは受け付けない

insert into public.course_limits (course_id, min_ms, active) values ('desert-rally-v1', 35000, true)
on conflict (course_id) do update set min_ms = excluded.min_ms, active = true;
