// 森の動物（オリジナルのデザイン）。絵はワールド座標（y は上向き、足元が原点、右向き）で描く。
// 背景・道の脇にいる動物はバイクが近づくと反応し（逃げる・振り向く・鳴く・顔を出す・水しぶき）、
// コースを横切る動物（Game の crossing）は奥から手前へ走り抜ける。画面の外の動物は動かさず描かない

import type { AnimalKind, AnimalSpot, CourseData } from '../data/courses/types';
import type { Terrain } from '../physics/terrain';
import { CROSS_TIME, crossingDepth } from '../game/game';
import { makeRng } from '../game/rng';

type Ctx = CanvasRenderingContext2D;

const ell = (ctx: Ctx, x: number, y: number, rx: number, ry: number, a = 0) => {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
  ctx.fill();
};
const leg = (ctx: Ctx, x: number, y: number, len: number, a: number, w: number, color: string) => {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.sin(a) * len, y - Math.cos(a) * len);
  ctx.stroke();
};

/** 4本足の歩き・走り：run（0〜1）が大きいほど大きく振る */
const gait = (phase: number, i: number, run: number) => Math.sin(phase + (i % 2 ? Math.PI : 0) + (i > 1 ? 0.6 : 0)) * (0.25 + run * 0.45);

// ───────── 絵 ─────────

/** ツノの生えたシカ。head：頭の上げ下げ（0＝上、1＝草を食む） */
export function drawDeer(ctx: Ctx, phase: number, run: number, head = 0) {
  ctx.lineCap = 'round';
  const body = '#b07a45';
  for (let i = 0; i < 4; i++) leg(ctx, i < 2 ? 0.45 : -0.45, 0.95, 0.95, gait(phase, i, run), 0.09, i % 2 ? '#8c5f35' : body);
  ctx.fillStyle = body;
  ell(ctx, 0, 1.05, 0.62, 0.3);
  ctx.fillStyle = '#f2e6d0';
  ell(ctx, -0.6, 1.15, 0.1, 0.09); // しっぽの白
  ctx.fillStyle = '#d9b58a';
  ell(ctx, 0.05, 0.9, 0.45, 0.12); // おなか
  // 首と頭
  const hy = 1.75 - head * 0.9;
  const hx = 0.85 + head * 0.15;
  ctx.strokeStyle = body;
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  ctx.moveTo(0.45, 1.15);
  ctx.lineTo(hx - 0.1, hy - 0.05);
  ctx.stroke();
  ctx.fillStyle = body;
  ell(ctx, hx, hy, 0.2, 0.13, -0.3);
  ctx.fillStyle = '#3a2a1c';
  ell(ctx, hx + 0.19, hy - 0.06, 0.05, 0.04); // 鼻
  ell(ctx, hx + 0.02, hy + 0.04, 0.03, 0.03); // 目
  // 耳とツノ（枝分かれ）
  ctx.fillStyle = '#9a6a3c';
  ell(ctx, hx - 0.15, hy + 0.15, 0.1, 0.05, 0.6);
  ctx.strokeStyle = '#e8d9b8';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  for (const s of [-1, 1]) {
    const bx = hx - 0.05 + s * 0.03;
    ctx.moveTo(bx, hy + 0.12);
    ctx.lineTo(bx - 0.15, hy + 0.65);
    ctx.moveTo(bx - 0.07, hy + 0.35);
    ctx.lineTo(bx + 0.12, hy + 0.55);
    ctx.moveTo(bx - 0.12, hy + 0.52);
    ctx.lineTo(bx - 0.32, hy + 0.7);
  }
  ctx.stroke();
}

/** イノシシ：ずんぐりした体、背中のたてがみ、小さな牙 */
export function drawBoar(ctx: Ctx, phase: number, run: number) {
  ctx.lineCap = 'round';
  const body = '#7a5e48';
  for (let i = 0; i < 4; i++) leg(ctx, i < 2 ? 0.35 : -0.35, 0.42, 0.42, gait(phase * 1.4, i, run), 0.1, i % 2 ? '#4e3c2e' : body);
  ctx.fillStyle = body;
  ell(ctx, 0, 0.6, 0.6, 0.3);
  ell(ctx, 0.55, 0.58, 0.28, 0.22); // 頭
  ctx.fillStyle = '#9a7c64';
  ell(ctx, 0.82, 0.5, 0.11, 0.09); // 鼻先
  ctx.fillStyle = '#2a1f17';
  ell(ctx, 0.9, 0.5, 0.025, 0.04);
  ell(ctx, 0.62, 0.68, 0.03, 0.03); // 目
  // たてがみ
  ctx.fillStyle = '#3a2c20';
  ctx.beginPath();
  ctx.moveTo(-0.45, 0.82);
  for (let k = 0; k <= 8; k++) ctx.lineTo(-0.45 + k * 0.12, 0.88 + (k % 2 ? 0.1 : 0) - Math.abs(k - 4) * 0.015);
  ctx.lineTo(0.55, 0.78);
  ctx.fill();
  // 牙と耳・しっぽ
  ctx.strokeStyle = '#f4ecd8';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.moveTo(0.76, 0.43);
  ctx.quadraticCurveTo(0.84, 0.42, 0.82, 0.55);
  ctx.stroke();
  ctx.fillStyle = '#3e3024';
  ell(ctx, 0.48, 0.85, 0.06, 0.1, -0.4);
  ctx.strokeStyle = body;
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.moveTo(-0.58, 0.7);
  ctx.quadraticCurveTo(-0.7, 0.75 + Math.sin(phase * 3) * 0.05, -0.68, 0.6);
  ctx.stroke();
}

/** サイ：大きな体と2本のツノ、厚い皮のしわ */
export function drawRhino(ctx: Ctx, phase: number, run: number) {
  ctx.lineCap = 'round';
  const body = '#8d9094';
  for (let i = 0; i < 4; i++) leg(ctx, i < 2 ? 0.8 : -0.8, 0.8, 0.8, gait(phase, i, run) * 0.7, 0.3, i % 2 ? '#6f7276' : body);
  ctx.fillStyle = body;
  ell(ctx, 0, 1.15, 1.35, 0.6);
  ell(ctx, 1.4, 1.0, 0.5, 0.36, 0.25); // 頭
  ctx.fillStyle = '#a3a6aa';
  ell(ctx, -0.2, 1.45, 0.9, 0.2); // 背中の明るいところ
  // ツノ
  ctx.fillStyle = '#e7dcc6';
  ctx.beginPath();
  ctx.moveTo(1.7, 1.05);
  ctx.lineTo(1.98, 1.62);
  ctx.lineTo(1.86, 1.0);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(1.5, 1.25);
  ctx.lineTo(1.6, 1.55);
  ctx.lineTo(1.66, 1.22);
  ctx.fill();
  ctx.fillStyle = '#2b2b2e';
  ell(ctx, 1.35, 1.12, 0.04, 0.04); // 目
  ctx.fillStyle = '#7b7e82';
  ell(ctx, 1.05, 1.45, 0.08, 0.15, -0.3); // 耳
  // 皮のしわ
  ctx.strokeStyle = 'rgba(60,62,66,0.5)';
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(0.7, 0.75);
  ctx.quadraticCurveTo(0.8, 1.15, 0.7, 1.6);
  ctx.moveTo(-0.7, 0.75);
  ctx.quadraticCurveTo(-0.8, 1.15, -0.7, 1.6);
  ctx.stroke();
}

/** ゾウ：大きな耳と長い鼻。trunk：鼻の上げ具合（0＝下、1＝高く上げて水を噴く） */
export function drawElephant(ctx: Ctx, phase: number, run: number, trunk: number, ear: number) {
  ctx.lineCap = 'round';
  const body = '#9a9aa2';
  for (let i = 0; i < 4; i++) leg(ctx, i < 2 ? 1.0 : -1.0, 1.25, 1.25, gait(phase, i, run) * 0.5, 0.45, i % 2 ? '#828289' : body);
  ctx.fillStyle = body;
  ell(ctx, 0, 1.85, 1.7, 0.95);
  ell(ctx, 1.65, 2.25, 0.7, 0.65); // 頭
  // 耳（ぱたぱた）
  ctx.fillStyle = '#8a8a93';
  ell(ctx, 1.25, 2.15, 0.45 + ear * 0.06, 0.62, 0.2);
  ctx.fillStyle = '#c9a3a8';
  ell(ctx, 1.27, 2.15, 0.28 + ear * 0.04, 0.42, 0.2);
  // 鼻：根元から先へ、trunk で持ち上がる
  ctx.strokeStyle = body;
  ctx.lineWidth = 0.28;
  ctx.beginPath();
  const tx0 = 2.15;
  const ty0 = 2.05;
  const up = trunk;
  ctx.moveTo(tx0, ty0);
  ctx.quadraticCurveTo(tx0 + 0.6, ty0 - 0.8 + up * 1.4, tx0 + 0.35 + up * 0.5, ty0 - 1.4 + up * 2.6);
  ctx.stroke();
  // 牙・目
  ctx.strokeStyle = '#f4ecd8';
  ctx.lineWidth = 0.09;
  ctx.beginPath();
  ctx.moveTo(2.05, 1.85);
  ctx.quadraticCurveTo(2.35, 1.7, 2.45, 1.85);
  ctx.stroke();
  ctx.fillStyle = '#2b2b2e';
  ell(ctx, 1.85, 2.45, 0.05, 0.05);
  ctx.strokeStyle = body;
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.moveTo(-1.65, 1.95);
  ctx.quadraticCurveTo(-1.85, 1.6 + Math.sin(phase * 2) * 0.1, -1.8, 1.3);
  ctx.stroke();
}

/** カバ：泥や水から頭だけ出す。rise：0＝沈んでいる、1＝顔を出す。mouth：口の開き */
export function drawHippo(ctx: Ctx, rise: number, mouth: number) {
  const y = -0.9 + rise * 0.95;
  ctx.fillStyle = '#7d6a7f';
  ell(ctx, 0, y + 0.3, 0.75, 0.4); // 頭の後ろ
  // 上あご（口を開くと持ち上がる）
  ctx.save();
  ctx.translate(0.35, y + 0.3);
  ctx.rotate(mouth * 0.6);
  ell(ctx, 0.45, 0.05, 0.55, 0.26);
  ctx.fillStyle = '#5e4e60';
  ell(ctx, 0.85, 0.15, 0.05, 0.04); // 鼻の穴
  ctx.restore();
  if (mouth > 0.05) {
    ctx.fillStyle = '#d98a96';
    ell(ctx, 0.75, y + 0.25, 0.4, 0.12 * mouth);
    ctx.fillStyle = '#f6efe0';
    ctx.fillRect(0.55, y + 0.25, 0.08, 0.12 * mouth);
    ctx.fillRect(1.0, y + 0.25, 0.08, 0.1 * mouth);
  }
  ctx.fillStyle = '#7d6a7f';
  ell(ctx, -0.15, y + 0.75, 0.13, 0.13); // 目のふくらみ
  ell(ctx, 0.15, y + 0.75, 0.13, 0.13);
  ctx.fillStyle = '#ffffff';
  ell(ctx, -0.1, y + 0.78, 0.06, 0.06);
  ell(ctx, 0.2, y + 0.78, 0.06, 0.06);
  ctx.fillStyle = '#1f1a20';
  ell(ctx, -0.08, y + 0.78, 0.03, 0.035);
  ell(ctx, 0.22, y + 0.78, 0.03, 0.035);
  ctx.fillStyle = '#6a586c';
  ell(ctx, -0.4, y + 0.72, 0.06, 0.1, 0.4); // 耳
}

/**
 * サル。pose：sit（座る）、hang（片手でぶら下がる。上の手が原点）、clap（ぶら下がって手を叩く）、leap（跳ぶ）、jump（地面で跳ねる）。
 * hang・clap・leap は原点がつかんでいる手、それ以外は足元
 */
export function drawMonkey(ctx: Ctx, pose: 'sit' | 'hang' | 'clap' | 'leap' | 'jump' | 'wave', phase: number) {
  ctx.lineCap = 'round';
  const fur = '#7a5232';
  const face = '#e8c29a';
  const hanging = pose === 'hang' || pose === 'clap' || pose === 'leap' || pose === 'wave';
  // 体の中心（ぶら下がるときは手から下）
  const cx = 0;
  const cy = hanging ? -0.55 : pose === 'jump' ? 0.32 + Math.abs(Math.sin(phase * 5)) * 0.25 : 0.3;
  // しっぽ（くるっと丸まる。手を叩くときは、しっぽでツタにぶら下がる）
  ctx.strokeStyle = fur;
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(cx - 0.12, cy - 0.12);
  if (pose === 'clap') ctx.bezierCurveTo(cx - 0.45, cy - 0.2, cx - 0.35, cy + 0.4, 0, 0);
  else ctx.bezierCurveTo(cx - 0.5, cy - 0.3 + Math.sin(phase * 2) * 0.08, cx - 0.55, cy + 0.15, cx - 0.38, cy + 0.12);
  ctx.stroke();
  // 腕と足
  ctx.lineWidth = 0.07;
  ctx.strokeStyle = fur;
  ctx.beginPath();
  if (pose === 'hang' || pose === 'leap') {
    ctx.moveTo(0, 0); // つかんでいる手
    ctx.lineTo(cx + 0.05, cy + 0.15);
    const free = pose === 'leap' ? 0.4 : Math.sin(phase * 3) * 0.15;
    ctx.moveTo(cx + 0.08, cy + 0.12);
    ctx.lineTo(cx + 0.35 + free * 0.3, cy + 0.1 + free);
  } else if (pose === 'wave') {
    // 片手でぶら下がり、もう片方の手を大きく振る
    ctx.moveTo(0, 0);
    ctx.lineTo(cx + 0.05, cy + 0.15);
    const w = Math.sin(phase * 9) * 0.12;
    ctx.moveTo(cx + 0.08, cy + 0.12);
    ctx.lineTo(cx + 0.3 + w, cy + 0.5);
  } else if (pose === 'clap') {
    // 両手を前で叩く
    const k = Math.abs(Math.sin(phase * 14));
    ctx.moveTo(cx + 0.08, cy + 0.08);
    ctx.lineTo(cx + 0.3, cy + 0.05 + k * 0.08);
    ctx.moveTo(cx + 0.06, cy - 0.02);
    ctx.lineTo(cx + 0.3, cy + 0.05 - k * 0.08);
  } else {
    const up = pose === 'jump' ? 0.25 : 0;
    ctx.moveTo(cx + 0.08, cy + 0.08);
    ctx.lineTo(cx + 0.25, cy + 0.0 + up);
    ctx.moveTo(cx - 0.05, cy + 0.08);
    ctx.lineTo(cx - 0.2, cy + 0.0 + up);
  }
  // 足
  const kick = hanging ? Math.sin(phase * 3) * 0.1 : 0;
  ctx.moveTo(cx + 0.02, cy - 0.18);
  ctx.lineTo(cx + 0.12 + kick, cy - (hanging ? 0.42 : 0.3));
  ctx.moveTo(cx - 0.06, cy - 0.18);
  ctx.lineTo(cx - 0.12 - kick, cy - (hanging ? 0.4 : 0.3));
  ctx.stroke();
  // 体・頭
  ctx.fillStyle = fur;
  ell(ctx, cx, cy, 0.15, 0.22);
  ell(ctx, cx + 0.05, cy + 0.3, 0.15, 0.14);
  ctx.fillStyle = face;
  ell(ctx, cx + 0.1, cy + 0.28, 0.1, 0.09);
  ell(ctx, cx - 0.08, cy + 0.33, 0.05, 0.05); // 耳
  ctx.fillStyle = '#2a1c12';
  ell(ctx, cx + 0.08, cy + 0.32, 0.018, 0.022);
  ell(ctx, cx + 0.15, cy + 0.32, 0.018, 0.022);
  // 口（喜ぶと開く）
  if (pose === 'clap' || pose === 'jump' || pose === 'wave') ell(ctx, cx + 0.13, cy + 0.23, 0.035, 0.03);
}

// ───────── 背景・道の脇の動物 ─────────

interface Spot extends AnimalSpot {
  ox: number; // 最初の位置
  d0: number; // 最初の奥行き
  dir: 1 | -1;
  mode: 'idle' | 'alert' | 'flee' | 'gone' | 'act';
  t: number; // 今の動きになってからの時間
  cool: number; // 反応の待ち時間
  phase: number;
  fade: number;
}

export class AnimalsView {
  private spots: Spot[];
  /** ゾウの水しぶき（見た目だけ） */
  private drops: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
  /** 鳴き声などを出したい動物（main が音にする） */
  calls: AnimalKind[] = [];
  private rng = makeRng(2468);

  constructor(
    private course: CourseData,
    private terrain: Terrain,
  ) {
    this.spots = (course.animals ?? []).map((a, i) => ({ ...a, ox: a.x, d0: a.depth, dir: i % 2 ? -1 : 1, mode: 'idle', t: 0, cool: 0, phase: i * 1.7, fade: 1 }));
  }

  /** 再スタート・チェックポイントからの再開：動物を元の場所に戻す */
  reset() {
    for (const s of this.spots) Object.assign(s, { x: s.ox, depth: s.d0, mode: 'idle', t: 0, cool: 0, fade: 1 });
    this.drops.length = 0;
  }

  private groundY(s: { x: number; depth: number }) {
    return this.terrain.groundAt(s.x) + 0.3 + s.depth * 2.2;
  }

  update(dt: number, bikeX: number, minX: number, maxX: number) {
    for (const s of this.spots) {
      // 画面の外（少し余裕をみて）は動かさない。並走するサイだけは区間のあいだ動かす
      const runRange = s.act === 'run' && bikeX > s.ox - 15 && bikeX < (s.to ?? s.ox) + 5;
      if (!runRange && (s.x < minX - 20 || s.x > maxX + 20)) continue;
      s.t += dt;
      s.cool -= dt;
      const dx = s.x - bikeX;
      switch (s.act) {
        case 'idle':
        case 'walk': {
          if (s.mode === 'idle') {
            s.phase += dt * (s.act === 'walk' ? 3 : 0.8);
            if (s.act === 'walk') {
              s.x += s.dir * dt * 1.0;
              if (Math.abs(s.x - s.ox) > 4) s.dir = s.x > s.ox ? -1 : 1;
            }
            if (Math.abs(dx) < 13) {
              s.mode = 'alert';
              s.t = 0;
              if (s.kind !== 'elephant') this.calls.push(s.kind);
            }
          } else if (s.mode === 'alert') {
            // 振り向いて（バイクのほうを見て）から逃げる。ゾウとサルは逃げずにその場で反応
            s.dir = dx > 0 ? -1 : 1;
            if (s.t > 0.6 && s.kind !== 'elephant' && s.kind !== 'monkey') {
              s.mode = 'flee';
              s.t = 0;
              s.dir = dx > 0 ? 1 : -1;
            }
            s.phase += dt * 6;
          } else if (s.mode === 'flee') {
            s.phase += dt * 14;
            s.x += s.dir * dt * 7;
            s.depth = Math.min(1, s.depth + dt * 0.25);
            if (s.t > 2.5) s.fade = Math.max(0, s.fade - dt);
          }
          break;
        }
        case 'run': {
          // サイ：区間に入ったら奥をバイクと並走する（速すぎるバイクには追いつけない）
          if (bikeX > s.ox && bikeX < (s.to ?? s.ox)) {
            const target = bikeX + 3;
            const sp = Math.min(13, Math.max(0, (target - s.x) * 2.5));
            s.x += sp * dt;
            s.phase += dt * (4 + sp * 0.9);
            s.mode = sp > 1 ? 'act' : 'idle';
            if (s.cool <= 0 && sp > 4) {
              this.calls.push('rhino');
              s.cool = 6;
            }
          } else s.mode = 'idle';
          break;
        }
        case 'pop': {
          // カバ：近づくと泥や水から顔を出して口を開け、しばらくして沈む
          if (s.mode !== 'act' && s.cool <= 0 && dx > -6 && dx < 12) {
            s.mode = 'act';
            s.t = 0;
            s.cool = 8;
            this.calls.push('hippo');
          }
          if (s.mode === 'act' && s.t > 3.2) s.mode = 'idle';
          break;
        }
        case 'spray': {
          // ゾウ：近づくと鼻を上げて水しぶきを噴く
          s.phase += dt * 2;
          if (s.mode !== 'act' && s.cool <= 0 && Math.abs(dx) < 16) {
            s.mode = 'act';
            s.t = 0;
            s.cool = 10;
            this.calls.push('elephant');
          }
          if (s.mode === 'act') {
            const up = Math.min(1, s.t / 0.5);
            if (s.t > 0.4 && s.t < 2.6) {
              // 鼻の先から前上へ噴き出す
              const sc = 1 - s.depth * 0.5;
              const tipX = s.x + (2.5 + up * 0.5) * sc * s.dir;
              const tipY = this.groundY(s) + (0.65 + up * 2.6) * sc;
              for (let k = 0; k < 3; k++)
                this.drops.push({ x: tipX, y: tipY, vx: s.dir * (2.5 + this.rng() * 2.5), vy: 4 + this.rng() * 3, life: 1.1 });
            }
            if (s.t > 3) s.mode = 'idle';
          }
          break;
        }
      }
    }
    for (const d of this.drops) {
      d.vy -= 9.8 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.life -= dt;
    }
    this.drops = this.drops.filter((d) => d.life > 0);
  }

  /** 地形より奥に描く（背景・道の脇の動物、奥にいる横切る動物） */
  drawBack(ctx: Ctx, minX: number, maxX: number, time: number, crossing: { t: number | null; hit: boolean }[]) {
    for (const s of this.spots) {
      if (s.x < minX - 5 || s.x > maxX + 5 || s.fade <= 0) continue;
      const sc = 1 - s.depth * 0.5;
      ctx.save();
      ctx.globalAlpha = s.fade * (1 - s.depth * 0.35);
      const y = s.act === 'pop' ? this.terrain.waterLevelAt(s.x) ?? this.terrain.groundAt(s.x) : this.groundY(s);
      ctx.translate(s.x, y);
      ctx.scale(sc * s.dir, sc);
      const run = s.mode === 'flee' || (s.act === 'run' && s.mode === 'act') ? 1 : s.act === 'walk' && s.mode === 'idle' ? 0.3 : 0;
      switch (s.kind) {
        case 'deer':
          drawDeer(ctx, s.phase, run, s.mode === 'idle' && s.act === 'idle' ? 0.5 + Math.sin(time * 0.7 + s.ox) * 0.5 : 0);
          break;
        case 'boar':
          drawBoar(ctx, s.phase, run);
          break;
        case 'rhino':
          drawRhino(ctx, s.phase, run);
          break;
        case 'elephant': {
          const up = s.mode === 'act' ? Math.min(1, s.t / 0.5) * (s.t > 2.6 ? Math.max(0, 1 - (s.t - 2.6) / 0.4) : 1) : 0.1 + Math.sin(time * 0.8 + s.ox) * 0.1;
          drawElephant(ctx, s.phase, 0, up, Math.sin(time * 2.4 + s.ox));
          break;
        }
        case 'hippo': {
          const rise = s.mode === 'act' ? Math.min(1, s.t / 0.4, (3.2 - s.t) / 0.5) : 0;
          const mouth = s.mode === 'act' ? Math.max(0, Math.sin(Math.min(1, Math.max(0, (s.t - 0.5) / 1.4)) * Math.PI)) : 0;
          if (rise > 0) drawHippo(ctx, rise, mouth);
          break;
        }
        case 'monkey':
          drawMonkey(ctx, s.mode === 'alert' ? 'jump' : 'sit', time * 2 + s.ox);
          break;
      }
      ctx.restore();
    }
    // 水しぶき
    if (this.drops.length) {
      ctx.fillStyle = 'rgba(200,230,250,0.85)';
      for (const d of this.drops) {
        if (d.x < minX || d.x > maxX) continue;
        ctx.beginPath();
        ctx.arc(d.x, d.y, 0.06 + (1.1 - d.life) * 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.drawCrossers(ctx, minX, maxX, time, crossing, true);
  }

  /** バイクより手前に描く（手前に抜けていく横切る動物） */
  drawFront(ctx: Ctx, minX: number, maxX: number, time: number, crossing: { t: number | null; hit: boolean }[]) {
    this.drawCrossers(ctx, minX, maxX, time, crossing, false);
  }

  /** 横切る動物：奥（小さく高い位置）から手前（大きく低い位置）へ斜めに走り抜ける */
  private drawCrossers(ctx: Ctx, minX: number, maxX: number, time: number, crossing: { t: number | null; hit: boolean }[], back: boolean) {
    (this.course.crossings ?? []).forEach((c, i) => {
      const st = crossing[i];
      if (!st || st.t === null || st.t > CROSS_TIME + 0.6) return;
      const z = crossingDepth(st.t);
      if (back !== z > 0) return;
      // 手前（バイクに近い側）の奥から出てきて、コースを横切り、先の手前へ抜ける
      const x = c.x - z * 2.5 + (st.hit ? (st.t - CROSS_TIME * 0.5) * 1.5 : 0);
      if (x < minX - 4 || x > maxX + 4) return;
      const sc = 1.25 - z * 0.35; // コースの上でバイクと同じくらいの大きさ
      const y = this.terrain.groundAt(x) + z * 0.9;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (CROSS_TIME + 0.6 - st.t) / 0.4) * (1 - Math.max(0, z) * 0.25);
      ctx.translate(x, y);
      // ぶつかったら跳ねて転がるように
      if (st.hit && z < 0.3) ctx.rotate(Math.sin(time * 18) * 0.25);
      ctx.scale(sc, sc);
      if (c.kind === 'boar') drawBoar(ctx, time * 16, 1);
      else drawDeer(ctx, time * 13, 1, 0);
      ctx.restore();
    });
  }
}
