// サルのターザン：森の区間で、画面の上の方のツタからツタへ飛び移りながらバイクを追いかける（見た目だけ）。
// 速く走ると置いていかれ、ゆっくりだと先回りして待つ。ジャンプやフリップを決めると、しっぽでぶら下がって手を叩く

import { drawMonkey } from './animals';

const VINE_GAP = 7; // ツタの間隔 (m)
const LEAP_TIME = 0.5; // 次のツタへ飛ぶ時間（秒）
const SWING = 0.35; // つかんでいるツタの振れ幅（rad）
const SWING_W = 2.6; // 振れる速さ（rad/秒）

export class MonkeyTarzan {
  private vines: number[] = [];
  private zone: { from: number; to: number } | null = null;
  private active = false;
  private hold = 0; // つかんでいるツタの番号
  private t = 0; // つかんでからの時間
  private leap: { from: number; to: number; p: number; x0: number; y0: number } | null = null;
  private cheerT = 0;
  private fadeIn = 0;
  /** 画面の上端（ワールド座標）とツタの長さ。毎フレーム決める */
  private pivotY = 0;
  private len = 4;
  /** 鳴かせたいとき true（main が音にする） */
  call = false;

  constructor(zones: { from: number; to: number }[]) {
    for (const z of zones) for (let x = z.from + 4; x <= z.to - 2; x += VINE_GAP) this.vines.push(x);
    this.zone = zones[0] ?? null;
  }

  reset() {
    this.active = false;
    this.leap = null;
    this.cheerT = 0;
  }

  /** ジャンプやフリップが決まった */
  cheer() {
    if (!this.active || !this.onScreen) return;
    this.cheerT = 1.6;
    this.call = true;
  }

  private onScreen = false;

  private swingAngle() {
    return SWING * Math.sin(this.t * SWING_W);
  }

  private handOf(i: number, angle: number) {
    return { x: this.vines[i] + Math.sin(angle) * this.len, y: this.pivotY - Math.cos(angle) * this.len };
  }

  /** camTop：画面の上端のワールド y、viewH：画面に映る高さ (m) */
  update(dt: number, bikeX: number, camTop: number, viewH: number, minX: number, maxX: number) {
    const z = this.zone;
    if (!z || !this.vines.length) return;
    // つかむ手の高さは画面の上から26%（タイムの表示の下、ライダーより上）
    this.pivotY = camTop + 1.5;
    this.len = 1.5 + viewH * 0.26;
    if (!this.active) {
      // 区間に入ったら、少し先のツタに現れる
      if (bikeX > z.from - 15 && bikeX < z.to - 20) {
        const i = this.vines.findIndex((v) => v > bikeX + 9);
        if (i < 0) return;
        this.active = true;
        this.hold = i;
        this.t = 0;
        this.fadeIn = 0;
        this.call = true;
      } else return;
    }
    this.fadeIn = Math.min(1, this.fadeIn + dt * 2);
    this.cheerT = Math.max(0, this.cheerT - dt);
    const x = this.leap ? this.vines[this.leap.to] : this.vines[this.hold];
    this.onScreen = x > minX - 2 && x < maxX + 2;
    if (this.leap) {
      this.leap.p += dt / LEAP_TIME;
      if (this.leap.p >= 1) {
        this.hold = this.leap.to;
        this.t = -Math.PI / 2 / SWING_W; // 後ろに振れたところでつかむ
        this.leap = null;
      }
      return;
    }
    this.t += dt;
    // 先回りしすぎたら待つ。追いつかれそうなら、前に振れたときに次のツタへ（離されていたら振れを待たずに飛ぶ）
    const target = bikeX + 4;
    const forward = Math.cos(this.t * SWING_W) > 0 && this.swingAngle() > 0.1;
    const chasing = this.vines[this.hold] < bikeX - 1;
    const next = this.hold + 1;
    if (this.cheerT <= 0 && next < this.vines.length && this.vines[this.hold] < target && (forward || chasing)) {
      const h = this.handOf(this.hold, this.swingAngle());
      this.leap = { from: this.hold, to: next, p: 0, x0: h.x, y0: h.y };
    }
  }

  draw(ctx: CanvasRenderingContext2D, minX: number, maxX: number, time: number) {
    if (!this.vines.length) return;
    // ツタ（画面の上から垂れ下がる）
    ctx.lineCap = 'round';
    for (let i = 0; i < this.vines.length; i++) {
      const vx = this.vines[i];
      if (vx < minX - 6 || vx > maxX + 6) continue;
      const held = this.active && !this.leap && i === this.hold;
      const a = held ? this.swingAngle() : Math.sin(time * 1.1 + i) * 0.06;
      const len = held ? this.len : this.len - 0.3;
      const ex = vx + Math.sin(a) * len;
      const ey = this.pivotY - Math.cos(a) * len;
      ctx.strokeStyle = '#3f6a2e';
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(vx, this.pivotY + 3);
      ctx.quadraticCurveTo(vx + Math.sin(a) * len * 0.5 + 0.15, this.pivotY - Math.cos(a) * len * 0.5, ex, ey);
      ctx.stroke();
      ctx.fillStyle = '#4f8a38';
      for (let k = 1; k < 6; k++) {
        const f = k / 6;
        const lx = vx + (ex - vx) * f + (k % 2 ? 0.1 : -0.1);
        const ly = this.pivotY + (ey - this.pivotY) * f;
        ctx.beginPath();
        ctx.ellipse(lx, ly, 0.14, 0.07, k % 2 ? 0.6 : -0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (!this.active) return;
    // サル
    let hx: number, hy: number, pose: 'hang' | 'clap' | 'leap';
    if (this.leap) {
      const L = this.leap;
      const to = this.handOf(L.to, -SWING);
      const p = L.p;
      hx = L.x0 + (to.x - L.x0) * p;
      hy = L.y0 + (to.y - L.y0) * p + Math.sin(p * Math.PI) * 0.9;
      pose = 'leap';
    } else {
      const h = this.handOf(this.hold, this.swingAngle());
      hx = h.x;
      hy = h.y;
      pose = this.cheerT > 0 ? 'clap' : 'hang';
    }
    if (hx < minX - 2 || hx > maxX + 2) return;
    ctx.save();
    ctx.globalAlpha = this.fadeIn;
    ctx.translate(hx, hy);
    ctx.rotate(this.leap ? -0.5 + this.leap.p * 0.8 : this.swingAngle() * 0.8);
    ctx.scale(1.6, 1.6);
    drawMonkey(ctx, pose, time);
    ctx.restore();
  }
}
