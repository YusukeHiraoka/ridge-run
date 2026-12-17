-- 名前の登録まわりの確認で作ったテスト用のプレイヤーを消す（名前が「テスト」で始まるもの）
-- 先に下の select で消える対象を確かめてから、delete を実行する

select id, name, created_at from public.players where name like 'テスト%';

begin;
delete from public.players where name like 'テスト%';  -- タイムも一緒に消える（on delete cascade）
commit;
