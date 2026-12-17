import { T } from './config/tuning';
import { Game, STEP } from './game/game';
import { testCourse } from './data/courses/test';
import { Camera } from './render/camera';
import { drawBackground, drawBike, drawTerrain, drawWater, type BikePose } from './render/draw';
import { Rider } from './render/rider';
import { CourseDecor } from './render/course';
import { Fireworks } from './render/fireworks';
import { makeRng } from './game/rng';
import { AudioSystem } from './audio/sfx';
import { Input } from './ui/input';
import { DebugPanel } from './ui/debugPanel';
import { Race, fmtTime, type Medal } from './game/race';
import { judgeAir } from './game/tricks';
import { TrickTexts, bakeWord, rankLevel, type TrickRank } from './render/trickText';
import { GhostView } from './render/ghost';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
let W = 0;
let H = 0;
let dpr = 1;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = Math.round(canvas.clientWidth * dpr);
  H = Math.round(canvas.clientHeight * dpr);
  canvas.width = W;
  canvas.height = H;
}
window.addEventListener('resize', resize);
resize();

const game = new Game(testCourse);
const race = new Race(game);
const tricks = new TrickTexts();
const ghostView = new GhostView();
const cam = new Camera();
const audio = new AudioSystem();
const input = new Input();
const rider = new Rider();
const decor = new CourseDecor(game.terrain);
const fireworks = new Fireworks();
fireworks.onLaunch = () => audio.fireworkLaunch();
fireworks.onBurst = (p) => audio.fireworkBoom(p);
const fwRng = makeRng(31);
const debug = new URLSearchParams(location.search).get('debug') === '1' ? new DebugPanel() : null;
let paused = false;
// 調整・確認用：?debug=1 のときだけコンソールから触れるようにする
if (debug) Object.assign(window, { __rr: { game, race, tricks } });
input.onRestart = restart;
function restart() {
  race.restart();
  rider.snap();
  ghostView.reset();
  tricks.clear();
  toast.time = 0;
  split = null;
  resultDelay = 0;
  resultImg = null;
  combo = 0;
  fireworks.clear();
  lastJumpGate = -99;
  snapshot(prev);
  snapshot(curr);
  cam.snap(curr[0], curr[1]);
}
// リザルト画面ではタップ・Enter でもう一度
canvas.addEventListener('pointerdown', () => {
  if (resultShown()) restart();
});
window.addEventListener('keydown', (e) => {
  if ((e.code === 'Enter' || e.code === 'Space') && resultShown()) restart();
});
input.onPause = () => (paused = !paused);

// 描画の補間用に、直前と現在のステップの姿勢を持つ
const prev = new Float64Array(9);
const curr = new Float64Array(9);
function snapshot(out: Float64Array) {
  const b = game.bike;
  const bodies = [b.chassis, b.rear, b.front];
  for (let i = 0; i < 3; i++) {
    const p = bodies[i].getPosition();
    out[i * 3] = p.x;
    out[i * 3 + 1] = p.y;
    out[i * 3 + 2] = bodies[i].getAngle();
  }
}
snapshot(prev);
snapshot(curr);
cam.snap(curr[0], curr[1]);

// 画面に出す一言（ナイス着地など）
let toast = { text: '', time: 0 };
const showToast = (text: string, time = 1.2) => (toast = { text, time });

// 看板（操作のヒント）は一度通り過ぎたら二度と出さない
const SIGNS_KEY = 'ridgerun.signsSeen';
const signsSeen = new Set<string>(JSON.parse(localStorage.getItem(SIGNS_KEY) ?? '[]'));
function updateSigns(x: number) {
  for (const o of game.terrain.course.obstacles)
    if (o.sign && !signsSeen.has(o.id) && x > o.at + 8) {
      signsSeen.add(o.id);
      localStorage.setItem(SIGNS_KEY, JSON.stringify([...signsSeen]));
    }
}
debug?.addButton('看板を戻す', () => {
  signsSeen.clear();
  localStorage.removeItem(SIGNS_KEY);
});

// ── 花火 ──
/** n 発を、バイクが約1.5秒後にいる位置のあたりの空に打ち上げる */
function launchVolley(n: number, power: number) {
  const t = game.terrain;
  const x = game.bike.chassis.getPosition().x + Math.max(0, game.bike.chassis.getLinearVelocity().x) * 1.6;
  for (let i = 0; i < n; i++) {
    const fx = x + (i - (n - 1) / 2) * 2.6 + fwRng() * 1.5;
    const gy = t.heightAt(fx) + 0.5;
    // 画面の上のほう（カメラの見える範囲）で開くように高さを決める
    const sky = cam.viewY + cam.viewHeight * (0.2 + fwRng() * 0.15);
    fireworks.launch(fx, gy, Math.max(3, sky - gy), power, i * 0.22 + fwRng() * 0.1);
  }
}
let lastJumpGate = -99; // ジャンプ台のゲートを通過した時刻
let lavishDone = true;
/** ゲート通過直後の大ジャンプ・きれいな着地で花火を豪華にする */
function lavish() {
  if (lavishDone || game.time - lastJumpGate > 4) return;
  lavishDone = true;
  launchVolley(5, 2.6);
}

// ── 着地・トリックの文字 ──
let combo = 0;
let lastTrick = -99;
/** 画面の大きさの基準（スマホ横画面の高さ約400pxを1とする） */
const hudScale = () => H / 400;
function trick(word: string, rank: TrickRank, sub = '') {
  tricks.show(word, rank, 40 * hudScale(), sub);
  audio.trick(rankLevel(rank));
}

// ── タイムアタック ──
let split: { index: number; time: number; diff: number | null; t: number } | null = null;
let resultDelay = 0;
let resultImg: HTMLCanvasElement | null = null;
const resultShown = () => race.state === 'finished' && resultDelay <= 0;

function handleRaceEvents() {
  for (const e of race.events) {
    switch (e.type) {
      case 'count':
        tricks.show(String(e.n), 'count', 70 * hudScale(), '', true, 0.9);
        audio.beep(false);
        break;
      case 'go':
        tricks.show('GO!', 'hype', 70 * hudScale(), '', true, 0.9);
        audio.beep(true);
        break;
      case 'split':
        split = { ...e, t: 3 };
        break;
      case 'finish':
        resultDelay = 1.6;
        break;
    }
  }
  race.events.length = 0;
}

function handleEvents() {
  for (const e of game.events) {
    switch (e.type) {
      case 'land': {
        cam.addTrauma([T.traumaSmall, T.traumaMedium, T.traumaLarge][e.strength]);
        if (e.strength === 2) {
          cam.kickZoom(T.zoomPunch);
          lavish();
        }
        audio.land(Math.min(1, e.impact / (T.landLarge * 1.3)), e.surface);
        break;
      }
      case 'bottom':
        cam.addTrauma(Math.min(0.25, e.v * 0.04));
        audio.bottom(e.v);
        break;
      case 'clean':
        lavish();
        break;
      case 'air': {
        const j = judgeAir(e);
        if (!j) break;
        combo = game.time - lastTrick <= T.comboWindow ? combo + 1 : 1;
        lastTrick = game.time;
        trick(j.word, j.rank, combo >= 2 ? `COMBO x${combo}` : '');
        break;
      }
      case 'gate': {
        const g = game.terrain.course.gates[e.index];
        if (g.kind === 'jump') {
          lastJumpGate = game.time;
          lavishDone = false;
        }
        launchVolley(g.kind === 'finish' ? 6 : g.kind === 'start' ? 2 : 3, g.kind === 'finish' ? 2 : 1);
        if (g.kind === 'jump') trick('GATE CLEAR!', 'gate');
        if (g.kind === 'finish') trick('FINISH!', 'hype');
        break;
      }
      case 'splash':
        cam.addTrauma(e.s * 0.25);
        audio.splash(e.s);
        break;
      case 'stumble':
        // 転ばないが、グラッと揺れてよろける（文字演出は出さない）
        cam.addTrauma(0.45);
        rider.stagger();
        audio.bottom(3);
        break;
      case 'crash':
        cam.addTrauma(0.8);
        audio.crash();
        showToast(`クラッシュ：${e.reason}`, 2);
        combo = 0;
        break;
    }
  }
  game.events.length = 0;
}

// fps の計測と、重いときのパーティクル自動削減
let fps = 60;
let slowTime = 0;
let acc = 0;
let last = performance.now();

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(dt, 1e-4) - fps) * 0.05;
  if (fps < 50) slowTime += dt;
  else slowTime = Math.max(0, slowTime - dt);
  // 重いときは 観客 → 旗 → パーティクル の順に減らす（走りの手応えは最後まで守る）
  if (slowTime > 2) {
    if (T.crowdAmount > 0.3) T.crowdAmount = Math.round(T.crowdAmount * 70) / 100;
    else if (T.flagAmount > 0.3) T.flagAmount = Math.round(T.flagAmount * 70) / 100;
    else if (T.particleMax > 250) T.particleMax = Math.round(T.particleMax * 0.8);
    slowTime = 0;
  }

  if (!paused) {
    acc += dt;
    const inp = input.read();
    while (acc >= STEP) {
      prev.set(curr);
      race.step(inp);
      snapshot(curr);
      acc -= STEP;
    }
    handleEvents();
    handleRaceEvents();
    if (resultDelay > 0) resultDelay -= dt;
    fireworks.update(dt);
    updateSigns(game.bike.chassis.getPosition().x);
  }
  const alpha = paused ? 1 : acc / STEP;
  const L = (i: number) => prev[i] + (curr[i] - prev[i]) * alpha;
  const bike = game.bike;
  const pose: BikePose = {
    cx: L(0), cy: L(1), ca: L(2),
    rx: L(3), ry: L(4), ra: L(5),
    fx: L(6), fy: L(7), fa: L(8),
    rearSpin: bike.rear.getAngularVelocity(),
    frontSpin: bike.front.getAngularVelocity(),
    lean: bike.lean,
    squat: bike.squat,
  };
  const vel = bike.chassis.getLinearVelocity();
  if (!paused) cam.update(dt, pose.cx, pose.cy, vel.x, vel.y, game.terrain.heightAt(pose.cx + vel.x * 0.4));

  // ── 音 ──
  const engine = audio.engine;
  if (engine) {
    const running = !paused;
    engine.update(bike.rpm, bike.throttle, bike.shiftCut > 0 || bike.limiterCut, !bike.grounded, running);
    audio.update(game.rearSurface, paused ? 0 : bike.speed, bike.rearContacts > 0, game.rearInWater, game.slip);
  }

  const joints = rider.update(paused ? 0 : dt, bike.lean, bike.squat);
  render(pose, joints, dt);

  if (debug) {
    debug.setStats(
      `fps ${fps.toFixed(0)}  粒 ${game.particles.count}/${T.particleMax}  花火 ${fireworks.count}\n` +
        `観客 ${Math.round(T.crowdAmount * 100)}%  旗 ${Math.round(T.flagAmount * 100)}%  泥 ${(game.dirt * 100).toFixed(0)}%\n` +
        `${(bike.speed * 3.6).toFixed(0)} km/h  ${bike.gear + 1}速  ${bike.rpm.toFixed(0)} rpm\n` +
        `サス 前 ${(bike.frontCompression * 100).toFixed(0)}cm 後 ${(bike.rearCompression * 100).toFixed(0)}cm  揺れ ${cam.trauma.toFixed(2)}`,
    );
  }
}

function render(pose: BikePose, joints: ReturnType<Rider['update']>, dt: number) {
  const ppm = H / cam.viewHeight;
  drawBackground(ctx, W, H, cam.viewX, cam.viewY, ppm);

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(cam.angle);
  ctx.scale(ppm, -ppm);
  ctx.translate(-cam.viewX, -cam.viewY);
  const halfW = (W / 2 / ppm) * 1.3;
  const halfH = (H / 2 / ppm) * 1.3;
  const minX = cam.viewX - halfW;
  const maxX = cam.viewX + halfW;
  const t = game.time;

  const bottom = cam.viewY - halfH - 2;
  fireworks.draw(ctx, minX, maxX, t);
  decor.drawBack(ctx, minX, maxX, bottom, t, pose.cx);
  drawWater(ctx, game.terrain, minX, maxX, t, false);
  drawTerrain(ctx, game.terrain, minX, maxX, bottom, cam.viewY + halfH);
  decor.drawTrackside(ctx, minX, maxX, t, pose.cx, signsSeen);
  game.particles.draw(ctx, 0, minX, maxX);
  if (race.best && race.state !== 'countdown') ghostView.draw(ctx, race.best.ghost, race.time, paused ? 0 : dt, ppm);
  else ghostView.visible = false;
  drawBike(ctx, pose, joints, game.dirt);
  drawWater(ctx, game.terrain, minX, maxX, t, true);
  game.particles.draw(ctx, 1, minX, maxX);
  decor.drawFront(ctx, minX, maxX, t);
  ctx.restore();

  // ワールド座標 → 画面（カメラの傾きは小さいので無視）
  const toScreen = (x: number, y: number) => [W / 2 + (x - cam.viewX) * ppm, H / 2 - (y - cam.viewY) * ppm];
  if (ghostView.visible) {
    const [gx, gy] = toScreen(ghostView.x, ghostView.y + 2.2);
    ctx.font = `700 ${10 * hudScale()}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(225,245,255,0.75)';
    ctx.fillText('BEST', gx, gy);
  }
  drawHud(dt);
  // バイクの少し上・少し後ろに出して、進む方向の視界をふさがない
  const [tx, ty] = toScreen(pose.cx - 0.8, pose.cy + 2.9);
  tricks.draw(ctx, paused ? 0 : dt, tx, ty, W, H);
  if (resultShown()) drawResult();
}

function drawHud(dt: number) {
  const s = H / 400; // スマホ横画面（高さ約400px）を基準にした文字の大きさ
  const bike = game.bike;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // 速度とギア
  ctx.fillStyle = 'rgba(15,22,32,0.35)';
  roundRect(W / 2 - 60 * s, 8 * s, 120 * s, 42 * s, 10 * s);
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${24 * s}px sans-serif`;
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.max(0, Math.round(bike.speed * 3.6))}`, W / 2 + 4 * s, 30 * s);
  ctx.font = `600 ${11 * s}px sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(`km/h  ${bike.gear + 1}速`, W / 2 + 8 * s, 31 * s);
  ctx.textAlign = 'center';

  drawTimer(s, dt);

  if (toast.time > 0) {
    toast.time -= dt;
    ctx.globalAlpha = Math.min(1, toast.time * 3);
    ctx.font = `800 ${26 * s}px sans-serif`;
    const tw = ctx.measureText(toast.text).width;
    if (tw > W * 0.9) ctx.font = `800 ${(26 * s * W * 0.9) / tw}px sans-serif`; // 長い文は画面に収める
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillText(toast.text, W / 2 + 2 * s, H * 0.3 + 2 * s);
    ctx.fillStyle = '#fff';
    ctx.fillText(toast.text, W / 2, H * 0.3);
    ctx.globalAlpha = 1;
  }
  const msg = (text: string, y: number, size = 14) => {
    ctx.font = `700 ${size * s}px sans-serif`;
    ctx.fillStyle = 'rgba(15,22,32,0.55)';
    const w = ctx.measureText(text).width + 24 * s;
    roundRect(W / 2 - w / 2, y - 14 * s, w, 28 * s, 8 * s);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, W / 2, y);
  };
  if (paused) msg('一時停止中（Esc / Ⅱ で再開）', H / 2, 16);
  else if (!audio.ctx) msg('タップかキーを押すと音が出ます', H * 0.22);
  // タッチ端末の縦画面のときだけ、画面上部に数秒だけ出す
  const portrait = input.isTouch && H > W * 1.05;
  if (portrait && !wasPortrait) rotateHint = 4;
  wasPortrait = portrait;
  if (portrait && rotateHint > 0) {
    rotateHint -= dt;
    ctx.globalAlpha = Math.min(1, rotateHint * 2);
    msg('横にすると遊びやすいよ', 72 * s);
    ctx.globalAlpha = 1;
  }
}

const MEDAL_COLORS: Record<Exclude<Medal, null>, [string, string, string]> = {
  gold: ['#fff4b0', '#f2b81c', '#8a5a00'],
  silver: ['#ffffff', '#c3ccd6', '#5c6670'],
  bronze: ['#ffd7b0', '#c9773a', '#5e300e'],
};
const MEDAL_NAMES = { gold: '金', silver: '銀', bronze: '銅' };

/** タイム・自己ベスト・次のメダル・区間タイム */
function drawTimer(s: number, dt: number) {
  const m = game.terrain.course.medals;
  const t = race.state === 'countdown' ? 0 : race.result?.time ?? race.time;
  const right = W / 2 - 68 * s;
  ctx.fillStyle = 'rgba(15,22,32,0.35)';
  roundRect(right - 118 * s, 8 * s, 118 * s, 42 * s, 10 * s);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${22 * s}px ui-monospace, Menlo, monospace`;
  ctx.fillText(fmtTime(t), right - 108 * s, 30 * s);

  // 右側：自己ベストと、まだ間に合うメダル
  const lx = W / 2 + 68 * s;
  ctx.font = `700 ${11 * s}px sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(`ベスト ${race.best ? fmtTime(race.best.time) : '--:--.--'}`, lx, 20 * s);
  const next = (['gold', 'silver', 'bronze'] as const).find((k) => t <= m[k]);
  if (next) {
    medalIcon(lx + 6 * s, 38 * s, 6 * s, next);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.textAlign = 'left';
    ctx.font = `700 ${11 * s}px sans-serif`;
    ctx.fillText(`${MEDAL_NAMES[next]} ${fmtTime(m[next])}`, lx + 16 * s, 39 * s);
  }

  // チェックポイントを通ったときの区間タイム（ベストとの差を緑・赤で）
  if (split && split.t > 0) {
    split.t -= dt;
    ctx.globalAlpha = Math.min(1, split.t * 3);
    const n = game.terrain.course.obstacles.length;
    const y = 64 * s;
    const text = `CP ${split.index + 1}/${n}  ${fmtTime(split.time)}`;
    const diff = split.diff === null ? '' : `${split.diff <= 0 ? '−' : '+'}${Math.abs(split.diff).toFixed(2)}`;
    ctx.font = `700 ${13 * s}px sans-serif`;
    const w1 = ctx.measureText(text).width;
    ctx.font = `800 ${14 * s}px sans-serif`;
    const w2 = diff ? ctx.measureText(diff).width + 10 * s : 0;
    const x0 = W / 2 - (w1 + w2) / 2;
    ctx.fillStyle = 'rgba(15,22,32,0.55)';
    roundRect(x0 - 10 * s, y - 13 * s, w1 + w2 + 20 * s, 26 * s, 8 * s);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${13 * s}px sans-serif`;
    ctx.fillText(text, x0, y);
    if (diff) {
      ctx.font = `800 ${14 * s}px sans-serif`;
      ctx.fillStyle = split.diff! <= 0 ? '#5dff8a' : '#ff5a5a';
      ctx.fillText(diff, x0 + w1 + 10 * s, y);
    }
    ctx.globalAlpha = 1;
  }
  ctx.textAlign = 'center';
}

/** メダル（リボンつきの丸） */
function medalIcon(x: number, y: number, r: number, medal: Exclude<Medal, null>, ribbon = false) {
  const [hi, mid, lo] = MEDAL_COLORS[medal];
  if (ribbon) {
    ctx.fillStyle = '#d6303a';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.9, y - r * 2.4);
    ctx.lineTo(x - r * 0.15, y - r * 2.4);
    ctx.lineTo(x + r * 0.35, y - r * 0.6);
    ctx.lineTo(x - r * 0.4, y - r * 0.6);
    ctx.fill();
    ctx.fillStyle = '#2f62c9';
    ctx.beginPath();
    ctx.moveTo(x + r * 0.9, y - r * 2.4);
    ctx.lineTo(x + r * 0.15, y - r * 2.4);
    ctx.lineTo(x - r * 0.35, y - r * 0.6);
    ctx.lineTo(x + r * 0.4, y - r * 0.6);
    ctx.fill();
  }
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, hi);
  g.addColorStop(0.6, mid);
  g.addColorStop(1, lo);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = lo;
  ctx.lineWidth = Math.max(1, r * 0.14);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();
}

/** リザルト画面 */
function drawResult() {
  const r = race.result!;
  const s = hudScale();
  const m = game.terrain.course.medals;
  ctx.fillStyle = 'rgba(8,12,20,0.55)';
  ctx.fillRect(0, 0, W, H);
  const pw = Math.min(W * 0.9, 380 * s);
  const ph = 330 * s;
  const px = W / 2 - pw / 2;
  const py = Math.max(6 * s, H / 2 - ph / 2);
  ctx.fillStyle = 'rgba(18,26,40,0.92)';
  roundRect(px, py, pw, ph, 16 * s);
  resultImg ??= bakeWord('FINISH!', 'hype', 46 * s);
  const iw = Math.min(resultImg.width, pw * 0.95);
  ctx.drawImage(resultImg, W / 2 - iw / 2, py - 8 * s, iw, (resultImg.height * iw) / resultImg.width);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `700 ${11 * s}px sans-serif`;
  ctx.fillText(game.terrain.course.name, W / 2, py + 76 * s);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${40 * s}px ui-monospace, Menlo, monospace`;
  ctx.fillText(fmtTime(r.time), W / 2, py + 110 * s);

  // メダル
  const my = py + 168 * s;
  if (r.medal) {
    medalIcon(W / 2 - 50 * s, my, 18 * s, r.medal, true);
    ctx.textAlign = 'left';
    ctx.fillStyle = MEDAL_COLORS[r.medal][0];
    ctx.font = `800 ${20 * s}px sans-serif`;
    ctx.fillText(`${MEDAL_NAMES[r.medal]}メダル`, W / 2 - 22 * s, my);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = `700 ${16 * s}px sans-serif`;
    ctx.fillText('メダルなし（あと少し！）', W / 2, my);
  }
  ctx.textAlign = 'center';

  // 自己ベスト
  ctx.font = `800 ${15 * s}px sans-serif`;
  if (r.newBest) {
    ctx.fillStyle = '#ffe066';
    ctx.fillText(r.prevBest === null ? '初めての完走！ゴーストを記録しました' : `自己ベスト更新！（${(r.time - r.prevBest).toFixed(2)}秒）`, W / 2, py + 214 * s);
  } else {
    ctx.fillStyle = '#ff8a8a';
    ctx.fillText(`ベスト ${fmtTime(r.prevBest!)} まで +${(r.time - r.prevBest!).toFixed(2)}秒`, W / 2, py + 214 * s);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = `700 ${12 * s}px sans-serif`;
  ctx.fillText(`クラッシュ ${race.crashes}回`, W / 2, py + 238 * s);
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.fillText(`金 ${fmtTime(m.gold)}　銀 ${fmtTime(m.silver)}　銅 ${fmtTime(m.bronze)}`, W / 2, py + 262 * s);

  // もう一度
  const label = input.isTouch ? 'タップでもう一度' : 'もう一度（R / Enter / クリック）';
  ctx.font = `800 ${15 * s}px sans-serif`;
  const bw = ctx.measureText(label).width + 36 * s;
  ctx.fillStyle = '#ff8a1f';
  roundRect(W / 2 - bw / 2, py + 280 * s, bw, 36 * s, 10 * s);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, W / 2, py + 298 * s);
}

let rotateHint = 0;
let wasPortrait = false;

function roundRect(x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

requestAnimationFrame(frame);
