import { Vec2, World, type Contact, type Body } from 'planck';
import { T, type BikeId } from '../config/tuning';
import { Bike, GEO, type BikeInput } from '../physics/bike';
import { Terrain } from '../physics/terrain';
import { Particles, P, C } from '../render/particles';
import { makeRng } from './rng';
import type { CourseData, Surface } from '../data/courses/test';
import { isSand } from '../data/courses/types';

export const STEP = 1 / 60;
const SUBSTEPS = 2;

/** 流砂に飲み込まれたときの理由（表示にも使う） */
/** フリップとみなす回転（1回転の8割） */
const FLIP_MIN = Math.PI * 2 * 0.8;
export const SWALLOW = '砂に飲み込まれた！';

export type GameEvent =
  | { type: 'boost'; turns: number; perfect: boolean; half: boolean; time: number }
  | { type: 'land'; strength: 0 | 1 | 2; impact: number; x: number; y: number; surface: Surface }
  | { type: 'clean' }
  | { type: 'bottom'; v: number }
  | { type: 'splash'; s: number }
  | { type: 'crash'; reason: string; swallow?: boolean } // swallow：流砂に飲み込まれた（転んだのではない）
  | { type: 'gate'; index: number }
  | { type: 'checkpoint'; index: number }
  /** 転ばないが乱れた着地（大きく減速してよろける） */
  | { type: 'stumble'; reason: string }
  /** 横切る動物にぶつかった（失速してよろける。クラッシュではない） */
  | { type: 'animal'; kind: 'boar' | 'deer' }
  /** ジャンプを転ばずに着地し終えた（着地の少しあとに出す） */
  | { type: 'air'; time: number; height: number; dist: number; rot: number; clean: boolean; strength: 0 | 1 | 2; rough: boolean };

/** 1回のジャンプの記録 */
interface AirRecord {
  t0: number; // 両輪が離れた時刻
  x0: number;
  a0: number; // 踏み切りの車体の傾き (rad)
  landSlope?: number; // 最初に車輪がついた地面の傾き (rad)
  height: number; // 地面からの一番高い高さ (m)
  rot: number; // 空中で回った角度の合計 (rad, +がバク転の向き)
  time: number;
  dist: number;
  clean: boolean;
  strength: 0 | 1 | 2;
  /** 着地が乱れた（回転を決めていれば小さく出す。それ以外の言葉は出さない） */
  rough: boolean;
  wait: number; // 着地してから結果を出すまでの残り時間
  /** 着地で一番大きかった地面とのずれ (度)・乱れた理由・叩きつけた（フリップのブーストは消さない） */
  landDiff?: number;
  note?: string;
  slam?: boolean;
}

/** 直前のジャンプの記録（?debug=1 で画面の隅に出す） */
export interface JumpLog {
  rot: number; // 回った角度 (度)
  judge: string; // きれい／普通／少し乱れた／クラッシュ
  note: string; // 乱れた理由など
  diff: number; // 着地の角度のずれ (度)
  boost: number; // 付いたブーストの量（加速 × 長さ、m/s）。0 ならなし
}

interface WheelState {
  body: Body;
  air: number; // 空中にいる時間
  landedAt: number; // 最後に着地した時刻
  wasGrounded: boolean;
  wasInWater: boolean;
  prevVel: Vec2;
}

/** 1つのレース（世界・地形・バイク・パーティクル）。固定ステップで進める */
/** 横切る動物が走り出してから抜けるまでの秒数 */
export const CROSS_TIME = 2.2;
/** 横切る動物の奥行き（1＝奥、0＝コースの上、-1＝手前）。t：走り出してからの秒数 */
export const crossingDepth = (t: number) => 1 - (2 * t) / CROSS_TIME;

export class Game {
  world: World;
  terrain: Terrain;
  bike: Bike;
  particles = new Particles();
  events: GameEvent[] = [];
  time = 0;
  crashTimer = 0;
  /** 流砂に沈んでいる深さ（0〜1。1で飲み込まれる） */
  sink = 0;
  /** 沈んでいる途中か（音・砂が流れ込む演出に使う） */
  sinking = false;
  /** フリップのブースト：残り時間・全体の長さ・加速 (m/s²) */
  boost = 0;
  boostTotal = 0;
  boostTurns = 0;
  private boostAccel = 0;
  /** 直前のジャンプの記録 */
  lastJump: JumpLog | null = null;
  rng = makeRng(12345);
  private wheels: WheelState[];
  private emitAcc = 0;
  private bottomCooldown = 0;
  /** このステップで起きたクラッシュの原因（なければ null） */
  private crashRequested: string | null = null;
  /** その場に固定する（カウントダウン中・ゴール後に止まったあと）。入力でバイクは動かず、アクセルは空ぶかしだけ */
  hold = false;
  /** ゴール済み（このあとはクラッシュしない） */
  finished = false;
  /** スタートダッシュのブーストの残り（秒）と強さ（1＝PERFECT） */
  startBoost = 0;
  private startBoostMul = 1;
  /** 早すぎたスタートで後輪が空転している残り（秒） */
  startSpin = 0;
  /** コースを横切る動物：走り出してからの秒数（null＝まだ）と、ぶつかったか。course.crossings と同じ順 */
  crossing: { t: number | null; hit: boolean }[];
  /** 最後に通過したチェックポイントの番号（-1=スタート） */
  checkpoint = -1;
  /** 後輪が最後に急な登りにいてからの時間 */
  private climbTime = 9;
  private flipHold = 0;
  /** 乱れた着地を1回の着地で2度数えないための待ち時間 */
  private stumbleCooldown = 0;
  /** 後輪の空転量（音とパーティクル用） */
  slip = 0;
  rearSurface: Surface = 'hard';
  rearInWater = false;
  /** 泥の汚れ (0〜1)。泥を走るとたまり、リスタートまで残る */
  dirt = 0;
  /** 通過済みのゲート（1回の走行で1度だけ花火を上げる） */
  private gatesPassed = new Set<number>();
  private lastX = 0;
  /** 空中にいる間・着地直後のジャンプの記録 */
  private air: AirRecord | null = null;
  private lastAngle = 0;

  constructor(course: CourseData, bikeId: BikeId = 'trail') {
    this.crossing = (course.crossings ?? []).map(() => ({ t: null, hit: false }));
    this.world = new World({ gravity: new Vec2(0, -T.gravity) });
    this.terrain = new Terrain(this.world, course);
    this.bike = new Bike(this.world, 0, 2, bikeId);
    this.bike.reset(course.start, this.terrain.heightAt(course.start), 0);
    this.wheels = this.wheelStates();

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
      const bike = this.bike;
      const w = t === 'rear' ? bike.rear : bike.front;
      const surface = this.terrain.surfaceAt(w.getPosition().x);
      // 岩・丸太（地面以外の丸い当たり判定）か、地面の路面か。グリップはバイクごとに違う
      const ground = c.getFixtureA().getUserData() === 'terrain' ? c.getFixtureA() : c.getFixtureB();
      const prop = ground.getShape().getType() === 'circle';
      const grip = prop ? bike.st('gripRock') : surface === 'hard' ? bike.st('gripHard') : isSand(surface) ? bike.st('gripSand') : bike.st('gripMud');
      let f = this.terrain.friction(surface) * T.tireGrip * grip;
      // 後輪が空転しているとグリップが落ちる（開けすぎると泥の登り・砂で進まない）。空転しやすさもバイクごと（泥と砂では spinSoft も掛ける）
      if (t === 'rear') {
        const soft = !prop && (surface === 'mud' || isSand(surface));
        const loss = surface === 'mud' ? T.spinGripLossMud : isSand(surface) ? T.spinGripLossSand : T.spinGripLoss;
        f *= 1 - Math.min(1, Math.min(1, Math.max(0, (this.slip - 1.5) / 4)) * loss * bike.st('spin') * (soft ? bike.st('spinSoft') : 1));
        // 流砂に沈んだぶん、後輪が砂をつかめない
        if (surface === 'quicksand') f *= 1 - this.sink * T.sinkGripLoss;
      }
      // 早すぎたスタート：後輪がほとんど地面をつかまず、空転してもたつく
      if (t === 'rear' && this.startSpin > 0) f *= 0.04;
      c.setFriction(f);
    });
  }

  private wheelStates(): WheelState[] {
    const ws = (body: Body): WheelState => ({ body, air: 0, landedAt: -1, wasGrounded: true, wasInWater: false, prevVel: new Vec2() });
    return [ws(this.bike.rear), ws(this.bike.front)];
  }

  /** バイクを乗り換える（バイクセレクトのあと）。スタート地点に置き直す */
  setBike(id: BikeId) {
    if (id === this.bike.id) return;
    for (const b of [this.bike.chassis, this.bike.rear, this.bike.front]) this.world.destroyBody(b);
    this.bike = new Bike(this.world, 0, 2, id);
    this.wheels = this.wheelStates();
    this.respawn(this.terrain.course.start);
  }

  private onContact(t: string | null, d: number) {
    if (t === 'rear') this.bike.rearContacts += d;
    else if (t === 'front') this.bike.frontContacts += d;
    else if (t === 'head' && d > 0) {
      // 頭や体が地面に強く当たったときだけ転ぶ（ゆっくり触れただけなら起き上がれる）
      const p = this.pitch();
      const v = this.bike.chassis.getLinearVelocity().length();
      if (p > 1.2) this.crash(this.backFlipReason());
      else if (p < -1.2 || v > T.headCrashSpeed) this.crash(p < -0.8 ? '前に回って頭から落ちた' : 'ライダーが地面に叩きつけられた');
    } else if (t === 'chassis' && d > 0) {
      // 車体が地面に当たっただけならOK。ひっくり返っていたらクラッシュ
      if (Math.abs(this.pitch()) > Math.PI * 0.55) this.crash('ひっくり返った');
    }
  }

  /** 地面に対する車体の傾き（rad, +が前上がり） */
  pitch() {
    const x = this.bike.chassis.getPosition().x;
    return angleDiff(this.bike.chassis.getAngle(), this.terrain.slopeAt(x));
  }

  /** 後ろにひっくり返った原因：直前まで登っていたら「登りで」 */
  private backFlipReason() {
    return this.climbTime < 1.2 ? '登りでひっくり返った' : 'ウィリーしすぎてひっくり返った';
  }

  /** 乱れた着地：車体がグラッと揺れて大きく減速し、サスが底づきする（転ばない） */
  /** rough=false：減速とグラつきだけで、フリップの「乱れた着地」にはしない（叩きつけ） */
  private stumble(reason: string, rough = true) {
    if (this.stumbleCooldown > 0 || this.crashTimer > 0) return;
    this.stumbleCooldown = 0.4;
    const b = this.bike;
    const k = 1 - T.badLandSlow;
    for (const body of [b.chassis, b.rear, b.front]) body.setLinearVelocity(body.getLinearVelocity().mul(k));
    const m = b.chassis.getMass();
    b.chassis.applyLinearImpulse(new Vec2(0, -m * T.badLandSquash), b.chassis.getWorldCenter());
    // グラッと揺れる（前下がりなら前を、前上がりなら後ろを下げる向きに）
    const dir = this.pitch() >= 0 ? -1 : 1;
    b.chassis.applyAngularImpulse(dir * b.chassis.getInertia() * 1.2);
    this.events.push({ type: 'stumble', reason });
    // ジャンプの記録は消さずに「乱れた」印だけつける（回転を決めたフリップまで消えてしまうため）
    if (this.air) {
      if (rough) this.air.rough = true;
      else this.air.slam = true;
      this.air.note = this.air.note ? `${this.air.note}・${reason}` : reason;
    }
  }

  private crash(reason: string) {
    if (this.finished) return; // ゴールしたあとは転ばない（リザルトを出している間）
    const gr = this.air ? this.groundRot(this.air, this.air.landSlope ?? this.terrain.slopeAt(this.bike.chassis.getPosition().x)) : 0;
    if (this.air && !this.crashRequested && Math.abs(gr) >= FLIP_MIN)
      this.lastJump = { rot: (gr * 180) / Math.PI, judge: 'クラッシュ', note: reason, diff: this.air.landDiff ?? 0, boost: 0 };
    if (!this.crashRequested) this.crashRequested = reason;
  }

  restart() {
    this.respawn(this.terrain.course.start);
    this.checkpoint = -1;
    this.finished = false;
    this.particles.count = 0;
    this.dirt = 0;
    this.gatesPassed.clear();
  }

  /** x の位置に止まった状態で置き直す（チェックポイントからの再開・テスト用） */
  respawn(x: number) {
    this.terrain.resetProps();
    this.bike.reset(x, this.terrain.heightAt(x), this.terrain.slopeAt(x));
    for (const w of this.wheels) {
      w.air = 0;
      w.wasGrounded = true;
      w.prevVel.set(0, 0);
    }
    this.crashTimer = 0;
    this.crashRequested = null;
    this.startBoost = 0;
    this.startSpin = 0;
    // 再開した位置より先の動物は、もう一度横切る
    this.crossing.forEach((c, i) => {
      if (this.terrain.course.crossings![i].x > x) c.t = null, (c.hit = false);
    });
    this.flipHold = 0;
    this.climbTime = 9;
    this.slip = 0;
    this.sink = 0;
    this.sinking = false;
    this.boost = 0;
    this.stumbleCooldown = 0;
    this.lastX = x;
    this.air = null;
    this.lastAngle = this.bike.chassis.getAngle();
  }

  step(input: BikeInput) {
    const dt = STEP;
    this.time += dt;
    const bike = this.bike;
    const active = this.crashTimer === 0;
    this.world.setGravity(new Vec2(0, -T.gravity));
    for (const w of this.wheels) w.prevVel.set(w.body.getLinearVelocity());

    bike.update(input, dt, active, this.hold);
    // スタートダッシュ：アクセルを押しているあいだ、坂に沿って前へ押す（最後の0.4秒で弱める）
    const boosting = this.startBoost > 0 && input.throttle && active && !this.hold;
    let boostF = 0;
    if (boosting) {
      bike.rpm = Math.max(bike.rpm, bike.maxRpm * 0.9); // エンジンを吹け上がらせる
      const mass = bike.chassis.getMass() + bike.rear.getMass() + bike.front.getMass();
      boostF = mass * T.startBoostAccel * this.startBoostMul * Math.min(1, this.startBoost / 0.4);
    }
    this.startBoost = boosting ? this.startBoost - dt : 0;
    if (this.startSpin > 0) this.startSpin -= dt;
    // 2回に分けて進める：着地の一瞬でサスがストロークを突き抜けにくくなる
    let bottom = 0;
    for (let i = 0; i < SUBSTEPS; i++) {
      // フリップのブースト：アクセルを押して後輪が地面についているあいだ坂に沿って押す（離せば止められる）。上限の速さを超えたら押さない（きれいな着地の加速と重ねても速くなりすぎない）
      const flipF = this.boost > 0 && active && input.throttle && bike.speed < T.boostMaxSpeed ? (bike.chassis.getMass() + bike.rear.getMass() + bike.front.getMass()) * this.boostAccel : 0;
      if ((boostF || flipF) && bike.rearContacts > 0) {
        const s = this.terrain.slopeAt(bike.chassis.getPosition().x);
        bike.chassis.applyForceToCenter(new Vec2(Math.cos(s) * (boostF + flipF), Math.sin(s) * (boostF + flipF)));
      }
      bike.substep(dt / SUBSTEPS);
      bottom = Math.max(bottom, bike.bottomOut);
      this.applyDrag();
      this.world.step(dt / SUBSTEPS, 8, 3);
    }
    bike.afterStep(dt);
    if (this.boost > 0) this.boost = active ? Math.max(0, this.boost - dt) : 0;
    this.bottomCooldown -= dt;
    if (bottom > 1.2 && this.bottomCooldown <= 0) {
      this.events.push({ type: 'bottom', v: bottom });
      this.bottomCooldown = 0.25;
    }

    this.detectLandings();
    this.updateSink(dt);
    this.updateCrossings(dt);
    this.trackAir();
    this.detectFlip();
    this.stumbleCooldown -= dt;
    this.emitParticles(dt);
    this.detectGates();
    this.particles.update(dt, this.terrain);

    // クラッシュ → 少し間をおいて、直前のチェックポイントから再開
    if (this.crashRequested && active) {
      const swallow = this.crashRequested === SWALLOW;
      this.crashTimer = swallow ? T.swallowDelay : T.respawnDelay;
      this.events.push({ type: 'crash', reason: this.crashRequested, swallow });
      this.air = null;
    }
    this.crashRequested = null;
    if (this.crashTimer > 0) {
      this.crashTimer -= dt;
      if (this.crashTimer <= 0) this.respawn(this.checkpointX());
    }
  }

  /**
   * 流砂：ゆっくり走ったり止まったりすると沈んでいく。速く走っていれば浮き上がる。
   * 前輪を浮かせていると沈みにくく、後輪を空転させると掘って沈む。沈みやすさはバイクごと（sink）
   */
  private updateSink(dt: number) {
    const b = this.bike;
    const inQ = (body: Body, grounded: boolean) => grounded && this.terrain.surfaceAt(body.getPosition().x) === 'quicksand';
    const rearIn = inQ(b.rear, b.rearContacts > 0);
    const frontIn = inQ(b.front, b.frontContacts > 0);
    const wasSink = this.sink;
    if (!rearIn && !frontIn) {
      // 流砂の外（空中も）：すぐに浮き上がる
      this.sink = Math.max(0, this.sink - dt * T.sinkRecover * 2);
    } else {
      const slow = Math.max(0, 1 - b.speed / T.sinkSafeSpeed); // 0（十分速い）〜1（止まっている）
      // 沈まない速さより遅ければ沈み、速ければ浮き上がる。空転は速さによらず掘って沈む
      let rate = slow > 0 ? T.sinkRate * slow * (frontIn ? 1 : T.sinkFrontLift) : -T.sinkRecover;
      rate += T.sinkSpin * Math.max(0, this.slip - 1.5);
      if (rate > 0) rate *= b.st('sink');
      this.sink = Math.min(1, Math.max(0, this.sink + rate * dt));
    }
    this.sinking = this.sink > wasSink + 1e-5;
    // 沈んでいるあいだ、まわりの砂がタイヤのほうへ流れ込む
    if (this.sinking) {
      const r = this.rng;
      const p = b.rear.getPosition();
      const gy = this.terrain.heightAt(p.x);
      for (let i = 0; i < 2; i++) {
        const side = r() < 0.5 ? -1 : 1;
        const d = 0.8 + r() * 1.2;
        this.dust(p.x + side * d, gy + 0.02, -side * (1.2 + r() * 1.5), 0.05 + r() * 0.25, 0.7, C.sand);
      }
    }
    if (this.sink >= 1 && this.crashTimer === 0) this.crash(SWALLOW);
  }

  /** 最後に通過したチェックポイントの位置 */
  checkpointX() {
    const c = this.terrain.course;
    return this.checkpoint >= 0 ? c.obstacles[this.checkpoint].at : c.start;
  }

  /** 両輪が浮いている間の高さ・回転を記録し、転ばずに着地し終えたら 'air' を出す */
  private trackAir() {
    const b = this.bike;
    const a = b.chassis.getAngle();
    const da = a - this.lastAngle;
    this.lastAngle = a;
    if (this.crashTimer > 0) return;
    const p = b.chassis.getPosition();
    const flying = b.rearContacts === 0 && b.frontContacts === 0;
    if (flying) {
      if (!this.air || this.air.wait < 1) {
        // 着地後の待ちの間にまた飛んだら、新しいジャンプとして数え直す
        if (this.air && this.air.wait < 1) this.finishAir();
        this.air = { t0: this.time, x0: p.x, a0: a - da, height: 0, rot: 0, time: 0, dist: 0, clean: false, strength: 0, rough: false, wait: 1 };
      }
      const r = this.air;
      r.rot += da;
      r.height = Math.max(r.height, p.y - this.terrain.heightAt(p.x) - 0.75);
      r.time = this.time - r.t0;
      r.dist = p.x - r.x0;
      return;
    }
    if (!this.air) return;
    // 着地した。前後輪の判定（きれいな着地・クラッシュ）を少し待ってから結果を出す
    if (this.air.wait === 1) this.air.wait = 0.3;
    this.air.wait -= STEP;
    if (this.air.wait <= 0) this.finishAir();
  }

  /**
   * 地面に対して回った角度：空中で回った角度から、踏み切りの車体の傾きと着地の地面の傾きの差を引く。
   * 下り坂に着地する大ジャンプでは、空中では300°ほどしか回らなくても、地面から見れば1回転（人が「決まった」と感じる回り方）
   */
  private groundRot(r: AirRecord, landSlope: number) {
    return r.rot - angleDiff(landSlope, r.a0); // 車体の角度はフリップのたびに1回転ずつ積み重なるので、差は ±180° に直す
  }

  private finishAir() {
    const r = this.air!;
    this.air = null;
    if (r.landSlope !== undefined) r.rot = this.groundRot(r, r.landSlope);
    if (r.time > 0.25) this.events.push({ type: 'air', time: r.time, height: r.height, dist: r.dist, rot: r.rot, clean: r.clean && !r.rough, strength: r.strength, rough: r.rough });
    // フリップを決めて転ばずに着地したらブースト（回転数が多いほど強く長く）。
    // 着地の質で3段階：きれい＝満額＋上乗せ／普通＝満額／少し乱れた＝半分。アクセルを離していても付ける（押せば加速する）
    const turns = Math.round(Math.abs(r.rot) / (Math.PI * 2));
    if (r.time > 0.25 && turns >= 1 && Math.abs(r.rot) >= FLIP_MIN && this.crashTimer === 0) {
      const n = Math.min(3, turns);
      const perfect = r.clean && !r.rough;
      const half = r.rough;
      const k = perfect ? T.boostPerfect : 1;
      this.boostTotal = this.boost = [0, T.boostTime1, T.boostTime2, T.boostTime3][n] * k * (half ? T.boostRoughTime : 1);
      this.boostAccel = T.boostAccel * (1 + (n - 1) * T.boostTurnGain) * k * this.bike.st('boost') * (half ? T.boostRoughAccel : 1);
      this.boostTurns = turns;
      this.events.push({ type: 'boost', turns, perfect, half, time: this.boost });
      this.lastJump = {
        rot: (r.rot * 180) / Math.PI,
        judge: perfect ? 'きれい' : half ? '少し乱れた（半分）' : '普通',
        note: r.note ?? (r.slam ? '叩きつけ（減速のみ）' : ''),
        diff: r.landDiff ?? 0,
        boost: this.boostAccel * this.boost,
      };
    }
  }

  /** 地上でのループアウト（後ろにひっくり返る）と前転 */
  private detectFlip() {
    const b = this.bike;
    if (this.crashTimer > 0) return;
    const t = this.terrain;
    const a = b.chassis.getAngle();
    const deg = 180 / Math.PI;
    // 崖のふちで斜面を測り違えないよう、後輪は「通ってきた地面」、前輪は「これから乗る地面」で測る
    const rx = b.rear.getPosition().x;
    const fx = b.front.getPosition().x;
    const rearSlope = Math.atan2(t.heightAt(rx) - t.heightAt(rx - 0.8), 0.8);
    const frontSlope = Math.atan2(t.heightAt(fx + 0.8) - t.heightAt(fx), 0.8);
    this.climbTime = b.rearContacts > 0 && rearSlope > 0.3 ? 0 : this.climbTime + STEP;
    // 一瞬だけの角度（コブの谷など）では転ばない。しばらく続いたらクラッシュ
    const back = b.rearContacts > 0 && b.frontContacts === 0 && angleDiff(a, rearSlope) * deg > T.loopoutAngle;
    const front = b.frontContacts > 0 && b.rearContacts === 0 && angleDiff(a, frontSlope) * deg < -T.endoAngle;
    this.flipHold = back ? this.flipHold + STEP : 0;
    if (this.flipHold >= T.flipHold) this.crash(this.backFlipReason());
    // つんのめり：転ばないが、前輪に体重が乗って失速する。前を少し持ち上げて立て直せるようにする
    if (front) {
      const k = 1 - T.endoSlow * STEP;
      for (const body of [b.chassis, b.rear, b.front]) body.setLinearVelocity(body.getLinearVelocity().mul(k));
      b.chassis.applyAngularImpulse(T.endoRecover * STEP);
    }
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
      const s = grounded ? this.terrain.surfaceAt(p.x) : null;
      // 泥と砂の抵抗は、その路面のグリップが高いバイクほど小さい（タイヤが沈まずに進む）。T.softDragGrip で効き方を決める
      if (s === 'mud') f += T.dragMud * sp * 0.5 * this.bike.st('gripMud') ** -T.softDragGrip;
      else if (s && isSand(s)) {
        f += (s === 'quicksand' ? T.dragQuicksand : T.dragSand) * sp * 0.5 * this.bike.st('gripSand') ** -T.softDragGrip;
        // 開けすぎて後輪が空転すると、砂を掘って沈む（空転しやすいバイクほど空転が大きく、よく掘る）
        if (w.body === this.bike.rear) f += T.dragSandDig * Math.min(6, Math.max(0, this.slip - 1.2));
        // 流砂に沈んだぶん進みにくい
        if (s === 'quicksand') f += T.sinkDrag * this.sink * 0.5;
      }
      const lvl = this.terrain.waterLevelAt(p.x);
      if (lvl !== null) {
        const depth = Math.min(1, Math.max(0, (lvl - (p.y - GEO.wheelR)) / (GEO.wheelR * 2)));
        f += T.dragWater * sp * sp * depth * 0.5 * (this.terrain.mudPoolAt(p.x) ? T.dragMudPool * this.bike.st('gripMud') ** -T.softDragGrip : 1);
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
        if (this.air) this.air.strength = Math.max(this.air.strength, strength) as 0 | 1 | 2;
        this.landingDust(p.x, p.y - GEO.wheelR, impact, surface);
        if (surface === 'mud') this.dirt = Math.min(1, this.dirt + impact * 0.012);

        // 着地の判定：地面に対する傾き（+が前上がり）と、もう片方の車輪が浮いているか
        const pitch = angleDiff(bike.chassis.getAngle(), slope) * (180 / Math.PI);
        const diff = Math.abs(pitch);
        const otherUp = i === 0 ? bike.frontContacts === 0 : bike.rearContacts === 0;
        // 転ぶのは角度が大きくずれたときだけ。それ以外の悪い着地はタイムロス。許容範囲はバイクごと（tol 倍）
        // フリップの着地は、人が「決まった」と感じるくらいまで広く許す（普通のジャンプは今までどおり）
        const tol = bike.st('landTol');
        const flip = !!this.air && Math.abs(this.groundRot(this.air, slope)) >= FLIP_MIN;
        const badA = flip ? T.flipLandAngle : T.badLandAngle;
        if (this.air) this.air.landDiff = Math.max(this.air.landDiff ?? 0, diff);
        if (this.air && this.air.landSlope === undefined) this.air.landSlope = slope;
        if (strength >= 1 && diff > T.crashLandAngle * tol) this.crash('着地の角度が大きくずれて転んだ');
        else if (impact >= T.slamImpact * tol) this.stumble('飛びすぎて叩きつけた', !flip); // フリップでは減速だけ（ブーストは消さない）
        // 柔らかい着地（下り坂にそっと降りる）は角度を見ない：着地の坂の肩に車輪が先にふれると、肩の平らな地面に対して大きくずれて見えるため
        else if (strength >= 1 && i === 1 && otherUp && pitch < -(flip ? T.flipNoseAngle : T.noseLandAngle) * tol) this.stumble('前輪から着地した');
        else if (strength >= 1 && i === 0 && otherUp && pitch > (flip ? T.flipLandAngle : T.tailLandAngle) * tol) this.stumble('後輪だけで着地した');
        else if (strength >= 1 && diff > badA * tol) this.stumble('着地の角度がずれた');
        // もう片方の車輪もほぼ同時に着地していたら「きれいな着地」
        const other = this.wheels[1 - i];
        if (this.time - other.landedAt < T.cleanLandWindow && other.landedAt > 0 && diff < T.cleanLandAngle && impact > 2) {
          const a = bike.chassis.getAngle();
          const m = bike.chassis.getMass() * T.cleanLandBoost * bike.st('landBoost'); // 着地に強いバイクほど、きれいな着地で伸びる
          bike.chassis.applyLinearImpulse(new Vec2(Math.cos(a) * m, Math.sin(a) * m), bike.chassis.getWorldCenter());
          this.events.push({ type: 'clean' });
          if (this.air) this.air.clean = true;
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
    // チェックポイント（障害物の手前）
    const obs = this.terrain.course.obstacles;
    while (this.checkpoint + 1 < obs.length && x >= obs[this.checkpoint + 1].at) {
      this.checkpoint++;
      this.events.push({ type: 'checkpoint', index: this.checkpoint });
    }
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
    else if (isSand(surface)) rate = (this.slip * 22 + speed * 9 + bike.throttle * 10) * T.sandAmount; // 砂はとにかく舞う
    else rate = (this.slip * 7 + speed * 2.5 + bike.throttle * 4) * T.dustAmount;
    this.emitAcc += rate * dt;
    while (this.emitAcc >= 1) {
      this.emitAcc -= 1;
      const kick = 0.3 + spin * 0.35 * (0.4 + r() * 0.6);
      const bx = tx * dir;
      const by = ty * dir;
      if (this.rearInWater && !this.terrain.mudPoolAt(p.x)) {
        const wl = lvl!;
        this.particles.spawn(P.Drop, cx, wl, bx * kick + v.x * 0.3, 2 + r() * 3 + speed * 0.15, 0.03 + r() * 0.04, 0.7 + r() * 0.4, C.water + (r() < 0.5 ? 0 : 1));
        if (r() < 0.25)
          this.particles.spawn(P.Mist, cx, wl + 0.1, bx * kick * 0.3, 0.6 + r(), 0.15 + r() * 0.15, 0.6 + r() * 0.5, C.mist, 0.8);
      } else if (surface === 'mud' || this.rearInWater) {
        this.particles.spawn(P.Mud, cx, cy + 0.05, bx * kick * 0.9 + (r() - 0.5), by * kick + 1.5 + r() * 3.5, 0.05 + r() * 0.06, 1.2, C.mud + (r() < 0.6 ? 0 : 1));
        if (r() < 0.12) this.dust(cx, cy, bx * kick * 0.3, 0.5, 0.7, C.mud);
      } else if (isSand(surface)) {
        // 砂：大きく高く舞い上がる砂ぼこりと、後ろへ飛ぶ砂粒
        this.dust(cx, cy, bx * kick * 0.6 + v.x * 0.15, by * kick * 0.4 + 0.8 + r() * 1.8, 1.4, C.sand);
        if (r() < 0.35) this.particles.spawn(P.Pebble, cx, cy + 0.05, bx * kick * 0.9, by * kick * 0.6 + 2 + r() * 3, 0.02 + r() * 0.02, 1.2, C.sand);
      } else {
        this.dust(cx, cy, bx * kick * 0.5 + v.x * 0.1, by * kick * 0.3 + 0.4 + r() * 1.2, 1, C.dust);
        if (r() < 0.2 + Math.min(0.4, this.slip * 0.04))
          this.particles.spawn(P.Pebble, cx, cy + 0.05, bx * kick * 0.8, by * kick * 0.5 + 2 + r() * 3, 0.03 + r() * 0.035, 1.5, C.dust);
      }
    }
  }

  /**
   * コースを横切る動物：バイクが trigger を越えたら奥から走り出し、CROSS_TIME 秒で手前へ抜ける。
   * コースの上にいるあいだ（奥行き ±0.4）にバイクがその位置を通るとぶつかる（高く飛び越えれば当たらない）
   */
  private updateCrossings(dt: number) {
    const cs = this.terrain.course.crossings;
    if (!cs) return;
    const p = this.bike.chassis.getPosition();
    cs.forEach((c, i) => {
      const st = this.crossing[i];
      if (st.t === null) {
        if (p.x >= c.trigger && p.x < c.x) st.t = 0;
        return;
      }
      st.t += dt;
      const z = crossingDepth(st.t);
      if (st.hit || Math.abs(z) > 0.4 || Math.abs(p.x - c.x) > 1.1 || this.crashTimer > 0) return;
      if (p.y - this.terrain.heightAt(p.x) > 1.7) return; // 上を飛び越えた
      st.hit = true;
      // 失速してよろける（クラッシュにはしない）
      const k = T.animalHitSlow;
      for (const body of [this.bike.chassis, this.bike.rear, this.bike.front]) {
        const v = body.getLinearVelocity();
        body.setLinearVelocity(new Vec2(v.x * k, v.y * k));
      }
      this.bike.chassis.setAngularVelocity(this.bike.chassis.getAngularVelocity() + 1.2);
      this.stumbleCooldown = 0.6;
      if (this.air) this.air.rough = true;
      this.events.push({ type: 'animal', kind: c.kind });
    });
  }

  /** スタートダッシュの判定結果を受け取る（GO の瞬間に Race が呼ぶ） */
  startDash(kind: 'perfect' | 'good' | 'early') {
    if (kind === 'early') {
      this.startSpin = T.startSpinTime;
      return;
    }
    this.startBoost = T.startBoostTime;
    this.startBoostMul = kind === 'perfect' ? 1 : 0.6;
    // 後輪から土ぼこりがドッと上がる
    const p = this.bike.rear.getPosition();
    const y = p.y - GEO.wheelR;
    const n = kind === 'perfect' ? 40 : 22;
    for (let i = 0; i < n; i++) {
      const r = this.rng();
      this.dust(p.x - 0.1, y, -2 - r * 5, 0.4 + this.rng() * 2.4, 1.3 + this.rng() * 0.8, C.dust);
      if (i % 3 === 0) this.particles.spawn(P.Pebble, p.x, y + 0.05, -2 - r * 4, 2 + this.rng() * 3, 0.03 + this.rng() * 0.03, 1.5, C.dust);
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
    const color = surface === 'mud' ? C.mud : isSand(surface) ? C.sand : C.dust;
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
    if (this.terrain.mudPoolAt(x)) {
      // 泥だまり：重い泥が跳ねる
      const n = Math.round((10 + s * 50) * T.mudAmount);
      for (let i = 0; i < n; i++)
        this.particles.spawn(P.Mud, x + (r() - 0.5) * 0.6, level, vx * (0.15 + r() * 0.4) + (r() - 0.5) * 3 * s, 1.5 + r() * (2 + s * 5), 0.05 + r() * 0.06, 1.2, C.mud + (r() < 0.6 ? 0 : 1));
      return;
    }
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
