import { FRONT_AXIS, GEO } from '../physics/bike';
import { BIKES, type BikeLook } from '../data/bikes';
import type { Terrain } from '../physics/terrain';
import type { Surface } from '../data/courses/test';
import { drawRiderFar, drawRiderNear, text, NUM_FONT, type RiderJoints } from './rider';
import { makeRng } from '../game/rng';

/** 補間済みのバイクの姿勢（描画用） */
export interface BikePose {
  cx: number; cy: number; ca: number; // 車体
  rx: number; ry: number; ra: number; // 後輪
  fx: number; fy: number; fa: number; // 前輪
  rearSpin: number; frontSpin: number; // 角速度
  lean: number;
  squat: number;
}

const SKY_TOP = '#5f9bd0';
const SKY_HORIZON = '#f2dcb8';
const HILLS = [
  { par: 0.06, base: 0.52, amp: 0.13, freq: 0.006, color: '#a7b9cc' },
  { par: 0.16, base: 0.62, amp: 0.1, freq: 0.014, color: '#7f9a92' },
  { par: 0.34, base: 0.72, amp: 0.08, freq: 0.03, color: '#5c7a5e' },
];

/** 空と遠景（画面座標）。par＝カメラに対する動きの割合 */
export function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, camX: number, camY: number, ppm: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, SKY_TOP);
  g.addColorStop(0.75, SKY_HORIZON);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // 太陽（左上）。パーティクルの明るい側もこちらに合わせている
  const sx = w * 0.22;
  const sy = h * 0.2;
  const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.35);
  sun.addColorStop(0, 'rgba(255,248,225,0.95)');
  sun.addColorStop(0.12, 'rgba(255,240,200,0.6)');
  sun.addColorStop(1, 'rgba(255,230,190,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  const step = Math.max(4, w / 120);
  for (const L of HILLS) {
    const off = -camY * L.par * ppm * 0.5;
    ctx.fillStyle = L.color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let sx2 = 0; sx2 <= w + step; sx2 += step) {
      const wx = (sx2 - w / 2) / ppm + camX * L.par;
      const n = Math.sin(wx * L.freq * 6.28) * 0.6 + Math.sin(wx * L.freq * 2.1 * 6.28 + 1.3) * 0.3 + Math.sin(wx * L.freq * 5.3 * 6.28 + 4) * 0.1;
      ctx.lineTo(sx2, h * (L.base - L.amp * n) + off);
    }
    ctx.lineTo(w, h);
    ctx.fill();
  }
}

const SURF: Record<Surface, { band: string; top: string }> = {
  hard: { band: '#b88857', top: '#e0b682' },
  mud: { band: '#5e4129', top: '#7d5a3c' },
  water: { band: '#6d5a46', top: '#8a7560' },
  sand: { band: '#d9a96c', top: '#f3cf96' },
  quicksand: { band: '#b07a46', top: '#e2b27a' },
};
// 地面の中の色（上・中・下）
const GROUND = { ridge: ['#8f6542', '#5b3f2b', '#2c1f17'], forest: ['#5e4632', '#3b2b1f', '#1c140e'], desert: ['#b5763f', '#7c4a2a', '#3a2218'] };
// 砂漠：夕日に染まった赤い土と、明るい砂
const SURF_DESERT: Record<Surface, { band: string; top: string }> = {
  hard: { band: '#a8653a', top: '#d08a52' },
  mud: { band: '#6e4428', top: '#8a5a38' },
  water: { band: '#7a5a40', top: '#9a7656' },
  sand: { band: '#e0a868', top: '#ffd9a0' },
  quicksand: { band: '#9c5f30', top: '#f0b878' }, // 少し濃く、つやのある流砂
};
// 森：黒っぽい土と、表面の苔
const SURF_FOREST: Record<Surface, { band: string; top: string }> = {
  hard: { band: '#5a4430', top: '#7da244' },
  mud: { band: '#3f2b1c', top: '#5e4430' },
  water: { band: '#4a3e30', top: '#6a5a46' },
  sand: { band: '#8a7050', top: '#b09070' },
  quicksand: { band: '#6a5038', top: '#9a7a58' },
};

export function drawTerrain(ctx: CanvasRenderingContext2D, t: Terrain, minX: number, maxX: number, bottom: number, top: number) {
  const i0 = Math.max(0, t.index(minX) - 1);
  const i1 = Math.min(t.xs.length - 1, t.index(maxX) + 2);
  const path = new Path2D();
  path.moveTo(t.xs[i0], bottom);
  for (let i = i0; i <= i1; i++) path.lineTo(t.xs[i], t.ys[i]);
  path.lineTo(t.xs[i1], bottom);
  path.closePath();
  const theme = t.course.theme ?? 'ridge';
  const surf = theme === 'forest' ? SURF_FOREST : theme === 'desert' ? SURF_DESERT : SURF;
  const fill = GROUND[theme];
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, fill[0]);
  g.addColorStop(0.5, fill[1]);
  g.addColorStop(1, fill[2]);
  ctx.fillStyle = g;
  ctx.fill(path);

  // 表面の明るい縁取り（地面の内側だけに描く）
  ctx.save();
  ctx.clip(path);
  ctx.lineJoin = 'round';
  const stroke = (from: number, to: number, s: Surface) => {
    const a = Math.max(i0, t.index(from));
    const b = Math.min(i1, t.index(to) + 1);
    if (b <= a) return;
    ctx.beginPath();
    ctx.moveTo(t.xs[a], t.ys[a]);
    for (let i = a + 1; i <= b; i++) ctx.lineTo(t.xs[i], t.ys[i]);
    ctx.strokeStyle = surf[s].band;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.strokeStyle = surf[s].top;
    ctx.lineWidth = 0.14;
    ctx.stroke();
  };
  stroke(minX - 1, maxX + 1, 'hard');
  for (const s of t.course.surfaces) if (s.to > minX && s.from < maxX) stroke(s.from, s.to, s.type);
  ctx.restore();
}

/** 水たまり。front=true のときはバイクの手前に半透明で重ねる */
export function drawWater(ctx: CanvasRenderingContext2D, t: Terrain, minX: number, maxX: number, time: number, front: boolean) {
  for (const w of t.course.water) {
    if (w.to < minX || w.from > maxX) continue;
    ctx.beginPath();
    ctx.moveTo(w.from, w.level);
    // 水面のさざ波
    for (let x = w.from; x <= w.to; x += 0.5) ctx.lineTo(x, w.level + Math.sin(x * 2.1 + time * 3) * 0.025);
    ctx.lineTo(w.to, w.level);
    for (let i = t.index(w.to); i >= t.index(w.from); i--) ctx.lineTo(t.xs[i], Math.min(w.level, t.ys[i]));
    ctx.closePath();
    // 深い泥だまりは茶色く濁らせる
    ctx.fillStyle = w.mud ? (front ? 'rgba(150,112,72,0.6)' : 'rgba(118,84,52,0.97)') : front ? 'rgba(120,180,215,0.38)' : 'rgba(40,90,125,0.9)';
    ctx.fill();
    if (front) {
      ctx.beginPath();
      ctx.moveTo(w.from, w.level);
      for (let x = w.from; x <= w.to; x += 0.5) ctx.lineTo(x, w.level + Math.sin(x * 2.1 + time * 3) * 0.025);
      ctx.strokeStyle = w.mud ? 'rgba(205,170,125,0.9)' : 'rgba(235,248,255,0.8)';
      ctx.lineWidth = 0.05;
      ctx.stroke();
    }
  }
}

// ───────── バイクとライダー ─────────

type V = { x: number; y: number };
const v = (x: number, y: number): V => ({ x, y });
const add = (a: V, b: V, k = 1): V => v(a.x + b.x * k, a.y + b.y * k);

function line(ctx: CanvasRenderingContext2D, a: V, b: V, w: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function poly(ctx: CanvasRenderingContext2D, pts: number[], color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
  ctx.fill();
}

function drawWheel(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, spin: number) {
  const R = GEO.wheelR;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#1c1c1f';
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.fill();
  // ブロックタイヤの山（回転が見える）
  ctx.rotate(ang);
  ctx.fillStyle = '#2d2d31';
  for (let i = 0; i < 20; i++) {
    ctx.rotate((Math.PI * 2) / 20);
    ctx.fillRect(R - 0.035, -0.025, 0.05, 0.05);
  }
  ctx.fillStyle = '#3a3a3f';
  ctx.beginPath();
  ctx.arc(0, 0, R - 0.06, 0, Math.PI * 2);
  ctx.fill();
  const fast = Math.min(1, Math.max(0, (Math.abs(spin) - 12) / 25));
  // スポーク。速く回ると残像の円盤になる
  ctx.strokeStyle = `rgba(200,205,212,${0.9 - fast * 0.7})`;
  ctx.lineWidth = 0.012;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.moveTo(Math.cos(a) * 0.05, Math.sin(a) * 0.05);
    ctx.lineTo(Math.cos(a + 0.3) * 0.27, Math.sin(a + 0.3) * 0.27);
  }
  ctx.stroke();
  if (fast > 0) {
    ctx.fillStyle = `rgba(170,175,185,${fast * 0.35})`;
    ctx.beginPath();
    ctx.arc(0, 0, 0.27, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#c9ced6';
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  ctx.arc(0, 0, 0.275, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#8d939c';
  ctx.beginPath();
  ctx.arc(0, 0, 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// 車体の見た目はバイクごと（src/data/bikes.ts）
const DEFAULT_LOOK: BikeLook = BIKES.trail.look;

/** バイクとライダー。rider は車体ローカル座標の関節位置、dirt は泥の汚れ (0〜1)、num はゼッケン番号（空なら番号なし） */
export function drawBike(ctx: CanvasRenderingContext2D, p: BikePose, rider: RiderJoints, dirt: number, look: BikeLook = DEFAULT_LOOK, num = '') {
  const BODY = look.body;
  const dy = look.seatY - 0.45; // シートとリアフェンダーの高さ（モトクロッサーは高い）
  drawWheel(ctx, p.rx, p.ry, p.ra, p.rearSpin);
  drawWheel(ctx, p.fx, p.fy, p.fa, p.frontSpin);

  ctx.save();
  ctx.translate(p.cx, p.cy);
  ctx.rotate(p.ca);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // ホイール位置を車体ローカルへ
  const c = Math.cos(-p.ca);
  const s = Math.sin(-p.ca);
  const local = (x: number, y: number) => v((x - p.cx) * c - (y - p.cy) * s, (x - p.cx) * s + (y - p.cy) * c);
  const ra = local(p.rx, p.ry);
  const fa = local(p.fx, p.fy);

  drawRiderFar(ctx, rider);

  // スイングアームとリアサス（縮みに合わせて伸び縮み）
  const pivot = GEO.pivot;
  line(ctx, pivot, ra, 0.075, '#4a4f57');
  const link = add(pivot, v(ra.x - pivot.x, ra.y - pivot.y), 0.38);
  drawShock(ctx, GEO.shockTop, link);

  // フレーム・エンジン・マフラー
  line(ctx, v(GEO.head.x, GEO.head.y - 0.05), v(0.16, -0.2), 0.05, '#9aa2ad');
  line(ctx, v(GEO.head.x, GEO.head.y - 0.02), v(-0.14, 0.24), 0.05, '#9aa2ad');
  line(ctx, v(-0.14, 0.24), v(-0.16, -0.08), 0.05, '#9aa2ad');
  poly(ctx, [-0.18, 0.06, 0.22, 0.1, 0.3, -0.16, 0.04, -0.27, -0.19, -0.17], '#3b3f46');
  poly(ctx, [-0.08, 0.02, 0.14, 0.04, 0.18, -0.12, -0.04, -0.17], '#555b64');
  ctx.strokeStyle = '#7d8590';
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.moveTo(0.22, 0.0);
  ctx.quadraticCurveTo(0.1, -0.3, -0.25, 0.05);
  ctx.lineTo(-0.45, 0.2);
  ctx.stroke();
  poly(ctx, [-0.38, 0.24, -0.78, 0.33, -0.8, 0.22, -0.4, 0.14], '#5e646d');

  // 外装（リアフェンダー・サイドカバー・シート・タンク）
  poly(ctx, [-0.05, 0.38 + dy * 0.5, -0.62, 0.43 + dy, -0.95, 0.47 + dy * 1.6, -0.9, 0.4 + dy * 1.4, -0.5, 0.27, -0.1, 0.2], look.plastic);
  if (look.light) {
    // ナンバープレートとテールランプ（リアフェンダーの先）
    poly(ctx, [-0.86, 0.4 + dy * 1.4, -0.98, 0.38 + dy * 1.4, -0.98, 0.22 + dy, -0.86, 0.24 + dy], '#d9dde2');
    line(ctx, v(-0.95, 0.44 + dy * 1.5), v(-0.99, 0.43 + dy * 1.5), 0.05, '#d8332a');
  }
  poly(ctx, [-0.12, 0.36 + dy * 0.5, -0.48, 0.38 + dy, -0.42, 0.24, -0.12, 0.22], BODY);
  if (num) {
    // 横のゼッケン（サイドカバーの白い板）
    const sc = v(-0.29, 0.3 + dy * 0.4);
    ctx.save();
    ctx.translate(sc.x, sc.y);
    ctx.rotate(0.04);
    ctx.fillStyle = look.plastic;
    ctx.beginPath();
    ctx.roundRect(-0.115, -0.055, 0.23, 0.11, 0.025);
    ctx.fill();
    ctx.restore();
    text(ctx, num, sc, 0.04, 0.09, '#1f2c45', `400 9px ${NUM_FONT}`, 0.2);
  }
  line(ctx, v(0.12, 0.45 + dy * 0.6), v(-0.55, 0.46 + dy), look.tank === 'round' ? 0.095 : 0.075, '#26282c');
  if (look.tank === 'round') {
    // 丸くて大きいタンク（トレール）
    ctx.fillStyle = BODY;
    ctx.beginPath();
    ctx.ellipse(0.22, 0.38, 0.27, 0.15, -0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = look.dark;
    ctx.beginPath();
    ctx.ellipse(0.24, 0.32, 0.16, 0.07, -0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(0.18, 0.45, 0.1, 0.03, -0.28, 0, Math.PI * 2);
    ctx.fill();
  } else {
    poly(ctx, [0.44, 0.47, 0.08, 0.5 + dy * 0.4, -0.02, 0.36, 0.16, 0.16, 0.4, 0.26], BODY);
    poly(ctx, [0.36, 0.33, 0.18, 0.2, 0.12, 0.26, 0.3, 0.4], look.dark);
  }

  // フロントフォーク：インナー（細い銀）がアウター（太い）に出入りして沈み込みが見える
  const A = FRONT_AXIS;
  const H = GEO.head;
  // 大きな着地で一瞬ストロークを越えても、インナーがヘッドを突き抜けて見えないように
  const lower = Math.min(0.44, Math.hypot(H.x - fa.x, H.y - fa.y) - 0.04);
  line(ctx, fa, add(fa, A, lower), 0.045, '#d8dde3');
  line(ctx, add(H, A, 0.02), add(H, A, -0.42), 0.075, '#c8a24a');
  line(ctx, fa, add(fa, A, 0.06), 0.06, '#3e434a');
  // フロントフェンダー（ホイールと一緒に動く）
  const fe = add(fa, A, GEO.wheelR + 0.07);
  const px = A.y;
  const py = -A.x; // フォークに垂直（前向き）
  ctx.strokeStyle = look.plastic;
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(fe.x - px * 0.28, fe.y - py * 0.28 - 0.03);
  ctx.quadraticCurveTo(fe.x + px * 0.05, fe.y + py * 0.05 + 0.04, fe.x + px * 0.32, fe.y + py * 0.32 - 0.05);
  ctx.stroke();
  if (look.light) {
    // ヘッドライト（ゼッケンの代わり）とハンドガード
    poly(ctx, [0.5, 0.58, 0.64, 0.5, 0.6, 0.27, 0.47, 0.33], look.dark);
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath();
    ctx.ellipse(0.585, 0.42, 0.045, 0.07, -0.35, 0, Math.PI * 2);
    ctx.fill();
  } else {
    poly(ctx, [0.5, 0.56, 0.62, 0.48, 0.58, 0.28, 0.47, 0.34], look.plastic); // 前のゼッケン
    if (num) text(ctx, num, v(0.543, 0.415), -0.14, 0.075, '#1f2c45', `400 7.5px ${NUM_FONT}`, 0.1);
  }
  line(ctx, H, GEO.bar, 0.04, '#33373d');
  line(ctx, v(GEO.bar.x - 0.04, GEO.bar.y), v(GEO.bar.x + 0.05, GEO.bar.y + 0.01), 0.05, '#222');
  if (look.light) line(ctx, v(GEO.bar.x + 0.02, GEO.bar.y + 0.02), v(GEO.bar.x + 0.12, GEO.bar.y - 0.04), 0.05, look.plastic);

  // 車体の泥汚れ（フェンダーとサイドカバー）
  if (dirt > 0.01) {
    ctx.globalAlpha = Math.min(0.8, dirt);
    ctx.fillStyle = '#5b3d24';
    poly(ctx, [-0.55, 0.41 + dy, -0.95, 0.47 + dy * 1.6, -0.9, 0.4 + dy * 1.4, -0.5, 0.3], '#5b3d24');
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.arc(-0.15 - i * 0.05, 0.28 + ((i * 37) % 9) * 0.01, 0.015 + (i % 3) * 0.01, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawRiderNear(ctx, rider, dirt, Math.sin(p.ca * 3), num);
  ctx.restore();
}

/** リアサス：コイルの巻きが縮みに合わせて詰まる */
function drawShock(ctx: CanvasRenderingContext2D, top: V, bot: V) {
  const dx = bot.x - top.x;
  const dy = bot.y - top.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  line(ctx, top, bot, 0.04, '#cfd4da');
  ctx.strokeStyle = '#e8b53a';
  ctx.lineWidth = 0.022;
  ctx.beginPath();
  const n = 7;
  const a = add(top, v(ux, uy), 0.04);
  const L = len - 0.1;
  for (let i = 0; i <= n * 2; i++) {
    const t = i / (n * 2);
    const side = (i % 2 ? 1 : -1) * 0.045;
    ctx.lineTo(a.x + ux * L * t - uy * side, a.y + uy * L * t + ux * side);
  }
  ctx.stroke();
}

// ── 丸太と岩 ──
// 岩は地面より先に描く（埋まっている部分が地面の塗りで隠れる）。丸太は地面のあとに描く（土の台や土手に寄りかかって見える）

const rockShapes = new Map<number, [number, number][]>();
/** 岩の形（シードで決まるでこぼこの多角形。半径1） */
function rockShape(seed: number) {
  let pts = rockShapes.get(seed);
  if (!pts) {
    const r = makeRng(seed);
    const n = 9;
    pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.4;
      const k = 0.88 + r() * 0.2;
      pts.push([Math.cos(a) * k, Math.sin(a) * k]);
    }
    rockShapes.set(seed, pts);
  }
  return pts;
}

function drawLog(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number) {
  // 横から見た丸太の切り口：樹皮・木口・年輪・ひび
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = '#4e3220';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
  ctx.fillStyle = '#d6a66b';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,78,40,0.55)';
  ctx.lineWidth = r * 0.05;
  for (const k of [0.62, 0.42, 0.22]) {
    ctx.beginPath();
    ctx.arc(r * 0.04, -r * 0.03, r * k, 0, Math.PI * 2);
    ctx.stroke();
  }
  // ひび（回っているのが見えるように）
  ctx.strokeStyle = '#6a4426';
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(r * 0.8, r * 0.12);
  ctx.stroke();
  ctx.restore();
}

function drawRock(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, seed: number) {
  const pts = rockShape(seed);
  ctx.beginPath();
  pts.forEach(([px, py], i) => (i ? ctx.lineTo(x + px * r, y + py * r) : ctx.moveTo(x + px * r, y + py * r)));
  ctx.closePath();
  const g = ctx.createLinearGradient(x - r * 0.5, y + r, x + r * 0.4, y - r * 0.6);
  g.addColorStop(0, '#b9b3a8');
  g.addColorStop(0.55, '#857e74');
  g.addColorStop(1, '#4f4a44');
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = '#3a3530';
  ctx.lineWidth = Math.max(0.03, r * 0.08);
  ctx.stroke();
  // 上の面のハイライト
  ctx.beginPath();
  ctx.ellipse(x - r * 0.25, y + r * 0.5, r * 0.35, r * 0.14, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fill();
}

export function drawProps(ctx: CanvasRenderingContext2D, t: Terrain, minX: number, maxX: number, kind: 'log' | 'rock') {
  for (const p of t.fixed) {
    if (p.kind !== kind || p.x + p.r < minX || p.x - p.r > maxX) continue;
    if (p.kind === 'log') drawLog(ctx, p.x, p.y, p.r, 0.4 + p.x);
    else drawRock(ctx, p.x, p.y, p.r, p.seed ?? 1);
  }
  if (kind === 'rock') return;
  for (const m of t.moving) {
    const pos = m.body.getPosition();
    if (pos.x + m.prop.r < minX || pos.x - m.prop.r > maxX) continue;
    drawLog(ctx, pos.x, pos.y, m.prop.r, m.body.getAngle() + m.prop.x);
  }
}

/** フリップのブースト中、マフラーから出る炎（青白い芯＋オレンジの外炎）。k：強さ 0〜1 */
export function drawBoostFlame(ctx: CanvasRenderingContext2D, p: BikePose, k: number, t: number) {
  ctx.save();
  ctx.translate(p.cx, p.cy);
  ctx.rotate(p.ca);
  ctx.globalCompositeOperation = 'lighter';
  const flick = 0.8 + 0.2 * Math.sin(t * 61) + 0.1 * Math.sin(t * 37 + 1);
  const len = (0.7 + 0.8 * k) * flick;
  const x0 = -0.8;
  const y0 = 0.28;
  const flame = (l: number, w: number, c0: string, c1: string) => {
    const g = ctx.createLinearGradient(x0, y0, x0 - l, y0);
    g.addColorStop(0, c0);
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, y0 + w);
    ctx.quadraticCurveTo(x0 - l * 0.5, y0 + w * 1.3, x0 - l, y0 + Math.sin(t * 43) * w * 0.3);
    ctx.quadraticCurveTo(x0 - l * 0.5, y0 - w * 1.3, x0, y0 - w);
    ctx.closePath();
    ctx.fill();
  };
  flame(len, 0.13, 'rgba(255,170,60,0.85)', 'rgba(255,60,20,0)');
  flame(len * 0.65, 0.075, 'rgba(200,240,255,0.95)', 'rgba(80,160,255,0)');
  ctx.restore();
}

/** ブースト中、画面を後ろへ流れるスピード線（画面のピクセルで描く）。k：強さ 0〜1 */
export function drawSpeedLines(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, k: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    // 線ごとに決まった高さ・速さ（乱数は使わず、番号から作る）
    const h1 = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const h2 = (Math.sin(i * 78.233) * 12345.678) % 1;
    const y = H * (0.12 + 0.76 * Math.abs(h1));
    const sp = 1.6 + Math.abs(h2) * 1.4;
    const span = W * 1.4;
    const x = W * 1.2 - ((t * sp * W + Math.abs(h2) * span) % span);
    const len = W * (0.08 + 0.1 * Math.abs(h1)) * k;
    ctx.strokeStyle = `rgba(210,240,255,${0.28 * k})`;
    ctx.lineWidth = Math.max(1, H * 0.004);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }
  ctx.restore();
}
