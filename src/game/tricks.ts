import { T } from '../config/tuning';
import type { TrickRank } from '../render/trickText';

/** ジャンプの記録から、画面に出す言葉とランクを決める（出さないときは null） */
export function judgeAir(e: { time: number; dist: number; rot: number; clean: boolean; strength: number }): { word: string; rank: TrickRank } | null {
  const turns = Math.abs(e.rot) / (Math.PI * 2);
  // 1回転の8割以上回っていればフリップ（+がバク転の向き：前が上がる回り方）
  if (turns >= 0.8) {
    const n = Math.round(turns);
    return { word: `${n >= 3 ? 'TRIPLE ' : n === 2 ? 'DOUBLE ' : ''}${e.rot > 0 ? 'BACKFLIP!' : 'FRONTFLIP!'}`, rank: 'flip' };
  }
  const huge = e.time >= T.trickHugeAir || e.dist >= T.trickHugeDist;
  const big = huge || e.time >= T.trickBigAir || e.dist >= T.trickBigDist;
  if (big && e.clean) return { word: 'EXCITING!', rank: 'hype' };
  if (huge) return { word: 'HUGE AIR!', rank: 'hype' };
  if (big) return { word: 'BIG AIR!', rank: 'big' };
  if (e.time < T.trickMinAir && e.strength < 1) return null; // 小さなコブの跳ねでは出さない
  if (e.clean) return { word: 'PERFECT LANDING!', rank: 'perfect' };
  return { word: 'NICE!', rank: 'nice' };
}
