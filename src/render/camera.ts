import { settings } from '../game/settings';
import { T } from '../config/tuning';

// なめらかなノイズ（無理数比のsinの重ね合わせ）。揺れをガタガタではなく「ブルッ」とさせる
const noise = (t: number, seed: number) =>
  Math.sin(t * 1.0 + seed) * 0.5 + Math.sin(t * 2.31 + seed * 1.7) * 0.3 + Math.sin(t * 4.67 + seed * 2.9) * 0.2;

/** 追従カメラ。揺れは「トラウマ値」方式（揺れ幅はトラウマ値の2乗） */
export class Camera {
  x = 0;
  y = 0;
  private vx = 0;
  private vy = 0;
  private look = 0;
  trauma = 0;
  private time = 0;
  private punch = 0;
  private punchVel = 0;
  private speedZoom = 0;
  private above = 0;
  // 描画に使う最終値
  viewX = 0;
  viewY = 0;
  angle = 0;
  viewHeight = T.camViewHeight;
  /** 画面の横÷縦。縦画面でも横に十分見えるようにする */
  aspect = 16 / 9;
  /** 大ジャンプの区間で広げる縦の高さ（0=ふつう）。ゆっくり広がり、ゆっくり戻る */
  private wideH = 0;
  wideTarget = 0;
  /** フリップのブースト中は 1（少し引く） */
  boostTarget = 0;
  private boostK = 0;

  snap(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.vx = this.vy = 0;
  }

  addTrauma(a: number) {
    this.trauma = Math.min(1, this.trauma + a);
  }

  kickZoom(a: number) {
    this.punchVel += a * 18;
  }

  /** groundY: 先読みした位置の地面の高さ。高く飛んでも着地点が画面に入るようにする */
  update(dt: number, bx: number, by: number, bvx: number, bvy: number, groundY: number) {
    this.time += dt;
    // 進む方向の先を多めに見せる
    // 先読みは画面の横幅の3割まで（縦画面でバイクが画面の外に出ないように）
    const halfW = (this.viewHeight * this.aspect) / 2;
    const lookTarget = Math.max(-Math.min(7, halfW * 0.6), Math.min(Math.min(9, halfW * 0.6), bvx * T.camLookAhead));
    this.look += (lookTarget - this.look) * Math.min(1, dt * 1.5);
    const speed = Math.hypot(bvx, bvy);
    this.speedZoom += (Math.min(1, speed / 28) - this.speedZoom) * Math.min(1, dt * 1.2);

    // バネで追従（縦はゆるめ＝着地でカメラが少し沈み、重さが出る）
    const tx = bx + this.look;
    this.above += (Math.max(0, by - groundY - 1.5) - this.above) * Math.min(1, dt * 3);
    const ty = by - this.above * 0.5 + T.camViewHeight * T.camScreenY + bvy * 0.08;
    const spring = (pos: number, vel: number, target: number, w: number) => {
      const acc = w * w * (target - pos) - 2 * w * vel;
      vel += acc * dt;
      return [pos + vel * dt, vel];
    };
    [this.x, this.vx] = spring(this.x, this.vx, tx, T.camFollowX);
    [this.y, this.vy] = spring(this.y, this.vy, ty, T.camFollowY);

    // ズームパンチ（バネで戻る）
    const w = 16;
    this.punchVel += (-w * w * this.punch - 2 * 0.45 * w * this.punchVel) * dt;
    this.punch += this.punchVel * dt;

    this.trauma = Math.max(0, this.trauma - T.traumaDecay * dt);
    const shake = this.trauma * this.trauma * T.shakeScale * settings.shake;
    const f = this.time * T.shakeFreq;
    this.viewX = this.x + T.shakeMaxOffset * shake * noise(f, 1.3);
    this.viewY = this.y + T.shakeMaxOffset * shake * noise(f, 7.1);
    this.angle = T.shakeMaxAngle * shake * noise(f, 3.7);
    let base = Math.max(T.camViewHeight * (1 + T.camZoomOut * this.speedZoom), this.above * 1.5 + 5);
    base = Math.max(base, 15 / this.aspect); // 縦画面でも横に15mは見せる
    this.wideH += (this.wideTarget - this.wideH) * Math.min(1, dt * (this.wideTarget > this.wideH ? 0.9 : 0.6));
    base = Math.max(base, this.wideH);
    this.boostK += (this.boostTarget - this.boostK) * Math.min(1, dt * (this.boostTarget > this.boostK ? 4 : 1.2));
    base *= 1 + T.boostCamZoom * this.boostK;
    this.viewHeight = base * (1 + this.punch * Math.min(1, T.shakeScale * settings.shake));
  }
}
