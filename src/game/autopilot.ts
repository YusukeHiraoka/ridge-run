import { CROSS_TIME, type Game } from './game';
import type { BikeInput } from '../physics/bike';
import { T } from '../config/tuning';
import type { CourseData, Obstacle } from '../data/courses/types';

// 自動運転：テスト（npm run test:course）、タイトル・クレジットのデモ走行、CPUの走りの記録で使う

// ───────── 状態の読み取り ─────────

export function state(g: Game) {
  const b = g.bike;
  const p = b.chassis.getPosition();
  const v = b.chassis.getLinearVelocity();
  return {
    x: p.x,
    y: p.y,
    vx: v.x,
    vy: v.y,
    v: b.speed,
    a: b.chassis.getAngle(),
    w: b.chassis.getAngularVelocity(),
    pitch: g.pitch(),
    rearG: b.rearContacts > 0,
    frontG: b.frontContacts > 0,
    frontX: b.front.getPosition().x,
    rearX: b.rear.getPosition().x,
  };
}
export type S = ReturnType<typeof state>;

/** 放物線で飛んだとき、着地までの時間（秒） */
export function airTime(g: Game, s: S) {
  for (let k = 0.02; k < 3; k += 0.02) if (s.y + s.vy * k - 0.5 * T.gravity * k * k - 0.75 < g.terrain.heightAt(s.x + s.vx * k)) return k;
  return 3;
}

/** 放物線で飛んだときに着地する地点の斜面の角度 */
export function landingSlope(g: Game, s: S) {
  const t = g.terrain;
  for (let k = 0.02; k < 3; k += 0.02) {
    const X = s.x + s.vx * k;
    const Y = s.y + s.vy * k - 0.5 * T.gravity * k * k;
    if (Y - 0.75 < t.heightAt(X)) return t.slopeAt(X);
  }
  return t.slopeAt(s.x);
}

// ───────── 上手なライダー（障害物ごとのコツをパラメータで持つ） ─────────

export interface Technique {
  speed: number; // 目標の速さ (m/s)。超えたらブレーキ
  airBias?: number; // 空中で狙う角度のずれ（+で少し前上がり＝後輪から着地）
  maxPitch?: number; // 地上でこれ以上前上がりなら前傾してアクセルを緩める
  minPitch?: number; // 地上でこれ以上前下がりなら後傾
  wheelie?: { pre: number } | null; // marks の手前 pre m で後傾＋アクセルして前輪を上げる
  edgeBack?: number; // marks の手前 m から後傾（飛び降り・踏み切りで前に回るのを抑える）
  gentle?: boolean; // 空転しないようにアクセルを細かく開け閉め（泥）
  forbid?: ('back' | 'forward' | 'brake' | 'ease' | 'wait')[]; // その技を使わない（技が必要かどうかの確認用。wait：横切る動物を待たない）
}

export const TECH: Record<string, Technique> = {
  start: { speed: 12 },
  climb: { speed: 11, maxPitch: 0.12 },
  drop: { speed: 8, edgeBack: 1.5, airBias: 0.08 },
  whoops: { speed: 12, maxPitch: 0.15, minPitch: 0.15 },
  downjump: { speed: 12 },
  logs: { speed: 4, wheelie: { pre: 1.3 } },
  mudclimb: { speed: 11, gentle: true, maxPitch: 0.15 },
  stepup: { speed: 5, wheelie: { pre: 1.5 } },
  kicker: { speed: 11, edgeBack: 0.8, airBias: 0.05 },
  triple: { speed: 15 },
  // 丸太ゾーンは複数のライン：速さ4で前輪を上げて1本ずつ（約17秒）、速さ6〜8で台から飛び越える（約12秒）。
  // テストは遅めでも確実な前輪を上げるラインで確かめる
  logzone: { speed: 4, wheelie: { pre: 1.3 } },
  rocks: { speed: 4.5, wheelie: { pre: 1.4 }, maxPitch: 0.3 },
  bigjump: { speed: 20.5 },
  // けものみちの森
  'f-roots': { speed: 5, wheelie: { pre: 1.3 } },
  'f-mudpit': { speed: 7, gentle: true, maxPitch: 0.2 },
  'f-ruts': { speed: 7, maxPitch: 0.15, minPitch: 0.15, gentle: true },
  'f-fallen': { speed: 4, wheelie: { pre: 1.3 } },
  'f-stream': { speed: 5, wheelie: { pre: 1.4 }, maxPitch: 0.3 },
  'f-trail': { speed: 13, maxPitch: 0.2, minPitch: 0.2 },
  'f-mudclimb': { speed: 11, gentle: true, maxPitch: 0.15 },
  'f-gully': { speed: 12 },
  'f-rockroot': { speed: 4.5, wheelie: { pre: 1.4 }, maxPitch: 0.3 },
  'f-logstep': { speed: 5, wheelie: { pre: 1.5 } },
  'f-double': { speed: 14 },
  'f-final': { speed: 10, maxPitch: 0.15, minPitch: 0.15 },
  // 夕陽の砂丘ラリー
  'd-dunes': { speed: 16, gentle: true, maxPitch: 0.2, minPitch: 0.2 },
  'd-climb': { speed: 16, gentle: true, maxPitch: 0.15 },
  'd-quicksand': { speed: 14, gentle: true, minPitch: -0.12, maxPitch: 0.3 },
  'd-rocks': { speed: 4.5, wheelie: { pre: 1.4 }, maxPitch: 0.3 },
  'd-wash': { speed: 5, wheelie: { pre: 1.4 }, maxPitch: 0.3, gentle: true },
  'd-ruins': { speed: 5, wheelie: { pre: 1.5 } },
  'd-ripples': { speed: 8, maxPitch: 0.15, minPitch: 0.15, gentle: true },
  'd-bigdune': { speed: 20.5 },
  'd-final': { speed: 9, maxPitch: 0.15, minPitch: 0.15, gentle: true },
};

/** 障害物ごとのコツ（tech）で走る。marks は段差・踏み切りの位置 */
export function skilledFor(course: CourseData, g: Game, tech: Technique, marks: number[]): BikeInput {
  const s = state(g);
  const grounded = s.rearG || s.frontG;
  let throttle = s.v < tech.speed;
  let brake = grounded && s.v > tech.speed + 1.5;
  let lean = 0;
  if (!grounded) {
    // 空中：着地する斜面に車体の角度を合わせる（回転の勢いも見越す）
    const target = landingSlope(g, s) + (tech.airBias ?? 0.03);
    // 回転したあとでも一番近い向きで合わせる（1回転ぶんのずれは同じ向き）
    const d = target - (s.a + s.w * 0.25);
    const e = Math.atan2(Math.sin(d), Math.cos(d));
    lean = e < -0.04 ? 1 : e > 0.04 ? -1 : 0;
    throttle = false;
  } else {
    // フロントが上がりすぎたら、前傾してアクセルを緩める
    if (s.pitch > (tech.maxPitch ?? 0.35)) {
      lean = 1;
      throttle = false;
    } else if (s.pitch < -(tech.minPitch ?? 0.3)) lean = -1;
    if (tech.gentle) throttle = throttle && g.slip < 1.2;
  }
  for (const m of marks) {
    if (tech.edgeBack !== undefined && s.frontX > m - tech.edgeBack && s.rearX < m + 0.3) {
      lean = -1;
      throttle = false;
    }
    if (tech.wheelie && s.frontX > m - tech.wheelie.pre && s.rearX < m + 0.2) {
      // 前輪が段差を越えるまでは後傾＋アクセル、越えたら前傾して後輪を引き上げる
      if (s.frontX < m + 0.3) {
        lean = s.pitch > 0.45 ? 0 : -1;
        throttle = s.pitch < 0.35;
      } else if (grounded) lean = 1; // 浮いてしまったら空中の操作（着地面に合わせる）にまかせる
    }
  }
  // 動物がコースを横切っているときは、通り過ぎるまで待つ（着くころにコースの上にいるならブレーキ）
  (course.crossings ?? []).forEach((c, i) => {
    const st = g.crossing[i];
    if (tech.forbid?.includes('wait')) return;
    if (st.t === null || st.hit || c.x < s.x || c.x - s.x > 30) return;
    const arrive = st.t + (c.x - s.x) / Math.max(1, s.v);
    if (arrive > CROSS_TIME * 0.3 && arrive < CROSS_TIME * 0.75) {
      throttle = false;
      brake = grounded;
    }
  });
  const no = (k: 'back' | 'forward' | 'brake' | 'ease') => tech.forbid?.includes(k);
  if (no('back') && lean < 0) lean = 0;
  if (no('forward') && lean > 0) lean = 0;
  if (no('brake')) brake = false;
  if (no('ease')) throttle = !brake; // アクセルを緩めない
  return { throttle, brake: brake && !throttle, lean };
}

/** 障害物でのフリップ：回す向き（1=バク転）・回転数・近づく速さ・回転を止めはじめる先読み（秒） */
export interface FlipPlan {
  dir: 1 | -1;
  turns: number;
  speed: number;
  ant: number;
  /** 人っぽい着地のずれ (度)。+ で前上がり（後輪から）、- で前下がり（前輪から）。テスト用 */
  miss?: number;
}

/** 区間ごとのコツで走り、決めた障害物ではフリップする（タイトル・クレジットのデモ、CPUの記録） */
export class Autopilot {
  private unwrapped = 0;
  private last = 0;
  private a0 = 0;
  private wasAir = false;
  private flipped = new Set<string>(); // 1つの障害物で回るのは最初の大きな空中だけ
  private flipping = false;

  constructor(
    private course: CourseData,
    private opts: { speedScale?: number; flips?: Record<string, FlipPlan> } = {},
  ) {}

  reset(g: Game) {
    this.unwrapped = this.last = g.bike.chassis.getAngle();
    this.wasAir = false;
    this.flipping = false;
    this.flipped.clear();
  }

  read(g: Game): BikeInput {
    const s = state(g);
    let o: Obstacle | null = null;
    for (const ob of this.course.obstacles) if (ob.at <= s.x + 12) o = ob;
    const air = !s.rearG && !s.frontG;
    this.unwrapped += s.a - this.last;
    this.last = s.a;
    const plan = o ? this.opts.flips?.[o.id] : undefined;
    // 長く飛べるときだけ回す（着地後の小さな跳ねでは回さない）
    if (air && !this.wasAir) {
      this.a0 = this.unwrapped;
      this.flipping = !!plan && !this.flipped.has(o!.id) && airTime(g, s) > 1;
      if (this.flipping) this.flipped.add(o!.id);
    }
    this.wasAir = air;
    if (air && this.flipping && plan) {
      const slope = landingSlope(g, s);
      const turn = Math.round((this.a0 - slope) / (2 * Math.PI)) * 2 * Math.PI + slope + plan.dir * plan.turns * 2 * Math.PI + 0.03 + ((plan.miss ?? 0) * Math.PI) / 180;
      const e = turn - (this.unwrapped + s.w * plan.ant * g.bike.st('airSpin')); // よく回るバイクほど早めに止めはじめる
      return { throttle: false, brake: false, lean: e > 0.05 ? -1 : e < -0.05 ? 1 : 0 };
    }
    if (!air) this.flipping = false;
    // フリップする障害物へは、決めた速さで近づく
    if (!air && plan && o && !this.flipped.has(o.id)) return { throttle: s.v < plan.speed, brake: s.v > plan.speed + 1.5, lean: 0 };
    const t = TECH[o ? o.id : 'start'] ?? TECH.start;
    // フリップのブースト中は、次の障害物に近づくまで速さを抑えずにアクセルを開け続ける（前上がりの抑えなどのコツはそのまま）
    const next = this.course.obstacles.find((q) => q.at > s.x + 12);
    const roomy = !next || next.at - s.x > 12 + s.v * 1.5; // 次の障害物までにブレーキが間に合う
    let speed = t.speed * (this.opts.speedScale ?? 1);
    if (g.boost > 0 && o && this.flipped.has(o.id) && roomy) speed = 99;
    return skilledFor(this.course, g, { ...t, speed }, o ? o.marks : []);
  }
}

/** 上手い人がブーストを狙って決めるフリップ（コースの baseId ごと。テストの「フリップを決める走り」とCPUのチャンピオン）。踏み切りへは普段より少し速く入る */
export const FLIP_RUNS: Record<string, Record<string, FlipPlan>> = {
  'ridge-trial': { triple: { dir: 1, turns: 1, speed: 16, ant: 0.3 }, bigjump: { dir: 1, turns: 1, speed: 20.5, ant: 0.25 } },
  'forest-trail': { 'f-gully': { dir: 1, turns: 1, speed: 15, ant: 0.25 } },
  'desert-rally': { 'd-bigdune': { dir: 1, turns: 1, speed: 20.5, ant: 0.25 } },
};

/** タイトル・クレジットのデモ走行で決めるフリップ（森のジャンプは短いので回さない） */
export const DEMO_FLIPS: Record<string, FlipPlan> = {
  triple: { dir: 1, turns: 1, speed: 16, ant: 0.3 },
  bigjump: { dir: 1, turns: 1, speed: 20, ant: 0.25 },
};
