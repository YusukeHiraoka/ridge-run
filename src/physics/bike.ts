import { Body, Circle, Polygon, Vec2, WheelJoint, World } from 'planck';
import { T } from '../config/tuning';

/** 車体ローカル座標（m, y上向き, 右が前）でのバイクの形 */
export const GEO = {
  wheelR: 0.36,
  rearAxle: { x: -0.7, y: -0.36 }, // バネが伸びきった位置
  frontAxle: { x: 0.74, y: -0.36 },
  pivot: { x: -0.14, y: -0.08 }, // スイングアームの付け根
  head: { x: 0.46, y: 0.44 }, // ステアリングヘッド（フォークの上端）
  shockTop: { x: -0.08, y: 0.27 },
  peg: { x: -0.14, y: -0.13 },
  bar: { x: 0.36, y: 0.7 },
};

const norm = (x: number, y: number) => {
  const l = Math.hypot(x, y);
  return { x: x / l, y: y / l };
};
/** サスの伸び縮みする方向（ホイールから車体へ向かう向き） */
export const FRONT_AXIS = norm(GEO.head.x - GEO.frontAxle.x, GEO.head.y - GEO.frontAxle.y);
// リアはほぼ垂直。後ろに傾けると駆動力でリアが伸びて前のめりになる
export const REAR_AXIS = norm(-0.08, 1);

/** ギア比：ホイール角速度 (rad/s) × 比 = エンジン回転数 */
const GEARS = [440, 300, 225, 175, 140];
const CHASSIS_MASS = 150; // 車体＋ライダー
const WHEEL_DENSITY = 25;
const CLUTCH_RPM = 4200; // 発進時に半クラッチで回転数がここまで上がる

export interface BikeInput {
  throttle: boolean;
  brake: boolean;
  lean: number; // -1=後傾, +1=前傾
}

export class Bike {
  chassis: Body;
  rear: Body;
  front: Body;
  rearJoint: WheelJoint;
  frontJoint: WheelJoint;

  // 接地しているコンタクトの数（Game が数える）
  rearContacts = 0;
  frontContacts = 0;

  throttle = 0; // 0..1 なめらかにした開度
  lean = 0;
  rpm = T.idleRpm;
  gear = 0;
  shiftCut = 0;
  limiterCut = false;
  private limiterTimer = 0;
  /** ライダーの膝・肘の沈み込み（0=普通, +で沈む, -で伸びる） */
  squat = 0;
  private squatVel = 0;
  private prevVel = new Vec2();
  /** 底づきの強さ（このステップで起きたら >0） */
  bottomOut = 0;
  /** 駆動でフロントを持ち上げる力（ウィリー・ループアウトのもと） */
  private liftTorque = 0;

  constructor(world: World, x: number, y: number) {
    this.chassis = world.createBody({ type: 'dynamic', position: new Vec2(x, y) });
    this.chassis.createFixture({
      shape: new Polygon([
        new Vec2(-0.1, -0.27),
        new Vec2(0.32, -0.22),
        new Vec2(0.52, 0.36),
        new Vec2(-0.1, 0.4),
        new Vec2(-0.66, 0.24),
        new Vec2(-0.6, -0.04),
      ]),
      density: 1,
      friction: 0.6,
      filterGroupIndex: -1,
      userData: 'chassis',
    });
    // ライダーの頭と胴：地面に触れたらクラッシュ
    this.chassis.createFixture({
      shape: new Circle(new Vec2(0.16, 1.3), 0.17),
      isSensor: true,
      filterGroupIndex: -1,
      userData: 'head',
    });
    this.chassis.createFixture({
      shape: new Polygon([new Vec2(-0.25, 0.65), new Vec2(0.05, 0.65), new Vec2(0.2, 1.15), new Vec2(-0.02, 1.2)]),
      isSensor: true,
      filterGroupIndex: -1,
      userData: 'head',
    });

    const mkWheel = (p: { x: number; y: number }, tag: string) => {
      const b = world.createBody({ type: 'dynamic', position: new Vec2(x + p.x, y + p.y), bullet: true });
      b.createFixture({
        shape: new Circle(GEO.wheelR),
        density: WHEEL_DENSITY,
        friction: 1,
        restitution: 0,
        filterGroupIndex: -1,
        userData: tag,
      });
      b.setAngularDamping(0.1);
      return b;
    };
    this.rear = mkWheel(GEO.rearAxle, 'rear');
    this.front = mkWheel(GEO.frontAxle, 'front');

    this.rearJoint = world.createJoint(
      new WheelJoint(
        { enableMotor: true, maxMotorTorque: 0, motorSpeed: 0, frequencyHz: T.rearHz, dampingRatio: T.rearDamp },
        this.chassis,
        this.rear,
        this.rear.getPosition(),
        new Vec2(REAR_AXIS.x, REAR_AXIS.y),
      ),
    )!;
    this.frontJoint = world.createJoint(
      new WheelJoint(
        { enableMotor: false, maxMotorTorque: 0, motorSpeed: 0, frequencyHz: T.frontHz, dampingRatio: T.frontDamp },
        this.chassis,
        this.front,
        this.front.getPosition(),
        new Vec2(FRONT_AXIS.x, FRONT_AXIS.y),
      ),
    )!;
    this.applyMass();
  }

  get grounded() {
    return this.rearContacts > 0 || this.frontContacts > 0;
  }
  /** 前向きの速さ (m/s) */
  get speed() {
    const v = this.chassis.getLinearVelocity();
    const a = this.chassis.getAngle();
    return v.x * Math.cos(a) + v.y * Math.sin(a);
  }
  /** サスの縮み (m)。+が縮み */
  get frontCompression() {
    return this.frontJoint.getJointTranslation();
  }
  get rearCompression() {
    return this.rearJoint.getJointTranslation();
  }

  /** 重心をライダーの体重移動に合わせてずらす */
  private applyMass() {
    const cx = -0.02 + T.leanShift * this.lean;
    const cy = 0.22;
    const iCenter = CHASSIS_MASS * 0.42 * 0.42;
    this.chassis.setMassData({
      mass: CHASSIS_MASS,
      center: new Vec2(cx, cy),
      I: iCenter + CHASSIS_MASS * (cx * cx + cy * cy),
    });
  }

  /**
   * 物理ステップの前：入力からモーター・体重移動・底づきを決める。
   * hold：その場に固定（カウントダウン中など）。両輪をロックして動かさず、アクセルは空ぶかしの音だけ
   */
  update(input: BikeInput, dt: number, active: boolean, hold = false) {
    const targetLean = active && !hold ? input.lean : 0;
    this.lean += Math.max(-dt * 7, Math.min(dt * 7, targetLean - this.lean));
    this.applyMass();

    const wantThrottle = active && input.throttle ? 1 : 0;
    this.throttle += (wantThrottle - this.throttle) * Math.min(1, dt * (wantThrottle > this.throttle ? 14 : 18));

    // ── エンジン回転数とギア ──
    const wheelOmega = -this.rear.getAngularVelocity(); // 前進が正
    let wheelRpm = Math.abs(wheelOmega) * GEARS[this.gear];
    const rearGrounded = this.rearContacts > 0;
    if (wheelRpm < T.shiftDownRpm && this.gear > 0) {
      this.gear--;
      wheelRpm = Math.abs(wheelOmega) * GEARS[this.gear];
    }
    if (this.shiftCut > 0) this.shiftCut -= dt;
    // 空中では変速しない（空転で回転数が一気に上がるのを音で聞かせる）
    if (wheelRpm > T.shiftUpRpm && this.gear < GEARS.length - 1 && rearGrounded && this.throttle > 0.3 && this.shiftCut <= 0) {
      this.gear++;
      this.shiftCut = T.shiftCutTime;
    }
    const clutch = this.gear === 0 ? T.idleRpm + this.throttle * (CLUTCH_RPM - T.idleRpm) : T.idleRpm;
    const targetRpm = Math.min(T.maxRpm, Math.max(clutch, Math.abs(wheelOmega) * GEARS[this.gear]));
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * (targetRpm > this.rpm ? 16 : 10));

    // リミッター：上限に当たったら細かく点火を切る
    if (this.rpm > T.maxRpm * 0.975 && this.throttle > 0.5) {
      this.limiterTimer += dt;
      this.limiterCut = this.limiterTimer % 0.09 < 0.04;
    } else {
      this.limiterTimer = 0;
      this.limiterCut = false;
    }

    // ── 駆動とブレーキ ──
    const fwdSpeed = this.speed;
    this.liftTorque = 0;
    const rj = this.rearJoint;
    const fj = this.frontJoint;
    if (hold) {
      // 両輪をモーターで止める（サスペンションは自由に動く）
      rj.setMotorSpeed(0);
      rj.setMaxMotorTorque(T.brakeTorque * 2);
      fj.enableMotor(true);
      fj.setMotorSpeed(0);
      fj.setMaxMotorTorque(T.brakeTorque * 2);
    } else if (active && input.brake && fwdSpeed > 0.8) {
      rj.setMotorSpeed(0);
      rj.setMaxMotorTorque(T.brakeTorque * 0.5);
      fj.enableMotor(true);
      fj.setMotorSpeed(0);
      fj.setMaxMotorTorque(T.brakeTorque * 0.7);
    } else if (active && input.brake) {
      // ほぼ止まっていたらバック
      fj.enableMotor(false);
      rj.setMotorSpeed(5);
      rj.setMaxMotorTorque(260);
    } else {
      fj.enableMotor(false);
      const cut = this.shiftCut > 0 || this.limiterCut;
      if (this.throttle > 0.02 && !cut) {
        const rn = this.rpm / T.maxRpm;
        const curve = 0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, rn * 1.15));
        rj.setMotorSpeed(-T.maxRpm / GEARS[this.gear]);
        const torque = T.driveTorque * this.throttle * curve * (GEARS[this.gear] / GEARS[0]);
        rj.setMaxMotorTorque(torque);
        this.liftTorque = this.rearContacts > 0 ? torque * T.wheelieGain : 0;
      } else {
        rj.setMotorSpeed(0);
        rj.setMaxMotorTorque(T.engineBrake);
      }
    }

    rj.setSpringFrequencyHz(T.rearHz);
    rj.setSpringDampingRatio(T.rearDamp);
    fj.setSpringFrequencyHz(T.frontHz);
    fj.setSpringDampingRatio(T.frontDamp);
    this.chassis.setAngularDamping(this.grounded ? 0.3 : T.airSpinDamp);
    this.bottomOut = 0;
  }

  /** 物理のサブステップごと：力は step のたびに消えるので毎回かける */
  substep(h: number) {
    // 体重移動
    this.chassis.applyTorque(-this.lean * (this.grounded ? T.leanTorqueGround : T.leanTorqueAir) + this.liftTorque);
    // 底づき・伸びきりのストッパー（WheelJoint には制限がないので自前で）
    this.stop(this.frontJoint, this.front, FRONT_AXIS, T.frontTravel, h);
    this.stop(this.rearJoint, this.rear, REAR_AXIS, T.rearTravel, h);
  }

  private stop(j: WheelJoint, wheel: Body, axisL: { x: number; y: number }, travel: number, dt: number) {
    const tr = j.getJointTranslation();
    const axis = this.chassis.getWorldVector(new Vec2(axisL.x, axisL.y));
    // getJointSpeed() は回転速度を返すので、伸び縮みの速さは自分で求める（+が縮む向き）
    const p = wheel.getWorldCenter();
    const vw = wheel.getLinearVelocity();
    const vc = this.chassis.getLinearVelocityFromWorldPoint(p);
    const sp = (vw.x - vc.x) * axis.x + (vw.y - vc.y) * axis.y;
    const mEff = 1 / (1 / wheel.getMass() + 1 / CHASSIS_MASS);
    let dv = 0;
    if (tr + sp * dt > travel && sp > 0) {
      // 次のステップで限界を越えるなら、越えない速さまで止める（越えていたら少し押し戻す）
      const allowed = tr > travel ? (-(tr - travel) * 0.5) / dt : (travel - tr) / dt;
      dv = Math.max(0, sp - allowed) * (1 + T.bottomOutBounce);
      this.bottomOut = Math.max(this.bottomOut, dv);
    } else if (tr + sp * dt < -0.08 && sp < 0) {
      dv = (sp - Math.min(0, (-0.08 - tr) / dt)) * 0.5;
    }
    if (dv === 0) return;
    const J = dv * mEff;
    this.chassis.applyLinearImpulse(new Vec2(axis.x * J, axis.y * J), p, true);
    wheel.applyLinearImpulse(new Vec2(-axis.x * J, -axis.y * J), p, true);
  }

  /** 物理ステップの後：ライダーの沈み込みを、車体が受けた加速度から作る */
  afterStep(dt: number) {
    const v = this.chassis.getLinearVelocity();
    const a = this.chassis.getAngle();
    const upX = -Math.sin(a);
    const upY = Math.cos(a);
    const ax = (v.x - this.prevVel.x) / dt;
    const ay = (v.y - this.prevVel.y) / dt + T.gravity; // 体で感じる加速度（静止で g）
    this.prevVel.set(v);
    const felt = ax * upX + ay * upY - T.gravity;
    const target = Math.max(-0.35, Math.min(1, felt * T.riderSquatGain));
    const w = Math.PI * 2 * T.riderSquatHz;
    this.squatVel += (w * w * (target - this.squat) - 2 * 0.55 * w * this.squatVel) * dt;
    this.squat += this.squatVel * dt;
    this.squat = Math.max(-0.4, Math.min(1.2, this.squat));
  }

  /** 位置 x の地面の上に、斜面に合わせて置き直す */
  reset(x: number, groundY: number, slope: number) {
    const c = Math.cos(slope);
    const s = Math.sin(slope);
    // 地面から 1cm だけ浮かせて置く（高く置くと落ちた反動で跳ねたり、ずれたりする）
    const h = GEO.wheelR - GEO.rearAxle.y + 0.01;
    const px = x - s * h;
    const py = groundY + c * h;
    const place = (b: Body, lx: number, ly: number, ang: number) => {
      b.setTransform(new Vec2(px + lx * c - ly * s, py + lx * s + ly * c), ang);
      b.setLinearVelocity(new Vec2(0, 0));
      b.setAngularVelocity(0);
      b.setAwake(true);
    };
    place(this.chassis, 0, 0, slope);
    place(this.rear, GEO.rearAxle.x, GEO.rearAxle.y, 0);
    place(this.front, GEO.frontAxle.x, GEO.frontAxle.y, 0);
    this.prevVel.set(0, 0);
    // 前の走りの状態を残さない（同じ入力なら同じ結果になるように）
    this.rpm = T.idleRpm;
    this.gear = 0;
    this.throttle = 0;
    this.shiftCut = 0;
    this.limiterTimer = 0;
    this.limiterCut = false;
    this.liftTorque = 0;
    this.bottomOut = 0;
    this.squat = 0;
    this.squatVel = 0;
    this.lean = 0;
  }
}
