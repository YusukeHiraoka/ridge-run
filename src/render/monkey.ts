// サルのターザン：森の区間で、画面の上の方のツタからツタへ飛び移りながらバイクについてくる（見た目だけ）。
// いつもライダーの少し後ろ〜真上あたりにいて、バイクが速いほど速くツタを渡る。速いと少し遅れ、遅いと少し先で待つ（画面の外には出ない）。
// 急に離されたら、ツタをいくつも飛び越える大ジャンプで追いつく。ジャンプやフリップを決めると、しっぽでぶら下がって手を叩く。
// 区間の終わりではツタを離し、手を振りながら木の上（奥）へ去っていく（速く走っていても見えるよう、少しのあいだバイクについてくる）

import { drawMonkey } from './animals';

const VINE_GAP = 7; // 飾りのツタの間隔、ふつうに1回で飛ぶ距離 (m)
const SWING = 0.35; // つかんでいるツタの振れ幅（rad）
const SWING_W = 2.6; // 振れる速さ（rad/秒）
const SIZE = 1.6; // サルの大きさ（ぶら下がった手から足先まで約1.6m）
const EXIT_TIME = 2.0; // 手を振って去るまでの時間

type Pose = 'hang' | 'clap' | 'leap' | 'wave';

interface Leap {
  to: number; // 飛び移る先のツタの x（サルが行きたいところにツタを垂らす。画面の狭い縦画面でも画面の中に収まる）
  p: number; // 0〜1
  dur: number;
  x0: number;
  y0: number;
  big: boolean; // ツタをいくつも飛び越える大ジャンプ
}

export class MonkeyTarzan {
  private vines: number[] = [];
  private zone: { from: number; to: number } | null = null;
  private state: 'off' | 'on' | 'exit' | 'done' = 'off';
  private holdX = 0; // つかんでいるツタの x
  private t = 0; // つかんでからの時間（振れの位相）
  private leap: Leap | null = null;
  private cheerT = 0;
  private fadeIn = 0;
  private exitT = 0;
  private exitDx = 0; // 去るときのバイクとの前後の距離
  private bikeX = 0;
  private lastBikeX: number | null = null;
  private speed = 0; // バイクの速さ（なめらかにしたもの）
  private accel = 0; // バイクの加速（なめらかにしたもの）
  private bigCool = 0; // 大ジャンプのあと、次に大ジャンプできるまで
  // 毎フレーム決める：ツタの付け根（画面の上の外）、手の高さ、手の上の余白（その上はタイムの表示）、大きさ
  private pivotY = 0;
  private handY = 0;
  private room = 0;
  private scale = 1;
  private onScreen = false;
  /** 鳴かせたいとき true（main が音にする） */
  call = false;

  constructor(zones: { from: number; to: number }[]) {
    for (const z of zones) for (let x = z.from + 4; x <= z.to - 2; x += VINE_GAP) this.vines.push(x);
    this.zone = zones[0] ?? null;
  }

  reset() {
    this.state = 'off';
    this.leap = null;
    this.cheerT = 0;
    this.lastBikeX = null;
  }

  /** ジャンプやフリップが決まった */
  cheer() {
    if (this.state !== 'on' || !this.onScreen) return;
    this.cheerT = 1.4;
    this.call = true;
  }

  private swingAngle() {
    return SWING * Math.sin(this.t * SWING_W);
  }

  private handOf(vx: number, angle: number) {
    const len = this.pivotY - this.handY;
    return { x: vx + Math.sin(angle) * len, y: this.pivotY - Math.cos(angle) * len };
  }

  /** 手の位置（飛んでいるときは進み具合 p の位置） */
  private hand(p = this.leap?.p ?? 0) {
    if (this.state === 'exit') {
      const q = this.exitT / EXIT_TIME;
      return { x: this.bikeX + this.exitDx + q * 2.5, y: this.handY + Math.sin(q * Math.PI) * 0.3 };
    }
    const L = this.leap;
    if (!L) return this.handOf(this.holdX, this.swingAngle());
    const to = this.handOf(L.to, -SWING);
    const e = p * p * (3 - 2 * p);
    // ふつうは少し沈む弧（ターザン）。大ジャンプは上へ（タイムの表示にかからない高さまで）
    const arc = L.big ? Math.min(1.2, this.room) : -0.35;
    return { x: L.x0 + (to.x - L.x0) * e, y: L.y0 + (to.y - L.y0) * p + Math.sin(p * Math.PI) * arc };
  }

  /**
   * camTop：画面の上端のワールド y。ceilY：これより上にサルを出さない（タイムやスコアの表示の下端）。
   * riderTop：ライダーの頭の高さ。サルはこの間に入る（狭ければ小さくする）。screenL/R：画面の左右の端のワールド x
   */
  update(dt: number, bikeX: number, camTop: number, ceilY: number, riderTop: number, screenL: number, screenR: number) {
    const z = this.zone;
    if (!z || !this.vines.length) return;
    // バイクの速さ。チェックポイントに戻ったなど、一気に動いたら最初から
    if (this.lastBikeX !== null && Math.abs(bikeX - this.lastBikeX) > 5) this.reset();
    if (this.lastBikeX !== null && dt > 0) {
      const prev = this.speed;
      this.speed += ((bikeX - this.lastBikeX) / dt - this.speed) * Math.min(1, dt * 4);
      this.accel += ((this.speed - prev) / dt - this.accel) * Math.min(1, dt * 3);
    }
    this.bigCool = Math.max(0, this.bigCool - dt);
    this.lastBikeX = bikeX;
    this.bikeX = bikeX;
    const v = Math.max(0, this.speed);

    // 高さ：手はタイムの表示の少し下（振れて少し上がるぶんを空ける）。ライダーにかかりそうなら小さくする
    this.pivotY = camTop + 1.5;
    this.handY = ceilY - 0.45;
    this.room = 0.35;
    this.scale = Math.max(0.55, Math.min(1, (this.handY - riderTop - 0.4) / SIZE));

    if (this.state === 'off') {
      // 区間に入ったら、少し先のツタに現れる
      if (bikeX < z.from - 15 || bikeX > z.to - 20) return;
      if (bikeX < screenL + 1 || bikeX > screenR - 1) return; // チェックポイントに戻った直後など、カメラが追いつくまで待つ
      this.state = 'on';
      this.holdX = Math.min(bikeX + 3, screenR - 2.5);
      this.t = 0;
      this.fadeIn = 0;
      this.call = true;
    }
    if (this.state === 'done') return;
    this.fadeIn = Math.min(1, this.fadeIn + dt * 2.5);
    this.cheerT = Math.max(0, this.cheerT - dt);
    if (this.state === 'exit') {
      this.exitT += dt;
      if (this.exitT > EXIT_TIME) this.state = 'done';
      return;
    }
    let hx = this.hand().x;
    if (hx < screenL - 12 || hx > screenR + 12) {
      // 念のため：大きく画面の外に出てしまったら、バイクの上に戻す
      this.leap = null;
      this.holdX = Math.min(bikeX + 2, screenR - 2.5);
      hx = this.hand().x;
    }
    this.onScreen = hx > screenL && hx < screenR;

    if (this.leap) {
      this.leap.p += dt / this.leap.dur;
      if (this.leap.p >= 1) {
        this.holdX = this.leap.to;
        this.t = -Math.PI / 2 / SWING_W; // 後ろに振れたところでつかむ
        this.leap = null;
      }
      return;
    }
    this.t += dt;

    // 区間の終わり：手を振って去る
    if (bikeX > z.to - 12) {
      this.state = 'exit';
      this.exitT = 0;
      this.exitDx = Math.max(-2.5, Math.min(2, hx - bikeX));
      this.call = true;
      return;
    }
    // いてほしい位置：ライダーの真上あたり。速いほど少し後ろ、遅いほど少し前（±2m 程度）
    const target = bikeX + Math.max(-2.2, Math.min(1.5, 1.5 - v * 0.12));
    if (hx > target - VINE_GAP * 0.4) return; // まだ前にいる（遅いときは先で待つ）
    // 次のツタへ。バイクが速いほど速く飛ぶ。着くころのバイクの位置の少し先（画面の中）をつかむ
    const len = this.pivotY - this.handY;
    const land = (dur: number) => Math.min(target + v * dur + VINE_GAP * 0.3, screenR - 2);
    let dur = Math.max(0.22, Math.min(0.55, VINE_GAP / Math.max(1, v * 1.3)));
    let to = land(dur);
    // 大ジャンプは、急に加速したときや大きく離されたときだけ（続けては出さない）
    const big = this.bigCool <= 0 && (this.accel > 4 || hx < target - VINE_GAP * 1.1) && to - hx > VINE_GAP * 1.3;
    if (big) {
      // 大ジャンプ：時間をかけて飛ぶ（そのぶん先をつかむ）
      dur = Math.min(0.85, 0.5 + 0.08 * ((to - hx) / VINE_GAP));
      to = land(dur);
      this.bigCool = 3;
      this.call = true;
    }
    if (to - hx < 1.5) return;
    const h = this.hand();
    this.leap = { to: to + Math.sin(SWING) * len, p: 0, dur, x0: h.x, y0: h.y, big };
  }

  draw(ctx: CanvasRenderingContext2D, minX: number, maxX: number, time: number) {
    if (!this.vines.length) return;
    // ツタ（画面の上から垂れ下がる）
    ctx.lineCap = 'round';
    const len = this.pivotY - this.handY;
    // 飾りのツタ ＋ サルがつかんでいる（飛び移る先の）ツタ
    const live = this.state === 'on';
    const mine = live ? (this.leap ? this.leap.to : this.holdX) : NaN;
    const all = live ? [...this.vines.filter((x) => Math.abs(x - mine) > 2), mine] : this.vines;
    for (let i = 0; i < all.length; i++) {
      const vx = all[i];
      if (vx < minX - 6 || vx > maxX + 6) continue;
      const held = vx === mine && !this.leap;
      const a = held ? this.swingAngle() : Math.sin(time * 1.1 + vx) * 0.06;
      const l = held ? len : len - 0.3;
      const ex = vx + Math.sin(a) * l;
      const ey = this.pivotY - Math.cos(a) * l;
      ctx.strokeStyle = '#3f6a2e';
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(vx, this.pivotY + 3);
      ctx.quadraticCurveTo(vx + Math.sin(a) * l * 0.5 + 0.15, this.pivotY - Math.cos(a) * l * 0.5, ex, ey);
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
    if (this.state !== 'on' && this.state !== 'exit') return;

    const h = this.hand();
    if (h.x < minX - 2 || h.x > maxX + 2) return;
    let alpha = this.fadeIn;
    let sc = SIZE * this.scale;
    let pose: Pose = this.cheerT > 0 ? 'clap' : 'hang';
    let rot = this.swingAngle() * 0.8;
    if (this.state === 'exit') {
      // ツタを離し、手を振りながら木の奥へ（後半で小さく薄くなる。上の表示にはかからない）
      const q = Math.max(0, (this.exitT / EXIT_TIME - 0.45) / 0.55);
      pose = 'wave';
      rot = Math.sin(this.exitT * 6) * 0.15;
      sc *= 1 - 0.6 * q;
      alpha *= 1 - q;
    }
    const L = this.leap;
    if (L) {
      pose = 'leap';
      // 大ジャンプは宙返り。残像を2つ描いて「追いついてきた」感を出す
      rot = L.big ? -L.p * Math.PI * 2 : -0.5 + L.p * 0.8;
      if (L.big)
        for (const back of [0.16, 0.08]) {
          const p = Math.max(0, L.p - back);
          const g = this.hand(p);
          this.drawAt(ctx, g.x, g.y, -p * Math.PI * 2, sc, 'leap', time, alpha * 0.25);
        }
    }
    this.drawAt(ctx, h.x, h.y, rot, sc, pose, time, alpha);
  }

  /** 手の位置 (x, y) にサルを描く。回すときは体の真ん中を中心に回す（手より上にはみ出しにくい） */
  private drawAt(ctx: CanvasRenderingContext2D, x: number, y: number, rot: number, sc: number, pose: Pose, time: number, alpha: number) {
    if (alpha <= 0.01) return;
    const mid = sc * 0.5;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y - mid);
    ctx.rotate(rot);
    ctx.translate(0, mid);
    ctx.scale(sc, sc);
    drawMonkey(ctx, pose, time);
    ctx.restore();
  }
}
