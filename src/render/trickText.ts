import { T } from '../config/tuning';
import { makeRng } from '../game/rng';

// 着地・トリックの立体文字。文字の立体部分は出るときに一度だけ別のキャンバスに描いて、毎フレームは画像を動かすだけにする。

/** 言葉のランク（色と豪華さが変わる） */
export type TrickRank = 'nice' | 'gate' | 'big' | 'perfect' | 'flip' | 'hype' | 'count' | 'boost';

interface Style {
  face: string[]; // 表面のグラデーション（上→下）
  side: string; // 押し出した側面の色
  outline: string; // 縁取り
  sparkle: number; // キラキラの粒の数
  rays: string | null; // 後ろの光の放射の色
  level: number; // 0〜3（効果音の華やかさ）
}

const STYLES: Record<TrickRank, Style> = {
  nice: { face: ['#ffffff', '#8fe1ff', '#36a9f0'], side: '#14507f', outline: '#0a1c30', sparkle: 0, rays: null, level: 0 },
  gate: { face: ['#eaffd0', '#7fe36b', '#1fa851'], side: '#0c5a2c', outline: '#06230f', sparkle: 6, rays: null, level: 0 },
  count: { face: ['#ffffff', '#fff1a0', '#ffc21a'], side: '#8a4b00', outline: '#2a1600', sparkle: 0, rays: null, level: 0 },
  big: { face: ['#fff59a', '#ffc21a', '#ff7a12'], side: '#8a3400', outline: '#2c1000', sparkle: 10, rays: null, level: 1 },
  perfect: { face: ['#fffbe0', '#ffe066', '#e0a100'], side: '#7a4a00', outline: '#2a1700', sparkle: 16, rays: 'rgba(255,226,120,', level: 2 },
  flip: { face: ['#ffd1f4', '#ff5fcf', '#8a3dff'], side: '#3a0f70', outline: '#16052e', sparkle: 22, rays: 'rgba(225,140,255,', level: 3 },
  boost: { face: ['#ffffff', '#7ff3ff', '#1f8cff'], side: '#0a2f6e', outline: '#03102a', sparkle: 18, rays: 'rgba(120,220,255,', level: 3 },
  hype: { face: ['#fff36b', '#ff9a1f', '#ff3b2a', '#c5121f'], side: '#5c0710', outline: '#200206', sparkle: 26, rays: 'rgba(255,170,60,', level: 3 },
};

const FONT = 'Anton, Impact, "Arial Narrow Bold", "Arial Black", sans-serif';
// 太くて幅の詰まったフォント（Google Fonts）。読み込めなければシステムの太字で代用される
void document.fonts?.load(`64px Anton`).catch(() => {});

const SKEW = -0.22; // イタリック風の傾き

/** 立体文字を1枚のキャンバスに描く（出るときに一度だけ） */
function bake(text: string, sub: string, style: Style, px: number) {
  const depth = Math.max(3, Math.round(px * 0.1));
  const line = px * 0.15;
  const subPx = px * 0.42;
  const m = document.createElement('canvas').getContext('2d')!;
  m.font = `${px}px ${FONT}`;
  const w = m.measureText(text).width;
  m.font = `${subPx}px ${FONT}`;
  const sw = sub ? m.measureText(sub).width : 0;
  const padX = line + depth + px * 0.35;
  const W = Math.ceil(Math.max(w, sw) + padX * 2);
  const H = Math.ceil(px * 1.25 + (sub ? subPx * 1.3 : 0) + line * 2 + depth + px * 0.2);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const c = cv.getContext('2d')!;
  c.lineJoin = 'round';
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';

  const draw = (str: string, size: number, baseY: number, st: Style) => {
    c.save();
    c.translate(W / 2, baseY);
    c.transform(1, 0, SKEW, 1, 0, 0);
    c.font = `${size}px ${FONT}`;
    const d = Math.max(2, Math.round(depth * (size / px)));
    const lw = line * (size / px);
    // 下の影（ぼかし）
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.45)';
    c.shadowBlur = size * 0.12;
    c.shadowOffsetY = size * 0.08;
    c.lineWidth = lw;
    c.strokeStyle = st.outline;
    c.strokeText(str, d, d);
    c.restore();
    // 押し出し：同じ文字を少しずつずらして重ねる（奥ほど暗い）
    for (let i = d; i >= 1; i--) {
      c.lineWidth = lw;
      c.strokeStyle = st.outline;
      c.strokeText(str, i, i);
      c.fillStyle = shade(st.side, 0.55 + 0.45 * (1 - i / d));
      c.fillText(str, i, i);
    }
    // 表面：太い縁取り＋グラデーション
    c.lineWidth = lw;
    c.strokeStyle = st.outline;
    c.strokeText(str, 0, 0);
    const g = c.createLinearGradient(0, -size * 0.75, 0, size * 0.02);
    st.face.forEach((col, i) => g.addColorStop(i / (st.face.length - 1), col));
    c.fillStyle = g;
    c.fillText(str, 0, 0);
    // 上半分につやを乗せる
    c.save();
    c.beginPath();
    c.rect(-W, -size * 0.8, W * 2, size * 0.36);
    c.clip();
    c.fillStyle = 'rgba(255,255,255,0.28)';
    c.fillText(str, 0, 0);
    c.restore();
    c.restore();
  };
  const top = line + px * 0.12;
  draw(text, px, top + px * 0.95, style);
  if (sub) draw(sub, subPx, top + px * 1.1 + subPx * 1.05, STYLES.count);
  return cv;
}

/** 色を暗くする（k=1でそのまま） */
function shade(hex: string, k: number) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * k);
  const g = Math.round(((n >> 8) & 255) * k);
  const b = Math.round((n & 255) * k);
  return `rgb(${r},${g},${b})`;
}

/** 光の放射（回して使う） */
function bakeRays(color: string, size: number) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d')!;
  const r = size / 2;
  c.translate(r, r);
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const g = c.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    g.addColorStop(0, color + '0.75)');
    g.addColorStop(1, color + '0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 0);
    c.arc(0, 0, r, a - 0.09, a + 0.09);
    c.fill();
  }
  const glow = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.55);
  glow.addColorStop(0, color + '0.5)');
  glow.addColorStop(1, color + '0)');
  c.fillStyle = glow;
  c.beginPath();
  c.arc(0, 0, r * 0.55, 0, Math.PI * 2);
  c.fill();
  return cv;
}

interface Spark {
  x: number; // 文字の中心からの位置（文字の幅・高さに対する割合）
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  gold: boolean;
}

interface Item {
  img: HTMLCanvasElement;
  rays: HTMLCanvasElement | null;
  sparks: Spark[];
  t: number;
  dur: number;
  slot: number; // 0=下, 1=上（古いほうを上に押し上げる）
  center: boolean; // 画面の中央に出す（カウントダウン）
}

/** 画面に出る立体文字（同時に2つまで） */
export class TrickTexts {
  private items: Item[] = [];
  private rng = makeRng(77);
  private rayCache = new Map<string, HTMLCanvasElement>();

  get active() {
    return this.items.length > 0;
  }

  clear() {
    this.items.length = 0;
  }

  /** px：文字の大きさ（画面のピクセル） */
  show(text: string, rank: TrickRank, px: number, sub = '', center = false, dur = T.trickTextTime) {
    if (!T.trickTextOn) return;
    const style = STYLES[rank];
    const size = Math.round(px * T.trickTextSize);
    const img = bake(text, sub, style, size);
    let rays: HTMLCanvasElement | null = null;
    if (style.rays) {
      const key = style.rays + Math.round(size / 8);
      rays = this.rayCache.get(key) ?? bakeRays(style.rays, Math.round(size * 3.2));
      this.rayCache.set(key, rays);
    }
    const sparks: Spark[] = [];
    for (let i = 0; i < style.sparkle; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = 0.35 + this.rng() * 0.3;
      sparks.push({
        x: Math.cos(a) * r,
        y: Math.sin(a) * r * 0.9,
        vx: Math.cos(a) * (0.15 + this.rng() * 0.25),
        vy: Math.sin(a) * (0.15 + this.rng() * 0.25) - 0.1,
        size: 0.05 + this.rng() * 0.07,
        phase: this.rng() * 6,
        gold: this.rng() < 0.6,
      });
    }
    if (center) this.items = this.items.filter((it) => !it.center);
    // 同時に出すのは2つまで：古いものを消して、残りを上に押し上げる
    while (this.items.length >= 2) this.items.shift();
    for (const it of this.items) it.slot = 1;
    this.items.push({ img, rays, sparks, t: 0, dur, slot: 0, center });
  }

  /** ax, ay：バイクの少し上（画面のピクセル）。s：画面の大きさの基準 */
  draw(ctx: CanvasRenderingContext2D, dt: number, ax: number, ay: number, W: number, H: number) {
    this.items = this.items.filter((it) => (it.t += dt) < it.dur);
    for (const it of this.items) {
      const k = it.t / it.dur;
      const { img } = it;
      // ポンと出てオーバーシュート → 少し揺れる → 上に浮きながら消える
      const pop = Math.min(1, it.t / 0.22);
      const scale = 0.25 + 0.75 * backOut(pop);
      const wob = Math.sin(it.t * 24) * 0.06 * Math.exp(-it.t * 5);
      const fadeK = Math.max(0, (k - 0.62) / 0.38);
      const alpha = 1 - fadeK * fadeK;
      const rise = fadeK * fadeK * img.height * 0.9;
      let x = it.center ? W / 2 : ax;
      let y = it.center ? H * 0.38 : ay - it.slot * img.height * 0.8;
      y -= rise;
      // 画面からはみ出さないように
      x = Math.min(W - img.width * 0.5, Math.max(img.width * 0.5, x));
      y = Math.max(img.height * 0.5, y);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      if (it.rays) {
        ctx.save();
        ctx.globalAlpha = alpha * 0.8 * Math.min(1, it.t / 0.15);
        ctx.globalCompositeOperation = 'lighter';
        ctx.rotate(it.t * 0.9);
        const rs = (it.rays.width / 2) * scale;
        ctx.drawImage(it.rays, -rs, -rs, rs * 2, rs * 2);
        ctx.restore();
      }
      ctx.rotate(wob);
      ctx.scale(scale, scale);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      // キラキラの粒（4方向に光る星）
      for (const s of it.sparks) {
        const tw = Math.max(0, Math.sin(it.t * 14 + s.phase));
        if (tw < 0.05) continue;
        const px = (s.x + s.vx * it.t) * img.width;
        const py = (s.y + s.vy * it.t) * img.height * 1.6;
        const r = s.size * img.height * tw;
        ctx.fillStyle = s.gold ? '#fff2a8' : '#ffffff';
        ctx.beginPath();
        ctx.moveTo(px, py - r);
        ctx.lineTo(px + r * 0.22, py - r * 0.22);
        ctx.lineTo(px + r, py);
        ctx.lineTo(px + r * 0.22, py + r * 0.22);
        ctx.lineTo(px, py + r);
        ctx.lineTo(px - r * 0.22, py + r * 0.22);
        ctx.lineTo(px - r, py);
        ctx.lineTo(px - r * 0.22, py - r * 0.22);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }
}

/** 行きすぎて戻るイージング */
function backOut(p: number) {
  const s = 2.6;
  const q = p - 1;
  return 1 + (s + 1) * q * q * q + s * q * q;
}

/** 止まった画面（リザルト）用に、立体文字を1枚の画像にする */
export const bakeWord = (text: string, rank: TrickRank, px: number) => bake(text, '', STYLES[rank], Math.round(px));

/** そのランクの効果音の華やかさ（0〜3） */
export const rankLevel = (r: TrickRank) => STYLES[r].level;
