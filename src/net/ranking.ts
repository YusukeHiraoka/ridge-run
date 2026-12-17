import { rpc, select, NetworkError, online } from './supabase';
import type { Player } from './player';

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
}

const PENDING = 'ridgerun.pending';

function loadPending(): Submission[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING) ?? '[]');
  } catch {
    return [];
  }
}
/** コースごとに一番速いものだけ保留しておく */
function addPending(s: Submission) {
  const list = loadPending().filter((q) => q.course !== s.course || q.timeMs < s.timeMs);
  if (!list.some((q) => q.course === s.course)) list.push(s);
  try {
    localStorage.setItem(PENDING, JSON.stringify(list));
  } catch {
    // 容量いっぱい：ゴーストなしで保留する
    localStorage.setItem(PENDING, JSON.stringify(list.map((q) => ({ ...q, ghost: null }))));
  }
}

export type SubmitResult = { status: 'sent'; rank: number | null; improved: boolean } | { status: 'pending' } | { status: 'error'; message: string };

export async function submit(p: Player, s: Submission): Promise<SubmitResult> {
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
      const message =
        a.error === 'bad_time' ? 'このタイムは受け付けられません' : a.error === 'old_course' ? 'コースが新しくなりました。ページを再読み込みしてください' : '送信できませんでした';
      return { status: 'error', message };
    }
    const me = await myRow(s.course, p.id).catch(() => null);
    return { status: 'sent', rank: me?.rank ?? null, improved: !!a.improved };
  } catch (e) {
    if (e instanceof NetworkError) {
      addPending(s);
      return { status: 'pending' };
    }
    return { status: 'error', message: String((e as Error).message) };
  }
}

/** 保留していた送信を送る（起動時・通信が戻ったとき） */
export async function flushPending(p: Player) {
  if (!online || !p.name) return;
  const list = loadPending();
  if (!list.length) return;
  localStorage.removeItem(PENDING);
  for (const s of list) {
    const r = await submit(p, s);
    if (r.status === 'error') console.warn('保留していたタイムを送れませんでした', r.message);
  }
}

export const pendingCount = () => loadPending().length;

const COLS = 'rank,player_id,name,color,time_ms,score,bike_id,created_at';

export const courseRanking = (course: string, limit = 50) =>
  select<RankRow>('course_ranking', `select=${COLS}&course_id=eq.${encodeURIComponent(course)}&order=rank.asc&limit=${limit}`);

const myRow = async (course: string, id: string) =>
  (await select<RankRow>('course_ranking', `select=${COLS}&course_id=eq.${encodeURIComponent(course)}&player_id=eq.${id}`))[0] ?? null;

export async function courseRankingWithMe(course: string, id: string) {
  const [rows, me] = await Promise.all([courseRanking(course), myRow(course, id)]);
  return { rows, me };
}

export async function overallRankingWithMe(id: string, limit = 50) {
  const cols = 'rank,player_id,name,color,total_ms,score,bike_id,created_at,courses,by_course';
  type Row = Omit<RankRow, 'time_ms'> & { total_ms: number };
  const fix = (r: Row): RankRow => ({ ...r, time_ms: r.total_ms });
  const [rows, me] = await Promise.all([
    select<Row>('overall_ranking', `select=${cols}&order=rank.asc&limit=${limit}`),
    select<Row>('overall_ranking', `select=${cols}&player_id=eq.${id}`),
  ]);
  return { rows: rows.map(fix), me: me[0] ? fix(me[0]) : null };
}
