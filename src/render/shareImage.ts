import { drawBackground, drawBike, drawProps, drawTerrain, drawWater, type BikePose } from './draw';
import { drawForestBackground } from './forest';
import { drawDesertBackground } from './desert';
import { Rider, NUM_FONT } from './rider';
import { bakeWord } from './trickText';
import type { CourseDecor } from './course';
import type { Terrain } from '../physics/terrain';
import type { BikeLook } from '../data/bikes';
import { fmtTime, type Medal } from '../game/race';

// リザルトのシェア画像：そのコースの景色に、ゴールの瞬間のバイクと記録を重ねる（Canvasで作る）

export interface ShareInfo {
  terrain: Terrain;
  decor: CourseDecor;
  theme: 'ridge' | 'forest' | 'desert';
  pose: BikePose;
  look: BikeLook;
  course: string;
  time: number;
  medal: Medal;
  score: number;
  bike: string;
  player: { name: string; color: string } | null;
  num: string; // ゼッケン番号
}

const MEDAL: Record<Exclude<Medal, null>, [string, string, string]> = {
  gold: ['金メダル', '#fff4b0', '#d99a00'],
  silver: ['銀メダル', '#ffffff', '#8d99a6'],
  bronze: ['銅メダル', '#ffd7b0', '#a85a22'],
};
const JP = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", "Yu Gothic", sans-serif';

/** w×h の画像を作る（縦 1080×1920・横 1200×630） */
export function makeShareImage(o: ShareInfo, w: number, h: number) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  const tall = h > w;
  // カメラ：バイクが縦画像では下のほう、横画像では右寄りに大きく入るように
  const ppm = tall ? w / 5.4 : h / 5.2;
  const viewX = o.pose.cx + (tall ? 0 : -(w * 0.22) / ppm);
  const viewY = o.pose.cy + (tall ? (h * 0.17) / ppm : (h * 0.12) / ppm);
  if (o.theme === 'forest') drawForestBackground(ctx, w, h, viewX, viewY, ppm, 0);
  else if (o.theme === 'desert') drawDesertBackground(ctx, w, h, viewX, viewY, ppm, 0);
  else drawBackground(ctx, w, h, viewX, viewY, ppm);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(ppm, -ppm);
  ctx.translate(-viewX, -viewY);
  const halfW = (w / 2 / ppm) * 1.2;
  const halfH = (h / 2 / ppm) * 1.2;
  const minX = viewX - halfW;
  const maxX = viewX + halfW;
  const bottom = viewY - halfH;
  o.decor.drawBack(ctx, minX, maxX, bottom, viewY + halfH, 0, o.pose.cx);
  drawWater(ctx, o.terrain, minX, maxX, 0, false);
  drawProps(ctx, o.terrain, minX, maxX, 'rock');
  drawTerrain(ctx, o.terrain, minX, maxX, bottom, viewY + halfH);
  drawProps(ctx, o.terrain, minX, maxX, 'log');
  drawBike(ctx, o.pose, new Rider().update(0, o.pose.lean, o.pose.squat), 0, o.look, o.num);
  drawWater(ctx, o.terrain, minX, maxX, 0, true);
  ctx.restore();

  // 文字が読めるように、文字の側を暗くする
  const g = tall ? ctx.createLinearGradient(0, 0, 0, h) : ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, 'rgba(8,12,20,0.82)');
  g.addColorStop(tall ? 0.5 : 0.55, 'rgba(8,12,20,0.45)');
  g.addColorStop(tall ? 0.62 : 0.72, 'rgba(8,12,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // 文字：ロゴ・コース名・タイム・メダル・スコア・バイク・名前
  const k = tall ? w / 1080 : h / 630;
  const left = tall ? w / 2 : 70 * k;
  ctx.textAlign = tall ? 'center' : 'left';
  ctx.textBaseline = 'alphabetic';
  let y = (tall ? 150 : 40) * k;
  const logo = bakeWord('RIDGE RUN', 'hype', (tall ? 150 : 92) * k);
  const lw = Math.min(logo.width, w * (tall ? 0.84 : 0.5));
  const lh = (logo.height * lw) / logo.width;
  ctx.drawImage(logo, tall ? (w - lw) / 2 : left - 14 * k, y, lw, lh);
  y += lh + (tall ? 70 : 34) * k;
  const text = (s: string, size: number, color = '#fff', weight = 800, font = JP) => {
    ctx.font = `${weight} ${size * k}px ${font}`;
    ctx.lineWidth = size * k * 0.14;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(s, left, y);
    ctx.fillStyle = color;
    ctx.fillText(s, left, y);
  };
  text(o.course, tall ? 64 : 40, '#ffd58a');
  y += (tall ? 170 : 92) * k;
  text(fmtTime(o.time), tall ? 170 : 96, '#fff', 400, 'Anton, Impact, "Arial Black", sans-serif');
  y += (tall ? 100 : 58) * k;
  if (o.medal) {
    const [name, c0, c1] = MEDAL[o.medal];
    const r = (tall ? 34 : 22) * k;
    ctx.font = `900 ${(tall ? 56 : 34) * k}px ${JP}`;
    const mw = ctx.measureText(name).width;
    // メダルの丸と文字をひとまとまりにして、縦画像は真ん中、横画像は左にそろえる
    const cx = tall ? w / 2 - (mw + r * 2.6) / 2 + r : left + r;
    const grad = ctx.createRadialGradient(cx - r * 0.3, y - r * 1.1, r * 0.2, cx, y - r * 0.8, r);
    grad.addColorStop(0, c0);
    grad.addColorStop(1, c1);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, y - r * 0.8, r, 0, Math.PI * 2);
    ctx.fill();
    const tx = cx + r * 1.6;
    ctx.textAlign = 'left';
    ctx.lineWidth = 6 * k;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(name, tx, y);
    ctx.fillStyle = c0;
    ctx.fillText(name, tx, y);
    ctx.textAlign = tall ? 'center' : 'left';
    y += (tall ? 90 : 52) * k;
  }
  text(`SCORE ${o.score.toLocaleString()}`, tall ? 48 : 30, '#fff', 400, 'Anton, Impact, "Arial Black", sans-serif');
  y += (tall ? 72 : 42) * k;
  text(o.bike, tall ? 44 : 28, 'rgba(255,255,255,0.9)', 700);
  // ゼッケン（白い板に番号）と名前
  y += (tall ? 80 : 50) * k;
  const fs = (tall ? 52 : 32) * k;
  const ns = `#${o.num}`;
  ctx.font = `400 ${fs}px ${NUM_FONT}`;
  const nw = ctx.measureText(ns).width;
  ctx.font = `900 ${fs}px ${JP}`;
  const mw = o.player ? ctx.measureText(o.player.name).width + fs * 0.5 : 0;
  const x0 = tall ? w / 2 - (nw + fs * 0.4 + mw) / 2 : left;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(x0, y - fs * 0.98, nw + fs * 0.4, fs * 1.2, fs * 0.12);
  ctx.fill();
  ctx.font = `400 ${fs}px ${NUM_FONT}`;
  ctx.fillStyle = '#1a0b04';
  ctx.fillText(ns, x0 + fs * 0.2, y);
  if (o.player) {
    ctx.font = `900 ${fs}px ${JP}`;
    ctx.lineWidth = fs * 0.14;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(o.player.name, x0 + nw + fs * 0.9, y);
    ctx.fillStyle = o.player.color;
    ctx.fillText(o.player.name, x0 + nw + fs * 0.9, y);
  }
  return cv;
}

/** 画像を共有（できる端末）またはダウンロード。共有をやめたときは何もしない */
export async function shareImage(cv: HTMLCanvasElement, fileName: string, text: string): Promise<'shared' | 'downloaded' | 'canceled'> {
  const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/png'));
  if (!blob) throw new Error('画像を作れませんでした');
  const file = new File([blob], fileName, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'canceled';
      // 共有に失敗したらダウンロードにする
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return 'downloaded';
}
