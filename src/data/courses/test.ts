// テストコース「尾根の試練」：9つの障害物を、前半はやさしく後半ほど難しく並べる。
// アクセル押しっぱなしでは抜けられず、体重移動・アクセルの加減・ブレーキを使い分ける。
// 形はあとで JSON に書き出せるよう、点列・路面区間・水面などのデータだけで表す。

import { makeRng } from '../../game/rng';

export type Surface = 'hard' | 'mud' | 'water';

/** コースID：元のID＋バージョン（例：ridge-trial-v2）。地形を変えたらバージョンを上げる */
export const courseId = (baseId: string, version: number) => `${baseId}-v${version}`;

export interface CourseData {
  /** バージョンつきのコースID。自己ベスト・記録・ランキングはこの単位で分かれる */
  id: string;
  baseId: string;
  /** 地形を変えたら上げる（古いバージョンの記録は使わない） */
  version: number;
  name: string;
  /** メダルのタイム（秒）。これ以内なら獲得 */
  medals: { gold: number; silver: number; bronze: number };
  points: [number, number][]; // 地形の点列（x は単調増加, m）
  surfaces: { from: number; to: number; type: Surface }[]; // 指定がない区間はハードパック
  water: { from: number; to: number; level: number }[]; // 水面の高さ
  start: number;
  finish: number;
  /** ゲート（アーチ）。通過すると花火が上がる */
  gates: Gate[];
  /** 旗を振るコース員の位置 */
  marshals: number[];
  /** 障害物。at はその手前のチェックポイント（クラッシュしたらここから再開） */
  obstacles: Obstacle[];
  /** 丸太と岩（地形の線とは別の当たり判定を持つ） */
  props: Prop[];
  /** カメラを大きく引く区間（height：画面の縦に映す高さ m） */
  wide: { from: number; to: number; height: number }[];
  /** スローモーションをかける踏み切りの位置（大ジャンプの先端） */
  slowmo: number[];
}

export interface Prop {
  kind: 'log' | 'rock';
  x: number; // 中心
  y: number;
  r: number; // 半径
  /** roll：転がる丸太、sink：乗ると少し沈む丸太。なし＝固定 */
  move?: 'roll' | 'sink';
  seed?: number; // 岩の形
}

export interface Obstacle {
  id: string;
  name: string;
  at: number; // チェックポイントの位置（平らな助走路の上）
  marks: number[]; // 障害物の要所（段差の位置など）。テストの操作パターンが使う
  sign?: string; // 手前の看板に出す一言（その技が初めて出てくる障害物だけ）
  tip: string; // 攻略法
}

export interface Gate {
  x: number;
  kind: 'start' | 'finish' | 'jump';
  title: string; // 架空の大会名・スポンサー名
  sub: string;
}

// 大ジャンプ：踏み切り先の台の長さ (m)・着地の坂の曲がり方
const BIG_DECK = 8.8;
const BIG_K = 0.01167; // 坂の曲がり方（30m先で傾きが -0.7）

// キッカーの先の溝（深さ・底の長さ・出口の坂の長さ, m）
const KICK_DITCH = 1.4;
const KICK_FLOOR = 1.5;
const KICK_EXIT = 4;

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
  // まっすぐなジャンプ台（入りだけ丸める）。後輪が跳ね上げられにくく、飛び出した角度のまま飛ぶ
  const ramp = (len: number, h: number) => seg(len, (t) => (h * (t < 0.3 ? (t * t) / 0.6 : t - 0.15)) / 0.85, 0.25);
  // ほぼ垂直の段差（+で登り、-で落ち）
  const wall = (dy: number, run = 0.25) => seg(run, (t) => dy * t, run);
  // 丸太・岩：急に立ち上がって丸く盛り上がる段差
  const log = (h: number, w: number) => seg(w, (t) => h * Math.sqrt(Math.max(0, Math.sin(Math.PI * t))), 0.05);

  const obstacles: Obstacle[] = [];
  const gates: Gate[] = [];
  const marshals: number[] = [];
  const surfaces: CourseData['surfaces'] = [];
  const water: CourseData['water'] = [];
  const props: Prop[] = [];
  const wide: CourseData['wide'] = [];
  const slowmo: number[] = [];
  const rng = makeRng(777);
  /** 地面に置いた丸太（中心が地面から r の高さ）。dx：今の x からの位置 */
  const putLog = (dx: number, r: number, move?: Prop['move'], lift = 0) =>
    props.push({ kind: 'log', x: x + dx, y: pointY(pts, x + dx) + r + lift, r, move });
  /** 半分ほど埋まった岩。out：地面から出ている高さ */
  const putRock = (dx: number, r: number, out: number) =>
    props.push({ kind: 'rock', x: x + dx, y: pointY(pts, x + dx) + out - r, r, seed: Math.floor(rng() * 1e6) });
  /** ここにチェックポイントを置き、run m の平らな助走路を作る */
  const obstacle = (o: Omit<Obstacle, 'at' | 'marks'>, run: number) => {
    const ob: Obstacle = { ...o, at: x + 2, marks: [] };
    obstacles.push(ob);
    flat(run);
    return ob;
  };

  // スタート左の壁
  pts.push([-41, 12], [-40.5, 0]);
  flat(50); // x=10
  ease(14, 1.2);
  ease(14, -1.2); // 慣らしの丘
  flat(10);

  // ① 急な登り坂：全開だとフロントが上がりすぎてループアウト
  const climb = obstacle({ id: 'climb', name: '急な登り坂', sign: '登りは前傾（↑）', tip: 'アクセルを開けたまま前傾（↑）を押し続ける。前輪が浮いてきたらアクセルを少し戻す。頂上を越えるときも前傾のまま' }, 26);
  climb.marks.push(x);
  seg(11.5, (t) => 5.5 * smooth(t), 0.3);
  // ② ドロップオフ：登った先の台から飛び降りる
  const drop = obstacle({ id: 'drop', name: 'ドロップオフ', sign: '飛び降りは後傾（↓）', tip: '台の端の1〜2m手前から後傾（↓）を押したまま落ちる。ゆっくり転がり落ちると前に回るので、時速25〜35kmで' }, 9);
  drop.marks.push(x);
  marshals.push(x - 0.8);
  wall(-2.2, 0.4);
  seg(12, (t) => -5.4 * t, 0.5); // 急な下り（約24°）に着地する
  seg(10, (t) => -2.2 * (2 * t - t * t), 0.5); // なめらかに平らへ
  flat(10);

  // ③ ウープス：細かいコブの連続
  const whoops = obstacle({ id: 'whoops', name: 'ウープス', sign: 'コブはアクセルを緩めて', tip: 'アクセルを開け閉めして時速15〜35kmに抑える。全開だと跳ねて前から落ちる' }, 16);
  whoops.marks.push(x);
  bumps(9, 3.4, 0.45);
  whoops.marks.push(x);
  flat(12);
  // 水たまり（障害物ではなく、ひと息つく水しぶきの区間）
  const w1 = x;
  ease(3, -0.7);
  flat(8);
  ease(3, 0.7);
  water.push({ from: w1, to: x, level: 0 });
  surfaces.push({ from: w1 + 1, to: x - 1, type: 'water' });
  flat(10);

  // ④ 丸太ゾーン：転がる丸太 → 丸太の山（下2本・上1本）→ 沈む丸太2本
  const logz = obstacle({ id: 'logzone', name: '丸太ゾーン', sign: '丸太の山は飛ぶか、乗り越えるか', tip: '転がる丸太はゆっくり後傾で前輪を乗せる。丸太の山は、手前の土の台から時速25kmくらいで飛び越えるか、ゆっくり台に乗ってから前輪を上げて山を越える。沈む丸太は前輪を上げてポンと越える' }, 16);
  // 転がる丸太：浅いくぼみの中に置く（押すと転がって、また戻ってくる）
  ease(1.4, -0.14);
  flat(2);
  putLog(-1, 0.2, 'roll');
  logz.marks.push(x - 1.2);
  ease(1.4, 0.14);
  flat(9);
  // 丸太の山：手前の土の台（高さ0.5m）に寄せて、下2本・上1本の丸太を積む。後ろは土の土手。
  // 速ければ台から山を飛び越えて土手に着地、遅ければ台から下の丸太に乗り、前輪を上げて上の丸太を越える
  const LR = 0.3;
  ramp(3.2, 0.5);
  logz.marks.push(x);
  const lip = x;
  wall(-0.5, 0.15);
  props.push({ kind: 'log', x: lip + LR + 0.05, y: y + LR, r: LR });
  props.push({ kind: 'log', x: lip + 3 * LR + 0.05, y: y + LR, r: LR });
  props.push({ kind: 'log', x: lip + 2 * LR + 0.05, y: y + LR + 2 * LR * Math.sin(Math.PI / 3), r: LR });
  logz.marks.push(lip + 2 * LR + 0.05);
  flat(3 * LR + 0.05 - 0.15);
  wall(0.55, 0.1);
  ease(6, -0.55);
  flat(10);
  // 沈む丸太
  for (let i = 0; i < 2; i++) {
    putLog(0, 0.24, 'sink');
    logz.marks.push(x);
    flat(6);
  }
  flat(8);

  // ④ 泥の登り坂：開けすぎると空転して登れない
  const mud = obstacle({ id: 'mudclimb', name: '泥の登り坂', sign: '泥の登りは開けすぎない', tip: '泥の手前で時速35〜40kmまで勢いをつけ、坂ではアクセルを開け閉め（ポンポン）して空転させない' }, 26);
  mud.marks.push(x);
  const mudFrom = x - 4;
  ease(24, 5.8);
  flat(6);
  surfaces.push({ from: mudFrom, to: x, type: 'mud' });
  ease(11, -5.8);
  flat(10);

  // ⑤ 着地が下り坂のジャンプ
  const downJump = obstacle({ id: 'downjump', name: '下り着地のジャンプ', sign: '空中で坂に合わせる', tip: '時速40kmくらいで踏み切り、空中で前傾（↑）して車体を下り坂に合わせる。速すぎると坂の下の平地に叩きつけられる' }, 22);
  gates.push({ x: x - 2, kind: 'jump', title: 'KORU ENERGY', sub: 'DOWNHILL AIR' });
  ramp(5, 1.8);
  downJump.marks.push(x);
  ease(20, -9);
  flat(14);

  // ⑥ 丸太と岩
  const logs = obstacle({ id: 'logs', name: '丸太と岩', sign: '後傾＋アクセルで前輪を上げる', tip: '時速15kmくらいでゆっくり近づき、丸太の1mほど手前で後傾＋アクセルで前輪を上げる。前輪が乗ったら前傾' }, 10);
  logs.marks.push(x);
  log(0.5, 0.5);
  flat(7);
  logs.marks.push(x);
  log(0.6, 0.9);
  flat(7);
  logs.marks.push(x);
  log(0.5, 0.5);
  flat(12);

  // ⑧ ロックガーデン：大小の岩。ラインを選び、跳ねるバイクをアクセルと体重移動で抑える
  const rocks = obstacle({ id: 'rocks', name: 'ロックガーデン', sign: '岩は一定の速さで、前輪を軽く', tip: '時速15kmくらいを保ち、少し後傾して前輪を軽くする。大きな岩の手前では後傾＋アクセルで前輪を上げ、乗ったら前傾。速すぎると跳ねて前に回る' }, 14);
  // 小さな岩は3〜4個ずつ寄せて置き、かたまりの間は平らな地面を1.4〜1.6mあける。
  // 間が1m前後だとタイヤ（直径72cm）が2つの岩の間にはまって動けなくなるため
  const rockLine = (len: number, rMin: number, rMax: number, outK: number) => {
    const end = x + len;
    while (x < end) {
      const n = 3 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const r = rMin + rng() * (rMax - rMin);
        putRock(0, r, r * outK);
        flat(r * 1.4);
      }
      flat(1.4 + rng() * 0.2);
    }
  };
  rockLine(10, 0.12, 0.22, 1.1); // 小さい岩の連続（跳ねる）
  flat(2);
  putRock(0, 0.55, 0.62); // 大きな岩（前輪を上げる）
  rocks.marks.push(x - 0.55);
  flat(4);
  rockLine(8, 0.15, 0.28, 1.0);
  flat(2);
  putRock(0, 0.5, 0.5);
  putRock(0.75, 0.4, 0.75); // 2つ重なった岩の段
  rocks.marks.push(x - 0.5);
  flat(4);
  rockLine(7, 0.12, 0.24, 1.1);
  flat(12);

  // ⑦ ステップアップ：高い段差を登る
  const step = obstacle({ id: 'stepup', name: 'ステップアップ', sign: '段差は手前で後傾→前傾', tip: '時速15〜20kmで近づき、段差の1.5mほど手前で後傾＋アクセルで前輪を上げる。前輪が乗ったらすぐ前傾' }, 12);
  step.marks.push(x);
  marshals.push(x - 4);
  wall(0.7, 0.5);
  flat(9);
  step.marks.push(x);
  wall(0.7, 0.5);
  flat(10);
  ease(12, -1.4);
  flat(10);

  // ⑧ キッカー：急角度の小さな踏み切り。前に回りやすい
  const kick = obstacle({ id: 'kicker', name: 'キッカー', sign: 'キッカーは後傾で抑える', tip: '時速40kmくらいで、踏み切りの手前から後傾（↓）。空中で前に回りすぎたらさらに後傾。時速30kmより遅いと先の溝に落ちる' }, 20);
  gates.push({ x: x - 2, kind: 'jump', title: 'MOGURA TIRES', sub: 'KICKER' });
  kicker(2.6, 1.15);
  kick.marks.push(x);
  // 踏み切りの先は溝。飛距離が足りないと落ちて、自力で登り直す
  wall(-1.15 - KICK_DITCH, 0.3);
  flat(KICK_FLOOR);
  ease(KICK_EXIT, KICK_DITCH);
  flat(22);

  // ⑨ ダブル → トリプル：下り坂で勢いがつくので、ブレーキで速さを合わせる
  const triple = obstacle({ id: 'triple', name: 'ダブル＆トリプル', sign: '速さを合わせて飛ぶ（ブレーキも）', tip: '下り坂でブレーキをかけて時速40〜65km（目安50km）に抑えてから飛ぶ。空中では着地の斜面に車体を合わせる' }, 4);
  marshals.push(x + 6);
  ease(36, -9);
  flat(6);
  gates.push({ x: x - 2, kind: 'jump', title: 'SORANE OIL', sub: 'DOUBLE · TRIPLE' });
  const hump = () => {
    kicker(6.5, 2.2);
    triple.marks.push(x);
    ease(7, -2.2);
  };
  hump();
  hump(); // ダブル
  flat(14);
  hump();
  hump();
  hump(); // トリプル
  flat(16);

  // ⑫ 大ジャンプ：長い下り → 大きな踏み切り → 長い滞空 → 遠くの下り坂に着地
  const big = obstacle({ id: 'bigjump', name: '大ジャンプ', sign: '大ジャンプは速さを合わせて', tip: '下りでブレーキを使って時速60kmくらいに合わせて踏み切る。空中で着地の下り坂に車体を合わせる。余裕があれば後傾でバク転（大きな得点）' }, 10);
  const wideFrom = x;
  ease(48, -15);
  flat(8);
  gates.push({ x: x - 2, kind: 'jump', title: 'TENKU AIR FEST', sub: 'GIANT JUMP' });
  ramp(6, 2.7); // 先端の角度は約28°
  big.marks.push(x);
  slowmo.push(x);
  // 踏み切りの先：少し下がった平らな台（飛距離が足りないとここに落ちる）
  wall(-1.5, 0.6);
  flat(BIG_DECK);
  marshals.push(x - 2);
  // 着地の下り坂：飛ぶ線に沿ってだんだん急になる（速さが多少ずれても坂に着地できる）
  seg(30, (t) => -BIG_K * (30 * t) ** 2, 0.5);
  seg(12, (t) => -0.7 * 12 * t, 0.5);
  seg(24, (t) => -0.7 * 24 * (t - (t * t) / 2), 0.5); // 傾きを 0 までなめらかに戻す
  wide.push({ from: wideFrom, to: x - 4, height: 24 });
  flat(30);
  const finish = x;
  flat(60); // ゴール後に止まりきれる長さ
  pts.push([x + 0.5, y + 14]); // 右端の壁

  // 水面の高さ（区間の左端の地面より少し下）
  for (const w of water) w.level = pointY(pts, w.from) - 0.15;

  return {
    // v1：最初の9障害物。v2：丸太ゾーン・ロックガーデン・大ジャンプを足した（地形を変えたら上げる）
    id: courseId('ridge-trial', 2),
    baseId: 'ridge-trial',
    version: 2,
    name: '尾根の試練',
    // 正しい操作（ノークラッシュ）が約118秒。金は少しのミスなら届くくらい
    medals: { gold: 130, silver: 150, bronze: 180 },
    points: pts,
    surfaces,
    water,
    start: 0,
    finish,
    gates: [{ x: 4, kind: 'start', title: 'RIDGE CUP 2026', sub: 'ROUND 1 · START' }, ...gates, { x: finish, kind: 'finish', title: 'FINISH', sub: 'RIDGE CUP 2026' }],
    marshals,
    obstacles,
    props,
    wide,
    slowmo,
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
