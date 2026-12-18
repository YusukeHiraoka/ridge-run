import { rpc, select, NetworkError, online } from './supabase';
import { registerName, savePlayer, ERROR_TEXT, PLAYER_COLORS, type Player } from './player';
import { base64ToGhost } from '../game/race';

// ランキングへの送信（オフラインなら保留して、次に通信できたときに送る）と読み込み

export interface Submission {
  course: string;
  timeMs: number;
  score: number;
  bike: string;
  ghost: string | null; // base64
}

export interface RankRow {
  rank: number;
  player_id: string;
  name: string;
  color: number;
  time_ms: number; // 総合では合計
  score: number;
  bike_id: string;
  created_at: string;
  courses?: number; // 総合だけ
  by_course?: Record<string, { ms: number; bike: string }>; // 総合だけ：コースID ごとのベスト
  num?: string | null; // ゼッケン番号（番号の SQL を実行する前のサーバーや、まだ送っていない人はなし）
}

/** 番号の SQL（supabase/2026-12-19_race_number.sql）を実行する前のサーバーには num の列がないので、断られたら番号なしで読み直す */
let hasNum = true;
async function selectNum<T>(table: string, cols: string, rest: string): Promise<T[]> {
  if (hasNum) {
    try {
      return await select<T>(table, `select=${cols.replace('#num', 'num')}&${rest}`);
    } catch (e) {
      if (e instanceof NetworkError) throw e;
      hasNum = false;
    }
  }
  return select<T>(table, `select=${cols.replace(',#num', '').replace(',num', '')}&${rest}`);
}

const PENDING = 'ridgerun.pending';

function loadPending(): Submission[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING) ?? '[]');
  } catch {
    return [];
  }
}
/** コースごとに一番速いものだけ保留しておく（送れるまで端末に残す。送る前に必ず入れる） */
export function addPending(s: Submission) {
  const list = loadPending().filter((q) => q.course !== s.course || q.timeMs < s.timeMs);
  if (!list.some((q) => q.course === s.course)) list.push(s);
  try {
    localStorage.setItem(PENDING, JSON.stringify(list));
  } catch {
    // 容量いっぱい：ゴーストなしで保留する
    localStorage.setItem(PENDING, JSON.stringify(list.map((q) => ({ ...q, ghost: null }))));
  }
}

function removePending(s: Submission) {
  localStorage.setItem(PENDING, JSON.stringify(loadPending().filter((q) => q.course !== s.course || q.timeMs !== s.timeMs)));
}

export type SubmitResult =
  | { status: 'sent'; rank: number | null; improved: boolean }
  | { status: 'pending' }
  | { status: 'unregistered' } // サーバーにこのプレイヤーがいない（仮の名前のまま）：名前を登録してから送り直す
  | { status: 'error'; message: string };

/** 送信。送れるまで（または二度と送れないと分かるまで）記録は保留の一覧に残る */
export async function submit(p: Player, s: Submission): Promise<SubmitResult> {
  addPending(s);
  try {
    const a = await rpc<{ ok: boolean; error?: string; improved?: boolean }>('submit_time', {
      p_id: p.id,
      p_secret: p.secret,
      p_course: s.course,
      p_time_ms: s.timeMs,
      p_score: s.score,
      p_bike: s.bike,
      p_ghost: s.ghost,
    });
    if (!a.ok) {
      if (a.error === 'auth') return { status: 'unregistered' };
      removePending(s);
      const message =
        a.error === 'bad_time' ? 'このタイムは受け付けられません' : a.error === 'old_course' ? 'コースが新しくなりました。ページを再読み込みしてください' : '送信できませんでした';
      return { status: 'error', message };
    }
    removePending(s);
    const me = await myRow(s.course, p.id).catch(() => null);
    return { status: 'sent', rank: me?.rank ?? null, improved: !!a.improved };
  } catch (e) {
    if (e instanceof NetworkError) return { status: 'pending' };
    return { status: 'error', message: String((e as Error).message) };
  }
}

/** 仮の名前をサーバーで確かめてから、保留していた送信を送る（起動時・通信が戻ったとき）。名前がかぶっていたら 'name_taken' */
export async function flushPending(p: Player, retried = false): Promise<'name_taken' | void> {
  if (!online || !p.name) return;
  try {
    if (p.provisional) {
      const err = await registerName(p, p.name, p.color);
      if (err === ERROR_TEXT.name_taken) return 'name_taken';
      if (err || p.provisional) return; // 使えない名前・まだ通信できない
    }
    for (const s of loadPending()) {
      const r = await submit(p, s);
      if (r.status === 'pending') return;
      if (r.status === 'unregistered' && !retried) {
        // サーバーからプレイヤーが消えていた：仮の名前に戻して登録し直す
        p.provisional = true;
        savePlayer(p);
        return flushPending(p, true);
      }
      if (r.status === 'error') console.warn('保留していたタイムを送れませんでした', r.message);
    }
  } catch (e) {
    if (!(e instanceof NetworkError)) console.warn('保留していたタイムを送れませんでした', e);
  }
}

export const pendingCount = () => loadPending().length;

/** 一緒に走る相手（ランキングの人のゴースト・CPU） */
export interface Rival {
  id: string;
  name: string;
  color: string;
  bike: string;
  ghost: Float32Array;
  time: number; // その走りのタイム（秒）
  num?: string; // ゼッケン番号
}

/** ランキングの人のゴーストを読む。プレイヤーIDとコースIDだけで読める（合言葉や個人の情報は使わない） */
export async function fetchRival(course: string, playerId: string): Promise<Rival> {
  type Row = { ghost: string | null; time_ms: number; bike_id: string; players: { name: string; color: number; num?: string | null } | null };
  const rows = await selectNum<Row>('times', 'ghost,time_ms,bike_id,players(name,color,#num)', `course_id=eq.${encodeURIComponent(course)}&player_id=eq.${encodeURIComponent(playerId)}`);
  const t = rows[0];
  if (!t?.ghost) throw new Error('no_ghost');
  const p = t.players;
  return { id: playerId, name: p?.name ?? '???', color: PLAYER_COLORS[p?.color ?? 0] ?? '#fff', bike: t.bike_id, ghost: base64ToGhost(t.ghost), time: t.time_ms / 1000, num: p?.num ?? undefined };
}

const COLS = 'rank,player_id,name,color,time_ms,score,bike_id,created_at,num';

export const courseRanking = (course: string, limit = 50) =>
  selectNum<RankRow>('course_ranking', COLS, `course_id=eq.${encodeURIComponent(course)}&order=rank.asc&limit=${limit}`);

const myRow = async (course: string, id: string) =>
  (await selectNum<RankRow>('course_ranking', COLS, `course_id=eq.${encodeURIComponent(course)}&player_id=eq.${id}`))[0] ?? null;

export async function courseRankingWithMe(course: string, id: string) {
  const [rows, me] = await Promise.all([courseRanking(course), myRow(course, id)]);
  return { rows, me };
}

export async function overallRankingWithMe(id: string, limit = 50) {
  const cols = 'rank,player_id,name,color,total_ms,score,bike_id,created_at,courses,by_course,num';
  type Row = Omit<RankRow, 'time_ms'> & { total_ms: number };
  const fix = (r: Row): RankRow => ({ ...r, time_ms: r.total_ms });
  const [rows, me] = await Promise.all([
    selectNum<Row>('overall_ranking', cols, `order=rank.asc&limit=${limit}`),
    selectNum<Row>('overall_ranking', cols, `player_id=eq.${id}`),
  ]);
  return { rows: rows.map(fix), me: me[0] ? fix(me[0]) : null };
}
