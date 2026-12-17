import { T } from './config/tuning';
import { Game, STEP } from './game/game';
import { testCourse } from './data/courses/test';
import { Camera } from './render/camera';
import { drawBackground, drawBike, drawFinish, drawTerrain, drawWater, type BikePose } from './render/draw';
import { AudioSystem } from './audio/sfx';
import { Input } from './ui/input';
import { DebugPanel } from './ui/debugPanel';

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
const cam = new Camera();
const audio = new AudioSystem();
const input = new Input();
const debug = new URLSearchParams(location.search).get('debug') === '1' ? new DebugPanel() : null;
let paused = false;
input.onRestart = () => {
  game.restart();
  snapshot(prev);
  snapshot(curr);
  cam.snap(curr[0], curr[1]);
};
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
const showToast = (text: string) => (toast = { text, time: 1.2 });

function handleEvents() {
  for (const e of game.events) {
    switch (e.type) {
      case 'land': {
        cam.addTrauma([T.traumaSmall, T.traumaMedium, T.traumaLarge][e.strength]);
        if (e.strength === 2) cam.kickZoom(T.zoomPunch);
        audio.land(Math.min(1, e.impact / (T.landLarge * 1.3)), e.surface);
        break;
      }
      case 'bottom':
        cam.addTrauma(Math.min(0.25, e.v * 0.04));
        audio.bottom(e.v);
        break;
      case 'clean':
        showToast('ナイス着地！');
        break;
      case 'splash':
        cam.addTrauma(e.s * 0.25);
        audio.splash(e.s);
        break;
      case 'crash':
        cam.addTrauma(0.8);
        audio.crash();
        showToast('クラッシュ！');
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
  if (slowTime > 2 && T.particleMax > 250) {
    T.particleMax = Math.round(T.particleMax * 0.8);
    slowTime = 0;
  }

  if (!paused) {
    acc += dt;
    const inp = input.read();
    while (acc >= STEP) {
      prev.set(curr);
      game.step(inp);
      snapshot(curr);
      acc -= STEP;
    }
    handleEvents();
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

  render(pose, dt);

  if (debug) {
    debug.setStats(
      `fps ${fps.toFixed(0)}  粒 ${game.particles.count}/${T.particleMax}\n` +
        `${(bike.speed * 3.6).toFixed(0)} km/h  ${bike.gear + 1}速  ${bike.rpm.toFixed(0)} rpm\n` +
        `サス 前 ${(bike.frontCompression * 100).toFixed(0)}cm 後 ${(bike.rearCompression * 100).toFixed(0)}cm  揺れ ${cam.trauma.toFixed(2)}`,
    );
  }
}

function render(pose: BikePose, dt: number) {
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

  drawWater(ctx, game.terrain, minX, maxX, t, false);
  drawTerrain(ctx, game.terrain, minX, maxX, cam.viewY - halfH - 2, cam.viewY + halfH);
  drawFinish(ctx, game.terrain);
  game.particles.draw(ctx, 0, minX, maxX);
  drawBike(ctx, pose);
  drawWater(ctx, game.terrain, minX, maxX, t, true);
  game.particles.draw(ctx, 1, minX, maxX);
  ctx.restore();

  drawHud(dt);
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

  if (toast.time > 0) {
    toast.time -= dt;
    ctx.globalAlpha = Math.min(1, toast.time * 3);
    ctx.font = `800 ${26 * s}px sans-serif`;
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
  else if (bike.chassis.getPosition().x > game.terrain.course.finish) msg('ゴール！ R / ↺ でもう一度', H * 0.45, 16);
  if (H > W * 1.05) msg('横にすると遊びやすいよ', H * 0.7);
}

function roundRect(x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

requestAnimationFrame(frame);
