import { GHOST_STRIDE, base64ToGhost, ghostToBase64 } from './race';
import type { BikeId } from '../config/tuning';
import type { CourseData } from '../data/courses/types';

// CPUライダー：ゴーストの仕組みで走る（物理で動くAIは作らない）。
// 走りは自動運転で強さ違いに記録して public/data/cpu/ に置く（npm run cpu で作り直す）

export type CpuLevel = 'rookie' | 'expert' | 'champion';
export const CPU_LEVELS: CpuLevel[] = ['rookie', 'expert', 'champion'];

/** CPUの設定：なし・強さ（3人とも同じ強さ）・まぜこぜ（ルーキー・エキスパート・チャンピオンが1人ずつ） */
export type CpuSetting = 'off' | CpuLevel | 'mix';
export const CPU_SETTINGS: CpuSetting[] = ['off', 'rookie', 'expert', 'champion', 'mix'];
export const CPU_LABEL: Record<CpuSetting, string> = { off: 'なし', rookie: 'ルーキー', expert: 'エキスパート', champion: 'チャンピオン', mix: 'まぜこぜ' };
export const CPU_HINT: Record<CpuSetting, string> = {
  off: 'ひとりで走る（自分のゴーストだけ）',
  rookie: '銅メダルくらいの速さ。まずはここから',
  expert: '銀メダルくらいの速さ',
  champion: '金メダルを切る速さ。本気の相手',
  mix: 'ルーキー・エキスパート・チャンピオンが1人ずつ',
};

/** 架空のライダー（3人とも別のバイク） */
export const CPU_RIDERS: { name: string; color: string; bike: BikeId; num: string }[] = [
  { name: 'コハル', color: '#7ad17a', bike: 'trail', num: '8' },
  { name: 'ガンテツ', color: '#5aa0ff', bike: 'enduro', num: '55' },
  { name: 'レイジ', color: '#ff6a4d', bike: 'mx', num: '1' },
];
/** i 番目のライダーの強さ */
export const cpuLevelOf = (s: Exclude<CpuSetting, 'off'>, i: number): CpuLevel => (s === 'mix' ? CPU_LEVELS[i] : s);

/** 強さごとのねらいのタイム：ルーキーは銅、エキスパートは銀、チャンピオンは金を少し切るくらい */
export function cpuTarget(c: CourseData, level: CpuLevel) {
  const m = c.medals;
  return level === 'rookie' ? m.bronze - 6 : level === 'expert' ? m.silver - 6 : m.gold - 4;
}

/** タイムがその強さの範囲に入っているか（ねらい ±10秒・メダルの帯の中）。テストで確かめる */
export function cpuTimeOk(c: CourseData, level: CpuLevel, time: number) {
  const m = c.medals;
  const [lo, hi] = level === 'rookie' ? [m.silver, m.bronze] : level === 'expert' ? [m.gold, m.silver] : [0, m.gold];
  return time > lo && time <= hi && Math.abs(time - cpuTarget(c, level)) <= 10;
}

/** ファイルの置き場所（コースIDごと。コースのバージョンが上がったら作り直す） */
export const cpuFile = (course: string, level: CpuLevel, bike: BikeId) => `data/cpu/${course}/${level}-${bike}.json`;

export interface CpuFile {
  v: 1;
  course: string;
  level: CpuLevel;
  bike: BikeId;
  time: number;
  scale: number; // 記録したときの自動運転の速さの倍率
  ghost: string; // コマを1つおきに間引いたゴースト（base64）
}

/** 保存用：コマを1つおきに間引く（大きさを半分に） */
export function packGhost(g: Float32Array) {
  const n = g.length / GHOST_STRIDE;
  const half = Math.ceil(n / 2);
  const out = new Float32Array(half * GHOST_STRIDE);
  for (let i = 0; i < half; i++) out.set(g.subarray(i * 2 * GHOST_STRIDE, i * 2 * GHOST_STRIDE + GHOST_STRIDE), i * GHOST_STRIDE);
  return ghostToBase64(out);
}

/** 読み込み用：間引いたコマのあいだを補って元のコマ数に戻す（クラッシュの瞬間移動はつながない） */
export function unpackGhost(s: string) {
  const h = base64ToGhost(s);
  const n = h.length / GHOST_STRIDE;
  const out = new Float32Array((n * 2 - 1) * GHOST_STRIDE);
  for (let i = 0; i < n; i++) {
    out.set(h.subarray(i * GHOST_STRIDE, (i + 1) * GHOST_STRIDE), i * 2 * GHOST_STRIDE);
    if (i === n - 1) break;
    const jump = Math.abs(h[(i + 1) * GHOST_STRIDE] - h[i * GHOST_STRIDE]) > 2;
    for (let j = 0; j < GHOST_STRIDE; j++) {
      const a = h[i * GHOST_STRIDE + j];
      const b = h[(i + 1) * GHOST_STRIDE + j];
      out[(i * 2 + 1) * GHOST_STRIDE + j] = jump ? a : (a + b) / 2;
    }
  }
  return out;
}
