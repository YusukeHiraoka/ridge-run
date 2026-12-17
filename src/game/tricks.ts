import { T } from '../config/tuning';
import type { TrickRank } from '../render/trickText';

interface AirResult {
  time: number;
  dist: number;
  rot: number;
  clean: boolean;
  strength: number;
  /** 着地が乱れた */
  rough?: boolean;
}

/**
 * ジャンプの記録から、画面に出す言葉とランクを決める（出さないときは null）。
 * 着地が乱れたら：回転を決めたフリップだけ小さく出し（small）、ほかの言葉は出さない
 */
export function judgeAir(e: AirResult): { word: string; rank: TrickRank; small?: boolean } | null {
  const turns = Math.abs(e.rot) / (Math.PI * 2);
  // 1回転の8割以上回っていればフリップ（+がバク転の向き：前が上がる回り方）
  if (turns >= 0.8) {
    const n = Math.round(turns);
    const word = `${n >= 4 ? `${n}x ` : n === 3 ? 'TRIPLE ' : n === 2 ? 'DOUBLE ' : ''}${e.rot > 0 ? 'BACKFLIP!' : 'FRONTFLIP!'}`;
    return e.rough ? { word, rank: 'flip', small: true } : { word, rank: 'flip' };
  }
  if (e.rough) return null;
  const huge = e.time >= T.trickHugeAir || e.dist >= T.trickHugeDist;
  const big = huge || e.time >= T.trickBigAir || e.dist >= T.trickBigDist;
  if (big && e.clean) return { word: 'EXCITING!', rank: 'hype' };
  if (huge) return { word: 'HUGE AIR!', rank: 'hype' };
  if (big) return { word: 'BIG AIR!', rank: 'big' };
  if (e.time < T.trickMinAir && e.strength < 1) return null; // 小さなコブの跳ねでは出さない
  if (e.clean) return { word: 'PERFECT LANDING!', rank: 'perfect' };
  return { word: 'NICE!', rank: 'nice' };
}

/**
 * ジャンプのスコア（コンボ倍率を掛ける前）。
 * 言葉ごとの基本点＋大ジャンプは飛距離と高さで加点＋回転は1回転ごとに倍々
 */
export function scoreAir(e: AirResult & { height: number }, word: string): number {
  const turns = Math.round(Math.abs(e.rot) / (Math.PI * 2));
  const flip = word.includes('FLIP') ? T.scoreFlip * 2 ** (Math.max(1, turns) - 1) : 0;
  // 着地が乱れたら、回転の分だけ半分（飛距離・着地の点はなし）
  if (e.rough) return Math.round(flip / 2 / 10) * 10;
  const huge = e.time >= T.trickHugeAir || e.dist >= T.trickHugeDist;
  const big = huge || e.time >= T.trickBigAir || e.dist >= T.trickBigDist;
  let p = 0;
  if (big) p += (huge ? T.scoreHugeAir : T.scoreBigAir) + Math.max(0, e.dist) * T.scorePerMeter + Math.max(0, e.height) * T.scorePerHeight;
  else p += word === 'NICE!' ? T.scoreNice : 0;
  if (e.clean) p += T.scorePerfect; // きれいな着地はいつでも加点
  p += flip;
  return Math.round(p / 10) * 10;
}
