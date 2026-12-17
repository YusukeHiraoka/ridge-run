import type { Insets } from './hud';

// 左上のスコア（数字がカウントアップする）と、加点した数字がバイクの位置からスコアへ飛んでいく演出

interface Flyer {
  text: string;
  color: string;
  points: number;
  x0: number; // 出発点（CSS ピクセル）
  y0: number;
  t: number;
}

const FLY_TIME = 0.75;

export class ScoreHud {
  /** 実際のスコア */
  total = 0;
  /** 画面に出している数（届いた分だけ増え、なめらかにカウントアップする） */
  private target = 0;
  private shown = 0;
  private pop = 0;
  private flyers: Flyer[] = [];

  reset() {
    this.total = this.target = this.shown = 0;
    this.flyers.length = 0;
  }

  /** points 点を加える。x, y：バイクの画面上の位置（デバイスピクセル） */
  add(points: number, x: number, y: number, dpr: number, color = '#ffe066', label = '') {
    if (points <= 0) return;
    this.total += points;
    this.flyers.push({ text: `+${points.toLocaleString()}${label}`, color, points, x0: x / dpr, y0: y / dpr, t: 0 });
  }

  draw(ctx: CanvasRenderingContext2D, dt: number, W: number, H: number, dpr: number, safe: Insets) {
    const cw = W / dpr;
    const ch = H / dpr;
    const k = Math.max(0.85, Math.min(1.5, Math.min(ch, cw) / 400));
    const sx = 12 + safe.l;
    const sy = 8 + safe.t;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';

    // 飛んでいる数字：バイクの上でポンと出て、スコアの方へ吸い込まれる
    for (const f of this.flyers) {
      f.t += dt;
      const p = Math.min(1, f.t / FLY_TIME);
      const hold = 0.25; // 最初は少しその場で浮く
      const m = p < hold ? 0 : (p - hold) / (1 - hold);
      const e = m * m * (3 - 2 * m);
      const x = f.x0 + (sx + 60 * k - f.x0) * e;
      const y = f.y0 - 30 * k * Math.min(1, p / hold) + (sy + 30 * k - (f.y0 - 30 * k)) * e - Math.sin(e * Math.PI) * 60 * k;
      const size = (20 - 8 * e) * k * (p < 0.08 ? 0.6 + p * 5 : 1);
      ctx.font = `${size}px Anton, Impact, "Arial Black", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = size * 0.22;
      ctx.strokeStyle = 'rgba(20,10,0,0.85)';
      ctx.strokeText(f.text, x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, x, y);
      if (p >= 1) {
        this.target += f.points;
        this.pop = 1;
      }
    }
    this.flyers = this.flyers.filter((f) => f.t < FLY_TIME);

    // カウントアップ（差が大きいほど速く数える）
    const d = this.target - this.shown;
    if (d > 0) this.shown = Math.min(this.target, this.shown + Math.max(d * Math.min(1, dt * 6), 300 * dt * 10));
    this.pop = Math.max(0, this.pop - dt * 4);

    ctx.textAlign = 'left';
    ctx.font = `${11 * k}px Anton, Impact, "Arial Black", sans-serif`;
    ctx.lineWidth = 3 * k;
    ctx.strokeStyle = 'rgba(10,14,22,0.85)';
    ctx.strokeText('SCORE', sx, sy);
    ctx.fillStyle = '#ffd23f';
    ctx.fillText('SCORE', sx, sy);
    const s = 1 + this.pop * 0.25;
    const size = 24 * k;
    ctx.translate(sx, sy + 13 * k);
    ctx.scale(s, s);
    ctx.font = `${size}px Anton, Impact, "Arial Black", sans-serif`;
    ctx.lineWidth = size * 0.2;
    const txt = Math.round(this.shown).toString().padStart(6, '0');
    ctx.strokeText(txt, 0, 0);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(txt, 0, 0);
    ctx.restore();
  }
}
