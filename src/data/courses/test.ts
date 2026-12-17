// テストコース：コブ、ジャンプ台、泥、水たまり、段差落ちを一通り体験できる。
// 形はあとで JSON に書き出せるよう、点列・路面区間・水面の3つだけで表す。

export type Surface = 'hard' | 'mud' | 'water';

export interface CourseData {
  name: string;
  points: [number, number][]; // 地形の点列（x は単調増加, m）
  surfaces: { from: number; to: number; type: Surface }[]; // 指定がない区間はハードパック
  water: { from: number; to: number; level: number }[]; // 水面の高さ
  start: number;
  finish: number;
  /** ゲート（アーチ）。通過すると花火が上がる */
  gates: Gate[];
  /** 旗を振るコース員の位置 */
  marshals: number[];
}

export interface Gate {
  x: number;
  kind: 'start' | 'finish' | 'jump';
  title: string; // 架空の大会名・スポンサー名
  sub: string;
}

function build(): CourseData {
  const pts: [number, number][] = [];
  let x = -40;
  let y = 0;
  const DX = 0.5;
  // (x, y) から長さ len の区間を、t(0→1) の関数で高さ y0+f(t) にして追加する
  const seg = (len: number, f: (t: number) => number, step = DX) => {
    const y0 = y;
    const n = Math.max(1, Math.round(len / step));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      pts.push([x + len * t, y0 + f(t)]);
    }
    x += len;
    y = y0 + f(1);
  };
  const flat = (len: number) => seg(len, () => 0, 2);
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const ease = (len: number, dy: number) => seg(len, (t) => dy * smooth(t));
  const bumps = (n: number, wl: number, h: number) =>
    seg(n * wl, (t) => h * 0.5 * (1 - Math.cos(t * n * Math.PI * 2)), 0.25);
  // 凹型のジャンプ台（先に行くほど急）。最後の角度が飛び出しの角度になる
  const kicker = (len: number, h: number) => seg(len, (t) => h * t * t, 0.25);

  // スタート左の壁
  pts.push([-41, 12], [-40.5, 0]);
  flat(50); // x=10
  ease(15, 1.4);
  ease(15, -1.4); // なだらかな丘 x=40
  flat(10);
  bumps(8, 5, 0.3); // コブ（サスの動きを感じる用）
  flat(16);
  const jump1 = x;
  kicker(9, 1.8); // ジャンプ台
  seg(1.2, (t) => -1.8 * t, 0.3); // リップ裏
  flat(6); // 穴
  ease(2, 2.2); // 着地斜面の上
  ease(26, -2.2); // 長い着地斜面（全開でも下りに降りられる）
  flat(18);
  // 泥の区間 x=156〜206
  const mudFrom = x;
  seg(50, (t) => 0.5 * Math.sin(t * Math.PI * 4) * Math.sin(t * Math.PI), 0.5);
  const mudTo = x;
  flat(12);
  // 水たまり
  const w1 = x;
  ease(3, -0.7);
  flat(10);
  ease(3, 0.7);
  const w1to = x;
  flat(18);
  const jump2 = x;
  // テーブルトップ：飛び越せれば下り斜面に、届かなければ平らな上に落ちる
  kicker(10, 3.6);
  flat(20);
  ease(14, -3.6);
  flat(18);
  // 段差落ち（平らな地面への大きな着地）
  ease(4, 0.6);
  flat(6);
  seg(2.5, (t) => -5.6 * smooth(t), 0.5);
  flat(30);
  // リズムセクション（大きめのコブ3つ）
  bumps(3, 12, 1.2);
  flat(12);
  // 深い水たまり（勢いよく突っ込む）
  const w2 = x;
  ease(4, -1.1);
  flat(14);
  ease(4, 1.1);
  const w2to = x;
  flat(14);
  // 最後のジャンプ（下りへ）
  const jump3 = x;
  kicker(8, 2.6);
  seg(1.2, (t) => -1.0 * t, 0.3);
  ease(16, -1.6);
  flat(30);
  const finish = x;
  flat(25);
  pts.push([x + 0.5, y + 14]); // 右端の壁

  return {
    name: 'テストコース',
    points: pts,
    surfaces: [
      { from: mudFrom, to: mudTo, type: 'mud' },
      { from: w1 + 1, to: w1to - 1, type: 'water' },
      { from: w2 + 1, to: w2to - 1, type: 'water' },
    ],
    water: [
      { from: w1, to: w1to, level: pointY(pts, w1) - 0.15 },
      { from: w2, to: w2to, level: pointY(pts, w2) - 0.2 },
    ],
    start: 0,
    finish,
    gates: [
      { x: 4, kind: 'start', title: 'RIDGE CUP 2026', sub: 'ROUND 1 · START' },
      { x: jump1 - 1.5, kind: 'jump', title: 'KORU ENERGY', sub: 'BIG AIR ZONE' },
      { x: jump2 - 1.5, kind: 'jump', title: 'MOGURA TIRES', sub: 'TABLE TOP' },
      { x: jump3 - 1.5, kind: 'jump', title: 'SORANE OIL', sub: 'FINAL JUMP' },
      { x: finish, kind: 'finish', title: 'FINISH', sub: 'RIDGE CUP 2026' },
    ],
    marshals: [jump1 - 5, mudFrom + 4, jump2 - 6, w2 - 4, jump3 - 5],
  };
}

function pointY(pts: [number, number][], x: number) {
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][0] >= x) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return pts[pts.length - 1][1];
}

export const testCourse = build();
