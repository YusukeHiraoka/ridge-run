// Supabase への最小限の接続（ライブラリは使わず、REST を fetch で呼ぶ）
// 接続先は .env.local（ローカル）と GitHub の Actions Variables（公開版）から、ビルド時に埋め込まれる

const URL_ = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '');
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** オンライン機能が使えるか（接続先が設定されているか） */
export const online = !!(URL_ && KEY);

/** 通信できなかった（オフライン・サーバー停止など）。あとで送り直す対象 */
export class NetworkError extends Error {}

async function request(path: string, init: RequestInit = {}) {
  if (!online) throw new NetworkError('オンライン機能が設定されていません');
  let res: Response;
  try {
    res = await fetch(`${URL_}${path}`, {
      ...init,
      headers: { apikey: KEY!, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
  } catch (e) {
    throw new NetworkError(String(e));
  }
  if (res.status >= 500 || res.status === 0) throw new NetworkError(`HTTP ${res.status}`);
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message ?? `HTTP ${res.status}`);
  return body;
}

/** データベースの関数を呼ぶ（書き込みはすべてこれ） */
export const rpc = <T>(fn: string, args: Record<string, unknown>): Promise<T> =>
  request(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });

/** テーブル・ビューを読む。query は PostgREST の書き方（例: course_id=eq.x&order=rank） */
export const select = <T>(table: string, query: string): Promise<T[]> => request(`/rest/v1/${table}?${query}`);
