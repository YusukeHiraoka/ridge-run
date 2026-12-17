import { T } from '../config/tuning';
import { makeRng } from '../game/rng';

// 花火：打ち上げ玉が昇り、上空でパッと開いて、光の粒が落ちながら消える。
// 粒は専用のオブジェクトプールで使い回す（毎フレーム new しない）。

const CAP = 1500;
const G = 3.2; // 光の粒の落ち方（ふわっと落ちるように弱め）
const SHELL = 0;
const SPARK = 1;
const FLASH = 2;

const COLORS = ['#ff3b3b', '#ffb000', '#1f9bff', '#2ecc40', '#ff3fb4', '#8a5cff', '#ff7a00', '#e0218a']; // 昼空でも見える濃い色

export class Fireworks {
  private x = new Float32Array(CAP);
  private y = new Float32Array(CAP);
  private vx = new Float32Array(CAP);
  private vy = new Float32Array(CAP);
  private life = new Float32Array(CAP);
  private maxLife = new Float32Array(CAP);
  private size = new Float32Array(CAP);
  private kind = new Uint8Array(CAP);
  private color = new Uint8Array(CAP);
  private power = new Float32Array(CAP); // 打ち上げ玉の大きさ
  count = 0;
  private rng = makeRng(777);
  /** 上空で開いた瞬間（音を鳴らす） */
  onBurst: (power: number) => void = () => {};
  /** 打ち上げた瞬間 */
  onLaunch: (power: number) => void = () => {};

  private add(kind: number, x: number, y: number, vx: number, vy: number, life: number, size: number, color: number, power = 0) {
    if (this.count >= CAP) return; // 満杯なら諦める（花火は飾りなので）
    const i = this.count++;
    this.kind[i] = kind;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.color[i] = color;
    this.power[i] = power;
  }

  /** (x, groundY) から高さ h まで打ち上げる。power: 1=普通, 2以上で豪華 */
  launch(x: number, groundY: number, h: number, power = 1, delay = 0) {
    const g = 9;
    const vy = Math.sqrt(2 * g * h);
    // delay の間は地面の下で待たせる（life に足して、上昇は update 側で始める）
    if (this.count >= CAP) return;
    this.add(SHELL, x, groundY, (this.rng() - 0.5) * 0.8, vy, vy / g + delay, 0.06, Math.floor(this.rng() * COLORS.length), power);
    this.maxLife[this.count - 1] = vy / g; // 上昇にかかる時間（life がこれを下回ったら昇り始める）
  }

  clear() {
    this.count = 0;
  }

  private kill(i: number) {
    const j = --this.count;
    this.kind[i] = this.kind[j];
    this.x[i] = this.x[j];
    this.y[i] = this.y[j];
    this.vx[i] = this.vx[j];
    this.vy[i] = this.vy[j];
    this.life[i] = this.life[j];
    this.maxLife[i] = this.maxLife[j];
    this.size[i] = this.size[j];
    this.color[i] = this.color[j];
    this.power[i] = this.power[j];
  }

  private burst(x: number, y: number, color: number, power: number) {
    const r = this.rng;
    const n = Math.round((50 + power * 40) * T.fireworkAmount);
    const speed = 3.2 + power * 1.3;
    const second = power >= 2 ? Math.floor(r() * COLORS.length) : color; // 豪華なときは2色
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 0.2;
      const s = speed * (0.75 + r() * 0.3);
      this.add(SPARK, x, y, Math.cos(a) * s, Math.sin(a) * s, 1.3 + r() * 0.9, 0.05 + r() * 0.03, k % 3 === 0 ? second : color);
    }
    this.add(FLASH, x, y, 0, 0, 0.2, 0.5 + power * 0.25, color);
    this.onBurst(power);
  }

  update(dt: number) {
    for (let i = this.count - 1; i >= 0; i--) {
      this.life[i] -= dt;
      const k = this.kind[i];
      if (k === SHELL) {
        if (this.life[i] > this.maxLife[i]) continue; // まだ打ち上げ待ち
        if (this.power[i] > 0) {
          this.onLaunch(this.power[i]);
          this.power[i] = -this.power[i]; // 負＝打ち上げ済み
        }
        this.vy[i] -= 9 * dt;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
        if (this.life[i] <= 0) {
          const x = this.x[i];
          const y = this.y[i];
          const c = this.color[i];
          const p = Math.abs(this.power[i]);
          this.kill(i);
          this.burst(x, y, c, p);
        }
        continue;
      }
      if (this.life[i] <= 0) {
        this.kill(i);
        continue;
      }
      if (k === SPARK) {
        const drag = Math.exp(-dt * 1.8);
        this.vx[i] *= drag;
        this.vy[i] = this.vy[i] * drag - G * dt;
        this.x[i] += this.vx[i] * dt;
        this.y[i] += this.vy[i] * dt;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, minX: number, maxX: number, time: number) {
    if (!this.count) return;
    ctx.save();
    // 昼の明るい空でも色が飛ばないよう、加算ではなく普通に重ねる
    ctx.lineCap = 'round';
    for (let i = 0; i < this.count; i++) {
      const x = this.x[i];
      if (x < minX - 4 || x > maxX + 4) continue;
      const k = this.kind[i];
      const y = this.y[i];
      const col = COLORS[this.color[i]];
      if (k === SHELL) {
        if (this.life[i] > this.maxLife[i]) continue;
        // 昇っていく光の尾
        ctx.globalAlpha = 0.9;
        ctx.strokeStyle = '#ffe9b0';
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - this.vx[i] * 0.06, y - this.vy[i] * 0.06);
        ctx.stroke();
      } else if (k === SPARK) {
        const t = this.life[i] / this.maxLife[i]; // 1→0
        // 消えぎわはチラチラ瞬く
        const flicker = t < 0.35 ? (Math.sin(time * 40 + i * 1.7) > 0 ? 1 : 0.3) : 1;
        ctx.globalAlpha = Math.min(1, t * 1.6) * flicker;
        ctx.strokeStyle = col;
        ctx.lineWidth = this.size[i] * (0.6 + t * 0.6);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - this.vx[i] * 0.05, y - this.vy[i] * 0.05 + 0.001);
        ctx.stroke();
      } else {
        // 開いた瞬間の光
        const t = this.life[i] / this.maxLife[i];
        ctx.globalAlpha = t * 0.35;
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(x, y, this.size[i] * (1.4 - t * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
