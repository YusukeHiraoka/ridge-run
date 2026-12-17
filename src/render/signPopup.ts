// 黄色い注意書き看板を、コースから画面の上部（タイムの下）へ飛ばして、しばらく読めるように固定する

const FLY = 0.45; // コースから飛んでくる時間（秒）
const HOLD = 2.8; // 固定して見せる時間（秒。飛んでくる時間を含む）
const FADE = 0.45; // 消えていく時間（秒）

interface Popup {
  lines: string[];
  t: number;
  /** 飛び立つ位置と大きさ（画面のピクセル） */
  fx: number;
  fy: number;
  fw: number;
}

export class SignPopup {
  private p: Popup | null = null;

  get active() {
    return this.p !== null;
  }

  /** text：「\n」で2行まで。fx, fy：コース上の看板の中心、fw：その幅（画面のピクセル） */
  start(text: string, fx: number, fy: number, fw: number) {
    this.p = { lines: text.split('\n').slice(0, 2), t: 0, fx, fy, fw };
    this.slot = 0;
  }

  clear() {
    this.p = null;
  }

  /** 今いる置き場所（0＝上、1＝下）と、画面上のなめらかな位置 */
  private slot = 0;
  private cx = 0;
  private cy = 0;

  /**
   * 置き場所は2つ：上（HUD の下）と下（操作ボタンのあいだ・上）。ふだんは上。
   * ライダーとバイク（avoid）が上の置き場所にかかるなら下へ移す。両方かかるときだけ透けさせる。
   * k：画面の大きさの基準（画面のピクセル）
   */
  draw(
    ctx: CanvasRenderingContext2D,
    dt: number,
    k: number,
    time: number,
    slots: { top: { x: number; y: number }; bottom: { x: number; y: number }; maxW: number },
    avoid: { x0: number; y0: number; x1: number; y1: number },
  ) {
    const p = this.p;
    if (!p) return;
    p.t += dt;
    if (p.t > HOLD + FADE) {
      this.p = null;
      return;
    }
    // 看板の大きさ：文字は大きく、幅は置き場所に収まるまで
    const font = 26 * k;
    ctx.font = `900 ${font}px sans-serif`;
    const textW = Math.max(...p.lines.map((l) => ctx.measureText(l).width));
    let w = textW + 34 * k;
    const fit = Math.min(1, slots.maxW / w);
    w *= fit;
    const lineH = font * 1.15 * fit;
    const h = p.lines.length * lineH + 22 * k * fit;
    const m = 6 * k;
    // 置き場所ごとの看板の中心（上は上端を、下は下端を合わせる）
    const at = (i: number) => (i === 0 ? { x: slots.top.x, y: slots.top.y + h / 2 + m } : { x: slots.bottom.x, y: slots.bottom.y - h / 2 - m - 14 * k });
    const hits = (i: number) => {
      const c = at(i);
      return c.x - w / 2 < avoid.x1 && c.x + w / 2 > avoid.x0 && c.y - h / 2 < avoid.y1 && c.y + h / 2 + 14 * k > avoid.y0;
    };
    if (hits(this.slot) && !hits(1 - this.slot)) this.slot = 1 - this.slot;
    const target = at(this.slot);
    if (p.t <= dt) {
      this.cx = target.x;
      this.cy = target.y;
    }
    // 置き場所を移るときはスッと動く
    const kk = 1 - Math.exp(-dt * 10);
    this.cx += (target.x - this.cx) * kk;
    this.cy += (target.y - this.cy) * kk;

    // コースの位置から飛んでくる（大きさも合わせる）。上の置き場所へは弧を描いて上がる
    const f = Math.min(1, p.t / FLY);
    const e = 1 - Math.pow(1 - f, 3);
    const x = p.fx + (this.cx - p.fx) * e;
    const s = (p.fw / w) * (1 - e) + e * (1 + Math.sin(Math.min(1, p.t / (FLY + 0.25)) * Math.PI) * 0.08);
    let y = p.fy + (this.cy - p.fy) * e - (this.slot === 0 ? Math.sin(f * Math.PI) * 40 * k : 0);
    y = Math.max(slots.top.y + (h * s) / 2 + m, y); // HUD より上には出ない
    // 着いたあとは風に揺れるように少しだけ傾く・奥行き方向に回る
    const settle = Math.max(0, p.t - FLY);
    const sway = Math.sin(settle * 3.1) * 0.035 * Math.exp(-settle * 0.6) + (1 - e) * 0.25;
    const turn = Math.cos(Math.sin(time * 1.7) * 0.18 + (1 - e) * 1.1);

    let alpha = p.t > HOLD ? 1 - (p.t - HOLD) / FADE : 1;
    if (hits(0) && hits(1)) alpha *= 0.2;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(x, y);
    ctx.rotate(sway);
    ctx.scale(s * turn, s);
    const d = 5 * k; // 板の厚み
    // 影
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-w / 2 + d * 1.6, -h / 2 + d * 2, w, h);
    // 支柱（板の下に少しだけ）
    ctx.fillStyle = '#6b5a44';
    ctx.fillRect(-w * 0.32 - 3 * k, h / 2 - 2, 6 * k, 14 * k);
    ctx.fillRect(w * 0.32 - 3 * k, h / 2 - 2, 6 * k, 14 * k);
    // 板の厚み（右下にずらした暗い面）→ 黒い縁 → 黄色い面
    ctx.fillStyle = '#b88f12';
    ctx.fillRect(-w / 2 + d, -h / 2 + d, w, h);
    ctx.fillStyle = '#1b1b1f';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = '#ffd23f';
    ctx.fillRect(-w / 2 + 3 * k, -h / 2 + 3 * k, w - 6 * k, h - 6 * k);
    // 光の当たり方（上が少し明るい）
    const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    g.addColorStop(0, 'rgba(255,255,255,0.28)');
    g.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2 + 3 * k, -h / 2 + 3 * k, w - 6 * k, h - 6 * k);
    ctx.fillStyle = '#1b1b1f';
    ctx.font = `900 ${font * fit}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    p.lines.forEach((l, i) => ctx.fillText(l, 0, (i - (p.lines.length - 1) / 2) * lineH + 1));
    ctx.restore();
  }
}
