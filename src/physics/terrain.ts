import { Chain, Circle, DistanceJoint, PrismaticJoint, Vec2, World, type Body } from 'planck';
import type { CourseData, Prop, Surface } from '../data/courses/test';
import { T } from '../config/tuning';

/** 動く丸太（転がる・沈む）。リスタートで元の位置に戻す */
interface MovingProp {
  prop: Prop;
  body: Body;
}

/** 地形：高さ・路面・水面の問い合わせと、当たり判定（Chain・丸太・岩）を持つ */
export class Terrain {
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly body: Body;
  /** 固定の丸太と岩（高さの問い合わせにも含める）。x の順 */
  readonly fixed: Prop[];
  readonly moving: MovingProp[] = [];

  constructor(world: World, readonly course: CourseData) {
    this.xs = Float64Array.from(course.points, (p) => p[0]);
    this.ys = Float64Array.from(course.points, (p) => p[1]);
    this.body = world.createBody({ type: 'static' });
    this.body.createFixture({
      shape: new Chain(course.points.map(([x, y]) => new Vec2(x, y)), false),
      friction: 1,
      userData: 'terrain',
    });
    this.fixed = course.props.filter((p) => !p.move).sort((a, b) => a.x - b.x);
    // 丸太も岩も「地面」として扱う（タイヤの接地・摩擦・頭を打ったときの判定が地面と同じになる）
    for (const p of this.fixed) this.body.createFixture({ shape: new Circle(new Vec2(p.x, p.y), p.r), friction: 1, userData: 'terrain' });
    for (const p of course.props.filter((q) => q.move)) {
      const body = world.createBody({ type: 'dynamic', position: new Vec2(p.x, p.y), angularDamping: 1.5, linearDamping: 0.3 });
      // 木の丸太：直径50cmで長さ1mくらいの重さ（約100kg）
      body.createFixture({ shape: new Circle(p.r), density: 500, friction: 1, userData: 'terrain' });
      if (p.move === 'sink') {
        // 縦にだけ動けて、ばねで支えられる（乗ると少し沈んで戻る）。回らない
        const j = new PrismaticJoint(
          { enableLimit: true, lowerTranslation: -T.logSink, upperTranslation: 0.02 },
          this.body,
          body,
          new Vec2(p.x, p.y),
          new Vec2(0, 1),
        );
        world.createJoint(j);
        world.createJoint(new DistanceJoint({ frequencyHz: 2.2, dampingRatio: 0.5, length: 3 }, this.body, body, new Vec2(p.x, p.y + 3), new Vec2(p.x, p.y)));
      }
      this.moving.push({ prop: p, body });
    }
  }

  /** 動く丸太を元の位置に戻す */
  resetProps() {
    for (const m of this.moving) {
      m.body.setTransform(new Vec2(m.prop.x, m.prop.y), 0);
      m.body.setLinearVelocity(new Vec2(0, 0));
      m.body.setAngularVelocity(0);
      m.body.setAwake(true);
    }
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

  /** 地面の線の高さ（丸太・岩を含まない） */
  groundAt(x: number): number {
    const i = this.index(x);
    const t = (x - this.xs[i]) / (this.xs[i + 1] - this.xs[i]);
    return this.ys[i] + (this.ys[i + 1] - this.ys[i]) * Math.min(1, Math.max(0, t));
  }

  /** 走る面の高さ（固定の丸太・岩の上面を含む） */
  heightAt(x: number): number {
    let h = this.groundAt(x);
    const f = this.fixed;
    // 半径は最大でも1m未満なので、x±1m にある丸太・岩だけを見る
    let lo = 0;
    let hi = f.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (f[mid].x < x - 1) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo; i < f.length && f[i].x <= x + 1; i++) {
      const p = f[i];
      const dx = x - p.x;
      if (dx * dx < p.r * p.r) h = Math.max(h, p.y + Math.sqrt(p.r * p.r - dx * dx));
    }
    return h;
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

  /** そこが深い泥だまりか（水の代わりに泥が溜まっている） */
  mudPoolAt(x: number): boolean {
    for (const w of this.course.water) if (x >= w.from && x <= w.to) return !!w.mud;
    return false;
  }

  friction(s: Surface): number {
    return s === 'mud' ? T.frictionMud : s === 'water' ? T.frictionWater : s === 'sand' ? T.frictionSand : s === 'quicksand' ? T.frictionQuicksand : T.frictionHard;
  }
}
