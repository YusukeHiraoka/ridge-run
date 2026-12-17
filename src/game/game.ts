import { Vec2, World, type Contact, type Body } from 'planck';
import { T } from '../config/tuning';
import { Bike, GEO, type BikeInput } from '../physics/bike';
import { Terrain } from '../physics/terrain';
import { Particles, P, C } from '../render/particles';
import { makeRng } from './rng';
import type { CourseData, Surface } from '../data/courses/test';

export const STEP = 1 / 60;
const SUBSTEPS = 2;

export type GameEvent =
  | { type: 'land'; strength: 0 | 1 | 2; impact: number; x: number; y: number; surface: Surface }
  | { type: 'clean' }
  | { type: 'bottom'; v: number }
  | { type: 'splash'; s: number }
  | { type: 'crash' }
  | { type: 'gate'; index: number };

interface WheelState {
  body: Body;
  air: number; // 空中にいる時間
  landedAt: number; // 最後に着地した時刻
  wasGrounded: boolean;
  wasInWater: boolean;
  prevVel: Vec2;
}

/** 1つのレース（世界・地形・バイク・パーティクル）。固定ステップで進める */
export class Game {
  world: World;
  terrain: Terrain;
  bike: Bike;
  particles = new Particles();
  events: GameEvent[] = [];
  time = 0;
  crashTimer = 0;
  rng = makeRng(12345);
  private wheels: WheelState[];
  private safe: number[] = [];
  private safeTimer = 0;
  private emitAcc = 0;
  private bottomCooldown = 0;
  private crashRequested = false;
  /** 後輪の空転量（音とパーティクル用） */
  slip = 0;
  rearSurface: Surface = 'hard';
  rearInWater = false;
  /** 泥の汚れ (0〜1)。泥を走るとたまり、リスタートまで残る */
  dirt = 0;
  /** 通過済みのゲート（1回の走行で1度だけ花火を上げる） */
  private gatesPassed = new Set<number>();
  private lastX = 0;

  constructor(course: CourseData) {
    this.world = new World({ gravity: new Vec2(0, -T.gravity) });
    this.terrain = new Terrain(this.world, course);
    this.bike = new Bike(this.world, 0, 2);
    this.bike.reset(course.start, this.terrain.heightAt(course.start), 0);
    const ws = (body: Body): WheelState => ({
      body,
      air: 0,
      landedAt: -1,
      wasGrounded: true,
      wasInWater: false,
      prevVel: new Vec2(),
    });
    this.wheels = [ws(this.bike.rear), ws(this.bike.front)];

    const tag = (c: Contact) => {
      const a = c.getFixtureA().getUserData() as string;
      const b = c.getFixtureB().getUserData() as string;
      return a === 'terrain' ? b : b === 'terrain' ? a : null;
    };
    this.world.on('begin-contact', (c) => this.onContact(tag(c), 1));
    this.world.on('end-contact', (c) => this.onContact(tag(c), -1));
    // 路面ごとの摩擦
    this.world.on('pre-solve', (c) => {
      const t = tag(c);
      if (t !== 'rear' && t !== 'front') return;
      const w = t === 'rear' ? this.bike.rear : this.bike.front;
      c.setFriction(this.terrain.friction(this.terrain.surfaceAt(w.getPosition().x)) * T.tireGrip);
    });
  }

  private onContact(t: string | null, d: number) {
    if (t === 'rear') this.bike.rearContacts += d;
    else if (t === 'front') this.bike.frontContacts += d;
    else if (t === 'head' && d > 0) this.crashRequested = true;
    else if (t === 'chassis' && d > 0) {
      // 車体が地面に当たっただけならOK。ひっくり返っていたらクラッシュ
      const x = this.bike.chassis.getPosition().x;
      if (Math.abs(angleDiff(this.bike.chassis.getAngle(), this.terrain.slopeAt(x))) > Math.PI * 0.55)
        this.crashRequested = true;
    }
  }

  restart() {
    this.respawn(this.terrain.course.start);
    this.safe = [];
    this.particles.count = 0;
    this.dirt = 0;
    this.gatesPassed.clear();
  }

  private respawn(x: number) {
    this.bike.reset(x, this.terrain.heightAt(x), this.terrain.slopeAt(x));
    for (const w of this.wheels) {
      w.air = 0;
      w.wasGrounded = true;
      w.prevVel.set(0, 0);
    }
    this.crashTimer = 0;
    this.crashRequested = false;
  }

  step(input: BikeInput) {
    const dt = STEP;
    this.time += dt;
    const bike = this.bike;
    const active = this.crashTimer === 0;
    this.world.setGravity(new Vec2(0, -T.gravity));
    for (const w of this.wheels) w.prevVel.set(w.body.getLinearVelocity());

    bike.update(input, dt, active);
    // 2回に分けて進める：着地の一瞬でサスがストロークを突き抜けにくくなる
    let bottom = 0;
    for (let i = 0; i < SUBSTEPS; i++) {
      bike.substep(dt / SUBSTEPS);
      bottom = Math.max(bottom, bike.bottomOut);
      this.applyDrag();
      this.world.step(dt / SUBSTEPS, 8, 3);
    }
    bike.afterStep(dt);
    this.bottomCooldown -= dt;
    if (bottom > 1.2 && this.bottomCooldown <= 0) {
      this.events.push({ type: 'bottom', v: bottom });
      this.bottomCooldown = 0.25;
    }

    this.detectLandings();
    this.emitParticles(dt);
    this.detectGates();
    this.particles.update(dt, this.terrain);

    // クラッシュ → 0.8秒後に少し前の安全な位置から再開
    if (this.crashRequested && active) {
      this.crashTimer = 0.8;
      this.events.push({ type: 'crash' });
    }
    this.crashRequested = false;
    if (this.crashTimer > 0) {
      this.crashTimer -= dt;
      if (this.crashTimer <= 0) this.respawn(this.safe.length ? this.safe[0] : this.terrain.course.start);
    } else this.recordSafe(dt);
  }

  /** 泥の転がり抵抗と水の抵抗 */
  private applyDrag() {
    const v = this.bike.chassis.getLinearVelocity();
    const sp = v.length();
    if (sp < 0.01) return;
    let f = 0;
    for (const w of this.wheels) {
      const p = w.body.getPosition();
      const grounded = w.body === this.bike.rear ? this.bike.rearContacts > 0 : this.bike.frontContacts > 0;
      if (grounded && this.terrain.surfaceAt(p.x) === 'mud') f += T.dragMud * sp * 0.5;
      const lvl = this.terrain.waterLevelAt(p.x);
      if (lvl !== null) {
        const depth = Math.min(1, Math.max(0, (lvl - (p.y - GEO.wheelR)) / (GEO.wheelR * 2)));
        f += T.dragWater * sp * sp * depth * 0.5;
      }
    }
    if (f > 0) {
      f = Math.min(f, (this.bike.chassis.getMass() * sp) / STEP * 0.5); // 抵抗で逆走しないように
      this.bike.chassis.applyForceToCenter(new Vec2((-v.x / sp) * f, (-v.y / sp) * f));
    }
  }

  private detectLandings() {
    const bike = this.bike;
    for (let i = 0; i < 2; i++) {
      const w = this.wheels[i];
      const grounded = i === 0 ? bike.rearContacts > 0 : bike.frontContacts > 0;
      const p = w.body.getPosition();
      if (grounded && !w.wasGrounded && w.air > 0.15 && this.crashTimer === 0) {
        const slope = this.terrain.slopeAt(p.x);
        const nx = -Math.sin(slope);
        const ny = Math.cos(slope);
        const impact = Math.max(0, -(w.prevVel.x * nx + w.prevVel.y * ny));
        const strength = impact >= T.landLarge ? 2 : impact >= T.landMedium ? 1 : 0;
        const surface = this.terrain.surfaceAt(p.x);
        this.events.push({ type: 'land', strength, impact, x: p.x, y: p.y - GEO.wheelR, surface });
        this.landingDust(p.x, p.y - GEO.wheelR, impact, surface);
        if (surface === 'mud') this.dirt = Math.min(1, this.dirt + impact * 0.012);

        const diff = Math.abs(angleDiff(bike.chassis.getAngle(), slope)) * (180 / Math.PI);
        if (strength >= 1 && diff > T.crashLandAngle) this.crashRequested = true;
        // もう片方の車輪もほぼ同時に着地していたら「きれいな着地」
        const other = this.wheels[1 - i];
        if (this.time - other.landedAt < T.cleanLandWindow && other.landedAt > 0 && diff < T.cleanLandAngle && impact > 2) {
          const a = bike.chassis.getAngle();
          const m = bike.chassis.getMass() * T.cleanLandBoost;
          bike.chassis.applyLinearImpulse(new Vec2(Math.cos(a) * m, Math.sin(a) * m), bike.chassis.getWorldCenter());
          this.events.push({ type: 'clean' });
        }
        w.landedAt = this.time;
      }
      w.air = grounded ? 0 : w.air + STEP;
      w.wasGrounded = grounded;

      // 水に入った瞬間の水しぶき
      const lvl = this.terrain.waterLevelAt(p.x);
      const inWater = lvl !== null && p.y - GEO.wheelR < lvl;
      if (inWater && !w.wasInWater) {
        const v = w.body.getLinearVelocity();
        const s = Math.min(1, v.length() / 18);
        this.splash(p.x, lvl!, v.x, s);
        this.events.push({ type: 'splash', s });
      }
      w.wasInWater = inWater;
    }
  }

  private detectGates() {
    const x = this.bike.chassis.getPosition().x;
    this.terrain.course.gates.forEach((g, i) => {
      if (this.lastX < g.x && x >= g.x && !this.gatesPassed.has(i)) {
        this.gatesPassed.add(i);
        this.events.push({ type: 'gate', index: i });
      }
    });
    this.lastX = x;
  }

  private recordSafe(dt: number) {
    const b = this.bike;
    this.safeTimer += dt;
    if (this.safeTimer < 0.5) return;
    this.safeTimer = 0;
    const x = b.chassis.getPosition().x;
    const ok =
      b.rearContacts > 0 &&
      b.frontContacts > 0 &&
      Math.abs(angleDiff(b.chassis.getAngle(), this.terrain.slopeAt(x))) < 0.35 &&
      this.terrain.waterLevelAt(x) === null;
    if (!ok) return;
    this.safe.push(x);
    if (this.safe.length > 4) this.safe.shift(); // 約2秒前の位置から再開する
  }

  // ───────── パーティクルの発生 ─────────

  private emitParticles(dt: number) {
    const bike = this.bike;
    const r = this.rng;
    const p = bike.rear.getPosition();
    const slope = this.terrain.slopeAt(p.x);
    const tx = Math.cos(slope);
    const ty = Math.sin(slope);
    const v = bike.rear.getLinearVelocity();
    const groundSpeed = v.x * tx + v.y * ty;
    const wheelSpeed = -bike.rear.getAngularVelocity() * GEO.wheelR;
    this.slip = Math.abs(wheelSpeed - groundSpeed);
    const surface = this.terrain.surfaceAt(p.x);
    this.rearSurface = surface;
    const lvl = this.terrain.waterLevelAt(p.x);
    this.rearInWater = lvl !== null && p.y - GEO.wheelR < lvl;
    if (bike.rearContacts === 0 && !this.rearInWater) return;

    // 接地点（ホイールの真下、斜面の法線方向）
    const cx = p.x + Math.sin(slope) * GEO.wheelR;
    const cy = p.y - Math.cos(slope) * GEO.wheelR;
    const spin = Math.abs(wheelSpeed);
    const dir = wheelSpeed >= 0 ? -1 : 1; // タイヤが蹴り出す向き
    const speed = Math.abs(groundSpeed);
    if (surface === 'mud' && !this.rearInWater) this.dirt = Math.min(1, this.dirt + dt * (0.004 + speed * 0.006 + this.slip * 0.004));

    // 発生量 ＝ 空転量 × 速度 × 路面ごとの係数
    let rate: number;
    if (this.rearInWater) rate = (this.slip * 10 + speed * 7) * T.waterAmount;
    else if (surface === 'mud') rate = (this.slip * 14 + speed * 5 + bike.throttle * 8) * T.mudAmount;
    else rate = (this.slip * 7 + speed * 2.5 + bike.throttle * 4) * T.dustAmount;
    this.emitAcc += rate * dt;
    while (this.emitAcc >= 1) {
      this.emitAcc -= 1;
      const kick = 0.3 + spin * 0.35 * (0.4 + r() * 0.6);
      const bx = tx * dir;
      const by = ty * dir;
      if (this.rearInWater) {
        const wl = lvl!;
        this.particles.spawn(P.Drop, cx, wl, bx * kick + v.x * 0.3, 2 + r() * 3 + speed * 0.15, 0.03 + r() * 0.04, 0.7 + r() * 0.4, C.water + (r() < 0.5 ? 0 : 1));
        if (r() < 0.25)
          this.particles.spawn(P.Mist, cx, wl + 0.1, bx * kick * 0.3, 0.6 + r(), 0.15 + r() * 0.15, 0.6 + r() * 0.5, C.mist, 0.8);
      } else if (surface === 'mud') {
        this.particles.spawn(P.Mud, cx, cy + 0.05, bx * kick * 0.9 + (r() - 0.5), by * kick + 1.5 + r() * 3.5, 0.05 + r() * 0.06, 1.2, C.mud + (r() < 0.6 ? 0 : 1));
        if (r() < 0.12) this.dust(cx, cy, bx * kick * 0.3, 0.5, 0.7, C.mud);
      } else {
        this.dust(cx, cy, bx * kick * 0.5 + v.x * 0.1, by * kick * 0.3 + 0.4 + r() * 1.2, 1, C.dust);
        if (r() < 0.2 + Math.min(0.4, this.slip * 0.04))
          this.particles.spawn(P.Pebble, cx, cy + 0.05, bx * kick * 0.8, by * kick * 0.5 + 2 + r() * 3, 0.03 + r() * 0.035, 1.5, C.dust);
      }
    }
  }

  private dust(x: number, y: number, vx: number, vy: number, scale: number, color: number) {
    const r = this.rng;
    const s = (0.12 + r() * 0.18) * T.dustSize * scale;
    this.particles.spawn(P.Dust, x + (r() - 0.5) * 0.2, y + 0.1, vx, vy, s, (0.8 + r() * 0.9) * T.dustLife, color, (0.5 + r() * 0.5) * T.dustSize);
  }

  /** 着地の土煙：強さに応じて左右に広がる */
  private landingDust(x: number, y: number, impact: number, surface: Surface) {
    const r = this.rng;
    if (this.terrain.waterLevelAt(x) !== null) return;
    const n = Math.round(Math.min(40, impact * 3.2) * T.landDustAmount);
    const color = surface === 'mud' ? C.mud : C.dust;
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const sp = (1.5 + r() * 3) * (0.4 + impact * 0.1);
      this.dust(x + side * r() * 0.4, y, side * sp, 0.3 + r() * 1.2, 1 + impact * 0.06, color);
      if (surface === 'mud' && r() < 0.5)
        this.particles.spawn(P.Mud, x, y + 0.05, side * sp * 0.8, 2 + r() * impact * 0.5, 0.05 + r() * 0.05, 1, C.mud);
    }
  }

  private splash(x: number, level: number, vx: number, s: number) {
    const r = this.rng;
    const n = Math.round((12 + s * 70) * T.waterAmount);
    for (let i = 0; i < n; i++) {
      const up = 2 + r() * (3 + s * 7);
      this.particles.spawn(P.Drop, x + (r() - 0.5) * 0.6, level, vx * (0.2 + r() * 0.5) + (r() - 0.5) * 4 * s, up, 0.03 + r() * 0.06, 1 + r() * 0.5, C.water + (r() < 0.6 ? 0 : 1));
    }
    for (let i = 0; i < n / 5; i++)
      this.particles.spawn(P.Mist, x + (r() - 0.5), level + 0.2, vx * 0.2 + (r() - 0.5) * 2, 0.5 + r() * 2 * s, 0.25 + r() * 0.3, 0.8 + r() * 0.6, C.mist, 1 + s);
  }
}

/** 角度の差（-π〜π） */
export function angleDiff(a: number, b: number) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
