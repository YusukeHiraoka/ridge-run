import { T } from '../config/tuning';
import { ForestDecor } from './forest';
import { DesertDecor, drawQuicksandSurface } from './desert';
import { makeRng } from '../game/rng';
import type { Terrain } from '../physics/terrain';
import type { Gate } from '../data/courses/test';
import type { Obstacle } from '../data/courses/types';

// 大会らしい飾り：観客の土手、のぼり旗、コーステープ、マーカー旗、ゲート、コース員。
// 配置はシード付き乱数で最初に1回だけ決める。描画は見えている範囲だけ。

const HAZE = '#f2dcb8'; // 空の地平線の色（観客を溶かす色）
const FLAG_COLORS = ['#ff4d4d', '#ffd23f', '#3fa9ff', '#42d07a', '#ff7ae0', '#ff9a3c', '#ffffff'];
const SHIRTS = ['#d9534f', '#3f6fb5', '#e8b23a', '#4a9d6a', '#8a5bb5', '#e07a3a', '#5aa0b8', '#c8c8c0', '#2f3a4a', '#d46a8f'];
const SKINS = ['#f0c8a0', '#d9a679', '#b07d54', '#8a5a3a'];
const BERM_BACK = 7; // 観客の土手の高さを決めるとき、前後何mの地形をならすか

interface Person {
  x: number;
  row: number; // 0=前列, 1=後列（高く・小さく）
  type: number; // 0=立ち見, 1=旗振り, 2=手を上げる, 3=カメラ
  shirt: string;
  skin: string;
  r: number; // 人数を減らすときの選別用
  phase: number;
  s: number;
}

export class CourseDecor {
  private bermX0: number;
  private berm: Float32Array;
  private people: Person[] = [];
  private nobori: { x: number; c1: string; c2: string; r: number }[] = [];
  private markers: { x: number; c: string; r: number }[] = [];
  private stakes: number[] = [];
  /** 森のコースの木・下草（観客・のぼり旗の代わり） */
  private forest: ForestDecor | null = null;
  /** 砂漠のコースのサボテン・遺跡・トカゲ・タンブルウィード */
  private desert: DesertDecor | null = null;

  constructor(private terrain: Terrain) {
    const r = makeRng(4242);
    const t = terrain;
    const x0 = t.xs[0];
    const x1 = t.xs[t.xs.length - 1];
    // 観客の土手：地形をならして少し持ち上げた線
    this.bermX0 = Math.floor(x0);
    const n = Math.ceil(x1 - x0) + 2;
    this.berm = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = this.bermX0 + i;
      let sum = 0;
      let cnt = 0;
      for (let k = -BERM_BACK; k <= BERM_BACK; k++) {
        sum += t.heightAt(Math.min(x1, Math.max(x0, x + k)));
        cnt++;
      }
      this.berm[i] = sum / cnt + 1.6;
    }
    const inWater = (x: number) => t.waterLevelAt(x) !== null;
    const { start, finish } = t.course;
    for (let x = start - 30; x < finish + 20; x += 3) if (!inWater(x) && !inWater(x + 3)) this.stakes.push(x);
    if (t.course.theme === 'forest') {
      this.forest = new ForestDecor(t, (x) => this.bermAt(x));
      return;
    }
    if (t.course.theme === 'desert') {
      this.desert = new DesertDecor(t, (x) => this.bermAt(x));
      return;
    }
    // 大ジャンプのまわりは観客とのぼり旗を倍に（大会のいちばんの見せ場）
    const dense = (x: number) => t.course.wide.some((z) => x > z.from - 10 && x < z.to + 10);
    // 観客（後列→前列の順に並べる：奥から描くため）
    for (const row of [1, 0]) {
      for (let x = start - 25; x < finish + 15; x += (0.45 + r() * 0.5) * (dense(x) ? 0.5 : 1)) {
        if (r() < 0.12 && !dense(x)) x += 2 + r() * 3; // ところどころ切れ目
        this.people.push({
          x,
          row,
          type: r() < 0.5 ? 0 : Math.floor(1 + r() * 3),
          shirt: SHIRTS[Math.floor(r() * SHIRTS.length)],
          skin: SKINS[Math.floor(r() * SKINS.length)],
          r: r(),
          phase: r() * 6.28,
          s: (row ? 0.5 : 0.58) * (0.88 + r() * 0.2), // 遠くにいるので小さく
        });
      }
    }
    for (let x = start - 20; x < finish + 15; x += (7 + r() * 6) * (dense(x) ? 0.45 : 1)) {
      const c = Math.floor(r() * FLAG_COLORS.length);
      this.nobori.push({ x, c1: FLAG_COLORS[c], c2: FLAG_COLORS[(c + 3) % FLAG_COLORS.length], r: r() });
    }
    for (let x = start - 10; x < finish + 10; x += 5 + r() * 4) {
      if (!inWater(x)) this.markers.push({ x, c: FLAG_COLORS[Math.floor(r() * FLAG_COLORS.length)], r: r() });
    }
  }

  private bermAt(x: number) {
    const f = x - this.bermX0;
    const i = Math.max(0, Math.min(this.berm.length - 2, Math.floor(f)));
    const k = Math.min(1, Math.max(0, f - i));
    return this.berm[i] + (this.berm[i + 1] - this.berm[i]) * k;
  }

  /** 観客の土手・のぼり旗・観客（地形より奥。最後に空の色をかぶせて薄くする） */
  drawBack(ctx: CanvasRenderingContext2D, minX: number, maxX: number, bottom: number, top: number, time: number, bikeX: number) {
    if (this.forest) return this.forest.drawBack(ctx, minX, maxX, bottom, top, time);
    if (this.desert) return this.desert.drawBack(ctx, minX, maxX, bottom, top, time, bikeX);
    const step = 1;
    const x0 = Math.floor(minX);
    ctx.beginPath();
    ctx.moveTo(x0, bottom);
    for (let x = x0; x <= maxX + step; x += step) ctx.lineTo(x, this.bermAt(x));
    ctx.lineTo(maxX + step, bottom);
    ctx.closePath();
    ctx.fillStyle = '#86a36f';
    ctx.fill();

    ctx.lineCap = 'round';
    for (const nb of this.nobori) {
      if (nb.x < minX - 1 || nb.x > maxX + 1 || nb.r > T.flagAmount) continue;
      drawNobori(ctx, nb.x, this.bermAt(nb.x) + 0.3, nb.c1, nb.c2, time);
    }
    for (const p of this.people) {
      if (p.x < minX - 1 || p.x > maxX + 1 || p.r > T.crowdAmount) continue;
      const y = this.bermAt(p.x) + (p.row ? 0.45 : 0.05);
      const e = T.crowdReact > 0 ? Math.max(0, 1 - Math.abs(p.x - bikeX) / T.crowdReact) : 0;
      drawPerson(ctx, p, y, time, e);
    }
    // 空の色をかぶせて、コースより奥にいるように見せる
    if (T.crowdFade > 0) {
      // 上端がくっきり出ないよう、上に行くほど薄くする
      const y0 = this.bermAt((minX + maxX) / 2);
      const g = ctx.createLinearGradient(0, y0, 0, y0 + 3.2);
      g.addColorStop(0, HAZE);
      g.addColorStop(0.6, HAZE);
      g.addColorStop(1, HAZE + '00');
      ctx.globalAlpha = T.crowdFade;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x0, bottom);
      for (let x = x0; x <= maxX + step; x += step) ctx.lineTo(x, this.bermAt(x) + 3.2);
      ctx.lineTo(maxX + step, bottom);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  /** コースの奥側：テープ、マーカー旗、ゲート、コース員（地形の後・バイクの前に描く） */
  /** signOf：障害物の手前の看板に出す文字（出さないなら null） */
  drawTrackside(ctx: CanvasRenderingContext2D, minX: number, maxX: number, time: number, bikeX: number, signOf: (o: Obstacle) => string | null) {
    if (this.desert) drawQuicksandSurface(ctx, this.terrain, minX, maxX, time);
    ctx.lineCap = 'round';
    for (const o of this.terrain.course.obstacles) {
      if (o.at < minX - 4 || o.at > maxX + 4) continue;
      drawCheckpoint(ctx, o.at, this.terrain.heightAt(o.at) + 0.3, time);
      const sign = signOf(o);
      if (sign) drawSign(ctx, o.at + 3.5, this.terrain.heightAt(o.at + 3.5) + 0.3, sign);
    }
    this.drawTape(ctx, minX, maxX, 0.3, 0.75, time, 0.05);
    for (const m of this.markers) {
      if (m.x < minX || m.x > maxX || m.r > T.flagAmount) continue;
      drawMarker(ctx, m.x, this.terrain.heightAt(m.x) + 0.3, m.c, time);
    }
    for (const g of this.terrain.course.gates) if (g.x > minX - 4 && g.x < maxX + 4) this.drawGate(ctx, g);
    for (const x of this.terrain.course.marshals) {
      if (x < minX - 1 || x > maxX + 1) continue;
      const e = Math.max(0, 1 - Math.abs(x - bikeX) / 12);
      drawMarshal(ctx, x, this.terrain.heightAt(x) + 0.25, time, e);
    }
  }

  /** コースの手前側のテープ：地面より下に描いて、バイクに重ならないようにする */
  drawFront(ctx: CanvasRenderingContext2D, minX: number, maxX: number, time: number) {
    ctx.lineCap = 'round';
    this.drawTape(ctx, minX, maxX, -0.95, 0.6, time, 0.07);
    this.forest?.drawFront(ctx, minX, maxX, time);
  }

  /** 杭とテープ。base: 地面からの杭の根元の高さ, h: 杭の高さ */
  private drawTape(ctx: CanvasRenderingContext2D, minX: number, maxX: number, base: number, h: number, time: number, w: number) {
    const t = this.terrain;
    const tops: number[] = [];
    ctx.strokeStyle = '#d8d2c4';
    ctx.lineWidth = w;
    ctx.beginPath();
    for (const x of this.stakes) {
      if (x < minX - 3 || x > maxX + 3) continue;
      const y = t.heightAt(x) + base;
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + h);
      tops.push(x, y + h - 0.08);
    }
    ctx.stroke();
    if (tops.length < 4) return;
    // テープ：杭の間で少したるみ、風で揺れる
    ctx.beginPath();
    ctx.moveTo(tops[0], tops[1]);
    for (let i = 2; i < tops.length; i += 2) {
      // 水たまりなどで杭が途切れたところはテープも切る
      if (tops[i] - tops[i - 2] > 3.5) {
        ctx.moveTo(tops[i], tops[i + 1]);
        continue;
      }
      const mx = (tops[i - 2] + tops[i]) / 2;
      const my = (tops[i - 1] + tops[i + 1]) / 2 - 0.08 + Math.sin(time * 2.3 + mx * 0.9) * 0.04;
      ctx.quadraticCurveTo(mx, my, tops[i], tops[i + 1]);
    }
    ctx.lineWidth = w * 0.9;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.setLineDash([0.35, 0.35]);
    ctx.strokeStyle = '#e8433a';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  private drawGate(ctx: CanvasRenderingContext2D, g: Gate) {
    const t = this.terrain;
    const half = 2.7;
    const lx = g.x - half;
    const rx = g.x + half;
    const hl = t.heightAt(lx);
    const hr = t.heightAt(rx);
    const top = Math.max(hl, hr, t.heightAt(g.x)) + 4.2;
    const [main, light] =
      g.kind === 'start' ? ['#2fa55a', '#6fd895'] : g.kind === 'finish' ? ['#2a2f3a', '#59606e'] : ['#e8553a', '#ff9a7e'];
    // ふくらんだアーチ（エアーゲート風）
    const arch = () => {
      ctx.beginPath();
      ctx.moveTo(lx, hl);
      ctx.lineTo(lx, top - 0.7);
      ctx.quadraticCurveTo(lx, top, lx + 0.7, top);
      ctx.lineTo(rx - 0.7, top);
      ctx.quadraticCurveTo(rx, top, rx, top - 0.7);
      ctx.lineTo(rx, hr);
    };
    ctx.lineJoin = 'round';
    arch();
    ctx.strokeStyle = main;
    ctx.lineWidth = 0.55;
    ctx.stroke();
    arch();
    ctx.strokeStyle = light;
    ctx.lineWidth = 0.14;
    ctx.stroke();
    // 横断幕
    const bx = lx + 0.45;
    const bw = rx - lx - 0.9;
    ctx.fillStyle = g.kind === 'finish' ? '#ffffff' : '#1f2c45';
    ctx.fillRect(bx, top - 1.05, bw, 0.85);
    if (g.kind === 'finish') {
      ctx.fillStyle = '#1b1b1f';
      const n = 16;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 3; j++) if ((i + j) % 2) ctx.fillRect(bx + (i * bw) / n, top - 1.05 + j * 0.283, bw / n, 0.283);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bx + bw * 0.2, top - 0.86, bw * 0.6, 0.48);
    }
    label(ctx, g.title, g.x, top - 0.62, 0.42, g.kind === 'finish' ? '#1b1b1f' : '#ffffff', bw * 0.92);
    // 下の小さな帯
    ctx.fillStyle = '#ffc93c';
    ctx.fillRect(g.x - 1.6, top - 1.4, 3.2, 0.36);
    label(ctx, g.sub, g.x, top - 1.22, 0.22, '#1f2c45', 3);
  }
}

/** チェックポイントの小さな市松模様の旗 */
function drawCheckpoint(ctx: CanvasRenderingContext2D, x: number, y: number, time: number) {
  ctx.strokeStyle = '#4b4f57';
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + 1.6);
  ctx.stroke();
  const sway = Math.sin(time * 3 + x) * 0.04;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#1b1b1f' : '#ffffff';
      ctx.fillRect(x + i * 0.18, y + 1.58 - (j + 1) * 0.18 + sway * i, 0.18, 0.18);
    }
}

/** 操作のヒントの看板（黄色い板に黒い文字） */
/** コースに立つ看板の幅（m）。text は「\n」で2行まで */
export const signWidth = (text: string) => Math.max(2.4, Math.max(...text.split('\n').map((l) => l.length)) * 0.34 + 0.5);

function drawSign(ctx: CanvasRenderingContext2D, x: number, y: number, text: string) {
  const lines = text.split('\n');
  const w = signWidth(text);
  const extra = (lines.length - 1) * 0.4; // 2行なら板を上に高くする
  ctx.strokeStyle = '#6b5a44';
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.35, y);
  ctx.lineTo(x - w * 0.35, y + 1.5);
  ctx.moveTo(x + w * 0.35, y);
  ctx.lineTo(x + w * 0.35, y + 1.5);
  ctx.stroke();
  ctx.fillStyle = '#1b1b1f';
  ctx.fillRect(x - w / 2 - 0.06, y + 1.24, w + 0.12, 0.82 + extra);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(x - w / 2, y + 1.3, w, 0.7 + extra);
  lines.forEach((l, i) => label(ctx, l, x, y + 1.65 + extra - i * 0.4, 0.34, '#1b1b1f', w - 0.2));
}

/** ワールド座標（y上向き）に文字を描く */
function label(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, maxW: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.01, -0.01);
  ctx.font = `900 ${size * 100}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(s, 0, 0, maxW * 100);
  ctx.restore();
}

/** 風で揺れる布（三角または四角）。pole の上端 (x, y) から右へなびく */
function cloth(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, time: number, tri: boolean, seed: number) {
  const wave = (k: number) => Math.sin(time * 4.2 + seed + k * 2.2) * 0.06 * k;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w * 0.5, y + wave(0.5));
  if (tri) ctx.lineTo(x + w, y - h * 0.5 + wave(1));
  else {
    ctx.lineTo(x + w, y + wave(1));
    ctx.lineTo(x + w, y - h + wave(1));
  }
  ctx.lineTo(x + w * 0.5, y - h + wave(0.5));
  ctx.lineTo(x, y - h);
  ctx.closePath();
  ctx.fill();
}

function drawMarker(ctx: CanvasRenderingContext2D, x: number, y: number, c: string, time: number) {
  ctx.strokeStyle = '#4b4f57';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + 1.35);
  ctx.stroke();
  cloth(ctx, x, y + 1.32, 0.55, 0.36, c, time, true, x);
}

/** のぼり旗：縦長の布（上に横棒） */
function drawNobori(ctx: CanvasRenderingContext2D, x: number, y: number, c1: string, c2: string, time: number) {
  const h = 1.9; // 土手の上（遠く）なので小さめ
  ctx.strokeStyle = '#3b3f46';
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + h + 0.1);
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + 0.5, y + h);
  ctx.stroke();
  const sway = Math.sin(time * 2.1 + x) * 0.07;
  ctx.fillStyle = c1;
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x + 0.5, y + h);
  ctx.quadraticCurveTo(x + 0.5 + sway, y + h * 0.6, x + 0.48 + sway * 2, y + 0.6);
  ctx.lineTo(x, y + 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = c2;
  ctx.fillRect(x + 0.02, y + h - 0.35, 0.47, 0.12);
  ctx.fillRect(x + 0.02, y + 0.75, 0.46 + sway * 2, 0.1);
}

function drawPerson(ctx: CanvasRenderingContext2D, p: Person, y: number, time: number, e: number) {
  const s = p.s;
  const x = p.x;
  const cheer = p.type === 1 || p.type === 2;
  // 近づくと跳ねる
  const hop = cheer ? e * Math.max(0, Math.sin(time * 9 + p.phase)) * 0.2 * s : 0;
  const by = y + hop;
  const hip = by + 0.82 * s;
  const sh = by + 1.32 * s;
  const head = by + 1.5 * s;
  ctx.strokeStyle = '#3a3f4a';
  ctx.lineWidth = 0.12 * s;
  ctx.beginPath();
  ctx.moveTo(x - 0.08 * s, by);
  ctx.lineTo(x - 0.03 * s, hip);
  ctx.moveTo(x + 0.08 * s, by);
  ctx.lineTo(x + 0.03 * s, hip);
  ctx.stroke();
  ctx.strokeStyle = p.shirt;
  ctx.lineWidth = 0.3 * s;
  ctx.beginPath();
  ctx.moveTo(x, hip + 0.05 * s);
  ctx.lineTo(x, sh);
  ctx.stroke();
  // 腕：左右の肩から。角度は真下=0、真上=π
  const arm = (side: number, ang: number) => {
    const ax = x + side * 0.13 * s;
    ctx.moveTo(ax, sh);
    ctx.lineTo(ax + side * Math.sin(ang) * 0.5 * s, sh - Math.cos(ang) * 0.5 * s);
  };
  const wave = Math.sin(time * (4 + e * 8) + p.phase);
  ctx.lineWidth = 0.09 * s;
  ctx.beginPath();
  let hand: { x: number; y: number } | null = null;
  switch (p.type) {
    case 0: // 立ち見：近づくと片手を振る
      arm(-1, 0.15);
      arm(1, e > 0.25 ? 2.4 + wave * 0.4 : 0.15);
      break;
    case 1: {
      // 旗振り
      arm(-1, 0.2);
      const a = 2.6 + wave * (0.25 + e * 0.3);
      arm(1, a);
      hand = { x: x + 0.13 * s + Math.sin(a) * 0.5 * s, y: sh - Math.cos(a) * 0.5 * s };
      break;
    }
    case 2: {
      // 手を上げる
      const a = 0.3 + e * 2.5 + (e > 0.2 ? wave * 0.25 : 0);
      arm(-1, a);
      arm(1, a);
      break;
    }
    default: // カメラを構える
      ctx.moveTo(x - 0.13 * s, sh);
      ctx.lineTo(x - 0.05 * s, head - 0.05 * s);
      ctx.moveTo(x + 0.13 * s, sh);
      ctx.lineTo(x + 0.06 * s, head - 0.05 * s);
  }
  ctx.stroke();
  ctx.fillStyle = p.skin;
  ctx.beginPath();
  ctx.arc(x, head, 0.11 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b2622';
  ctx.beginPath();
  ctx.arc(x, head + 0.03 * s, 0.1 * s, Math.PI * 0.05, Math.PI * 0.95);
  ctx.fill();
  if (p.type === 3) {
    ctx.fillStyle = '#1d1f24';
    ctx.fillRect(x - 0.09 * s, head - 0.08 * s, 0.18 * s, 0.11 * s);
    // バイクが近いとフラッシュ
    if (e > 0.4 && Math.sin(time * 2.7 + p.phase * 3) > 0.96) {
      ctx.fillStyle = 'rgba(255,255,240,0.9)';
      ctx.beginPath();
      ctx.arc(x, head - 0.02 * s, 0.14 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (hand) {
    ctx.strokeStyle = '#4b4f57';
    ctx.lineWidth = 0.03 * s;
    ctx.beginPath();
    ctx.moveTo(hand.x, hand.y);
    ctx.lineTo(hand.x - 0.1 * s, hand.y + 0.6 * s);
    ctx.stroke();
    cloth(ctx, hand.x - 0.1 * s, hand.y + 0.6 * s, 0.45 * s, 0.3 * s, FLAG_COLORS[Math.floor(p.phase) % FLAG_COLORS.length], time * (1 + e), false, p.phase);
  }
}

/** コース員：オレンジのベスト、バイクが近づくと黄旗を大きく振る */
function drawMarshal(ctx: CanvasRenderingContext2D, x: number, y: number, time: number, e: number) {
  const hip = y + 0.85;
  const sh = y + 1.38;
  ctx.strokeStyle = '#2d3442';
  ctx.lineWidth = 0.13;
  ctx.beginPath();
  ctx.moveTo(x - 0.09, y);
  ctx.lineTo(x - 0.03, hip);
  ctx.moveTo(x + 0.09, y);
  ctx.lineTo(x + 0.03, hip);
  ctx.stroke();
  ctx.strokeStyle = '#ff8a1f';
  ctx.lineWidth = 0.33;
  ctx.beginPath();
  ctx.moveTo(x, hip + 0.05);
  ctx.lineTo(x, sh);
  ctx.stroke();
  ctx.strokeStyle = '#f4f4ee'; // 反射テープ
  ctx.lineWidth = 0.05;
  ctx.beginPath();
  ctx.moveTo(x - 0.16, hip + 0.25);
  ctx.lineTo(x + 0.16, hip + 0.25);
  ctx.stroke();
  // 旗を振る腕
  const a = 2.3 + Math.sin(time * (3 + e * 7)) * (0.3 + e * 0.6);
  const hx = x + 0.14 + Math.sin(a) * 0.5;
  const hy = sh - Math.cos(a) * 0.5;
  ctx.strokeStyle = '#ff8a1f';
  ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(x - 0.14, sh);
  ctx.lineTo(x - 0.2, sh - 0.45);
  ctx.moveTo(x + 0.14, sh);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.fillStyle = '#e8b98f';
  ctx.beginPath();
  ctx.arc(x, y + 1.56, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4f4ee'; // 帽子
  ctx.beginPath();
  ctx.arc(x, y + 1.6, 0.12, 0, Math.PI);
  ctx.fill();
  ctx.fillRect(x, y + 1.58, 0.2, 0.04);
  const tilt = Math.sin(a - 2.3) * 0.25;
  ctx.strokeStyle = '#4b4f57';
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx + tilt, hy + 0.75);
  ctx.stroke();
  cloth(ctx, hx + tilt, hy + 0.75, 0.6, 0.42, '#ffd23f', time * (1.5 + e), false, 1.7);
}
