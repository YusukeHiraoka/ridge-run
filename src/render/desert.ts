// 砂漠のコースの見た目：夕焼けの空・沈む太陽・遠くの岩山と砂丘・ラクダの隊列（画面座標）と、
// コースの奥のサボテン・遺跡の柱・岩・トカゲ・転がるタンブルウィード（ワールド座標）

import type { Terrain } from '../physics/terrain';
import { makeRng } from '../game/rng';

const hash = (k: number, seed: number) => {
  const s = Math.sin(k * 127.1 + seed * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// 奥から手前の砂丘：動きの割合・高さ（画面の割合）・うねり・色
const DUNES = [
  { par: 0.1, base: 0.64, amp: 0.05, freq: 0.012, color: '#c9776a' },
  { par: 0.2, base: 0.7, amp: 0.06, freq: 0.02, color: '#d98a5c' },
  { par: 0.36, base: 0.78, amp: 0.05, freq: 0.035, color: '#c9733f' },
];

/** 夕焼けの空と遠景（画面座標） */
export function drawDesertBackground(ctx: CanvasRenderingContext2D, w: number, h: number, camX: number, camY: number, ppm: number, time: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#3b2a5c');
  g.addColorStop(0.35, '#b4507a');
  g.addColorStop(0.58, '#f08a4b');
  g.addColorStop(0.72, '#ffd08a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // 地平線に沈む大きな太陽（右寄り。カメラの動きの2%だけ流れる）
  const sx = w * 0.72 - camX * ppm * 0.02 * 0.1;
  const sy = h * 0.6 - camY * ppm * 0.02;
  const halo = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.7);
  halo.addColorStop(0, 'rgba(255,236,170,0.9)');
  halo.addColorStop(0.12, 'rgba(255,190,110,0.55)');
  halo.addColorStop(1, 'rgba(255,150,90,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffe9b0';
  ctx.beginPath();
  ctx.arc(sx, sy, h * 0.11, 0, Math.PI * 2);
  ctx.fill();

  // 遠くの岩山（テーブルの形）
  const mesa = { par: 0.05 };
  const mOff = -camY * mesa.par * ppm * 0.5;
  ctx.fillStyle = '#8a4f6a';
  for (let k = -1; k < 6; k++) {
    const span = w * 0.9;
    const x = ((k * span * 0.37 + hash(k, 3) * span * 0.2 - camX * ppm * mesa.par * 0.2) % (span * 2.2)) + span * 0.1;
    const mw = w * (0.12 + hash(k, 5) * 0.14);
    const mh = h * (0.08 + hash(k, 6) * 0.07);
    const y = h * 0.64 + mOff;
    ctx.beginPath();
    ctx.moveTo(x - mw * 0.6, y);
    ctx.lineTo(x - mw * 0.42, y - mh);
    ctx.lineTo(x + mw * 0.42, y - mh * (0.9 + hash(k, 8) * 0.15));
    ctx.lineTo(x + mw * 0.6, y);
    ctx.fill();
  }

  const step = Math.max(4, w / 120);
  DUNES.forEach((L, li) => {
    const off = -camY * L.par * ppm * 0.5;
    const yAt = (sx2: number) => {
      const wx = (sx2 - w / 2) / ppm + camX * L.par;
      const n = Math.sin(wx * L.freq * 6.28) * 0.6 + Math.sin(wx * L.freq * 2.3 * 6.28 + 1.1) * 0.3;
      return h * (L.base - L.amp * n) + off;
    };
    ctx.fillStyle = L.color;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + step; x += step) ctx.lineTo(x, yAt(x));
    ctx.lineTo(w, h);
    ctx.fill();
    // 夕日の当たる砂丘の稜線
    ctx.strokeStyle = 'rgba(255,214,150,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= w + step; x += step) (x === 0 ? ctx.moveTo : ctx.lineTo).call(ctx, x, yAt(x));
    ctx.stroke();
    // まん中の砂丘の上を、ラクダの隊列がゆっくり歩く
    if (li === 1) {
      const span = w * 2.4;
      const sc = h * 0.035;
      for (let c = 0; c < 4; c++) {
        const x = ((((c * sc * 3.2 + time * 6 - camX * ppm * L.par) % span) + span) % span) - w * 0.4;
        camel(ctx, x, yAt(x) + sc * 0.1, sc, time * 3 + c * 1.7);
      }
    }
  });
  // 地平線のかすみ
  const m = ctx.createLinearGradient(0, h * 0.55, 0, h);
  m.addColorStop(0, 'rgba(255,200,140,0)');
  m.addColorStop(1, 'rgba(255,190,130,0.25)');
  ctx.fillStyle = m;
  ctx.fillRect(0, h * 0.55, w, h * 0.45);
}

/** ラクダの影（画面座標、足もとが (x, y)、s：大きさ） */
function camel(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, phase: number) {
  ctx.fillStyle = '#6a3546';
  ctx.strokeStyle = '#6a3546';
  ctx.lineWidth = s * 0.12;
  ctx.lineCap = 'round';
  // 脚（歩く）
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const lx = x + (i < 2 ? -0.5 : 0.5) * s + (i % 2) * 0.15 * s;
    const sw = Math.sin(phase + i * 1.6) * 0.18 * s;
    ctx.moveTo(lx, y - s * 0.9);
    ctx.lineTo(lx + sw, y);
  }
  ctx.stroke();
  // 胴とこぶ
  ctx.beginPath();
  ctx.ellipse(x, y - s * 1.05, s * 0.75, s * 0.28, 0, 0, Math.PI * 2);
  ctx.ellipse(x - s * 0.1, y - s * 1.3, s * 0.3, s * 0.25, 0, 0, Math.PI * 2);
  ctx.fill();
  // 首と頭
  ctx.lineWidth = s * 0.16;
  ctx.beginPath();
  ctx.moveTo(x + s * 0.65, y - s * 1.05);
  ctx.quadraticCurveTo(x + s * 1.1, y - s * 1.0, x + s * 1.05, y - s * 1.55);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x + s * 1.15, y - s * 1.58, s * 0.17, s * 0.09, 0.2, 0, Math.PI * 2);
  ctx.fill();
}

interface Thing {
  x: number;
  s: number;
  seed: number;
}

/** コースの奥：サボテン・遺跡の柱・岩・トカゲ・タンブルウィード */
export class DesertDecor {
  private cacti: Thing[] = [];
  private pillars: Thing[] = [];
  private stones: Thing[] = [];
  private lizards: Thing[] = [];
  private weeds: Thing[] = [];
  /** トカゲが逃げはじめた時刻（バイクが近づいたら走って逃げる） */
  private fled = new Map<number, number>();

  constructor(
    private terrain: Terrain,
    private backAt: (x: number) => number,
  ) {
    const r = makeRng(5150);
    const { start, finish } = terrain.course;
    for (let x = start - 30; x < finish + 40; x += 9 + r() * 14) this.cacti.push({ x, s: 0.8 + r() * 0.7, seed: r() * 100 });
    for (let x = start - 30; x < finish + 40; x += 3 + r() * 5) this.stones.push({ x, s: 0.3 + r() * 0.6, seed: r() * 100 });
    for (let x = start + 30; x < finish; x += 45 + r() * 40) this.lizards.push({ x, s: 1, seed: r() * 100 });
    for (let x = start + 20; x < finish + 20; x += 55 + r() * 45) this.weeds.push({ x, s: 0.35 + r() * 0.2, seed: r() * 100 });
    // 遺跡の柱：石段（遺跡）の障害物のまわりにまとめて立てる
    const ruin = terrain.course.obstacles.find((o) => o.id === 'd-ruins');
    if (ruin) for (let x = ruin.at - 6; x < ruin.at + 50; x += 4 + r() * 5) this.pillars.push({ x, s: 0.7 + r() * 0.6, seed: r() * 100 });
  }

  drawBack(ctx: CanvasRenderingContext2D, minX: number, maxX: number, bottom: number, _top: number, time: number, bikeX: number) {
    // 奥の地面（砂丘のすそ）
    ctx.beginPath();
    ctx.moveTo(Math.floor(minX), bottom);
    for (let x = Math.floor(minX); x <= maxX + 1; x += 1) ctx.lineTo(x, this.backAt(x));
    ctx.lineTo(maxX + 1, bottom);
    ctx.closePath();
    ctx.fillStyle = '#c98a55';
    ctx.fill();

    for (const p of this.pillars) {
      if (p.x < minX - 2 || p.x > maxX + 2) continue;
      pillar(ctx, p.x, this.backAt(p.x) - 0.3, p.s, p.seed);
    }
    for (const c of this.cacti) {
      if (c.x < minX - 2 || c.x > maxX + 2) continue;
      cactus(ctx, c.x, this.backAt(c.x) - 0.25, c.s, c.seed);
    }
    for (const s of this.stones) {
      if (s.x < minX - 1 || s.x > maxX + 1) continue;
      ctx.fillStyle = hash(1, s.seed) < 0.5 ? '#8a5236' : '#9c6040';
      ctx.beginPath();
      ctx.ellipse(s.x, this.backAt(s.x) - 0.2, s.s * 0.5, s.s * 0.28, 0, Math.PI, 0, true);
      ctx.fill();
    }
    // トカゲ：岩の上で日なたぼっこ。バイクが8mまで近づくと、しっぽを振って奥へ走って逃げる
    this.lizards.forEach((l, i) => {
      if (l.x < minX - 4 || l.x > maxX + 4) return;
      if (!this.fled.has(i) && bikeX > l.x - 8) this.fled.set(i, time);
      const t0 = this.fled.get(i);
      const run = t0 === undefined || time < t0 ? 0 : time - t0;
      if (run > 1.2) return;
      const x = l.x + run * 4;
      const y = this.backAt(l.x) - 0.12 + Math.min(0.3, run * 0.5);
      ctx.fillStyle = '#9c6040';
      ctx.beginPath();
      ctx.ellipse(l.x, this.backAt(l.x) - 0.2, 0.35, 0.18, 0, Math.PI, 0, true);
      ctx.fill();
      lizard(ctx, x, y + 0.02, run > 0 ? time * 30 : time * 2, 1 - run / 1.2);
    });
    // タンブルウィード：風に吹かれて、はずみながら転がる（コースの奥側）
    for (const wd of this.weeds) {
      const span = 40;
      const k = ((time * 3.2 + wd.seed * 7) % span + span) % span;
      const x = wd.x - span / 2 + k;
      if (x < minX - 1 || x > maxX + 1) continue;
      const hop = Math.abs(Math.sin(time * 4 + wd.seed)) * 0.35;
      const y = this.terrain.heightAt(x) + wd.s + hop + 0.05;
      tumbleweed(ctx, x, y, wd.s, -(k / wd.s));
    }
  }
}

function cactus(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, seed: number) {
  ctx.strokeStyle = '#4f6a3a';
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.32 * s;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + 2.4 * s);
  // 腕（左右・高さはまちまち）
  const a1 = 0.8 + hash(2, seed) * 0.6;
  ctx.moveTo(x, y + a1 * s);
  ctx.lineTo(x - 0.5 * s, y + a1 * s);
  ctx.lineTo(x - 0.5 * s, y + (a1 + 0.7) * s);
  if (hash(3, seed) < 0.7) {
    const a2 = 1.1 + hash(4, seed) * 0.5;
    ctx.moveTo(x, y + a2 * s);
    ctx.lineTo(x + 0.45 * s, y + a2 * s);
    ctx.lineTo(x + 0.45 * s, y + (a2 + 0.6) * s);
  }
  ctx.stroke();
  // 夕日の当たる右側
  ctx.strokeStyle = 'rgba(255,190,120,0.35)';
  ctx.lineWidth = 0.08 * s;
  ctx.beginPath();
  ctx.moveTo(x + 0.1 * s, y + 0.2 * s);
  ctx.lineTo(x + 0.1 * s, y + 2.3 * s);
  ctx.stroke();
}

/** 崩れかけた石の柱（遺跡） */
function pillar(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, seed: number) {
  const hgt = (1.6 + hash(5, seed) * 2.4) * s;
  const pw = 0.6 * s;
  ctx.fillStyle = '#b9805a';
  ctx.fillRect(x - pw / 2 - 0.12, y, pw + 0.24, 0.3 * s);
  ctx.fillStyle = '#c99068';
  ctx.beginPath();
  ctx.moveTo(x - pw / 2, y);
  ctx.lineTo(x - pw / 2, y + hgt);
  ctx.lineTo(x + pw * 0.1, y + hgt - 0.25 * s * hash(6, seed));
  ctx.lineTo(x + pw / 2, y + hgt * (0.85 + hash(7, seed) * 0.1));
  ctx.lineTo(x + pw / 2, y);
  ctx.fill();
  // 石積みの目地と影
  ctx.strokeStyle = 'rgba(90,50,40,0.45)';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  for (let k = 0.5; k < hgt * 0.85; k += 0.5) {
    ctx.moveTo(x - pw / 2, y + k);
    ctx.lineTo(x + pw / 2, y + k);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(90,40,50,0.25)';
  ctx.fillRect(x - pw / 2, y, pw * 0.3, hgt * 0.85);
}

function lizard(ctx: CanvasRenderingContext2D, x: number, y: number, wag: number, alpha: number) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  ctx.strokeStyle = '#5c7a3a';
  ctx.fillStyle = '#6d8c44';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.ellipse(x, y, 0.16, 0.045, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x - 0.14, y);
  ctx.quadraticCurveTo(x - 0.28, y + Math.sin(wag) * 0.06, x - 0.38, y + Math.sin(wag + 1) * 0.04);
  ctx.moveTo(x - 0.06, y);
  ctx.lineTo(x - 0.1, y - 0.06);
  ctx.moveTo(x + 0.08, y);
  ctx.lineTo(x + 0.12, y - 0.06);
  ctx.stroke();
  ctx.restore();
}

function tumbleweed(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, a: number) {
  ctx.strokeStyle = '#8a6438';
  ctx.lineWidth = 0.035;
  ctx.beginPath();
  for (let i = 0; i < 7; i++) {
    const t = a + i * 0.9;
    ctx.moveTo(x + Math.cos(t) * r, y + Math.sin(t) * r);
    ctx.quadraticCurveTo(x + Math.cos(t + 2) * r * 0.2, y + Math.sin(t + 2) * r * 0.2, x + Math.cos(t + 2.6) * r, y + Math.sin(t + 2.6) * r);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(200,160,100,0.6)';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.95, 0, Math.PI * 2);
  ctx.stroke();
}

/** 流砂の表面：少し濃くつやがあり、ゆっくりうねる（地形の上・バイクより奥に描く） */
export function drawQuicksandSurface(ctx: CanvasRenderingContext2D, t: Terrain, minX: number, maxX: number, time: number) {
  for (const s of t.course.surfaces) {
    if (s.type !== 'quicksand' || s.to < minX || s.from > maxX) continue;
    const x0 = Math.max(s.from, minX - 1);
    const x1 = Math.min(s.to, maxX + 1);
    const wave = (x: number) => t.heightAt(x) + 0.03 * Math.sin(x * 2.1 - time * 1.6) + 0.02 * Math.sin(x * 4.7 + time * 1.1);
    ctx.beginPath();
    ctx.moveTo(x0, t.heightAt(x0) - 0.35);
    for (let x = x0; x <= x1; x += 0.25) ctx.lineTo(x, wave(x));
    ctx.lineTo(x1, t.heightAt(x1) - 0.35);
    ctx.closePath();
    ctx.fillStyle = '#b97a42';
    ctx.fill();
    // つや：うねりに沿って動く明るい筋
    ctx.strokeStyle = 'rgba(255,226,170,0.7)';
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    for (let x = x0; x <= x1; x += 0.25) {
      const k = Math.sin(x * 1.3 - time * 0.9);
      if (k > 0.55) ctx.lineTo(x, wave(x) - 0.03);
      else ctx.moveTo(x, wave(x) - 0.03);
    }
    ctx.stroke();
  }
}

/** 沈んでいくバイクのまわりに盛り上がる砂（バイクより手前に描く）。sink 0〜1 で、タイヤ→車体の下のほうまで埋まる */
export function drawSinkSand(ctx: CanvasRenderingContext2D, t: Terrain, x: number, sink: number, time: number) {
  const h = sink * 0.95;
  const w = 1.6 + sink * 0.6;
  ctx.beginPath();
  ctx.moveTo(x - w - 0.6, t.heightAt(x - w - 0.6) - 0.1);
  for (let k = -w - 0.6; k <= w + 0.6; k += 0.1) {
    const e = Math.max(0, 1 - Math.abs(k) / (w + 0.6));
    const bump = h * Math.min(1, e * 1.8) + 0.04 * Math.sin(k * 6 + time * 3) * e;
    ctx.lineTo(x + k, t.heightAt(x + k) + bump);
  }
  ctx.lineTo(x + w + 0.6, t.heightAt(x + w + 0.6) - 0.1);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, t.heightAt(x) + h, 0, t.heightAt(x));
  g.addColorStop(0, '#e9b072');
  g.addColorStop(1, '#a8682f');
  ctx.fillStyle = g;
  ctx.fill();
  // 流れ込む砂の筋
  ctx.strokeStyle = 'rgba(120,70,30,0.35)';
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const k = (((i * 0.37 + time * 0.6) % 1) - 0.5) * 2 * w;
    ctx.moveTo(x + k, t.heightAt(x + k) + h * 0.3);
    ctx.lineTo(x + k * 0.7, t.heightAt(x + k) + h * 0.75);
  }
  ctx.stroke();
}
