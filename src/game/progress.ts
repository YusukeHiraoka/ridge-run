// 端末に保存する進み具合：ヒントを出し終えたか・ミッションの達成・バイクのカラー
import { BIKES, type BikeLook } from '../data/bikes';
import { MISSIONS, type Mission } from '../data/missions';
import type { BikeId } from '../config/tuning';

const KEY = 'ridgerun.progress';

interface Progress {
  rocket: boolean; // ロケットスタートを決めた（カウントダウンのヒントを出さない）
  boosted: boolean; // フリップでブーストを決めた（フリップの看板を出さない）
  missions: Record<string, number>; // 達成したミッション → 達成した日時
  colors: Record<string, string>; // バイク → 選んだカラー（ミッションID）
}

function load(): Partial<Progress> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export const progress: Progress = { rocket: false, boosted: false, missions: {}, colors: {}, ...load() };

export function saveProgress() {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // 保存できなくても、今の間は効く
  }
}

/** ヒントをもう一度出すようにする（ミッションとカラーはそのまま） */
export function resetHints() {
  progress.rocket = false;
  progress.boosted = false;
  saveProgress();
}

export const missionDone = (id: string) => !!progress.missions[id];

/** ミッションを達成にする。初めて達成したときだけそのミッションを返す */
export function clearMission(id: string): Mission | null {
  const m = MISSIONS.find((x) => x.id === id);
  if (!m || missionDone(id)) return null;
  progress.missions[id] = Date.now();
  saveProgress();
  return m;
}

/** 選んでいるカラー（ミッションID。標準なら null） */
export const bikeColor = (id: BikeId) => (missionDone(progress.colors[id] ?? '') ? progress.colors[id] : null);

export function setBikeColor(id: BikeId, color: string | null) {
  if (color) progress.colors[id] = color;
  else delete progress.colors[id];
  saveProgress();
}

/** 選んでいるカラーを反映したバイクの見た目 */
export function bikeLook(id: BikeId): BikeLook {
  const c = MISSIONS.find((m) => m.id === bikeColor(id))?.color;
  return c ? { ...BIKES[id].look, body: c.body, dark: c.dark } : BIKES[id].look;
}
