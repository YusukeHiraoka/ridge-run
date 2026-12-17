import { rpc } from './supabase';

// プレイヤー：端末ごとのID（UUID）と合言葉。名前と色はランキングに登録したら付く

export interface Player {
  id: string;
  secret: string;
  name: string | null; // 未登録なら null
  color: number; // 0〜7
}

/** 自分の色（8色） */
export const PLAYER_COLORS = ['#ff4d4d', '#ff9a1f', '#ffd21f', '#4fd16b', '#2fc4d9', '#3f7bff', '#a35cff', '#ff5fbf'];

const KEY = 'ridgerun.player';

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

export function loadPlayer(): Player {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (p?.id && p?.secret) return p;
  } catch {
    // 壊れていたら作り直す
  }
  const p: Player = { id: crypto.randomUUID(), secret: hex(crypto.getRandomValues(new Uint8Array(16))), name: null, color: 0 };
  savePlayer(p);
  return p;
}

export const savePlayer = (p: Player) => localStorage.setItem(KEY, JSON.stringify(p));

/** サーバーの答え。error はそのまま画面の文言に変換する */
type Answer = { ok: boolean; error?: string; name?: string; color?: number };

export const ERROR_TEXT: Record<string, string> = {
  name_taken: 'この名前は使われています',
  name_length: '名前は1〜12文字にしてください',
  name_ng: 'その名前は使えません',
  auth: '引き継ぎコードが正しくありません',
  bad_time: 'このタイムは受け付けられません',
  exists: 'すでに登録されています',
};

/** 名前の登録（初回）または変更 */
export async function registerName(p: Player, name: string, color: number): Promise<string | null> {
  name = name.trim();
  if (name.length < 1 || [...name].length > 12) return ERROR_TEXT.name_length;
  const a = await rpc<Answer>(p.name ? 'update_player' : 'register_player', { p_id: p.id, p_secret: p.secret, p_name: name, p_color: color });
  if (!a.ok) return ERROR_TEXT[a.error ?? ''] ?? 'うまく登録できませんでした';
  p.name = name;
  p.color = color;
  savePlayer(p);
  return null;
}

// ── 引き継ぎコード：プレイヤーID（16バイト）＋合言葉（16バイト）を、読みやすい32文字にする ──
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 0/O・1/I は使わない

export function transferCode(p: Player) {
  const bytes = [...(p.id.replace(/-/g, '') + p.secret).match(/../g)!].map((h) => parseInt(h, 16));
  let bits = 0;
  let val = 0;
  let out = '';
  for (const b of bytes) {
    val = (val << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += ALPHA[(val >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHA[(val << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join('-');
}

export function parseTransferCode(code: string): { id: string; secret: string } | null {
  const s = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  let bits = 0;
  let val = 0;
  const bytes: number[] = [];
  for (const ch of s) {
    const v = ALPHA.indexOf(ch);
    if (v < 0) return null;
    val = ((val << 5) | v) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bytes.push((val >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  if (bytes.length < 32) return null;
  const h = hex(new Uint8Array(bytes.slice(0, 32)));
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
  return { id, secret: h.slice(32) };
}

/** 別の端末の引き継ぎコードを入れて、同じプレイヤーとして続ける */
export async function applyTransferCode(p: Player, code: string): Promise<string | null> {
  const t = parseTransferCode(code);
  if (!t) return '引き継ぎコードの形が正しくありません';
  const a = await rpc<Answer>('check_player', { p_id: t.id, p_secret: t.secret });
  if (!a.ok) return ERROR_TEXT[a.error ?? ''] ?? '引き継ぎできませんでした';
  Object.assign(p, { id: t.id, secret: t.secret, name: a.name ?? null, color: a.color ?? 0 });
  savePlayer(p);
  return null;
}
