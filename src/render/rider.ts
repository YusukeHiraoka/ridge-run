import { T } from '../config/tuning';
import { GEO } from '../physics/bike';
import { makeRng } from '../game/rng';

// ライダー：立ち乗りの姿勢を2ボーンIKで解き、モトクロス装備で描く。
// 座標はすべて車体ローカル（m, y上向き, 右が前）。

export type V = { x: number; y: number };

// 体の寸法 (m)
const THIGH = 0.46;
const SHIN = 0.45;
const TORSO = 0.5;
const UPPER_ARM = 0.31;
const FOREARM = 0.31;
/** 土踏まずをステップに乗せたときの足首の位置 */
const ANKLE: V = { x: GEO.peg.x - 0.05, y: GEO.peg.y + 0.09 };
const GRIP: V = GEO.bar;
const KNEE_POLE: V = { x: 1, y: 0.15 }; // 膝は前に曲がる
const ELBOW_POLE: V = { x: -0.35, y: -1 }; // 肘は後ろ下に曲がる

/** 2ボーンIK。2つある解のうち pole の向きに曲がる側を必ず選ぶ（逆に折れない） */
export function ik2(a: V, c: V, l1: number, l2: number, pole: V): V {
  const dx = c.x - a.x;
  const dy = c.y - a.y;
  const raw = Math.hypot(dx, dy) || 1e-6;
  const ux = dx / raw;
  const uy = dy / raw;
  const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, raw));
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const nx = -uy;
  const ny = ux;
  const s = nx * pole.x + ny * pole.y >= 0 ? 1 : -1;
  return { x: a.x + ux * along + nx * h * s, y: a.y + uy * along + ny * h * s };
}

/** p を中心 c から [min, max] の距離に収める */
function clampDist(p: V, c: V, min: number, max: number): V {
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  const d = Math.hypot(dx, dy) || 1e-6;
  const k = Math.min(max, Math.max(min, d)) / d;
  return { x: c.x + dx * k, y: c.y + dy * k };
}

export interface RiderJoints {
  hip: V;
  knee: V;
  ankle: V;
  shoulder: V;
  elbow: V;
  grip: V;
  head: V;
  torsoAngle: number; // 上半身の前傾（rad、0で直立）
  headTilt: number;
}

/** 姿勢の状態（体重移動を描画側でもなめらかにする） */
export class Rider {
  private lean = 0;
  private started = false;
  private staggerT = 0;

  /** よろける（乱れた着地） */
  stagger() {
    this.staggerT = 0.8;
  }

  /** lean: -1(後傾)〜+1(前傾), squat: 衝撃の沈み込み（+で沈む, -で伸び上がる） */
  update(dt: number, lean: number, squat: number): RiderJoints {
    if (!this.started) {
      this.lean = lean;
      this.started = true;
    }
    this.lean += (lean - this.lean) * (1 - Math.exp(-dt * T.riderSmooth));
    // よろけ：体が前後に揺さぶられて、膝が沈む
    let wob = 0;
    let sq = 0;
    if (this.staggerT > 0) {
      this.staggerT = Math.max(0, this.staggerT - dt);
      const k = this.staggerT / 0.8;
      wob = Math.sin((0.8 - this.staggerT) * 22) * 0.9 * k;
      sq = 0.6 * k;
    }
    return solvePose(Math.max(-1, Math.min(1, this.lean + wob)), squat + sq);
  }

  snap() {
    this.started = false;
  }
}

export function solvePose(lean: number, squat: number): RiderJoints {
  const back = Math.max(0, -lean);
  const sq = Math.max(-0.4, Math.min(1.2, squat));
  // 1) 腰：立ち乗りの高さから、沈み込みで下がり、体重移動で前後に動く（後傾は少し低く）
  let hip: V = {
    x: GEO.peg.x + T.riderHipBack + lean * T.riderLeanRange - Math.max(0, sq) * 0.05,
    y: GEO.peg.y + T.riderStandHeight - sq * T.riderKneeAbsorb - back * T.riderLeanRange * 0.45,
  };
  // 脚が伸びきらない（膝は少し曲げたまま）・縮みすぎない範囲に収める
  hip = clampDist(hip, ANKLE, 0.42, (THIGH + SHIN) * 0.97);

  // 2) 上半身：前傾＋体重移動＋沈み込みで倒れる
  const ta = Math.max(-0.1, Math.min(1.1, T.riderTorsoBase + lean * T.riderTorsoLean + sq * 0.22));
  let shoulder: V = { x: hip.x + Math.sin(ta) * TORSO, y: hip.y + Math.cos(ta) * TORSO };
  // 肩とグリップの距離を腕の届く範囲 [armMin, armMax] に収める。はみ出したら、腰を中心に
  // 上半身を回して範囲の端に置く（円と円の交点の上側＝肩がハンドルの上に残る側）
  const armMax = (UPPER_ARM + FOREARM) * 0.97;
  const armMin = 0.33; // これより近いと肘が折りたたまれ、肩がハンドルに覆いかぶさる
  const ds = Math.hypot(shoulder.x - GRIP.x, shoulder.y - GRIP.y);
  if (ds > armMax || ds < armMin) {
    const r = ds > armMax ? armMax : armMin;
    const dx = GRIP.x - hip.x;
    const dy = GRIP.y - hip.y;
    const d = Math.hypot(dx, dy);
    if (d < TORSO + r && d > Math.abs(TORSO - r)) {
      const a = (TORSO * TORSO - r * r + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, TORSO * TORSO - a * a));
      const mx = hip.x + (dx / d) * a;
      const my = hip.y + (dy / d) * a;
      const p1 = { x: mx - (dy / d) * h, y: my + (dx / d) * h };
      const p2 = { x: mx + (dy / d) * h, y: my - (dx / d) * h };
      shoulder = p1.y > p2.y ? p1 : p2;
    } else if (ds > armMax) shoulder = { x: hip.x + (dx / d) * TORSO, y: hip.y + (dy / d) * TORSO };
  }
  const torsoAngle = Math.atan2(shoulder.x - hip.x, shoulder.y - hip.y);

  // 3) 膝・肘はIK。足首はステップ、手はグリップに固定
  const knee = ik2(hip, ANKLE, THIGH, SHIN, KNEE_POLE);
  const elbow = ik2(shoulder, GRIP, UPPER_ARM, FOREARM, ELBOW_POLE);
  // 頭：前を見るように、上半身ほどは前に倒さない
  const hd = torsoAngle * 0.55;
  const head = { x: shoulder.x + Math.sin(hd) * 0.2 + 0.03, y: shoulder.y + Math.cos(hd) * 0.2 };
  return { hip, knee, ankle: ANKLE, shoulder, elbow, grip: GRIP, head, torsoAngle, headTilt: -torsoAngle * 0.35 };
}

// ───────── 見た目 ─────────

// 架空のチーム「KORU」のカラー
const C = {
  main: '#e8553a', // コーラル
  mainDark: '#9c3a28',
  navy: '#1f2c45',
  navyDark: '#141c2c',
  accent: '#ffc93c',
  white: '#f4f4f0',
  boot: '#e6e6e0',
  bootDark: '#9a9a94',
  sole: '#26272b',
  mud: '#5b3d24',
};

const lerpV = (a: V, b: V, t: number): V => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

function seg(ctx: CanvasRenderingContext2D, a: V, b: V, w: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, p: V, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** a→b の線分上 t の位置から、垂直方向に off ずらした点 */
function along(a: V, b: V, t: number, off: number): V {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy) || 1e-6;
  return { x: a.x + dx * t - (dy / l) * off, y: a.y + dy * t + (dx / l) * off };
}

/** ブーツ：足首からすねの上まで。バックルの線入り */
function drawBoot(ctx: CanvasRenderingContext2D, knee: V, ankle: V, far: boolean) {
  const top = lerpV(ankle, knee, 0.78);
  const body = far ? C.bootDark : C.boot;
  // 筒の部分（前側が少し太い）
  const q = [along(ankle, top, 0, -0.075), along(ankle, top, 0, 0.085), along(ankle, top, 1, 0.08), along(ankle, top, 1, -0.07)];
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(q[0].x, q[0].y);
  for (const p of q) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fill();
  // 足の部分（かかとからつま先まで。ステップの上に乗る）
  const peg = GEO.peg;
  ctx.beginPath();
  ctx.moveTo(ankle.x - 0.09, ankle.y + 0.02);
  ctx.lineTo(ankle.x - 0.1, peg.y - 0.035);
  ctx.lineTo(peg.x + 0.15, peg.y - 0.03);
  ctx.quadraticCurveTo(peg.x + 0.17, peg.y + 0.06, peg.x + 0.06, ankle.y + 0.02);
  ctx.closePath();
  ctx.fill();
  if (far) return;
  // 靴底とつま先
  seg(ctx, { x: ankle.x - 0.1, y: peg.y - 0.04 }, { x: peg.x + 0.15, y: peg.y - 0.035 }, 0.035, C.sole);
  dot(ctx, { x: peg.x + 0.11, y: peg.y + 0.01 }, 0.04, C.bootDark);
  // すね当て（前側のパネル）とバックル
  ctx.lineCap = 'butt';
  seg(ctx, along(ankle, top, 0.2, 0.06), along(ankle, top, 0.95, 0.06), 0.035, C.navy);
  for (const t of [0.22, 0.45, 0.68, 0.9]) {
    seg(ctx, along(ankle, top, t, -0.07), along(ankle, top, t, 0.085), 0.016, '#5a5c62');
    seg(ctx, along(ankle, top, t, 0.05), along(ankle, top, t, 0.1), 0.03, '#b9bcc2'); // バックルの金具
  }
  ctx.lineCap = 'round';
}

function drawLeg(ctx: CanvasRenderingContext2D, j: RiderJoints, far: boolean) {
  const pants = far ? C.navyDark : C.navy;
  seg(ctx, j.hip, j.knee, 0.2, pants);
  seg(ctx, j.knee, lerpV(j.knee, j.ankle, 0.4), 0.16, pants);
  if (!far) {
    // 太もものサイドパネル（ジャージと同じ配色）
    seg(ctx, along(j.hip, j.knee, 0.15, 0.02), along(j.hip, j.knee, 0.8, 0.02), 0.06, C.main);
    seg(ctx, along(j.hip, j.knee, 0.2, -0.05), along(j.hip, j.knee, 0.75, -0.05), 0.02, C.accent);
  }
  drawBoot(ctx, j.knee, j.ankle, far);
  // 膝パッド（ゴツさ）
  dot(ctx, along(j.knee, j.hip, 0.05, 0.02), 0.115, far ? C.navyDark : '#2b3a58');
  if (!far) dot(ctx, along(j.knee, j.hip, 0.1, 0.05), 0.045, '#3d5078');
}

function drawArm(ctx: CanvasRenderingContext2D, j: RiderJoints, far: boolean) {
  const sleeve = far ? C.mainDark : C.main;
  seg(ctx, j.shoulder, j.elbow, 0.135, sleeve);
  seg(ctx, j.elbow, j.grip, 0.115, sleeve);
  if (!far) {
    // 袖の切り替えと手首のカフ
    ctx.lineCap = 'butt';
    seg(ctx, along(j.shoulder, j.elbow, 0.62, 0), along(j.shoulder, j.elbow, 0.8, 0), 0.138, C.navy);
    seg(ctx, along(j.shoulder, j.elbow, 0.8, 0), along(j.shoulder, j.elbow, 0.85, 0), 0.138, C.accent);
    ctx.lineCap = 'round';
    seg(ctx, along(j.elbow, j.grip, 0.72, 0), along(j.elbow, j.grip, 0.82, 0), 0.12, C.accent);
  }
  // グローブ（グリップを握る）
  dot(ctx, j.grip, 0.06, far ? C.navyDark : C.navy);
  if (!far) dot(ctx, { x: j.grip.x + 0.02, y: j.grip.y + 0.025 }, 0.025, C.main);
}

/** ゼッケン番号のフォント（太くて角ばった数字。読み込めなければ太字で代用） */
export const NUM_FONT = '"Russo One", "Arial Black", sans-serif';

/** 文字を車体ローカル座標に描く（y上向きなので反転して描く）。maxW：これより長ければ横に縮める（m） */
export function text(ctx: CanvasRenderingContext2D, s: string, p: V, ang: number, size: number, color: string, font = `800 ${size * 100}px sans-serif`, maxW?: number) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(ang);
  ctx.scale(0.01, -0.01);
  ctx.fillStyle = color;
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s, 0, 0, maxW === undefined ? undefined : maxW * 100);
  ctx.restore();
}

function drawTorso(ctx: CanvasRenderingContext2D, j: RiderJoints, num: string) {
  const { hip } = j;
  const ta = j.torsoAngle;
  const u = { x: Math.sin(ta), y: Math.cos(ta) }; // 腰→肩
  const n = { x: Math.cos(ta), y: -Math.sin(ta) }; // 胸の向き（前）
  const at = (t: number, o: number): V => ({ x: hip.x + u.x * TORSO * t + n.x * o, y: hip.y + u.y * TORSO * t + n.y * o });
  // ゆったりしたジャージ：裾は腰より少し下まで、胸はプロテクターでふくらむ
  const outline = () => {
    ctx.beginPath();
    const p0 = at(-0.14, -0.15);
    ctx.moveTo(p0.x, p0.y);
    const b1 = at(0.5, -0.2);
    const b2 = at(1.02, -0.13);
    ctx.quadraticCurveTo(b1.x, b1.y, b2.x, b2.y);
    const s1 = at(1.12, 0.02);
    const f1 = at(0.98, 0.15);
    ctx.quadraticCurveTo(s1.x, s1.y, f1.x, f1.y);
    const c1 = at(0.72, 0.24); // 胸のプロテクター
    const f2 = at(0.4, 0.15);
    ctx.quadraticCurveTo(c1.x, c1.y, f2.x, f2.y);
    const f3 = at(0.1, 0.16);
    const p1 = at(-0.12, 0.13);
    ctx.quadraticCurveTo(f3.x, f3.y, p1.x, p1.y);
    ctx.closePath();
  };
  outline();
  ctx.fillStyle = C.main;
  ctx.fill();
  ctx.save();
  outline();
  ctx.clip();
  ctx.lineCap = 'butt';
  // 下半分の切り替え（ネイビー）と細いライン
  seg(ctx, at(-0.2, 0), at(0.3, 0), 0.6, C.navy);
  seg(ctx, at(0.3, -0.3), at(0.36, 0.3), 0.025, C.accent);
  // 胸のプロテクターの影
  seg(ctx, at(0.45, 0.2), at(0.95, 0.18), 0.05, C.mainDark);
  // 肩のヨーク
  seg(ctx, at(0.98, -0.3), at(0.92, 0.3), 0.07, C.navy);
  // 架空のロゴ風の模様（胸のくの字）
  ctx.strokeStyle = C.accent;
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  for (const k of [0, 0.07]) {
    const a = at(0.78 - k, 0.02);
    const b = at(0.72 - k, 0.1);
    const c = at(0.66 - k, 0.02);
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
  }
  ctx.stroke();
  // 背中のゼッケン
  const np = at(0.64, -0.1);
  ctx.fillStyle = C.white;
  ctx.save();
  ctx.translate(np.x, np.y);
  ctx.rotate(-ta);
  ctx.fillRect(-0.075, -0.09, 0.15, 0.18);
  ctx.restore();
  if (num) text(ctx, num, np, -ta, 0.11, C.navy, `400 ${11}px ${NUM_FONT}`, 0.135);
  ctx.lineCap = 'round';
  ctx.restore();
  // 腰の文字（架空ブランド）
  text(ctx, 'KORU', at(0.1, 0.02), -ta + Math.PI / 2, 0.07, C.white);
}

function drawHelmet(ctx: CanvasRenderingContext2D, j: RiderJoints, shine: number) {
  ctx.save();
  ctx.translate(j.head.x, j.head.y);
  ctx.rotate(j.headTilt);
  // シェル
  ctx.fillStyle = C.white;
  ctx.beginPath();
  ctx.ellipse(-0.01, 0.01, 0.165, 0.155, 0, 0, Math.PI * 2);
  ctx.fill();
  // チンガード（前に突き出たあご）
  ctx.beginPath();
  ctx.moveTo(0.04, -0.03);
  ctx.lineTo(0.22, -0.07);
  ctx.quadraticCurveTo(0.2, -0.16, 0.08, -0.16);
  ctx.lineTo(-0.04, -0.12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = C.navy;
  ctx.beginPath();
  ctx.moveTo(0.12, -0.07);
  ctx.lineTo(0.21, -0.09);
  ctx.lineTo(0.18, -0.14);
  ctx.lineTo(0.1, -0.14);
  ctx.closePath();
  ctx.fill(); // あごの通気口
  // シェルの模様
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(-0.01, 0.01, 0.165, 0.155, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = C.main;
  ctx.beginPath();
  ctx.moveTo(-0.2, 0.06);
  ctx.quadraticCurveTo(0, 0.2, 0.2, 0.1);
  ctx.lineTo(0.2, 0.2);
  ctx.lineTo(-0.2, 0.2);
  ctx.fill();
  ctx.fillStyle = C.navy;
  ctx.beginPath();
  ctx.moveTo(-0.2, -0.04);
  ctx.quadraticCurveTo(-0.1, 0.02, -0.04, -0.12);
  ctx.lineTo(-0.2, -0.2);
  ctx.fill();
  ctx.restore();
  // ゴーグルのベルト
  ctx.lineCap = 'butt';
  seg(ctx, { x: -0.17, y: 0.03 }, { x: 0.09, y: 0.02 }, 0.055, C.navy);
  seg(ctx, { x: -0.12, y: 0.03 }, { x: 0.0, y: 0.025 }, 0.012, C.accent);
  ctx.lineCap = 'round';
  // ゴーグルのフレームとレンズ（少し反射）
  ctx.fillStyle = '#16181d';
  ctx.beginPath();
  ctx.roundRect(0.08, -0.025, 0.1, 0.09, 0.025);
  ctx.fill();
  const g = ctx.createLinearGradient(0.1, 0.06, 0.17, -0.02);
  g.addColorStop(0, '#ff9a3c');
  g.addColorStop(0.55, '#c0397a');
  g.addColorStop(1, '#4b3fb5');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(0.1, -0.01, 0.075, 0.06, 0.018);
  ctx.fill();
  // 反射のハイライト（車体の傾きで少し動く）
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = '#ffffff';
  const hx = 0.115 + shine * 0.03;
  ctx.beginPath();
  ctx.moveTo(hx, 0.045);
  ctx.lineTo(hx + 0.018, 0.045);
  ctx.lineTo(hx + 0.04, -0.005);
  ctx.lineTo(hx + 0.022, -0.005);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
  // ひさし（バイザー）：前上へ長く伸びる
  ctx.fillStyle = C.main;
  ctx.beginPath();
  ctx.moveTo(0.03, 0.12);
  ctx.lineTo(0.27, 0.12);
  ctx.lineTo(0.25, 0.08);
  ctx.lineTo(0.06, 0.07);
  ctx.closePath();
  ctx.fill();
  seg(ctx, { x: 0.07, y: 0.115 }, { x: 0.24, y: 0.112 }, 0.012, C.navy);
  ctx.restore();
}

// 泥の付着：決まった位置に、汚れ具合に応じて少しずつ増える
const MUD_SPOTS = (() => {
  const r = makeRng(99);
  const spots: { part: number; t: number; o: number; s: number; th: number }[] = [];
  // part 0=ブーツ, 1=すね〜膝, 2=太もも, 3=ジャージ下, 4=腕
  const weights = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4];
  for (let i = 0; i < 60; i++) {
    const part = weights[Math.floor(r() * weights.length)];
    spots.push({ part, t: r(), o: (r() - 0.5) * 0.12, s: 0.012 + r() * 0.022, th: r() });
  }
  return spots;
})();

function drawMud(ctx: CanvasRenderingContext2D, j: RiderJoints, dirt: number) {
  if (dirt <= 0.01) return;
  ctx.fillStyle = C.mud;
  const ta = j.torsoAngle;
  for (const sp of MUD_SPOTS) {
    const show = Math.min(1, (dirt * 1.4 - sp.th) * 4);
    if (show <= 0) continue;
    let p: V;
    switch (sp.part) {
      case 0: p = along(j.ankle, j.knee, sp.t * 0.7, sp.o); break;
      case 1: p = along(j.knee, j.ankle, sp.t * 0.3, sp.o); break;
      case 2: p = along(j.knee, j.hip, sp.t * 0.6, sp.o * 1.4); break;
      case 3: p = { x: j.hip.x + Math.sin(ta) * sp.t * 0.25 + (sp.o - 0.04) * 1.8, y: j.hip.y + Math.cos(ta) * sp.t * 0.25 }; break;
      default: p = along(j.elbow, j.grip, sp.t * 0.8, sp.o * 0.7);
    }
    ctx.globalAlpha = show * 0.75;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, sp.s * 1.3, sp.s, sp.th * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** 奥側の脚と腕（バイクより奥） */
export function drawRiderFar(ctx: CanvasRenderingContext2D, j: RiderJoints) {
  drawLeg(ctx, j, true);
  drawArm(ctx, j, true);
}

/** 手前の脚・胴・腕・ヘルメット（バイクより手前） */
export function drawRiderNear(ctx: CanvasRenderingContext2D, j: RiderJoints, dirt: number, shine: number, num = '') {
  drawLeg(ctx, j, false);
  drawTorso(ctx, j, num);
  drawMud(ctx, j, dirt);
  drawArm(ctx, j, false);
  drawHelmet(ctx, j, shine);
}
