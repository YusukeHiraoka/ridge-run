import { T } from '../config/tuning';
import type { Terrain } from '../physics/terrain';

/** パーティクルの種類 */
export enum P {
  Dust, // ふわっと膨らむ土ぼこり
  Pebble, // 小石・土くれ（放物線で落ちる）
  Mud, // 泥はね（重く、速度方向に伸びる）
  Drop, // 水しぶきの粒
  Mist, // 水の霧
}

const CAP = 2000; // プールの大きさ（実際の上限は T.particleMax）

// 色は路面の色から作る。明るい側（太陽側）と暗い側をパレットで持つ
export const PALETTE = {
  dust: ['#c9a57a', '#a9845c', '#e2c79f'], // 中・暗・明
  mud: ['#5b3d24', '#3f2916', '#7a5638'],
  water: ['#e8f4fb', '#a9d3ea', '#ffffff'],
  mist: ['#dfeef6'],
  sand: ['#e6b77e', '#c48c55', '#f6d6a2'], // 夕日に染まった砂
};
const COLORS = [...PALETTE.dust, ...PALETTE.mud, ...PALETTE.water, ...PALETTE.mist, ...PALETTE.sand];
export const C = { dust: 0, mud: 3, water: 6, mist: 9, sand: 10 };

/** オブジェクトプール：配列を使い回し、毎フレーム new しない */
export class Particles {
  x = new Float32Array(CAP);
  y = new Float32Array(CAP);
  vx = new Float32Array(CAP);
  vy = new Float32Array(CAP);
  life = new Float32Array(CAP);
  maxLife = new Float32Array(CAP);
  size = new Float32Array(CAP);
  grow = new Float32Array(CAP);
  kind = new Uint8Array(CAP);
  color = new Uint8Array(CAP);
  count = 0;

  spawn(kind: P, x: number, y: number, vx: number, vy: number, size: number, life: number, color: number, grow = 0) {
    let i = this.count;
    if (i >= Math.min(CAP, T.particleMax)) {
      // 満杯なら一番古い（先頭）を上書き
      i = 0;
      let oldest = 0;
      for (let k = 0; k < this.count; k += 7) {
        const age = this.maxLife[k] - this.life[k];
        if (age > oldest) {
          oldest = age;
          i = k;
        }
      }
    } else this.count++;
    this.x[i] = x;
    this.y[i] = y;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.grow[i] = grow;
    this.kind[i] = kind;
    this.color[i] = color;
  }

  private kill(i: number) {
    const j = --this.count;
    this.x[i] = this.x[j];
    this.y[i] = this.y[j];
    this.vx[i] = this.vx[j];
    this.vy[i] = this.vy[j];
    this.life[i] = this.life[j];
    this.maxLife[i] = this.maxLife[j];
    this.size[i] = this.size[j];
    this.grow[i] = this.grow[j];
    this.kind[i] = this.kind[j];
    this.color[i] = this.color[j];
  }

  update(dt: number, terrain: Terrain) {
    const g = T.gravity;
    for (let i = this.count - 1; i >= 0; i--) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.kill(i);
        continue;
      }
      const k = this.kind[i];
      if (k === P.Dust || k === P.Mist) {
        // 空気抵抗が強く、少しだけ浮く
        const drag = Math.exp(-dt * (k === P.Dust ? 2.2 : 3));
        this.vx[i] *= drag;
        this.vy[i] = this.vy[i] * drag + 0.25 * dt;
        this.size[i] += this.grow[i] * dt;
      } else {
        const drag = Math.exp(-dt * 0.4);
        this.vx[i] *= drag;
        this.vy[i] = this.vy[i] * drag - g * dt;
      }
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
      if (k !== P.Dust && k !== P.Mist) {
        const gy = terrain.heightAt(this.x[i]);
        if (this.y[i] < gy) {
          if (k === P.Pebble && this.vy[i] < -2) {
            // 小石は一度だけ小さく跳ねる
            this.y[i] = gy;
            this.vy[i] *= -0.25;
            this.vx[i] *= 0.5;
          } else this.kill(i);
        }
      }
    }
  }

  /** layer 0 = バイクの奥（土ぼこり・霧）, 1 = 手前（粒） */
  draw(ctx: CanvasRenderingContext2D, layer: 0 | 1, minX: number, maxX: number) {
    for (let i = 0; i < this.count; i++) {
      const k = this.kind[i];
      const back = k === P.Dust || k === P.Mist;
      if (back !== (layer === 0)) continue;
      const x = this.x[i];
      if (x < minX || x > maxX) continue;
      const y = this.y[i];
      const t = this.life[i] / this.maxLife[i]; // 1→0
      const s = this.size[i];
      const c = this.color[i];
      if (back) {
        // ふわっと出て、ゆっくり薄くなる
        const a = Math.min(1, (1 - t) * 6) * t * (k === P.Mist ? 0.35 : 0.55);
        ctx.globalAlpha = a;
        ctx.fillStyle = COLORS[c + (k === P.Dust ? 1 : 0)];
        ctx.beginPath();
        ctx.arc(x, y, s, 0, Math.PI * 2);
        ctx.fill();
        if (k === P.Dust && s > 0.25) {
          // 太陽側（左上）を明るく
          ctx.fillStyle = COLORS[c + 2];
          ctx.beginPath();
          ctx.arc(x - s * 0.22, y + s * 0.22, s * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        ctx.globalAlpha = Math.min(1, t * 3);
        ctx.strokeStyle = COLORS[c + (k === P.Pebble ? 1 : 0)];
        ctx.lineWidth = s;
        // 速度方向に引き伸ばす
        const st = k === P.Pebble ? 0.008 : k === P.Mud ? 0.022 : 0.03;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - this.vx[i] * st - 0.001, y - this.vy[i] * st);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}
