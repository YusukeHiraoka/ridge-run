import { drawBike, type BikePose } from './draw';
import { bikeInfo } from '../data/bikes';
import { Rider } from './rider';
import { ghostAt } from '../game/race';

/** 自己ベストのゴースト：半透明で並走する。重なった部品が透けないよう、小さなキャンバスに描いてから貼る */
export class GhostView {
  private cv = document.createElement('canvas');
  private c = this.cv.getContext('2d')!;
  private rider = new Rider();
  private buf = new Float64Array(11);
  /** 最後に描いた位置（ラベル用） */
  x = 0;
  y = 0;
  visible = false;

  reset() {
    this.rider.snap();
  }

  /** ワールド座標の変換がかかった ctx に描く。ppm：1mあたりのピクセル */
  /** tint：ゴーストの色（ランキングの人・CPUはその人の色）。alpha：濃さ。num：ゼッケン番号 */
  draw(ctx: CanvasRenderingContext2D, ghost: Float32Array, time: number, dt: number, ppm: number, bike = 'trail', tint = 'rgba(200,235,255,0.55)', alpha = 0.42, num = '') {
    const g = ghostAt(ghost, time, this.buf);
    this.visible = !!g;
    if (!g) return;
    const [cx, cy, ca, rx, ry, ra, fx, fy, fa, lean, squat] = g;
    this.x = cx;
    this.y = cy;
    const pose: BikePose = { cx, cy, ca, rx, ry, ra, fx, fy, fa, rearSpin: 0, frontSpin: 0, lean, squat };
    const joints = this.rider.update(dt, lean, squat);

    // バイクとライダーが収まる 5m × 5m の範囲
    const size = Math.ceil(5 * ppm);
    if (this.cv.width !== size) this.cv.width = this.cv.height = size;
    const c = this.c;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, size, size);
    c.setTransform(ppm, 0, 0, -ppm, size / 2 - cx * ppm, size / 2 + cy * ppm);
    drawBike(c, pose, joints, 0, bikeInfo(bike).look, num); // 記録したときのバイクの見た目
    // 白っぽい水色に寄せて「ゴーストらしく」する
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.fillStyle = tint;
    c.fillRect(0, 0, size, size);
    c.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(1 / ppm, -1 / ppm);
    ctx.drawImage(this.cv, -size / 2, -size / 2);
    ctx.restore();
  }
}
