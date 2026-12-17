import type { BikeInput } from '../physics/bike';
import { STEP, type Game } from './game';
import { T } from '../config/tuning';

// タイムアタックの進行：カウントダウン → 走行（タイム・区間タイム・ゴーストの記録）→ ゴール

export type Medal = 'gold' | 'silver' | 'bronze' | null;

/** ゴースト1コマ分：車体・後輪・前輪の x, y, 角度、体重移動、沈み込み */
export const GHOST_STRIDE = 11;
/** 何ステップごとに1コマ記録するか（あいだは補間する） */
export const GHOST_EVERY = 2;

export interface BestRecord {
  time: number;
  splits: number[];
  ghost: Float32Array;
  bike: string; // 記録したときのバイク（ゴーストの見た目）
}

export type StartKind = 'perfect' | 'good' | 'early' | null;

export type RaceEvent = { type: 'count'; n: number } | { type: 'go'; start: StartKind } | { type: 'split'; index: number; time: number; diff: number | null } | { type: 'finish' };

const COUNT_TIME = 3;
const idle: BikeInput = { throttle: false, brake: true, lean: 0 };

/**
 * スタートダッシュの判定。pressAt：アクセルを押し続けはじめたときの GO までの残り秒（押していなければ null）。
 * 「3」のうちから押していたら早すぎ（空転）。「2」のちょうどいい瞬間の近くなら PERFECT / GOOD。それ以外は普通のスタート
 */
export function judgeStart(pressAt: number | null): StartKind {
  if (pressAt === null) return null;
  if (pressAt > 2) return 'early';
  const d = Math.abs(pressAt - T.startDashCenter);
  return d <= T.startDashPerfect ? 'perfect' : d <= T.startDashGood ? 'good' : null;
}

export class Race {
  state: 'countdown' | 'racing' | 'finished' = 'countdown';
  /** カウントダウンの残り（秒） */
  countdown = COUNT_TIME;
  /** アクセルを押し続けはじめたときのカウントダウンの残り（離したら null） */
  private pressAt: number | null = null;
  steps = 0;
  splits: number[] = [];
  crashes = 0;
  events: RaceEvent[] = [];
  best: BestRecord | null;
  /** 今回の結果（ゴールしたとき） */
  result: { time: number; medal: Medal; prevBest: number | null; newBest: boolean } | null = null;
  private rec: number[] = [];
  /** 今回の走りのゴースト（ゴールしたとき。ランキングに送る） */
  lastGhost: Float32Array | null = null;

  constructor(
    private game: Game,
    private store: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null,
  ) {
    this.best = this.load();
    this.events.push({ type: 'count', n: COUNT_TIME });
  }

  get time() {
    return this.steps * STEP;
  }

  restart() {
    this.game.restart();
    this.state = 'countdown';
    this.countdown = COUNT_TIME;
    this.pressAt = null;
    this.steps = 0;
    this.splits = [];
    this.crashes = 0;
    this.result = null;
    this.rec = [];
    this.lastGhost = null;
    this.events.length = 0;
    this.events.push({ type: 'count', n: COUNT_TIME });
  }

  /** 1ステップ進める（カウントダウン中・ゴール後は入力を受け付けない） */
  /** 最後にチェックポイントへ戻ったステップ（連打を無視するため） */
  private rewindAt = -1e9;
  /** 戻ったあと、何か押すまでその場に固定する */
  private holdUntilInput = false;

  /**
   * 直前に通過したチェックポイント（まだなければスタート）に戻る。タイムは止めない（戻った分がタイムロス）。
   * 走行中だけ。戻った直後 0.5 秒は押しても無視する。戻ったら true
   */
  rewind() {
    if (this.state !== 'racing' || this.steps - this.rewindAt < 0.5 / STEP) return false;
    this.rewindAt = this.steps;
    this.game.respawn(this.game.checkpointX());
    this.holdUntilInput = true;
    return true;
  }

  step(input: BikeInput) {
    const g = this.game;
    const from = g.events.length;
    if (this.state === 'countdown') {
      const before = Math.ceil(this.countdown);
      if (!input.throttle) this.pressAt = null;
      else if (this.pressAt === null) this.pressAt = this.countdown;
      this.countdown -= STEP;
      if (this.countdown <= 0) {
        this.state = 'racing';
        const start = judgeStart(this.pressAt);
        if (start) g.startDash(start);
        this.events.push({ type: 'go', start });
      } else if (Math.ceil(this.countdown) !== before) this.events.push({ type: 'count', n: Math.ceil(this.countdown) });
      // カウントダウン中はその場に固定。入力はアクセルの空ぶかしの音にだけ使う（GO の瞬間に固定を外す）
      g.hold = this.state === 'countdown';
      g.step(input);
      return;
    }
    if (this.state === 'finished') {
      // ゴール後はブレーキで止め、止まったら固定する（ブレーキを押し続けるとバックしてしまうため）
      g.hold = g.bike.speed < 0.8;
      g.step(idle);
      return;
    }
    if (this.holdUntilInput && (input.throttle || input.brake || input.lean !== 0)) this.holdUntilInput = false;
    g.hold = this.holdUntilInput;
    g.step(input);
    this.steps++;
    if (this.steps % GHOST_EVERY === 0) this.record();
    for (let i = from; i < g.events.length; i++) {
      const e = g.events[i];
      if (e.type === 'crash') this.crashes++;
      if (e.type === 'checkpoint') {
        this.splits[e.index] = this.time;
        const b = this.best?.splits[e.index];
        this.events.push({ type: 'split', index: e.index, time: this.time, diff: b === undefined ? null : this.time - b });
      }
    }
    if (g.bike.chassis.getPosition().x >= g.terrain.course.finish) this.finish();
  }

  private record() {
    const b = this.game.bike;
    for (const body of [b.chassis, b.rear, b.front]) {
      const p = body.getPosition();
      this.rec.push(p.x, p.y, body.getAngle());
    }
    this.rec.push(b.lean, b.squat);
  }

  private finish() {
    this.record();
    this.state = 'finished';
    this.game.finished = true;
    const time = this.time;
    const m = this.game.terrain.course.medals;
    const medal: Medal = time <= m.gold ? 'gold' : time <= m.silver ? 'silver' : time <= m.bronze ? 'bronze' : null;
    this.lastGhost = new Float32Array(this.rec);
    const prevBest = this.best?.time ?? null;
    const newBest = prevBest === null || time < prevBest;
    if (newBest) {
      this.best = { time, splits: [...this.splits], ghost: this.lastGhost, bike: this.game.bike.id };
      this.save();
    }
    saveBikeBest(this.game.terrain.course.id, this.game.bike.id, time);
    this.result = { time, medal, prevBest, newBest };
    this.events.push({ type: 'finish' });
  }

  // ── 自己ベストの保存（端末の localStorage） ──
  private get key() {
    return `ridgerun.best.${this.game.terrain.course.id}`;
  }

  private save() {
    const b = this.best!;
    try {
      this.store?.setItem(this.key, JSON.stringify({ v: 1, time: b.time, splits: b.splits, ghost: ghostToBase64(b.ghost), bike: b.bike }));
    } catch {
      // 容量いっぱいなどで保存できなくても、遊ぶのは続けられる
    }
  }

  private load(): BestRecord | null {
    try {
      const raw = this.store?.getItem(this.key);
      if (!raw) return null;
      const o = JSON.parse(raw);
      if (o.v !== 1) return null;
      return { time: o.time, splits: o.splits, ghost: base64ToGhost(o.ghost), bike: o.bike ?? 'trail' }; // バイクを選べる前の記録はトレール
    } catch {
      return null; // 壊れたデータは無視する
    }
  }
}

// ── バイクごとのベスト（自己ベストはバイクを問わず一番速いもの。こちらは記録一覧で見せる） ──
const bikeBestKey = (course: string) => `ridgerun.bikebest.${course}`;
export function loadBikeBest(course: string): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(bikeBestKey(course)) ?? '{}');
  } catch {
    return {};
  }
}
function saveBikeBest(course: string, bike: string, time: number) {
  try {
    if (typeof localStorage === 'undefined') return; // テスト（node）では保存しない
    const o = loadBikeBest(course);
    if (o[bike] !== undefined && o[bike] <= time) return;
    o[bike] = time;
    localStorage.setItem(bikeBestKey(course), JSON.stringify(o));
  } catch {
    // 保存できなくても遊ぶのは続けられる
  }
}

/** ゴーストの time 秒の姿勢（記録の範囲外なら null） */
export function ghostAt(ghost: Float32Array, time: number, out: Float64Array) {
  const n = ghost.length / GHOST_STRIDE;
  const f = time / (STEP * GHOST_EVERY) - 1; // 最初のコマは GHOST_EVERY ステップ目
  if (n < 2 || f < 0 || f > n - 1) return null;
  const i = Math.min(n - 2, Math.floor(f));
  const k = f - i;
  // チェックポイントに戻った・クラッシュから再開したコマの間は、なめらかにつながず瞬間移動させる
  const jump = Math.abs(ghost[(i + 1) * GHOST_STRIDE] - ghost[i * GHOST_STRIDE]) > 2;
  for (let j = 0; j < GHOST_STRIDE; j++) {
    const a = ghost[i * GHOST_STRIDE + j];
    out[j] = jump ? (k < 0.5 ? a : ghost[(i + 1) * GHOST_STRIDE + j]) : a + (ghost[(i + 1) * GHOST_STRIDE + j] - a) * k;
  }
  return out;
}

/** ゴーストを文字列にする（保存・送信用） */
export function ghostToBase64(g: Float32Array) {
  const bytes = new Uint8Array(g.buffer, g.byteOffset, g.byteLength);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** 文字列からゴーストに戻す（端末の保存・サーバーから読んだもの） */
export function base64ToGhost(s: string) {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}

/** ゴーストが初めて x に着いた時刻（秒）。まだ着いていなければ null */
export function ghostTimeAtX(ghost: Float32Array, x: number): number | null {
  const n = ghost.length / GHOST_STRIDE;
  for (let i = 0; i < n; i++) {
    const xi = ghost[i * GHOST_STRIDE];
    if (xi < x) continue;
    const x0 = i > 0 ? ghost[(i - 1) * GHOST_STRIDE] : xi;
    const k = xi > x0 ? Math.min(1, Math.max(0, (x - x0) / (xi - x0))) : 1;
    return (i + k) * STEP * GHOST_EVERY; // i 番目のコマは (i+1)×GHOST_EVERY ステップ目
  }
  return null;
}

/** 秒を 1:23.45 の形にする */
export function fmtTime(t: number) {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
