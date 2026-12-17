// コース2「けものみちの森」：森の中を縫って走る、泥の多いコース。
// 木の根の段差・泥の下りと深い泥だまり・轍・倒木・小川の渡河・岩と根の登り・沢のジャンプ。
// 動物（イノシシ・シカ）がコースを横切る場所があり、ぶつかると失速してよろける（クラッシュはしない）。

import { courseId, type CourseData } from './types';
import { courseBuilder } from './builder';

function build(): CourseData {
  const b = courseBuilder(4711);
  const { pts, flat, ease, bumps, ramp, wall, log, putLog, putRock, obstacle, rockLine } = b;
  const { obstacles, gates, marshals, surfaces, water } = b;
  const crossings: NonNullable<CourseData['crossings']> = [];
  const animals: NonNullable<CourseData['animals']> = [];
  const monkey: NonNullable<CourseData['monkey']> = [];
  const mud = (from: number, to: number) => surfaces.push({ from, to, type: 'mud' });

  // スタート左の壁
  pts.push([-41, 12], [-40.5, 0]);
  flat(50);
  animals.push({ kind: 'deer', x: 20, depth: 0.7, act: 'idle' }, { kind: 'monkey', x: 34, depth: 0.5, act: 'idle' });
  ease(12, 1);
  ease(12, -1);
  flat(8);

  // ① 木の根の段差：低い段差が3つ続く登り
  const roots = obstacle({ id: 'f-roots', name: '木の根の段差', sign: '木の根は\n前輪を上げる', tip: '時速15〜20kmで近づき、段差の1.3mほど手前で後傾＋アクセルで前輪を上げ、前輪が乗ったら前傾。速すぎると段差で跳ねる' }, 20);
  for (let i = 0; i < 3; i++) {
    roots.marks.push(b.x);
    wall(0.42, 0.3);
    log(0.12, 0.4); // 根のこぶ
    flat(6.5);
  }
  ease(10, -1.26);
  flat(12);

  // ② 泥の下りと深い泥だまり：下りで勢いがつきすぎると泥だまりで止まる・出口の泥の土手で空転する
  const pit = obstacle({ id: 'f-mudpit', name: '泥の下りと泥だまり', sign: '泥だまりは\n開けすぎない', tip: '下りは時速20〜30kmに抑えて泥だまりに入り、中ではアクセルを開け閉めして空転させない。出口の土手は前傾' }, 18);
  const m0 = b.x;
  ease(18, -4);
  flat(3);
  const p0 = b.x;
  ease(2, -0.9);
  flat(9);
  pit.marks.push(b.x);
  ease(3, 0.9);
  water.push({ from: p0, to: b.x, level: 0, mud: true });
  animals.push({ kind: 'hippo', x: p0 + 6.5, depth: 0.05, act: 'pop' });
  ease(9, 2.2); // 出口の泥の土手
  mud(m0, b.x);
  flat(14);

  // ③ 轍：泥の中の不揃いなデコボコ
  const ruts = obstacle({ id: 'f-ruts', name: '轍（わだち）', sign: '轍は\n速さを抑えて', tip: '時速15〜30kmに抑え、アクセルは開け閉め。全開だとデコボコで跳ねて前から落ちる' }, 14);
  const r0 = b.x;
  ruts.marks.push(b.x);
  bumps(4, 3.1, 0.5);
  bumps(3, 2.4, 0.35);
  bumps(4, 3.4, 0.55);
  ruts.marks.push(b.x);
  mud(r0 - 1, b.x + 1);
  flat(14);
  // イノシシが横切る（時速55kmより速いとぶつかる。少し緩めればイノシシの後ろを通れる）
  flat(10);
  crossings.push({ kind: 'boar', x: b.x + 14, trigger: b.x - 8 });
  flat(30);

  // ④ 倒木：大きな倒木と、その奥の小さな倒木
  const fallen = obstacle({ id: 'f-fallen', name: '倒木', sign: '倒木は\n手前で前輪を上げる', tip: '時速15kmくらいでゆっくり近づき、倒木の1.3mほど手前で後傾＋アクセルで前輪を上げる。前輪が乗ったら前傾' }, 10);
  putLog(0.5, 0.28);
  fallen.marks.push(b.x + 0.15);
  flat(9);
  putLog(0.3, 0.24);
  fallen.marks.push(b.x);
  flat(14);

  // ⑤ 小川の渡河：土手を下りて浅い川へ。川の中に岩、出口は急な土手
  const stream = obstacle({ id: 'f-stream', name: '小川の渡河', sign: '川は\n一定の速さで', tip: '時速15〜20kmで土手を下り、川の中の岩は後傾で前輪を軽くして越える。出口の急な土手はアクセルを開けて前傾' }, 14);
  ease(4, -1.4);
  const s0 = b.x;
  flat(3);
  putRock(0, 0.3, 0.28);
  flat(4);
  stream.marks.push(b.x);
  putRock(0, 0.34, 0.32);
  flat(5);
  ease(4, 1.6); // 出口の土手
  water.push({ from: s0 - 1.5, to: b.x - 1.2, level: 0 });
  surfaces.push({ from: s0, to: b.x - 2, type: 'water' });
  animals.push({ kind: 'hippo', x: s0 + 9, depth: 0.15, act: 'pop' }, { kind: 'elephant', x: s0 + 14, depth: 0.55, act: 'spray' });
  flat(14);

  // ── サルのターザン区間：森の中のゆるいうねり（大きなジャンプはない） ──
  const trail = obstacle({ id: 'f-trail', name: '森の小道', tip: 'ゆるいうねりが続く。時速40〜50kmで流してよい。頭上のサルがツタを渡って追いかけてくる' }, 6);
  const mk0 = b.x - 6;
  trail.marks.push(b.x);
  for (let i = 0; i < 5; i++) {
    ease(10, 0.8);
    ease(10, -0.8);
  }
  flat(10);
  // サイが奥を並走する平らな区間
  const rh = b.x;
  flat(50);
  animals.push({ kind: 'rhino', x: rh - 10, depth: 0.45, act: 'run', to: b.x + 10 });
  monkey.push({ from: mk0, to: b.x });
  animals.push({ kind: 'monkey', x: mk0 + 30, depth: 0.6, act: 'idle' }, { kind: 'deer', x: mk0 + 70, depth: 0.8, act: 'walk' });
  flat(8);

  // ⑥ 長い泥の登り
  const mclimb = obstacle({ id: 'f-mudclimb', name: '長い泥の登り', sign: '泥の登りは\nポンポン開ける', tip: '手前で時速35〜40kmまで勢いをつけ、坂ではアクセルを開け閉め（ポンポン）して空転させない。前輪が浮いたら前傾' }, 26);
  mclimb.marks.push(b.x);
  const mc0 = b.x - 4;
  ease(30, 6.5);
  flat(6);
  mud(mc0, b.x);
  ease(12, -6.5);
  flat(12);

  // ⑦ 沢のジャンプ：沢を飛び越えて、下りの土手に着地
  const gully = obstacle({ id: 'f-gully', name: '沢のジャンプ', sign: '沢は\n速さを合わせて飛ぶ', tip: '時速40〜45kmで踏み切り、空中で車体を下りの土手に合わせる。遅いと沢に落ちて、自力で登り直す' }, 24);
  gates.push({ x: b.x - 2, kind: 'jump', title: 'MORINO DRINK', sub: 'GULLY JUMP' });
  ramp(4.5, 1.5);
  gully.marks.push(b.x);
  wall(-2.6, 0.4); // 沢
  const g0 = b.x;
  flat(2.5);
  ease(3.5, 1.1);
  water.push({ from: g0 - 0.2, to: b.x - 2.5, level: 0 });
  ease(16, -4.5); // 着地の下り土手
  flat(16);
  // シカが横切る（沢のジャンプの勢いのままだとぶつかる。少し緩めればシカの後ろを通れる）
  crossings.push({ kind: 'deer', x: b.x + 2, trigger: b.x - 20 });
  flat(14);

  // ⑧ 岩と根の登り
  const rr = obstacle({ id: 'f-rockroot', name: '岩と根の登り', sign: '岩は\n前輪を軽く', tip: '時速15kmくらいを保ち、少し後傾して前輪を軽くする。大きな岩と根の段差は後傾＋アクセルで前輪を上げ、乗ったら前傾' }, 12);
  rockLine(7, 0.12, 0.22, 1.1);
  flat(2);
  rr.marks.push(b.x);
  wall(0.45, 0.3);
  flat(5);
  rockLine(6, 0.14, 0.26, 1.0);
  flat(2);
  putRock(0, 0.5, 0.55);
  rr.marks.push(b.x - 0.5);
  flat(5);
  rr.marks.push(b.x);
  wall(0.45, 0.3);
  flat(12);
  ease(10, -0.9);
  flat(12);

  // ⑨ 倒木の段：倒木を積んだ高い段を2回登る
  const ls = obstacle({ id: 'f-logstep', name: '倒木の段', sign: '高い段は\n後傾→前傾', tip: '時速15〜20kmで近づき、段の1.5mほど手前で後傾＋アクセルで前輪を上げる。前輪が乗ったらすぐ前傾' }, 12);
  ls.marks.push(b.x);
  wall(0.68, 0.5);
  flat(9);
  ls.marks.push(b.x);
  wall(0.68, 0.5);
  flat(10);
  ease(12, -1.36);
  flat(14);

  // ⑩ 森の下りのダブル：下りで勢いがつくので、ブレーキで速さを合わせて2連続のこぶを飛ぶ
  const dbl = obstacle({ id: 'f-double', name: '下りのダブル', sign: 'ブレーキで\n速さを合わせる', tip: '下り坂でブレーキをかけて時速40〜55kmに抑えてから飛ぶ。空中では着地の斜面に車体を合わせる' }, 4);
  marshals.push(b.x + 4);
  ease(30, -8);
  flat(6);
  gates.push({ x: b.x - 2, kind: 'jump', title: 'KOMOREBI CUP', sub: 'FOREST DOUBLE' });
  for (let i = 0; i < 2; i++) {
    b.kicker(6, 2);
    dbl.marks.push(b.x);
    ease(7, -2);
  }
  flat(16);

  // ⑪ 最後の泥の轍と、ゴール前のテーブルトップ
  const fin = obstacle({ id: 'f-final', name: 'ゴール前のテーブルトップ', sign: '台の上に\n着地する', tip: '泥の轍は時速20〜30kmで抜け、テーブルトップは時速35〜45kmで飛んで台の上か下りに着地する' }, 12);
  const f0 = b.x;
  bumps(4, 3, 0.4);
  mud(f0 - 1, b.x + 1);
  flat(16);
  ramp(4, 1.3);
  fin.marks.push(b.x);
  flat(6);
  ease(8, -1.3);
  flat(20);
  const finish = b.x;
  animals.push({ kind: 'monkey', x: finish + 6, depth: 0.4, act: 'idle' }, { kind: 'elephant', x: finish + 24, depth: 0.8, act: 'idle' });
  flat(60);
  pts.push([b.x + 0.5, b.y + 14]); // 右端の壁

  b.settleWater();
  // 深い泥だまりは土手の高さまで（浅い水たまりより深い）
  for (const w of water) if (w.mud) w.level += 0.05;

  return {
    // v1：最初の形（地形を変えたら上げる）
    id: courseId('forest-trail', 1),
    baseId: 'forest-trail',
    version: 1,
    name: 'けものみちの森',
    theme: 'forest',
    // 正しい操作（ノークラッシュ）が約137秒。尾根の試練と同じ割合（金は少しのミスなら届くくらい）
    medals: { gold: 155, silver: 180, bronze: 215 },
    points: pts,
    surfaces,
    water,
    start: 0,
    finish,
    gates: [{ x: 4, kind: 'start', title: 'FOREST RUN 2026', sub: 'ROUND 2 · START' }, ...gates, { x: finish, kind: 'finish', title: 'FINISH', sub: 'FOREST RUN 2026' }],
    marshals,
    obstacles,
    props: b.props,
    wide: [],
    slowmo: [],
    crossings,
    animals,
    monkey,
  };
}

export const forestCourse = build();
