// コースを左から順に組み立てる道具（点列・障害物・丸太や岩などを足していく）

import { makeRng } from '../../game/rng';
import type { CourseData, Obstacle, Gate, Prop } from './types';

export function pointY(pts: [number, number][], x: number) {
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][0] >= x) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return pts[pts.length - 1][1];
}

/** 組み立て中の位置は b.x, b.y（地形の右端）。seed：岩の形などの乱数 */
export function courseBuilder(seed: number) {
  const pts: [number, number][] = [];
  const DX = 0.5;
  const b = {
    x: -40,
    y: 0,
    pts,
    obstacles: [] as Obstacle[],
    gates: [] as Gate[],
    marshals: [] as number[],
    surfaces: [] as CourseData['surfaces'],
    water: [] as CourseData['water'],
    props: [] as Prop[],
    wide: [] as CourseData['wide'],
    slowmo: [] as number[],
    rng: makeRng(seed),
    // (x, y) から長さ len の区間を、t(0→1) の関数で高さ y0+f(t) にして追加する
    seg(len: number, f: (t: number) => number, step = DX) {
      const y0 = b.y;
      const n = Math.max(1, Math.round(len / step));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        pts.push([b.x + len * t, y0 + f(t)]);
      }
      b.x += len;
      b.y = y0 + f(1);
    },
    flat: (len: number) => b.seg(len, () => 0, 2),
    smooth: (t: number) => t * t * (3 - 2 * t),
    ease: (len: number, dy: number) => b.seg(len, (t) => dy * b.smooth(t)),
    bumps: (n: number, wl: number, h: number) => b.seg(n * wl, (t) => h * 0.5 * (1 - Math.cos(t * n * Math.PI * 2)), 0.25),
    // 凹型のジャンプ台（先に行くほど急）。最後の角度が飛び出しの角度になる
    kicker: (len: number, h: number) => b.seg(len, (t) => h * t * t, 0.25),
    // まっすぐなジャンプ台（入りだけ丸める）。後輪が跳ね上げられにくく、飛び出した角度のまま飛ぶ
    ramp: (len: number, h: number) => b.seg(len, (t) => (h * (t < 0.3 ? (t * t) / 0.6 : t - 0.15)) / 0.85, 0.25),
    // ほぼ垂直の段差（+で登り、-で落ち）
    wall: (dy: number, run = 0.25) => b.seg(run, (t) => dy * t, run),
    // 丸太・岩：急に立ち上がって丸く盛り上がる段差
    log: (h: number, w: number) => b.seg(w, (t) => h * Math.sqrt(Math.max(0, Math.sin(Math.PI * t))), 0.05),
    /** 地面に置いた丸太（中心が地面から r の高さ）。dx：今の x からの位置 */
    putLog: (dx: number, r: number, move?: Prop['move'], lift = 0) =>
      b.props.push({ kind: 'log', x: b.x + dx, y: pointY(pts, b.x + dx) + r + lift, r, move }),
    /** 半分ほど埋まった岩。out：地面から出ている高さ */
    putRock: (dx: number, r: number, out: number) =>
      b.props.push({ kind: 'rock', x: b.x + dx, y: pointY(pts, b.x + dx) + out - r, r, seed: Math.floor(b.rng() * 1e6) }),
    /** ここにチェックポイントを置き、run m の平らな助走路を作る */
    obstacle(o: Omit<Obstacle, 'at' | 'marks'>, run: number) {
      const ob: Obstacle = { ...o, at: b.x + 2, marks: [] };
      b.obstacles.push(ob);
      b.flat(run);
      return ob;
    },
    /** 小さな岩を3〜4個ずつ寄せて置き、かたまりの間は平らな地面を1.4〜1.6mあける
     *（間が1m前後だとタイヤが2つの岩の間にはまって動けなくなるため） */
    rockLine(len: number, rMin: number, rMax: number, outK: number) {
      const end = b.x + len;
      while (b.x < end) {
        const n = 3 + Math.floor(b.rng() * 2);
        for (let i = 0; i < n; i++) {
          const r = rMin + b.rng() * (rMax - rMin);
          b.putRock(0, r, r * outK);
          b.flat(r * 1.4);
        }
        b.flat(1.4 + b.rng() * 0.2);
      }
    },
    /** 水面の高さ（区間の左端の地面より少し下）を決める。組み立ての最後に呼ぶ */
    settleWater() {
      for (const w of b.water) w.level = pointY(pts, w.from) - 0.15;
    },
  };
  return b;
}
