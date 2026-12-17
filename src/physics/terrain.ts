import { Chain, Vec2, World, type Body } from 'planck';
import type { CourseData, Surface } from '../data/courses/test';
import { T } from '../config/tuning';

/** 地形：高さ・路面・水面の問い合わせと、当たり判定（Chain）を持つ */
export class Terrain {
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly body: Body;

  constructor(world: World, readonly course: CourseData) {
    this.xs = Float64Array.from(course.points, (p) => p[0]);
    this.ys = Float64Array.from(course.points, (p) => p[1]);
    this.body = world.createBody({ type: 'static' });
    this.body.createFixture({
      shape: new Chain(course.points.map(([x, y]) => new Vec2(x, y)), false),
      friction: 1,
      userData: 'terrain',
    });
  }

  /** x 以下で最大の点の番号 */
  index(x: number): number {
    const xs = this.xs;
    let lo = 0;
    let hi = xs.length - 1;
    if (x <= xs[0]) return 0;
    if (x >= xs[hi]) return hi - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  heightAt(x: number): number {
    const i = this.index(x);
    const t = (x - this.xs[i]) / (this.xs[i + 1] - this.xs[i]);
    return this.ys[i] + (this.ys[i + 1] - this.ys[i]) * Math.min(1, Math.max(0, t));
  }

  /** 斜面の角度（ラジアン、上りが正）。少し幅を取ってならす */
  slopeAt(x: number): number {
    return Math.atan2(this.heightAt(x + 0.4) - this.heightAt(x - 0.4), 0.8);
  }

  surfaceAt(x: number): Surface {
    for (const s of this.course.surfaces) if (x >= s.from && x <= s.to) return s.type;
    return 'hard';
  }

  /** x にある水面の高さ（なければ null） */
  waterLevelAt(x: number): number | null {
    for (const w of this.course.water) if (x >= w.from && x <= w.to) return w.level;
    return null;
  }

  friction(s: Surface): number {
    return s === 'mud' ? T.frictionMud : s === 'water' ? T.frictionWater : T.frictionHard;
  }
}
