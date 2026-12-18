// コース3「夕陽の砂丘ラリー」：夕暮れの砂漠を走るラリー。
// 砂は沈んで失速し、開けすぎると後輪が砂を掘って進まない（アクセルの加減が大事）。砂ぼこりがたくさん舞う。
// 砂丘のうねり・砂の急な登り・岩場・涸れ川・遺跡の石段・最後に大砂丘のジャンプ。

import { courseId, type CourseData } from './types';
import { courseBuilder } from './builder';

function build(): CourseData {
  const b = courseBuilder(8128);
  const { pts, flat, ease, bumps, ramp, wall, putRock, obstacle, rockLine } = b;
  const { obstacles, gates, marshals, surfaces } = b;
  const sand = (from: number, to: number) => surfaces.push({ from, to, type: 'sand' });

  // スタート左の壁
  pts.push([-41, 12], [-40.5, 0]);
  flat(50);
  ease(12, 1);
  ease(12, -1);
  flat(8);

  // ① 砂丘のうねり：砂の上の大きなうねり。開けすぎると掘って失速する
  const dunes = obstacle({ id: 'd-dunes', name: '砂丘のうねり', sign: '砂は\nアクセルを加減', tip: '時速35〜40kmで流し、アクセルは開け閉めして後輪を空転させない。開けっぱなしだと砂を掘って失速する' }, 14);
  const s0 = b.x;
  dunes.marks.push(b.x);
  for (let i = 0; i < 3; i++) {
    ease(14, 2.2);
    ease(14, -2.2);
  }
  sand(s0, b.x);
  flat(14);

  // ② 砂の急な登り：勢いをつけて、開け閉めで登りきる。上から下りる
  const climb = obstacle({ id: 'd-climb', name: '砂の急な登り', sign: '砂の登りは\nポンポン開ける', tip: '手前で時速35〜40kmまで勢いをつけ、坂ではアクセルを開け閉め（ポンポン）して空転させない。前輪が浮いたら前傾' }, 26);
  climb.marks.push(b.x);
  const c0 = b.x - 4;
  ease(26, 6);
  flat(6);
  ease(14, -6);
  sand(c0, b.x);
  flat(14);

  // 流砂ゾーン：やわらかい砂。遅いと沈んで飲み込まれる。勢いを保ち、アクセルを開けて後傾（前輪を浮かせ気味）で抜ける
  const qs = obstacle({ id: 'd-quicksand', name: '流砂ゾーン', sign: '流砂注意！\n止まるな', tip: '手前の固い助走路で時速40km以上に上げ、アクセルを開けたまま少し後傾して前輪を浮かせ気味に走り抜ける。止まると沈んで飲み込まれる' }, 30);
  const q0 = b.x;
  qs.marks.push(b.x);
  b.seg(26, (t) => 0.06 * Math.sin(t * Math.PI * 6), 0.5); // 表面が少しうねる
  surfaces.push({ from: q0, to: b.x, type: 'quicksand' });
  qs.marks.push(b.x);
  flat(14);

  // ③ 岩場：固い岩の地面に転がる岩（砂ではない）
  const rocks = obstacle({ id: 'd-rocks', name: '岩場', sign: '岩は\n前輪を軽く', tip: '時速15kmくらいを保ち、少し後傾して前輪を軽くする。大きな岩は後傾＋アクセルで前輪を上げ、乗ったら前傾' }, 12);
  rockLine(8, 0.14, 0.26, 1.0);
  flat(2);
  putRock(0, 0.5, 0.5);
  rocks.marks.push(b.x - 0.5);
  flat(6);
  rockLine(6, 0.14, 0.24, 1.0);
  flat(14);

  // ④ 涸れ川：土手を下りて、砂の川底（岩が点々）を渡り、出口の段を登る
  const wash = obstacle({ id: 'd-wash', name: '涸れ川', sign: '川底の砂は\n一定の速さで', tip: '時速15〜20kmで土手を下り、川底の砂はアクセルを一定に。岩と出口の段は後傾＋アクセルで前輪を上げる' }, 12);
  ease(5, -1.6);
  const w0 = b.x;
  flat(4);
  putRock(0, 0.3, 0.26);
  flat(6);
  wash.marks.push(b.x);
  putRock(0, 0.32, 0.3);
  flat(6);
  // 川底は砂と砂利：岩のまわりと出口の段の手前は固い砂利（砂の中の岩では前輪が上がらず、空転しやすいバイクは動けなくなる）
  sand(w0 - 1, w0 + 2.5);
  sand(w0 + 5.5, w0 + 8.5);
  wash.marks.push(b.x);
  wall(0.5, 0.3); // 出口の段
  ease(5, 1.1);
  flat(14);

  // ⑤ 遺跡の石段：崩れた遺跡の石段を3段登り、ゆるい坂で下りる
  const ruins = obstacle({ id: 'd-ruins', name: '遺跡の石段', sign: '石段は\n後傾→前傾', tip: '時速15〜20kmで近づき、段の1.5mほど手前で後傾＋アクセルで前輪を上げる。前輪が乗ったらすぐ前傾' }, 12);
  for (let i = 0; i < 3; i++) {
    ruins.marks.push(b.x);
    wall(0.55, 0.35);
    flat(7);
  }
  ease(14, -1.65);
  flat(14);

  // ⑥ 砂のうねり（小）：細かい砂のこぶが続く
  const ripples = obstacle({ id: 'd-ripples', name: '風紋のこぶ', tip: '時速25〜35kmに抑えて、アクセルは開け閉め。全開だとこぶで跳ねて前から落ちる' }, 10);
  const r0 = b.x;
  ripples.marks.push(b.x);
  bumps(5, 3.4, 0.45);
  bumps(4, 2.8, 0.35);
  sand(r0, b.x);
  flat(20);

  // ⑦ 大砂丘のジャンプ：固く締まった下りの助走路で速さをつけ、砂丘の頂上の踏み切りから飛ぶ。向こう側の長い砂の下りに着地する
  const big = obstacle({ id: 'd-bigdune', name: '大砂丘のジャンプ', sign: '大砂丘は\n速さを合わせて', tip: '固い下りの助走路でブレーキを使って時速60kmくらいに合わせて踏み切る。空中では砂丘の下りに車体を合わせる' }, 10);
  const wide0 = b.x;
  ease(48, -15);
  flat(8);
  gates.push({ x: b.x - 2, kind: 'jump', title: 'SUNSET RALLY', sub: 'BIG DUNE JUMP' });
  ramp(6, 2.7);
  big.marks.push(b.x);
  b.slowmo.push(b.x);
  // 踏み切りの先：少し下がった頂上（飛距離が足りないとここに落ちる）
  wall(-1.5, 0.6);
  flat(8.8);
  marshals.push(b.x - 2);
  // 着地の砂丘の下り：飛ぶ線に沿ってだんだん急になる（速さが多少ずれても坂に着地できる）
  const land = b.x;
  b.seg(30, (t) => -0.01167 * (30 * t) ** 2, 0.5);
  b.seg(12, (t) => -0.7 * 12 * t, 0.5);
  b.seg(24, (t) => -0.7 * 24 * (t - (t * t) / 2), 0.5);
  sand(land, b.x - 10);
  b.wide.push({ from: wide0, to: b.x - 4, height: 24 });
  flat(20);

  // ⑧ ゴール前の砂のこぶ
  const fin = obstacle({ id: 'd-final', name: 'ゴール前の砂のこぶ', tip: '時速25〜35kmで、アクセルを開け閉めして抜ける' }, 10);
  const f0 = b.x;
  bumps(4, 3, 0.4);
  sand(f0 - 1, b.x + 1);
  fin.marks.push(b.x);
  flat(26);
  const finish = b.x;
  flat(60);
  pts.push([b.x + 0.5, b.y + 14]); // 右端の壁

  return {
    // v1：最初の形／v2：流砂ゾーンを追加（地形を変えたら上げる）
    id: courseId('desert-rally', 2),
    baseId: 'desert-rally',
    version: 2,
    name: '夕陽の砂丘ラリー',
    theme: 'desert',
    // 正しい操作（ノークラッシュ）が約77秒。尾根・森と同じ割合（金 1.13倍・銀 1.31倍・銅 1.57倍）
    medals: { gold: 92, silver: 106, bronze: 126 }, // v2：流砂ゾーンのぶん5秒ずつ延ばした
    points: pts,
    surfaces,
    water: b.water,
    start: 0,
    finish,
    gates: [{ x: 4, kind: 'start', title: 'SUNSET RALLY 2026', sub: 'ROUND 3 · START' }, ...gates, { x: finish, kind: 'finish', title: 'FINISH', sub: 'SUNSET RALLY 2026' }],
    marshals,
    obstacles,
    props: b.props,
    wide: b.wide,
    slowmo: b.slowmo,
  };
}

export const desertCourse = build();
