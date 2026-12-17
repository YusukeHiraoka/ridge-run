// 森のコースの見た目：何層もの木々・木漏れ日・薄いもや（画面座標）と、
// コースの奥の大きな木・ツタ・苔・下草、手前のシダ（ワールド座標）

import type { Terrain } from '../physics/terrain';
import { makeRng } from '../game/rng';

/** 0〜1 の決まった乱数（位置ごとに同じ値） */
const hash = (k: number, seed: number) => {
  const s = Math.sin(k * 127.1 + seed * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// 奥から手前へ：動きの割合・木の間隔・幹の色・地面の高さ（画面の割合）
const LAYERS = [
  { par: 0.08, gap: 3.2, trunk: '#9fb49a', leaf: '#8aa486', base: 0.66, wMin: 0.12, wMax: 0.3 },
  { par: 0.18, gap: 4.5, trunk: '#6f8a6c', leaf: '#5e7f58', base: 0.72, wMin: 0.2, wMax: 0.45 },
  { par: 0.34, gap: 6.5, trunk: '#4a5f45', leaf: '#3f5e3a', base: 0.8, wMin: 0.35, wMax: 0.7 },
];

/** 空の代わりの森の奥（画面座標）。朝の柔らかい光が木々のあいだから差し込む */
export function drawForestBackground(ctx: CanvasRenderingContext2D, w: number, h: number, camX: number, camY: number, ppm: number, time: number) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#3d5a3c');
  g.addColorStop(0.35, '#a9c08a');
  g.addColorStop(0.7, '#e3e6bf');
  g.addColorStop(1, '#c9d3a4');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // 朝日（左上の木々の向こう）
  const sx = w * 0.22;
  const sy = h * 0.28;
  const sun = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.6);
  sun.addColorStop(0, 'rgba(255,246,210,0.95)');
  sun.addColorStop(0.2, 'rgba(255,236,180,0.45)');
  sun.addColorStop(1, 'rgba(255,230,170,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, w, h);

  LAYERS.forEach((L, li) => {
    const off = -camY * L.par * ppm * 0.5;
    const scale = ppm * (0.35 + L.par); // 奥ほど小さく
    const left = camX * L.par - w / 2 / scale;
    const right = camX * L.par + w / 2 / scale;
    const toX = (wx: number) => (wx - camX * L.par) * scale + w / 2;
    const groundY = h * L.base + off;
    // 幹
    ctx.fillStyle = L.trunk;
    for (let k = Math.floor(left / L.gap) - 1; k <= Math.ceil(right / L.gap) + 1; k++) {
      const wx = (k + hash(k, li) * 0.8) * L.gap;
      const tw = (L.wMin + hash(k, li + 7) * (L.wMax - L.wMin)) * scale;
      const x = toX(wx);
      ctx.beginPath();
      ctx.moveTo(x - tw * 0.5, -10);
      ctx.lineTo(x + tw * 0.5, -10);
      ctx.lineTo(x + tw * 0.62, groundY);
      ctx.lineTo(x - tw * 0.62, groundY);
      ctx.fill();
    }
    // 上の葉のかたまり（画面の上を覆う）
    ctx.fillStyle = L.leaf;
    const blob = L.gap * 0.9;
    for (let k = Math.floor(left / blob) - 1; k <= Math.ceil(right / blob) + 1; k++) {
      const x = toX((k + hash(k, li + 3)) * blob);
      const r = (0.7 + hash(k, li + 5) * 0.9) * blob * scale * 0.55;
      const y = h * (0.02 + li * 0.04) + hash(k, li + 9) * h * 0.08 + off * 0.3;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.3, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // 下草の線
    ctx.beginPath();
    ctx.moveTo(0, h);
    const step = Math.max(6, w / 90);
    for (let x = 0; x <= w + step; x += step) {
      const wx = (x - w / 2) / scale + camX * L.par;
      ctx.lineTo(x, groundY - (0.25 + 0.2 * Math.sin(wx * 1.7 + li) + 0.12 * Math.sin(wx * 4.3)) * scale);
    }
    ctx.lineTo(w, h);
    ctx.fill();
    // 層のあいだのもや（奥ほど白っぽく）
    const m = ctx.createLinearGradient(0, groundY - h * 0.25, 0, groundY + h * 0.05);
    m.addColorStop(0, 'rgba(232,236,205,0)');
    m.addColorStop(1, `rgba(232,236,205,${0.45 - li * 0.1})`);
    ctx.fillStyle = m;
    ctx.fillRect(0, groundY - h * 0.25, w, h * 0.3);
  });

  // 木漏れ日：斜めに差し込む光の帯（ゆっくり明滅する）
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    // カメラの動きの1割だけ流れる（遠くの光）。画面の幅の1.6倍で回り込む
    const span = w * 1.6;
    const x = ((((i * 0.31 + hash(i, 4) * 0.1) * span - camX * ppm * 0.1) % span) + span) % span - w * 0.3;
    const a = 0.05 + 0.035 * Math.sin(time * 0.6 + i * 1.9);
    const bw = w * (0.04 + hash(i, 2) * 0.05);
    const gr = ctx.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, `rgba(255,240,190,${a * 1.6})`);
    gr.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + bw, 0);
    ctx.lineTo(x + bw * 2.2 + h * 0.35, h);
    ctx.lineTo(x + h * 0.35, h);
    ctx.fill();
  }
  ctx.restore();
}

interface Tree {
  x: number;
  w: number; // 幹の太さ (m)
  moss: number; // 苔の量
  vine: boolean; // ツタが絡む
  seed: number;
}

/** コースの奥（地形より奥）の大きな木・ツタ・下草と、手前のシダ */
export class ForestDecor {
  private trees: Tree[] = [];
  private ferns: { x: number; s: number; seed: number }[] = [];
  private front: { x: number; s: number; seed: number }[] = [];

  constructor(
    private terrain: Terrain,
    private backAt: (x: number) => number,
  ) {
    const r = makeRng(9090);
    const { start, finish } = terrain.course;
    for (let x = start - 30; x < finish + 40; x += 6 + r() * 9) this.trees.push({ x, w: 0.45 + r() * 0.55, moss: r(), vine: r() < 0.45, seed: r() * 100 });
    for (let x = start - 30; x < finish + 40; x += 1.2 + r() * 2.2) this.ferns.push({ x, s: 0.6 + r() * 0.7, seed: r() * 100 });
    for (let x = start - 20; x < finish + 40; x += 9 + r() * 14) if (terrain.waterLevelAt(x) === null) this.front.push({ x, s: 0.8 + r() * 0.6, seed: r() * 100 });
  }

  /** 地形より奥：木の幹（根元はコースの奥の地面）・ツタ・苔・下草 */
  drawBack(ctx: CanvasRenderingContext2D, minX: number, maxX: number, bottom: number, top: number, time: number) {
    // 奥の地面（森の床）
    ctx.beginPath();
    ctx.moveTo(Math.floor(minX), bottom);
    for (let x = Math.floor(minX); x <= maxX + 1; x += 1) ctx.lineTo(x, this.backAt(x));
    ctx.lineTo(maxX + 1, bottom);
    ctx.closePath();
    ctx.fillStyle = '#4f6a3c';
    ctx.fill();

    for (const t of this.trees) {
      if (t.x < minX - 3 || t.x > maxX + 3) continue;
      const y0 = this.backAt(t.x) - 0.2;
      const yTop = top + 2;
      // 根の張り出し
      ctx.fillStyle = '#4a3a2a';
      ctx.beginPath();
      ctx.moveTo(t.x - t.w * 1.6, y0 - 0.1);
      ctx.quadraticCurveTo(t.x - t.w * 0.6, y0 + 0.2, t.x - t.w * 0.5, y0 + 1.2);
      ctx.lineTo(t.x + t.w * 0.5, y0 + 1.2);
      ctx.quadraticCurveTo(t.x + t.w * 0.6, y0 + 0.2, t.x + t.w * 1.6, y0 - 0.1);
      ctx.fill();
      // 幹（上はわずかに細く、少し曲がる）
      const bend = Math.sin(t.seed) * 0.4;
      ctx.fillStyle = '#5b4632';
      ctx.beginPath();
      ctx.moveTo(t.x - t.w * 0.5, y0);
      ctx.quadraticCurveTo(t.x - t.w * 0.45 + bend, (y0 + yTop) / 2, t.x - t.w * 0.38 + bend * 1.5, yTop);
      ctx.lineTo(t.x + t.w * 0.38 + bend * 1.5, yTop);
      ctx.quadraticCurveTo(t.x + t.w * 0.45 + bend, (y0 + yTop) / 2, t.x + t.w * 0.5, y0);
      ctx.fill();
      // 光の当たる側（左）を明るく
      ctx.fillStyle = 'rgba(255,230,170,0.16)';
      ctx.fillRect(t.x - t.w * 0.45 + bend * 0.5, y0, t.w * 0.22, yTop - y0);
      // 樹皮のすじ
      ctx.strokeStyle = 'rgba(40,28,18,0.45)';
      ctx.lineWidth = 0.04;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const bx = t.x + (i - 1) * t.w * 0.25 + bend * 0.6;
        ctx.moveTo(bx, y0 + 0.3 + i * 0.4);
        ctx.lineTo(bx + 0.05, y0 + 2.5 + hash(i, t.seed) * 3);
      }
      ctx.stroke();
      // 苔（根元と幹の右側）
      if (t.moss > 0.3) {
        ctx.fillStyle = '#6f9a3e';
        ctx.beginPath();
        ctx.ellipse(t.x + t.w * 0.3, y0 + 0.6, t.w * 0.28, 0.6 + t.moss * 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#86b04c';
        ctx.beginPath();
        ctx.ellipse(t.x - t.w * 0.1, y0 + 0.15, t.w * 0.7, 0.18, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // ツタ：幹に絡んで垂れ下がる
      if (t.vine) {
        ctx.strokeStyle = '#3f6a2e';
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        for (let k = 0; k <= 14; k++) {
          const yy = y0 + 0.4 + k * 0.5;
          const xx = t.x + Math.sin(k * 1.3 + t.seed) * t.w * 0.5 + bend * (k / 14);
          k === 0 ? ctx.moveTo(xx, yy) : ctx.lineTo(xx, yy);
        }
        ctx.stroke();
        // 垂れ下がるツタ（風でゆれる）
        const hx = t.x + t.w * 0.9 + bend;
        const sway = Math.sin(time * 0.9 + t.seed) * 0.25;
        ctx.beginPath();
        ctx.moveTo(hx, yTop);
        ctx.quadraticCurveTo(hx + sway, y0 + 5, hx + sway * 1.6, y0 + 2.2);
        ctx.stroke();
        ctx.fillStyle = '#4f8a38';
        for (let k = 0; k < 6; k++) {
          const ly = y0 + 2.4 + k * 0.7;
          const lx = hx + sway * (1.6 - k * 0.2) + (k % 2 ? 0.1 : -0.1);
          ctx.beginPath();
          ctx.ellipse(lx, ly, 0.13, 0.07, k % 2 ? 0.5 : -0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // 下草（シダ）
    for (const f of this.ferns) {
      if (f.x < minX - 2 || f.x > maxX + 2) continue;
      fern(ctx, f.x, this.backAt(f.x) - 0.15, f.s, f.seed, time, '#4e7a34', '#65943f');
    }
  }

  /** バイクより手前：ところどころ大きなシダ（地面より下に描いて、バイクに重ならないようにする） */
  drawFront(ctx: CanvasRenderingContext2D, minX: number, maxX: number, time: number) {
    for (const f of this.front) {
      if (f.x < minX - 3 || f.x > maxX + 3) continue;
      fern(ctx, f.x, this.terrain.groundAt(f.x) - 1.25, f.s * 1.5, f.seed, time, '#2f4f22', '#3f6a2c');
    }
  }
}

/** シダの株：根元 (x, y) から左右に葉を広げる */
function fern(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, seed: number, time: number, c1: string, c2: string) {
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = -1.1 + (i / (n - 1)) * 2.2 + Math.sin(time * 1.3 + seed + i) * 0.05;
    const len = s * (0.7 + hash(i, seed) * 0.4);
    const ex = x + Math.sin(a) * len;
    const ey = y + Math.cos(a) * len * 0.8;
    ctx.fillStyle = i % 2 ? c1 : c2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + Math.sin(a) * len * 0.5 - 0.12 * s, y + Math.cos(a) * len * 0.6 + 0.1 * s, ex, ey);
    ctx.quadraticCurveTo(x + Math.sin(a) * len * 0.5 + 0.12 * s, y + Math.cos(a) * len * 0.4 - 0.05 * s, x, y);
    ctx.fill();
  }
}
