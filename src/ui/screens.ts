import { fmtTime, type Medal } from '../game/race';
import { loadRecords, type RunRecord } from '../game/records';
import { BIKES, bikeName, bikeOwned, bikeBars } from '../data/bikes';
import { BIKE_IDS, type BikeId } from '../config/tuning';
import { GEO } from '../physics/bike';
import { drawBike, type BikePose } from '../render/draw';
import { Rider } from '../render/rider';
import { loadBikeBest } from '../game/race';
import { PLAYER_COLORS, registerName, transferCode, applyTransferCode, savePlayer, validNum, type Player } from '../net/player';
import { courseRankingWithMe, overallRankingWithMe, type RankRow } from '../net/ranking';
import { online, NetworkError } from '../net/supabase';
import { COURSES } from '../data/courses';
import { settings, saveSettings } from '../game/settings';
import { RACE_CSS, ICONS, armButtons } from './raceStyle';
import { CPU_SETTINGS, CPU_LABEL, CPU_HINT, type CpuSetting } from '../game/cpu';
import { MISSIONS } from '../data/missions';
import { NEWS, NEWS_KIND, hasUnread, type NewsItem } from '../data/news';
import { missionDone, bikeColor, setBikeColor, bikeLook } from '../game/progress';

// タイトル・リザルト・記録・ランキング・名前登録・引き継ぎの画面（HTMLで重ねる。文字入力とスクロールのため）

const css = `
.rr-ov { position: fixed; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center;
  background: rgba(8,12,20,0.55); touch-action: pan-y; font-family: inherit; color: #f3f6fa;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
.rr-panel { background: rgba(18,26,40,0.94); border-radius: 16px; padding: 14px 18px; width: min(560px, 92vw);
  max-height: 92%; overflow-y: auto; box-shadow: 0 10px 40px rgba(0,0,0,0.4); text-align: center; -webkit-overflow-scrolling: touch; }
.rr-panel h2 { margin: 2px 0 8px; font-size: 18px; }
.rr-btns { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 10px; }
.rr-time { font: 800 40px ui-monospace, Menlo, monospace; letter-spacing: 1px; }
.rr-sub { color: rgba(255,255,255,0.7); font-size: 12px; }
.rr-msg { min-height: 18px; font-size: 13px; font-weight: 700; margin-top: 6px; }
.rr-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.rr-table th { color: rgba(255,255,255,0.6); font-weight: 600; font-size: 11px; padding: 3px 4px; }
.rr-table td { padding: 5px 4px; border-top: 1px solid rgba(255,255,255,0.08); white-space: nowrap; }
.rr-table td.n { text-align: left; max-width: 9em; overflow: hidden; text-overflow: ellipsis; }
.rr-table tr.me td { background: rgba(255,200,80,0.22); font-weight: 800; }
.rr-table tr.pick { cursor: pointer; }
.rr-cpu { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin: 6px 0; }
.rr-cpu .rr-btn { padding: 8px 12px; min-width: 0; }
.rr-cpu .rr-btn.on { background: linear-gradient(180deg, #4f95ff, #2459c9); color: #fff; box-shadow: 0 0 0 2px #fff inset; }
.rr-table tr.pick:hover td { background: rgba(255,255,255,0.06); }
.rr-table tr.sel td { background: rgba(47,123,255,0.35); }
.rr-vs { display: flex; flex-direction: column; gap: 3px; align-items: center; margin-top: 6px; font-weight: 800; }
.rr-vs .w { color: #9fe39f; } .rr-vs .l { color: #ff8a8a; }
.rr-table tr.gap td { border: 0; padding: 0; text-align: center; color: rgba(255,255,255,0.5); }
.rr-dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; vertical-align: -1px; }
.rr-tabs { display: flex; gap: 6px; justify-content: center; margin-bottom: 8px; }
.rr-bikebox { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 4px 14px; }
.rr-bikecol { flex: 1 1 300px; max-width: 380px; }
.rr-bike { display: flex; align-items: center; justify-content: center; gap: 6px; touch-action: pan-y; user-select: none; }
.rr-bike canvas { width: min(290px, 62vw); height: min(140px, 28vh); }
.rr-arrow { font: inherit; font-size: 22px; font-weight: 900; color: #fff; background: #33465f; border: 0; border-radius: 50%; width: 40px; height: 40px;
  cursor: pointer; touch-action: manipulation; flex: none; }
.rr-bikename { font-size: 22px; font-weight: 900; margin-top: 2px; }
.rr-bars { display: grid; grid-template-columns: auto 1fr; gap: 3px 8px; align-items: center; width: min(320px, 86%); margin: 6px auto 0; font-size: 12px; text-align: left; }
.rr-bars i { display: block; height: 9px; border-radius: 5px; background: linear-gradient(90deg, #ff8a1f, #ffd23f); }
.rr-bars s { display: block; height: 9px; border-radius: 5px; background: rgba(255,255,255,0.12); text-decoration: none; }
.rr-gb { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 6px; font-size: 13px; font-weight: 700; }
.rr-gb span { padding: 3px 9px; border-radius: 8px; }
.rr-dots { margin-top: 4px; letter-spacing: 4px; color: rgba(255,255,255,0.35); }
.rr-dots b { color: #ff8a1f; }
.rr-scroll { overflow-x: auto; -webkit-overflow-scrolling: touch; }
.rr-scroll .rr-table td.c { line-height: 1.15; }
.rr-scroll .rr-table td.c .rr-sub { display: block; font-size: 10px; }
.rr-ctitle { font-size: 22px; font-weight: 900; margin: 0 0 8px; color: #ffd58a; }
.rr-courses { display: flex; flex-direction: column; gap: 8px; }
.rr-course { font: inherit; color: #fff; text-align: left; display: flex; flex-direction: column; gap: 3px; padding: 10px 14px;
  border-radius: 12px; border: 2px solid transparent; background: #243449; cursor: pointer; touch-action: manipulation; }
.rr-course b { font-size: 16px; }
.rr-course.on { border-color: #ff8a1f; }
.rr-now { display: inline-block; margin-left: 8px; font-size: 11px; font-weight: 800; color: #ff8a1f; }
.rr-tabs .rr-btn { padding: 6px 12px; font-size: 13px; }
.rr-tabs .rr-btn.on { background: linear-gradient(180deg, #4f95ff, #2459c9); }
.rr-input { font: inherit; font-size: 18px; padding: 8px 10px; border-radius: 8px; border: 2px solid #3d5576; background: #0f1724;
  color: #fff; width: min(320px, 80%); text-align: center; }
.rr-colors { display: flex; gap: 8px; justify-content: center; margin: 10px 0; }
.rr-colors button { width: 30px; height: 30px; border-radius: 50%; border: 3px solid transparent; cursor: pointer; touch-action: manipulation; }
.rr-colors button.on { border-color: #fff; }
.rr-medal { display: inline-block; width: 30px; height: 30px; border-radius: 50%; vertical-align: middle; margin-right: 8px;
  box-shadow: inset 0 0 0 3px rgba(0,0,0,0.25); }
.rr-logo { font: 400 54px Anton, Impact, "Arial Black", sans-serif; letter-spacing: 2px; margin: 0;
  background: linear-gradient(#fff36b, #ff9a1f 55%, #e8202a); -webkit-background-clip: text; background-clip: text; color: transparent;
  -webkit-text-stroke: 1.5px #3a0d0d; transform: skewX(-10deg); filter: drop-shadow(3px 4px 0 #5c0710); }
.rr-menu { display: flex; flex-direction: column; gap: 8px; align-items: center; margin-top: 8px; }
.rr-tip { margin-top: 10px; font-size: 12px; font-weight: 700; color: #ffd58a; }
.rr-next { margin-top: 8px; display: inline-block; padding: 5px 12px; border-radius: 10px; background: rgba(79,149,255,0.22); font-size: 13px; font-weight: 800; }
.rr-mis { display: grid; grid-template-columns: 26px 1fr auto; gap: 2px 10px; align-items: center; text-align: left; padding: 7px 4px; border-top: 1px solid rgba(255,255,255,0.08); }
.rr-mis .bd { width: 24px; height: 24px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 13px;
  background: rgba(255,255,255,0.1); color: rgba(255,255,255,0.35); }
.rr-mis.ok .bd { background: radial-gradient(circle at 35% 35%, #fff4b0, #f2b81c 60%, #8a5a00); color: #5a3a00; }
.rr-mis b { font-size: 14px; } .rr-mis .rr-sub { display: block; }
.rr-mis .rw { display: flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; white-space: nowrap; color: rgba(255,255,255,0.75); }
.rr-mis:not(.ok) .rw { opacity: 0.55; }
.rr-sw { width: 16px; height: 16px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.7); flex: none; }
.rr-swatches { display: flex; flex-wrap: wrap; justify-content: center; gap: 5px; margin: 6px auto 0; max-width: 300px; }
.rr-swatches button { width: 24px; height: 24px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.35); cursor: pointer; touch-action: manipulation; padding: 0;
  font-size: 10px; color: #fff; line-height: 20px; }
.rr-swatches button.on { border-color: #fff; box-shadow: 0 0 0 2px #ff8a1f; }
.rr-swatches button.lock { opacity: 0.35; }
.rr-badge { margin-left: auto; font-family: inherit; font-size: 12px; font-weight: 900; padding: 2px 7px; border-radius: 8px; background: rgba(0,0,0,0.35); position: relative; z-index: 2; }
.rr-badge + .chev { margin-left: 6px; }
.rr-badge.new { background: #e2343c; color: #fff; letter-spacing: 0.06em; animation: rr-newpulse 1s ease-in-out infinite alternate; }
@keyframes rr-newpulse { to { transform: scale(1.12); } }
.rr-news { text-align: left; padding: 10px 2px; border-top: 1px solid rgba(255,255,255,0.08); }
.rr-news:first-of-type { border-top: 0; }
.rr-news .hd { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
.rr-news .kd { font-size: 11px; font-weight: 900; padding: 2px 8px; border-radius: 6px; color: #fff; }
.rr-news .vr { font-size: 11px; color: rgba(255,255,255,0.6); font-weight: 700; }
.rr-news b { display: block; width: 100%; font-size: 15px; margin-top: 2px; }
.rr-news ul { margin: 5px 0 0; padding-left: 1.3em; font-size: 13px; line-height: 1.5; }
.rr-ov.rr-pop { z-index: 30; background: rgba(8,12,20,0.6); }
.rr-pop .rr-panel { width: min(520px, 92vw); }
.rr-link { font: inherit; font-size: 13px; font-weight: 700; color: #8fc1ff; background: none; border: 0; text-decoration: underline; cursor: pointer; margin-top: 6px; padding: 6px; touch-action: manipulation; }
.rr-no { font-family: "Russo One", "Arial Black", sans-serif; font-size: 10px; margin-left: 4px; color: rgba(255,255,255,0.6); }
.rr-numrow { display: flex; align-items: center; justify-content: center; gap: 14px; margin: 10px 0 4px; }
.rr-numplate { width: 92px; height: 74px; border-radius: 22px 22px 10px 10px; background: #f6f6f2; border: 4px solid var(--pc); box-shadow: 0 4px 0 rgba(0,0,0,0.35);
  display: flex; align-items: center; justify-content: center; color: #1f2c45; font: 400 44px "Russo One", "Arial Black", sans-serif; letter-spacing: -1px; overflow: hidden; }
.rr-numplate.l3 { font-size: 34px; }
.rr-numin { display: flex; flex-direction: column; gap: 3px; font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.75); }
.rr-numin input { width: 4.2em; font: 400 30px "Russo One", "Arial Black", sans-serif; text-align: center; letter-spacing: 2px; }
.rr-menu .rr-btn { width: min(320px, 82vw); min-height: 44px; font-size: 17px; }
.rr-slider { display: grid; grid-template-columns: 7em 1fr 3em; gap: 8px; align-items: center; width: min(360px, 90%); margin: 8px auto; text-align: left; font-weight: 700; }
.rr-slider input { width: 100%; accent-color: #ff8a1f; }
.rr-key { display: inline-block; min-width: 28px; padding: 3px 7px; margin: 0 2px; border-radius: 7px; background: #eef2f7; color: #1b2433; font-weight: 900;
  box-shadow: 0 3px 0 #8592a6; font-size: 14px; }
.rr-tb { display: inline-flex; align-items: center; justify-content: center; width: 54px; height: 54px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.6);
  background: rgba(255,255,255,0.12); font-size: 11px; font-weight: 800; margin: 2px; }
.rr-tb.s { width: 38px; height: 38px; font-size: 11px; }
.rr-how { text-align: left; font-size: 14px; line-height: 1.6; max-width: 520px; margin: 0 auto; }
.rr-how li { margin: 3px 0; }
.rr-how .row { display: flex; align-items: center; gap: 10px; margin: 5px 0; }
.rr-how .row > :first-child { flex: none; min-width: 96px; text-align: center; }
@media (max-height: 420px) { .rr-how { font-size: 13px; line-height: 1.45; } .rr-course { padding: 6px 12px; gap: 1px; font-size: 12px; } .rr-courses { gap: 5px; } }
.rr-ov.rr-credov { background: linear-gradient(rgba(6,10,18,0.5), rgba(6,10,18,0.15) 62%, rgba(6,10,18,0)); align-items: flex-start; touch-action: none; }
.rr-cred { position: absolute; left: 0; right: 0; top: 0; height: 48%; overflow: hidden; pointer-events: none;
  -webkit-mask-image: linear-gradient(transparent, #000 14%, #000 84%, transparent); mask-image: linear-gradient(transparent, #000 14%, #000 84%, transparent); }
.rr-roll { position: absolute; left: 0; right: 0; top: 0; text-align: center; will-change: transform;
  text-shadow: 0 0 4px #000, 0 2px 6px rgba(0,0,0,0.8); -webkit-text-stroke: 3px rgba(0,0,0,0.55); paint-order: stroke fill; }
.rr-roll .h { font-size: 15px; font-weight: 800; color: #ffd58a; letter-spacing: 2px; margin-top: 34px; }
.rr-roll .n { font-size: 24px; font-weight: 900; margin-top: 4px; }
.rr-roll .s { font-size: 12px; color: rgba(255,255,255,0.8); font-weight: 700; }
.rr-roll .lib { margin-top: 6px; }
.rr-roll .lib b { font-size: 18px; }
.rr-roll canvas { display: block; margin: 0 auto; }
.rr-roll .bike { margin-top: 10px; }
.rr-roll .bike canvas { animation: rr-pass 6s linear infinite; }
@keyframes rr-pass { from { transform: translateX(34vw); } to { transform: translateX(-34vw); } }
.rr-roll .logo canvas, .rr-roll .thanks canvas { max-width: 86vw; height: auto; }
.rr-skip { position: fixed; top: calc(10px + env(safe-area-inset-top)); right: calc(12px + env(safe-area-inset-right)); z-index: 2; }
.rr-credhint { position: fixed; bottom: calc(8px + env(safe-area-inset-bottom)); left: 0; right: 0; text-align: center; font-size: 11px; color: rgba(255,255,255,0.6); text-shadow: 0 1px 2px #000; }
@media (max-height: 420px) { .rr-roll .n { font-size: 19px; } .rr-roll .h { margin-top: 26px; } }
@media (max-height: 420px) { .rr-menu { gap: 6px; } .rr-menu .rr-btn { min-height: 40px; font-size: 15px; } }
@media (max-height: 420px) { .rr-time { font-size: 32px; } .rr-logo { font-size: 42px; } .rr-panel { padding: 10px 14px; } }
`;

const MEDAL_BG: Record<Exclude<Medal, null>, string> = {
  gold: 'radial-gradient(circle at 35% 35%, #fff4b0, #f2b81c 60%, #8a5a00)',
  silver: 'radial-gradient(circle at 35% 35%, #ffffff, #c3ccd6 60%, #5c6670)',
  bronze: 'radial-gradient(circle at 35% 35%, #ffd7b0, #c9773a 60%, #5e300e)',
};
const MEDAL_NAME = { gold: '金', silver: '銀', bronze: '銅' };

/** お知らせ1件（種類の色つきラベル・バージョンと日付・タイトル・変更点） */
const newsHtml = (n: NewsItem) => {
  const k = NEWS_KIND[n.kind];
  const [y, m, d] = n.date.split('-').map(Number);
  return `<div class="rr-news"><div class="hd"><span class="kd" style="background:${k.color}">${k.label}</span><span class="vr">v${esc(n.version)}・${y}年${m}月${d}日</span><b>${esc(n.title)}</b></div>
    <ul>${n.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>`;
};

/** TIPS の1行（なければ何も出さない） */
const tipLine = (t?: string) => (t ? `<div class="rr-tip">TIP：${esc(t)}</div>` : '');

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** バイクの絵（止まった姿）を描いたキャンバス。クレジットで使う */
function bikePortrait(id: BikeId, w: number, h: number) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const cv = document.createElement('canvas');
  cv.width = w * dpr;
  cv.height = h * dpr;
  cv.style.cssText = `width:${w}px;height:${h}px`;
  const c = cv.getContext('2d')!;
  const ppm = Math.min(cv.width / 2.9, cv.height / 2.2);
  c.setTransform(ppm, 0, 0, -ppm, cv.width / 2, cv.height / 2 + 0.05 * ppm);
  const r = { x: GEO.rearAxle.x, y: GEO.rearAxle.y + 0.05 };
  const f = { x: GEO.frontAxle.x, y: GEO.frontAxle.y + 0.05 };
  const pose: BikePose = { cx: 0, cy: 0, ca: 0, rx: r.x, ry: r.y, ra: 0, fx: f.x, fy: f.y, fa: 0, rearSpin: 0, frontSpin: 0, lean: 0, squat: 0 };
  drawBike(c, pose, new Rider().update(0, 0, 0), 0, BIKES[id].look);
  return cv;
}

/** 文字を HTML として安全に入れる */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** CPUの強さを選ぶボタンの列（設定とレース前の画面で同じもの） */
function cpuRow() {
  return `<div class="rr-cpu">${CPU_SETTINGS.map((k) => `<button class="rr-btn${settings.cpu === k ? ' on' : ''}" data-cpu="${k}">${CPU_LABEL[k]}</button>`).join('')}</div>`;
}
function cpuRowWire(el: HTMLElement, onChange?: () => void) {
  el.querySelectorAll<HTMLButtonElement>('[data-cpu]').forEach((b) =>
    b.addEventListener('click', () => {
      settings.cpu = b.dataset.cpu as CpuSetting;
      saveSettings();
      el.querySelectorAll('[data-cpu]').forEach((x) => x.classList.toggle('on', x === b));
      onChange?.();
    }),
  );
}

export class Screens {
  private root: HTMLDivElement | null = null;
  /** ボタンを押したときの音（main で効果音につなぐ） */
  /** 効果音（main が音の仕組みにつなぐ）。hover：乗せた・触れた、press：決定（big：プレートのボタン） */
  sfx = { hover: () => {}, press: (_big: boolean) => {} };
  private introShown = false;
  /** 画面が開いている間はゲームを止める・キー操作をゲームに渡さない */
  get open() {
    return this.root !== null;
  }

  constructor() {
    const st = document.createElement('style');
    st.textContent = css + RACE_CSS;
    document.head.appendChild(st);
  }

  close() {
    this.root?.remove();
    this.root = null;
  }

  private show(html: string, kind: 'panel' | 'title' = 'panel') {
    this.close();
    const ov = document.createElement('div');
    ov.className = kind === 'title' ? 'rr-ov rr-titleov' : 'rr-ov';
    ov.innerHTML = `<div class="${kind === 'title' ? 'rr-title' : 'rr-panel'}">${html}</div>`;
    // ボタンの押し方（音・押し込み・離したあと少し待ってから決定・ずらして取り消し）
    armButtons(ov, { hover: () => this.sfx.hover(), press: (big) => this.sfx.press(big) });
    // 画面の中のキー操作はゲームに渡さない
    ov.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(ov);
    this.root = ov;
    return ov;
  }

  private on(el: HTMLElement, sel: string, fn: () => void) {
    el.querySelector<HTMLElement>(sel)?.addEventListener('click', fn);
  }

  /** メニューのキー操作：↑↓でボタンを移り、Enter で決定（ボタンの標準の動き）、Esc で onEsc。最初のボタンに合わせる */
  private menuKeys(el: HTMLElement, onEsc?: () => void) {
    const btns = () => [...el.querySelectorAll<HTMLButtonElement>('.rr-menu .rr-btn:not(:disabled)')];
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && onEsc) {
        e.preventDefault();
        onEsc();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const b = btns();
        const i = b.indexOf(document.activeElement as HTMLButtonElement);
        b[(i + (e.key === 'ArrowDown' ? 1 : b.length - 1)) % b.length]?.focus();
        this.sfx.hover();
        e.preventDefault();
      }
    });
    btns()[0]?.focus();
  }

  // ───────── ポーズ ─────────
  pause(o: { onResume: () => void; onCheckpoint: () => void; onRestart: () => void; onSettings: () => void; onTitle: () => void; canCheckpoint: boolean; tip?: string }) {
    const el = this.show(`
      <h2>ポーズ</h2>
      <div class="rr-menu">
        <button class="rr-btn main" data-a="resume">再開</button>
        <button class="rr-btn" data-a="cp" ${o.canCheckpoint ? '' : 'disabled'}>チェックポイントに戻る</button>
        <button class="rr-btn" data-a="restart">リスタート（最初から）</button>
        <button class="rr-btn" data-a="settings">設定</button>
        <button class="rr-btn" data-a="title">タイトルに戻る</button>
      </div>
      ${tipLine(o.tip)}`);
    this.on(el, '[data-a=resume]', o.onResume);
    this.on(el, '[data-a=cp]', o.onCheckpoint);
    this.on(el, '[data-a=settings]', o.onSettings);
    const ask = (fn: () => void) => () => this.confirm('今の走りは記録されません。よろしいですか？', fn, () => this.pause(o));
    this.on(el, '[data-a=restart]', ask(o.onRestart));
    this.on(el, '[data-a=title]', ask(o.onTitle));
    this.menuKeys(el, o.onResume);
  }

  /** はい・いいえの確認（初めは「いいえ」に合わせる） */
  confirm(text: string, onYes: () => void, onNo: () => void) {
    const el = this.show(`
      <h2>${esc(text)}</h2>
      <div class="rr-menu">
        <button class="rr-btn main" data-a="no">いいえ（もどる）</button>
        <button class="rr-btn" data-a="yes" style="background:#a8323a">はい</button>
      </div>`);
    this.on(el, '[data-a=yes]', onYes);
    this.on(el, '[data-a=no]', onNo);
    this.menuKeys(el, onNo);
  }

  // ───────── タイトル ─────────
  title(o: {
    player: Player;
    logo: HTMLCanvasElement;
    version: string;
    onRace: () => void;
    onRanking: () => void;
    onHowto: () => void;
    onSettings: () => void;
    onCredits: () => void;
    onName: () => void;
    onMissions: () => void;
    onNews: () => void;
    /** アップデート後に初めて開いたとき：上に出すお知らせ（とじたら onNewsClose） */
    popup?: NewsItem;
    onNewsClose?: () => void;
  }) {
    const p = o.player;
    const item = (a: string, en: string, jp: string, icon: string, i: number, badge = '') =>
      `<button class="rr-btn rr-mb${i === 0 ? ' big' : ''}" data-a="${a}" style="--i:${i}"><span class="ic">${icon}</span><span class="lb"><b>${en}</b><small>${jp}</small></span>${badge ? `<span class="rr-badge${badge === 'NEW' ? ' new' : ''}">${badge}</span>` : ''}<span class="chev">≫</span></button>`;
    const cleared = MISSIONS.filter((m) => missionDone(m.id)).length;
    // 土ぼこり（ロゴの着地）と手前を舞う土ぼこり。位置は決まった値（乱数を使わない）
    const puffs = Array.from({ length: 9 }, (_, i) => {
      const a = (i / 8) * Math.PI;
      return `<i style="--dx:${Math.round(Math.cos(a) * 150)}px;--dy:${Math.round(-Math.sin(a) * 40 - 10)}px;animation-delay:${0.42 + (i % 3) * 0.04}s"></i>`;
    }).join('');
    const floaty = Array.from({ length: 12 }, (_, i) => {
      const h = (k: number) => ((Math.sin(i * 91.7 + k * 13.1) * 43758.5) % 1 + 1) % 1;
      const size = 6 + h(1) * 16;
      return `<i style="left:${(h(2) * 100).toFixed(1)}%;top:${(40 + h(3) * 60).toFixed(1)}%;width:${size.toFixed(0)}px;height:${size.toFixed(0)}px;--dx:${Math.round(40 + h(4) * 120)}px;animation-duration:${(9 + h(5) * 8).toFixed(1)}s;animation-delay:${(-h(6) * 12).toFixed(1)}s"></i>`;
    }).join('');
    const el = this.show(
      `
      <div class="rr-tlogo"><div class="logo"></div><div class="rr-tdust">${puffs}</div></div>
      <div class="rr-tape"><b>OFFROAD TIME ATTACK</b>オフロードバイク・タイムアタック</div>
      <div class="rr-menu rr-tmenu">
        ${item('race', 'RACE', 'レース', ICONS.flag, 0)}
        ${item('rank', 'RANKING', 'ランキング', ICONS.trophy, 1)}
        ${item('missions', 'MISSIONS', 'ミッション', ICONS.medal, 2, `${cleared}/${MISSIONS.length}`)}
        ${item('howto', 'HOW TO PLAY', '遊び方・操作方法', ICONS.book, 3)}
        ${item('news', 'NEWS', 'お知らせ', ICONS.bell, 4, hasUnread() ? 'NEW' : '')}
        ${item('settings', 'SETTINGS', '設定', ICONS.gear, 5)}
        ${item('credits', 'CREDITS', 'クレジット', ICONS.reel, 6)}
      </div>
      <button class="rr-plate" data-a="name" style="--pc:${p.name ? PLAYER_COLORS[p.color] : '#5a6a80'}">
        <span class="no">#${esc(p.num)}</span>
        <span class="nm">${p.name ? esc(p.name) + (p.provisional ? '（仮）' : '') : '名前を登録'}</span>
        <span class="ch">${p.name ? '名前・番号を変更' : 'ランキングに参加'}</span>
      </button>
      <div class="rr-ver">v${esc(o.version)}</div>
      <div class="rr-floaty">${floaty}</div>`,
      'title',
    );
    o.logo.style.cssText = '';
    el.querySelector('.logo')!.appendChild(o.logo);
    // 登場の演出（ロゴが落ちてきて土ぼこり → メニューが順にすべり込む）は、開いた最初の1回だけ
    if (!this.introShown) el.classList.add('rr-intro');
    this.introShown = true;
    this.on(el, '[data-a=race]', o.onRace);
    this.on(el, '[data-a=rank]', o.onRanking);
    this.on(el, '[data-a=howto]', o.onHowto);
    this.on(el, '[data-a=settings]', o.onSettings);
    this.on(el, '[data-a=credits]', o.onCredits);
    this.on(el, '[data-a=name]', o.onName);
    this.on(el, '[data-a=missions]', o.onMissions);
    this.on(el, '[data-a=news]', o.onNews);
    this.menuKeys(el);
    if (o.popup) {
      // アップデート情報：タイトルの上に重ねる。とじる・Esc で消す。「NEWSで過去のお知らせを見る」で一覧へ
      const pop = document.createElement('div');
      pop.className = 'rr-ov rr-pop';
      pop.innerHTML = `<div class="rr-panel"><h2>アップデート情報</h2>${newsHtml(o.popup)}
        <div class="rr-menu"><button class="rr-btn main" data-p="close">とじる</button></div>
        <button class="rr-link" data-p="more">NEWSで過去のお知らせを見る</button></div>`;
      armButtons(pop, { hover: () => this.sfx.hover(), press: (big) => this.sfx.press(big) });
      el.appendChild(pop);
      const close = () => {
        pop.remove();
        o.onNewsClose?.();
        el.querySelector<HTMLElement>('[data-a=race]')?.focus();
      };
      pop.querySelector('[data-p=close]')!.addEventListener('click', close);
      pop.querySelector('[data-p=more]')!.addEventListener('click', () => {
        o.onNewsClose?.();
        o.onNews();
      });
      pop.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') close();
        e.stopPropagation(); // タイトルのメニューのキー操作に渡さない
      });
      pop.querySelector<HTMLElement>('[data-p=close]')!.focus();
    }
  }

  // ───────── お知らせ ─────────
  news(o: { onBack: () => void }) {
    const el = this.show(`
      <h2>お知らせ</h2>
      <div>${NEWS.map(newsHtml).join('')}</div>
      <div class="rr-menu"><button class="rr-btn main" data-a="back">もどる</button></div>`);
    this.on(el, '[data-a=back]', o.onBack);
    this.menuKeys(el, o.onBack);
    el.querySelector('.rr-panel')!.scrollTop = 0;
  }

  // ───────── クレジット（エンドロール） ─────────
  /** 文字が下から上へ流れる。押しているあいだ速くなる。最後の THANK YOU で止まって onExit */
  credits(o: { logo: HTMLCanvasElement; thanks: HTMLCanvasElement; onExit: () => void }) {
    const lib = (name: string, lic: string, note = '') => `<div class="lib"><b>${name}</b><div class="s">${lic}${note ? ` ／ ${note}` : ''}</div></div>`;
    const el = this.show(
      `
      <div class="rr-cred"><div class="rr-roll">
        <div class="logo"></div>
        <div class="h">制作</div><div class="n">ゆうてん</div>
        <div class="h">ゲームデザイン・コース設計</div><div class="n">ゆうてん</div>
        <div class="h">使用ライブラリ</div>
        ${lib('Planck.js', 'MIT License', '物理エンジン')}
        ${lib('Vite', 'MIT License', 'ビルド')}
        ${lib('TypeScript', 'Apache License 2.0')}
        ${lib('Supabase', 'Apache License 2.0', 'オンラインランキングのサーバー')}
        <div class="h">フォント</div>
        ${lib('Anton', 'SIL Open Font License 1.1', 'Google Fonts')}
        ${lib('Barlow Condensed', 'SIL Open Font License 1.1', 'Google Fonts')}
        ${lib('Dela Gothic One', 'SIL Open Font License 1.1', 'Google Fonts')}
        ${lib('M PLUS 1p', 'SIL Open Font License 1.1', 'Google Fonts')}
        ${lib('Russo One', 'SIL Open Font License 1.1', 'Google Fonts')}
        ${lib('日本語の文字', '端末に入っているフォント（ヒラギノ角ゴシック・Noto Sans JP など）')}
        <div class="h">登場したバイク</div>
        ${BIKE_IDS.map((id) => `<div class="bike" data-b="${id}"></div><div class="n">${esc(BIKES[id].name)}</div><div class="s">${esc(BIKES[id].kind)}</div>`).join('')}
        <div class="h">Special Thanks</div><div class="n">遊んでくれたみんな</div>
        <div class="thanks" style="margin-top:60px"></div>
      </div></div>
      <button class="rr-btn rr-skip" data-a="skip">スキップ ›</button>
      <div class="rr-credhint">${'ontouchstart' in window ? '画面を押しているあいだ早送り' : 'キーを押しているあいだ早送り ／ Esc でスキップ'}</div>`,
      'title',
    );
    el.className = 'rr-ov rr-credov';
    const roll = el.querySelector<HTMLElement>('.rr-roll')!;
    const box = el.querySelector<HTMLElement>('.rr-cred')!;
    el.querySelector('.logo')!.appendChild(o.logo);
    el.querySelector('.thanks')!.appendChild(o.thanks);
    el.querySelectorAll<HTMLElement>('[data-b]').forEach((d) => d.appendChild(bikePortrait(d.dataset.b as BikeId, 170, 84)));
    let fast = false;
    let done = false;
    const exit = () => {
      if (done) return;
      done = true;
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onUp, true);
      o.onExit();
    };
    this.on(el, '[data-a=skip]', exit);
    el.addEventListener('pointerdown', (e) => !(e.target as HTMLElement).closest('button') && (fast = true));
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, () => (fast = false));
    // 画面の中のキーはゲームに渡さないので、先（キャプチャ）で受け取る
    const onKey = (e: KeyboardEvent) => {
      if (this.root !== el) return;
      if (e.key === 'Escape') exit();
      else fast = true;
      e.preventDefault();
      e.stopPropagation();
    };
    const onUp = () => (fast = false);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onUp, true);
    let y = box.clientHeight; // 下の端から出てくる
    let hold = 0;
    let last = performance.now();
    const thanks = el.querySelector<HTMLElement>('.thanks')!;
    const step = (now: number) => {
      if (this.root !== el || done) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // THANK YOU の真ん中が流れる範囲の真ん中に来たら止めて、少し見せてから戻る
      const stopAt = box.clientHeight / 2 - (thanks.offsetTop + thanks.offsetHeight / 2);
      if (y > stopAt) y = Math.max(stopAt, y - dt * (fast ? 260 : 34));
      else if ((hold += dt) > 3.5) return exit();
      roll.style.transform = `translateY(${y}px)`;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ───────── 遊び方・操作方法 ─────────
  howto(o: { touch: boolean; onPractice: () => void; onBack: () => void; page?: number }) {
    const k = (t: string) => `<span class="rr-key">${t}</span>`;
    const tb = (t: string, small = false) => `<span class="rr-tb${small ? ' s' : ''}">${t}</span>`;
    const row = (a: string, b: string) => `<div class="row"><div>${a}</div><div>${b}</div></div>`;
    const pages: [string, string][] = [
      [
        'ゲームの目的',
        `<ul>
          <li><b>タイムアタック</b>：スタートからゴールまで、できるだけ速く走り抜ける</li>
          <li><b>メダル</b>：タイムに応じて 金・銀・銅。自己ベストはゴースト（半透明のバイク）になって一緒に走る</li>
          <li><b>スコア</b>：ジャンプ・フリップ・きれいな着地で点が入る。続けて決めるとコンボで倍率アップ</li>
          <li>転んでもチェックポイントから再開。<b>ランキング</b>に送ってみんなと競える</li>
        </ul>`,
      ],
      [
        '操作（キーボード）',
        row(k('→'), 'アクセル') +
          row(k('←'), 'ブレーキ（止まっているとバック）') +
          row(`${k('↑')}${k('↓')}`, '体重移動（↑ 前傾 ／ ↓ 後傾）。空中では車体が回る') +
          row(k('T'), '直前のチェックポイントに戻る') +
          row(`${k('R')}${k('Esc')}`, 'R 最初から ／ Esc ポーズ'),
      ],
      [
        '操作（スマホ）',
        `<div class="rr-sub" style="text-align:center">横画面がおすすめ。左手で体重移動、右手でアクセルとブレーキ</div>` +
          row(`${tb('◀ 後傾')}${tb('前傾 ▶')}`, '左下：体重移動。押しているあいだ効く') +
          row(`${tb('ブレーキ')}${tb('アクセル')}`, '右下：ブレーキとアクセル') +
          row(`${tb('⚑ CP', true)}${tb('Ⅱ', true)}${tb('↺', true)}`, '右上：チェックポイントに戻る ／ ポーズ ／ 最初から'),
      ],
      [
        'テクニック',
        `<ul>
          <li><b>体重移動</b>：登りは前傾で前輪を押さえる。段差や丸太は後傾＋アクセルで前輪を上げて越える</li>
          <li><b>ロケットスタート</b>：カウントダウンの「2」でアクセルを押し始め、GO まで押し続ける。早すぎると空転する</li>
          <li><b>フリップ</b>：高く飛んだら空中で ↓（後傾）を押し続けるとバク転、↑（前傾）で前転。着地の前に止める</li>
          <li><b>きれいな着地</b>：着地の坂に車体の角度を合わせて前後輪をそろえて着くと、少し加速して点も入る</li>
        </ul>`,
      ],
    ];
    const i = Math.max(0, Math.min(pages.length - 1, o.page ?? 0));
    const last = i === pages.length - 1;
    // 操作のページは、使っている端末のほうを先に見せる
    const order = o.touch ? [0, 2, 1, 3] : [0, 1, 2, 3];
    const [h, body] = pages[order[i]];
    const el = this.show(`
      <h2>遊び方・操作方法 <span class="rr-sub">${i + 1} / ${pages.length}</span></h2>
      <div style="font-weight:900;color:#ffd58a;margin-bottom:4px">${h}</div>
      <div class="rr-how">${body}</div>
      <div class="rr-btns">
        <button class="rr-btn" data-a="prev" ${i === 0 ? 'disabled' : ''}>‹ まえ</button>
        ${last ? '<button class="rr-btn main" data-a="practice">練習してみる</button>' : '<button class="rr-btn main" data-a="next">つぎ ›</button>'}
        <button class="rr-btn" data-a="back">戻る</button>
      </div>`);
    const go = (d: number) => this.howto({ ...o, page: i + d });
    this.on(el, '[data-a=prev]', () => go(-1));
    this.on(el, '[data-a=next]', () => go(1));
    this.on(el, '[data-a=practice]', o.onPractice);
    this.on(el, '[data-a=back]', o.onBack);
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' && !last) go(1);
      else if (e.key === 'ArrowLeft' && i > 0) go(-1);
      else if (e.key === 'Escape') o.onBack();
    });
    el.querySelector<HTMLElement>(last ? '[data-a=practice]' : '[data-a=next]')?.focus();
  }

  // ───────── バイクセレクト ─────────
  bikes(o: { course: string; current: BikeId; num: string; onShow: (id: BikeId) => void; onPick: (id: BikeId) => void; onBack: () => void }) {
    let i = Math.max(0, BIKE_IDS.indexOf(o.current));
    const el = this.show(`
      <h2 style="margin-bottom:2px">バイクを選ぶ</h2>
      <div class="rr-bikebox">
        <div class="rr-bikecol">
          <div class="rr-bike">
            <button class="rr-arrow" data-a="prev" aria-label="前のバイク">‹</button>
            <canvas></canvas>
            <button class="rr-arrow" data-a="next" aria-label="次のバイク">›</button>
          </div>
          <div class="rr-bikename"></div>
          <div class="rr-sub kind"></div>
          <div class="rr-dots"></div>
          <div class="rr-swatches"></div>
          <div class="rr-sub colorname"></div>
        </div>
        <div class="rr-bikecol">
          <div class="rr-bars"></div>
          <div class="rr-gb"></div>
          <div class="rr-sub best" style="margin-top:4px"></div>
        </div>
      </div>
      <div class="rr-btns"><button class="rr-btn main" data-a="go">このバイクで走る</button><button class="rr-btn" data-a="back">もどる</button></div>
      ${'ontouchstart' in window ? '<div class="rr-sub">左右にスワイプで切り替え</div>' : '<div class="rr-sub">← → で切り替え ／ Enter で決定</div>'}`);
    // 横画面では絵と性能を左右に並べる（縦画面では縦に積む）
    el.querySelector<HTMLElement>('.rr-panel')!.style.width = 'min(760px, 96vw)';
    const cv = el.querySelector('canvas')!;
    const c = cv.getContext('2d')!;
    const go = el.querySelector<HTMLButtonElement>('[data-a=go]')!;
    const bests = loadBikeBest(o.course);
    const rider = new Rider();
    let since = 0; // 切り替えてからの時間（揺れと空ぶかし）
    const show = (k: number) => {
      i = (k + BIKE_IDS.length) % BIKE_IDS.length;
      const id = BIKE_IDS[i];
      const b = BIKES[id];
      const owned = bikeOwned(id);
      el.querySelector('.rr-bikename')!.textContent = b.name;
      el.querySelector('.kind')!.textContent = b.kind;
      el.querySelector('.rr-bars')!.innerHTML = bikeBars(id)
        .map((r) => `<span>${r.label}</span><s><i style="width:${(r.v / 5) * 100}%"></i></s>`)
        .join('');
      el.querySelector('.rr-gb')!.innerHTML = `<span style="background:rgba(60,190,110,0.3)">得意：${esc(b.good)}</span><span style="background:rgba(230,80,60,0.3)">苦手：${esc(b.bad)}</span>`;
      el.querySelector('.best')!.textContent = `このコースでのベスト ${bests[id] !== undefined ? fmtTime(bests[id]) : '--:--.--'}`;
      el.querySelector('.rr-dots')!.innerHTML = BIKE_IDS.map((_, j) => (j === i ? '<b>●</b>' : '●')).join('');
      showColors();
      go.disabled = !owned;
      go.textContent = owned ? 'このバイクで走る' : 'まだ選べません';
      since = 0;
      o.onShow(id);
    };
    // カラー：標準＋ミッションでもらえる色（まだのものは鍵つき。押すともらい方を出す）
    const sw = el.querySelector<HTMLElement>('.rr-swatches')!;
    const cname = el.querySelector<HTMLElement>('.colorname')!;
    function showColors(note?: string) {
      const id = BIKE_IDS[i];
      const cur = bikeColor(id);
      sw.innerHTML =
        `<button data-col="" class="${cur ? '' : 'on'}" style="background:${BIKES[id].look.body}" aria-label="標準"></button>` +
        MISSIONS.map((m) => {
          const ok = missionDone(m.id);
          return `<button data-col="${m.id}" class="${cur === m.id ? 'on' : ''}${ok ? '' : ' lock'}" style="background:${m.color.body}" aria-label="${esc(m.color.name)}">${ok ? '' : '🔒'}</button>`;
        }).join('');
      cname.textContent = note ?? `カラー：${cur ? MISSIONS.find((m) => m.id === cur)!.color.name : '標準'}`;
    }
    sw.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-col]');
      if (!b) return;
      const m = MISSIONS.find((x) => x.id === b.dataset.col);
      if (m && !missionDone(m.id)) return showColors(`ミッション「${m.name}」をクリアするともらえる`);
      setBikeColor(BIKE_IDS[i], m ? m.id : null);
      showColors();
      o.onShow(BIKE_IDS[i]);
    });
    show(i);
    this.on(el, '[data-a=prev]', () => show(i - 1));
    this.on(el, '[data-a=next]', () => show(i + 1));
    this.on(el, '[data-a=go]', () => o.onPick(BIKE_IDS[i]));
    this.on(el, '[data-a=back]', o.onBack);
    // スワイプ（横に40px以上動かしたら切り替え）
    const box = el.querySelector<HTMLElement>('.rr-bike')!;
    let downX: number | null = null;
    box.addEventListener('pointerdown', (e) => (downX = e.clientX));
    box.addEventListener('pointerup', (e) => {
      if (downX !== null && Math.abs(e.clientX - downX) > 40) show(i + (e.clientX < downX ? 1 : -1));
      downX = null;
    });
    const onKey = (e: KeyboardEvent) => {
      if (this.root !== el) return window.removeEventListener('keydown', onKey, true);
      if (e.key === 'ArrowLeft') show(i - 1);
      else if (e.key === 'ArrowRight') show(i + 1);
      else if (e.key === 'Enter' && !go.disabled) o.onPick(BIKE_IDS[i]);
      else if (e.key === 'Escape') o.onBack();
      else return;
      e.preventDefault(); // Enter でボタンのクリックが二重に起きないように
      e.stopPropagation(); // ゲームの操作（Escape で一時停止など）に渡さない
    };
    // 画面の中のキーはゲームに渡さないようにしているので、先（キャプチャ）で受け取る
    window.addEventListener('keydown', onKey, true);
    // バイクの絵：少し揺らし、切り替えた直後は空ぶかしで車体が震える
    let last = performance.now();
    const frame = (now: number) => {
      if (this.root !== el) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      since += dt;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(cv.clientWidth * dpr);
      const h = Math.round(cv.clientHeight * dpr);
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
      const ppm = Math.min(w / 2.9, h / 2.2);
      const shake = since < 0.8 ? Math.sin(now * 0.09) * 0.006 * (1 - since / 0.8) : 0;
      const ca = Math.sin(now * 0.002) * 0.03;
      const cy = Math.sin(now * 0.004) * 0.015 + shake;
      const rot = (p: { x: number; y: number }, dy: number) => ({ x: p.x * Math.cos(ca) - (p.y + dy) * Math.sin(ca), y: p.x * Math.sin(ca) + (p.y + dy) * Math.cos(ca) + cy });
      const r = rot(GEO.rearAxle, 0.05);
      const f = rot(GEO.frontAxle, 0.05);
      const pose: BikePose = { cx: 0, cy, ca, rx: r.x, ry: r.y, ra: 0, fx: f.x, fy: f.y, fa: 0, rearSpin: 0, frontSpin: 0, lean: 0, squat: 0 };
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w, h);
      // 地面の影
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.beginPath();
      c.ellipse(w / 2, h / 2 + 0.78 * ppm, 1.3 * ppm, 0.08 * ppm, 0, 0, Math.PI * 2);
      c.fill();
      c.setTransform(ppm, 0, 0, -ppm, w / 2, h / 2 + 0.05 * ppm);
      drawBike(c, pose, rider.update(dt, 0, 0), 0, bikeLook(BIKE_IDS[i]), o.num);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    go.focus();
  }

  // ───────── コース選択 ─────────
  courses(o: {
    list: { id: string; name: string; desc: string; best: number | null; medals: { gold: number; silver: number; bronze: number }; current: boolean }[];
    onPick: (i: number) => void;
    onBack: () => void;
  }) {
    const items = o.list
      .map(
        (c, i) => `
        <button class="rr-course${c.current ? ' on' : ''}" data-i="${i}">
          <b>${esc(c.name)}</b>${c.current ? '<span class="rr-now">選択中</span>' : ''}
          <span class="rr-sub">${esc(c.desc)}</span>
          <span class="rr-sub">自己ベスト ${c.best === null ? '--:--.--' : fmtTime(c.best)} ／ 金 ${fmtTime(c.medals.gold)}・銀 ${fmtTime(c.medals.silver)}・銅 ${fmtTime(c.medals.bronze)}</span>
        </button>`,
      )
      .join('');
    const el = this.show(`
      <h2>コースを選ぶ</h2>
      <div class="rr-courses">${items}</div>
      <div class="rr-btns"><button class="rr-btn main" data-a="back">もどる</button></div>`);
    el.querySelectorAll<HTMLElement>('[data-i]').forEach((b) => b.addEventListener('click', () => o.onPick(Number(b.dataset.i))));
    this.on(el, '[data-a=back]', o.onBack);
    el.querySelector<HTMLElement>('.rr-course.on')?.focus();
  }

  // ───────── 設定 ─────────
  /** onReset がないとき（ポーズ中）は、記録のリセットを出さない */
  settings(o: { onReset?: () => void; onTransfer?: () => void; onResetHints: () => void; onBack: () => void; done?: boolean; hintsDone?: boolean }) {
    const slider = (key: 'volume' | 'shake', label: string) =>
      `<label class="rr-slider">${label}<input type="range" min="0" max="100" step="5" data-k="${key}" value="${Math.round(settings[key] * 100)}"><span>${Math.round(settings[key] * 100)}%</span></label>`;
    const el = this.show(`
      <h2>設定</h2>
      ${slider('volume', '音量')}
      ${slider('shake', 'カメラの揺れ')}
      <div class="rr-sub" style="margin-top:8px">CPUライダー</div>
      ${cpuRow()}
      <div class="rr-sub" style="margin-top:8px">ヒントを表示する</div>
      <div class="rr-cpu">${[true, false].map((v) => `<button class="rr-btn${settings.hints === v ? ' on' : ''}" data-h="${v ? 1 : 0}">${v ? 'オン' : 'オフ'}</button>`).join('')}</div>
      ${o.hintsDone ? '<div class="rr-msg ok">ヒントをもう一度出すようにしました</div>' : ''}
      ${
        o.onReset
          ? `<div class="rr-sub" style="margin-top:10px">この端末の記録をリセット：自己ベスト・ゴースト・記録一覧・送信待ちのタイムを消します。<br>プレイヤー名・色・引き継ぎコードと、オンラインのランキングは消えません</div>
      ${o.done ? '<div class="rr-msg ok">この端末の記録をリセットしました</div>' : ''}`
          : ''
      }
      <div class="rr-menu">
        <button class="rr-btn main" data-a="back">もどる</button>
        <button class="rr-btn" data-a="hints">ヒントの表示をリセット</button>
        ${o.onTransfer ? '<button class="rr-btn" data-a="transfer">引き継ぎコード（機種変更のとき）</button>' : ''}
        ${o.onReset ? '<button class="rr-btn" data-a="reset" style="background:#a8323a">この端末の記録をリセット</button>' : ''}
      </div>`);
    el.querySelectorAll<HTMLInputElement>('input[data-k]').forEach((inp) =>
      inp.addEventListener('input', () => {
        const k = inp.dataset.k as 'volume' | 'shake';
        settings[k] = Number(inp.value) / 100;
        inp.nextElementSibling!.textContent = `${inp.value}%`;
        saveSettings();
      }),
    );
    cpuRowWire(el);
    el.querySelectorAll<HTMLButtonElement>('[data-h]').forEach((b) =>
      b.addEventListener('click', () => {
        settings.hints = b.dataset.h === '1';
        saveSettings();
        el.querySelectorAll('[data-h]').forEach((x) => x.classList.toggle('on', x === b));
      }),
    );
    this.on(el, '[data-a=hints]', () => {
      o.onResetHints();
      this.settings({ ...o, done: false, hintsDone: true });
    });
    this.on(el, '[data-a=back]', o.onBack);
    if (o.onTransfer) this.on(el, '[data-a=transfer]', o.onTransfer);
    const reset = o.onReset;
    if (reset) this.on(el, '[data-a=reset]', () => this.confirmReset({ ...o, onReset: reset }));
    this.menuKeys(el, o.onBack);
  }

  /** 本当に消すか確かめる（元に戻せないので、初期の選択は「やめる」） */
  private confirmReset(o: { onReset: () => void; onResetHints: () => void; onBack: () => void }) {
    const el = this.show(`
      <h2>本当にリセットしますか？</h2>
      <div class="rr-sub">この端末の自己ベスト・ゴースト・記録一覧が消えます。元に戻せません</div>
      <div class="rr-btns">
        <button class="rr-btn" data-a="yes" style="background:#a8323a">リセットする</button>
        <button class="rr-btn main" data-a="no">やめる</button>
      </div>`);
    this.on(el, '[data-a=yes]', () => {
      o.onReset();
      this.settings({ ...o, done: true });
    });
    this.on(el, '[data-a=no]', () => this.settings(o));
    el.querySelector<HTMLElement>('[data-a=no]')?.focus();
  }

  // ───────── リザルト ─────────
  result(o: {
    finishImg: HTMLCanvasElement;
    course: string;
    time: number;
    medal: Medal;
    newBest: boolean;
    prevBest: number | null;
    crashes: number;
    score: number;
    localRank: number | null;
    medals: { gold: number; silver: number; bronze: number };
    onRetry: () => void;
    onSubmit: (setMsg: (m: string, ok?: boolean) => void, btn: HTMLButtonElement) => void;
    onChallenge: (setMsg: (m: string, ok?: boolean) => void, btn: HTMLButtonElement) => void;
    onShareImage: () => void;
    msg?: string; // 最初に出しておく一言
    vs?: { name: string; color: string; time: number }[]; // 勝負した相手
    place?: string; // CPUとのレースの順位
    next?: string; // 次はこれを試そう（使わなかったテクニックを1つ）
    tip?: string;
    onRecords: () => void;
    onTitle: () => void;
  }) {
    const best = o.newBest
      ? `<span style="color:#ffe066">${o.prevBest === null ? '初めての完走！ゴーストを記録しました' : `自己ベスト更新！（${(o.time - o.prevBest).toFixed(2)}秒）`}</span>`
      : `<span style="color:#ff8a8a">ベスト ${fmtTime(o.prevBest!)} まで +${(o.time - o.prevBest!).toFixed(2)}秒</span>`;
    const medal = o.medal
      ? `<span class="rr-medal" style="background:${MEDAL_BG[o.medal]}"></span><b style="font-size:20px">${MEDAL_NAME[o.medal]}メダル</b>`
      : `<b>メダルなし（あと少し！）</b>`;
    const el = this.show(`
      <div class="fin"></div>
      <div class="rr-sub">${esc(o.course)}</div>
      <div class="rr-time">${fmtTime(o.time)}</div>
      <div>${medal}</div>
      <div style="margin-top:6px;font-weight:800">${best}</div>
      <div class="rr-sub" style="margin-top:4px">スコア ${o.score.toLocaleString()} ／ クラッシュ ${o.crashes}回${o.localRank ? ` ／ この端末の記録で ${o.localRank}位` : ''}</div>
      <div class="rr-sub">金 ${fmtTime(o.medals.gold)}　銀 ${fmtTime(o.medals.silver)}　銅 ${fmtTime(o.medals.bronze)}</div>
      ${o.place ? `<div class="rr-vs">${esc(o.place)}</div>` : ''}
      ${
        o.vs?.length
          ? `<div class="rr-vs">${o.vs
              .map((v) => {
                const d = o.time - v.time;
                return `<div class="${d < 0 ? 'w' : 'l'}">VS <span class="rr-dot" style="background:${v.color}"></span>${esc(v.name)}（${fmtTime(v.time)}）… ${d < 0 ? `勝ち！ ${d.toFixed(2)}秒` : `負け +${d.toFixed(2)}秒`}</div>`;
              })
              .join('')}</div>`
          : ''
      }
      ${o.next ? `<div class="rr-next">次はこれを試そう：${esc(o.next)}</div>` : ''}
      <div class="rr-btns">
        <button class="rr-btn main" data-a="retry">もう一度</button>
        <button class="rr-btn" data-a="send" ${online ? '' : 'disabled'}>ランキングに送信</button>
        <button class="rr-btn" data-a="challenge" ${online ? '' : 'disabled'}>挑戦状を送る</button>
        <button class="rr-btn" data-a="image">画像を保存・シェア</button>
        <button class="rr-btn" data-a="rec">記録を見る</button>
        <button class="rr-btn" data-a="title">タイトルへ</button>
      </div>
      <div class="rr-msg"></div>
      ${tipLine(o.tip)}`);
    const img = o.finishImg;
    img.style.cssText = 'max-width:80%;height:auto;max-height:64px;margin-top:-6px';
    el.querySelector('.fin')!.appendChild(img);
    const msg = el.querySelector<HTMLElement>('.rr-msg')!;
    const setMsg = (m: string, ok = true) => {
      msg.textContent = m;
      msg.style.color = ok ? '#9fe39f' : '#ff8a8a';
    };
    if (!online) setMsg('オンラインランキングは設定されていません', false);
    else if (o.msg) setMsg(o.msg, false);
    this.on(el, '[data-a=retry]', o.onRetry);
    this.on(el, '[data-a=send]', () => o.onSubmit(setMsg, el.querySelector('[data-a=send]')!));
    this.on(el, '[data-a=challenge]', () => o.onChallenge(setMsg, el.querySelector('[data-a=challenge]')!));
    this.on(el, '[data-a=image]', o.onShareImage);
    this.on(el, '[data-a=rec]', o.onRecords);
    this.on(el, '[data-a=title]', o.onTitle);
    el.querySelector<HTMLElement>('[data-a=retry]')?.focus();
    /** 送信ボタンを押したのと同じことをする（名前を登録した直後に送るため） */
    return () => el.querySelector<HTMLButtonElement>('[data-a=send]')?.click();
  }

  // ───────── この端末の記録（上位10件） ─────────
  records(course: string, courseName: string, highlight: RunRecord | null, onBack: () => void) {
    const list = loadRecords(course);
    const rows = list
      .map(
        (r, i) =>
          `<tr class="${highlight && r.date === highlight.date ? 'me' : ''}"><td>${i + 1}</td><td>${fmtTime(r.time)}</td><td>${r.score.toLocaleString()}</td><td>${esc(bikeName(r.bike))}</td><td>${fmtDate(r.date)}</td></tr>`,
      )
      .join('');
    const el = this.show(`
      <h2>この端末の記録（${esc(courseName)}）</h2>
      ${list.length ? `<div class="rr-scroll"><table class="rr-table"><tr><th>順位</th><th>タイム</th><th>スコア</th><th>バイク</th><th>日時</th></tr>${rows}</table></div>` : '<div class="rr-sub">まだ記録がありません</div>'}
      <h2 style="margin-top:12px;font-size:15px">バイクごとのベスト</h2>
      <table class="rr-table">${BIKE_IDS.map((id) => {
        const t = loadBikeBest(course)[id];
        return `<tr><td class="n">${esc(BIKES[id].name)}</td><td>${t !== undefined ? fmtTime(t) : '—'}</td></tr>`;
      }).join('')}</table>
      <div class="rr-btns"><button class="rr-btn main" data-a="back">もどる</button></div>`);
    this.on(el, '[data-a=back]', onBack);
  }

  // ───────── オンラインランキング ─────────
  /** onBattle があれば、コース別の行をタップして勝負する相手を選べる（2人まで） */
  ranking(o: { course: string; courseName: string; player: Player; onBack: () => void; tab?: 'course' | 'overall'; onBattle?: (ids: string[]) => void }) {
    const tab = o.tab ?? 'course';
    const el = this.show(`
      <h2>ランキング</h2>
      <div class="rr-tabs">
        <button class="rr-btn ${tab === 'course' ? 'on' : ''}" data-a="course">${esc(o.courseName)}</button>
        <button class="rr-btn ${tab === 'overall' ? 'on' : ''}" data-a="overall">総合（全コースの合計）</button>
      </div>
      <div class="rr-ctitle">${tab === 'course' ? `コース「${esc(o.courseName)}」` : '総合ランキング'}</div>
      <div class="body"><div class="rr-sub">読み込み中…</div></div>
      <div class="rr-btns">
        ${tab === 'course' && o.onBattle ? '<button class="rr-btn" data-a="battle" disabled>この人と勝負</button>' : ''}
        <button class="rr-btn main" data-a="back">もどる</button>
      </div>`);
    // 勝負する相手を選ぶ（行をタップで選ぶ・外す。自分のベストと合わせて3体まで出すので2人まで）
    const picked: string[] = [];
    const battleBtn = el.querySelector<HTMLButtonElement>('[data-a=battle]');
    const onBattle = o.onBattle;
    if (battleBtn && onBattle) battleBtn.addEventListener('click', () => picked.length && onBattle([...picked]));
    const pick = (tr: HTMLElement) => {
      const id = tr.dataset.p!;
      const i = picked.indexOf(id);
      if (i >= 0) picked.splice(i, 1);
      else {
        if (picked.length >= 2) el.querySelector(`tr[data-p="${picked.shift()}"]`)?.classList.remove('sel');
        picked.push(id);
      }
      tr.classList.toggle('sel', i < 0);
      if (battleBtn) {
        battleBtn.disabled = !picked.length;
        battleBtn.textContent = picked.length > 1 ? `選んだ${picked.length}人と勝負` : 'この人と勝負';
        battleBtn.classList.toggle('main', picked.length > 0);
      }
    };
    this.on(el, '[data-a=back]', o.onBack);
    this.on(el, '[data-a=course]', () => this.ranking({ ...o, tab: 'course' }));
    this.on(el, '[data-a=overall]', () => this.ranking({ ...o, tab: 'overall' }));
    const body = el.querySelector<HTMLElement>('.body')!;
    if (!online) {
      body.innerHTML = '<div class="rr-sub">オンラインランキングは設定されていません</div>';
      return;
    }
    const load = tab === 'course' ? courseRankingWithMe(o.course, o.player.id) : overallRankingWithMe(o.player.id);
    load
      .then(({ rows, me }) => {
        if (this.root !== el) return; // 読み込み中に画面が変わった
        const who = (r: RankRow) =>
          `<td>${r.rank}</td><td class="n"><span class="rr-dot" style="background:${PLAYER_COLORS[r.color] ?? '#fff'}"></span>${esc(r.name)}${r.num ? `<span class="rr-no">#${esc(r.num)}</span>` : ''}</td>`;
        const mine = (r: RankRow) => (r.player_id === o.player.id ? 'me' : '');
        // コース別：順位・名前・タイム・スコア・バイク・日付
        const courseLine = (r: RankRow) =>
          `<tr class="${mine(r)}${o.onBattle && !mine(r) ? ' pick' : ''}" data-p="${esc(r.player_id)}">${who(r)}<td>${fmtTime(r.time_ms / 1000)}</td><td>${Number(r.score).toLocaleString()}</td><td>${esc(bikeName(r.bike_id))}</td><td>${fmtDate(r.created_at)}</td></tr>`;
        // 総合：順位・名前・コースごとのタイム（走っていなければ —）・合計タイム・合計スコア
        const overallLine = (r: RankRow) =>
          `<tr class="${mine(r)}">${who(r)}${COURSES.map((c) => {
            const b = r.by_course?.[c.id];
            return `<td class="c">${b ? `${fmtTime(b.ms / 1000)}<span class="rr-sub">${esc(bikeName(b.bike))}</span>` : '—'}</td>`;
          }).join('')}<td><b>${fmtTime(r.time_ms / 1000)}</b>${r.courses! < COURSES.length ? `<span class="rr-sub">（${r.courses}/${COURSES.length}コース）</span>` : ''}</td><td>${Number(r.score).toLocaleString()}</td></tr>`;
        const line = tab === 'course' ? courseLine : overallLine;
        const head =
          tab === 'course'
            ? '<th>順位</th><th>名前</th><th>タイム</th><th>スコア</th><th>バイク</th><th>日付</th>'
            : `<th>順位</th><th>名前</th>${COURSES.map((c) => `<th>${esc(c.name)}</th>`).join('')}<th>合計タイム</th><th>合計スコア</th>`;
        const cols = tab === 'course' ? 6 : 4 + COURSES.length;
        let html = rows.map(line).join('');
        // 自分が圏外なら一番下に自分の順位を出す
        if (me && !rows.some((r) => r.player_id === me.player_id)) html += `<tr class="gap"><td colspan="${cols}">⋮</td></tr>${line(me)}`;
        // 縦画面で幅が足りなければ、表だけ横にスクロールできる
        body.innerHTML = rows.length
          ? `<div class="rr-scroll"><table class="rr-table"><tr>${head}</tr>${html}</table></div>`
          : '<div class="rr-sub">まだだれも記録していません。一番乗りのチャンス！</div>';
        if (!me) body.insertAdjacentHTML('beforeend', `<div class="rr-sub" style="margin-top:6px">${o.player.name ? 'あなたはまだこのランキングに記録がありません' : 'ゴール後の「ランキングに送信」で参加できます'}</div>`);
        if (battleBtn && rows.length) {
          body.insertAdjacentHTML('afterbegin', '<div class="rr-sub" style="margin-bottom:4px">名前をタップして勝負する相手を選ぶ（2人まで）。その人のゴーストと並んで走れます</div>');
          body.querySelectorAll<HTMLElement>('tr.pick').forEach((tr) => tr.addEventListener('click', () => pick(tr)));
        }
      })
      .catch((e) => {
        if (this.root !== el) return;
        body.innerHTML = `<div class="rr-sub">${e instanceof NetworkError ? '通信できませんでした。電波のよいところでもう一度開いてください' : 'ランキングを読み込めませんでした'}</div>`;
      });
  }

  /** レースの前に、CPUライダーと走るかと強さを選ぶ（前回の選択を覚えている） */
  cpuChoice(o: { onGo: () => void; onBack: () => void }) {
    const el = this.show(`
      <h2>CPUライダー</h2>
      <div class="rr-sub">コハル・ガンテツ・レイジの3人と競争する（すり抜ける・半透明）</div>
      ${cpuRow()}
      <div class="rr-sub" data-hint></div>
      <div class="rr-btns">
        <button class="rr-btn main" data-a="go">スタート</button>
        <button class="rr-btn" data-a="back">もどる</button>
      </div>`);
    const hint = el.querySelector<HTMLElement>('[data-hint]')!;
    const showHint = () => (hint.textContent = CPU_HINT[settings.cpu]);
    showHint();
    cpuRowWire(el, showHint);
    this.on(el, '[data-a=go]', o.onGo);
    this.on(el, '[data-a=back]', o.onBack);
    this.menuKeys(el, o.onBack);
    el.querySelector<HTMLElement>('[data-a=go]')!.focus();
  }

  /** シェア画像の形を選ぶ */
  shareChoice(o: { onPick: (kind: 'tall' | 'wide') => void; onBack: () => void; msg?: string }) {
    const el = this.show(`
      <h2>画像を保存・シェア</h2>
      <div class="rr-sub">コース・タイム・メダル・スコア・バイク・名前が入った画像を作ります</div>
      <div class="rr-menu">
        <button class="rr-btn main" data-a="tall">縦長（ストーリーズ用 1080×1920）</button>
        <button class="rr-btn" data-a="wide">横長（1200×630）</button>
        <button class="rr-btn" data-a="back">もどる</button>
      </div>
      <div class="rr-msg">${esc(o.msg ?? '')}</div>`);
    this.on(el, '[data-a=tall]', () => o.onPick('tall'));
    this.on(el, '[data-a=wide]', () => o.onPick('wide'));
    this.on(el, '[data-a=back]', o.onBack);
    this.menuKeys(el, o.onBack);
  }

  /** お知らせ（読み込み中・失敗）。onRetry があれば「もう一度」 */
  notice(o: { title: string; text?: string; onBack: () => void; onRetry?: () => void; tip?: string }) {
    const el = this.show(`
      <h2>${esc(o.title)}</h2>
      ${o.text ? `<div class="rr-sub">${esc(o.text)}</div>` : ''}
      <div class="rr-menu">
        ${o.onRetry ? '<button class="rr-btn main" data-a="retry">もう一度</button>' : ''}
        <button class="rr-btn" data-a="back">もどる</button>
      </div>
      ${tipLine(o.tip)}`);
    if (o.onRetry) this.on(el, '[data-a=retry]', o.onRetry);
    this.on(el, '[data-a=back]', o.onBack);
    this.menuKeys(el, o.onBack);
  }

  // ───────── ミッション ─────────
  missions(o: { onBack: () => void }) {
    const done = MISSIONS.filter((m) => missionDone(m.id)).length;
    const el = this.show(`
      <h2>ミッション <span class="rr-sub">${done} / ${MISSIONS.length} クリア</span></h2>
      <div class="rr-sub" style="margin-bottom:4px">クリアすると、バイクの新しいカラーがもらえます（バイクを選ぶ画面で変えられます）</div>
      <div>${MISSIONS.map((m) => {
        const ok = missionDone(m.id);
        return `<div class="rr-mis${ok ? ' ok' : ''}"><span class="bd">${ok ? '★' : ''}</span><div><b>${esc(m.name)}</b><span class="rr-sub">${esc(m.desc)}</span></div><span class="rw"><span class="rr-sw" style="background:${m.color.body}"></span>${esc(m.color.name)}</span></div>`;
      }).join('')}</div>
      <div class="rr-menu"><button class="rr-btn main" data-a="back">もどる</button></div>`);
    this.on(el, '[data-a=back]', o.onBack);
    this.menuKeys(el, o.onBack);
    el.querySelector('.rr-panel')!.scrollTop = 0; // もどるボタンに合わせても、一覧は上から見せる
  }

  // ───────── 名前と色の登録・変更 ─────────
  register(o: { player: Player; onDone: () => void; onCancel: () => void; note?: string; okLabel?: string }) {
    const p = o.player;
    let color = p.color;
    const el = this.show(`
      <h2>${p.name && !p.provisional ? '名前・色・番号を変える' : 'プレイヤー名の登録'}</h2>
      ${o.note ? `<div style="margin-bottom:6px;font-weight:700;color:#ffd58a">${esc(o.note)}</div>` : ''}
      <input class="rr-input nm" maxlength="12" placeholder="名前（1〜12文字）" value="${esc(p.name ?? '')}" />
      <div class="rr-colors">${PLAYER_COLORS.map((c, i) => `<button data-c="${i}" style="background:${c}" class="${i === color ? 'on' : ''}" aria-label="色${i + 1}"></button>`).join('')}</div>
      <div class="rr-numrow">
        <div class="rr-numplate" style="--pc:${PLAYER_COLORS[color]}"></div>
        <label class="rr-numin">ゼッケン番号<input class="rr-input num" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" value="${esc(p.num)}" /></label>
      </div>
      <div class="rr-sub">名前はあとから変更できます。ランキングで同じ名前は使えません<br>番号は 0〜999（「07」もOK）。ほかの人と同じ番号でも大丈夫</div>
      <div class="rr-btns"><button class="rr-btn main" data-a="ok">${esc(o.okLabel ?? '登録する')}</button><button class="rr-btn" data-a="cancel">やめる</button></div>
      <div class="rr-msg"></div>`);
    const input = el.querySelector<HTMLInputElement>('input.nm')!;
    const numIn = el.querySelector<HTMLInputElement>('input.num')!;
    const plate = el.querySelector<HTMLElement>('.rr-numplate')!;
    const msg = el.querySelector<HTMLElement>('.rr-msg')!;
    // プレビュー：数字以外は消し、3桁なら少し小さく
    const showNum = () => {
      numIn.value = numIn.value.replace(/[^0-9]/g, '').slice(0, 3);
      plate.textContent = numIn.value || '?';
      plate.classList.toggle('l3', numIn.value.length >= 3);
    };
    numIn.addEventListener('input', showNum);
    showNum();
    el.querySelectorAll<HTMLButtonElement>('[data-c]').forEach((b) =>
      b.addEventListener('click', () => {
        color = Number(b.dataset.c);
        el.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b));
        plate.style.setProperty('--pc', PLAYER_COLORS[color]);
      }),
    );
    const ok = el.querySelector<HTMLButtonElement>('[data-a=ok]')!;
    const submit = async () => {
      const num = numIn.value;
      if (!validNum(num)) {
        msg.style.color = '#ff8a8a';
        msg.textContent = 'ゼッケン番号は 0〜999 の数字にしてください';
        return;
      }
      // 名前をまだ登録していなくて空のまま・オンラインがないとき：番号だけ端末に保存する
      if (!online || (!p.name && !input.value.trim())) {
        p.num = num;
        savePlayer(p);
        return o.onDone();
      }
      ok.disabled = true;
      msg.style.color = '#ffd58a';
      msg.textContent = '登録中…';
      try {
        const err = await registerName(p, input.value, color, num);
        if (err) {
          msg.style.color = '#ff8a8a';
          msg.textContent = err;
        } else o.onDone();
      } catch (e) {
        msg.style.color = '#ff8a8a';
        msg.textContent = e instanceof NetworkError ? '通信できませんでした。もう一度ためしてください' : '登録できませんでした';
      }
      ok.disabled = false;
    };
    ok.addEventListener('click', submit);
    for (const i of [input, numIn]) i.addEventListener('keydown', (e) => e.key === 'Enter' && !e.isComposing && submit());
    this.on(el, '[data-a=cancel]', o.onCancel);
    if (!online) msg.textContent = 'オンラインランキングは設定されていません（番号だけ保存できます）';
  }

  // ───────── 引き継ぎコード ─────────
  transfer(o: { player: Player; onDone: () => void }) {
    const p = o.player;
    const code = transferCode(p);
    const el = this.show(`
      <h2>引き継ぎコード</h2>
      <div class="rr-sub">機種変更やブラウザを変えたときに、別の端末で入力すると同じプレイヤーとして続けられます。人に見せないでください</div>
      <div style="font:700 15px ui-monospace,Menlo,monospace;margin:8px 0;word-break:break-all;user-select:all;-webkit-user-select:all">${p.name ? code : '（名前を登録すると使えます）'}</div>
      ${p.name ? '<button class="rr-btn" data-a="copy">コピー</button>' : ''}
      <div style="margin-top:12px;font-weight:700">別の端末のコードを入力</div>
      <input class="rr-input" placeholder="XXXX-XXXX-…" autocapitalize="characters" autocomplete="off" />
      <div class="rr-btns"><button class="rr-btn" data-a="apply">引き継ぐ</button><button class="rr-btn main" data-a="back">もどる</button></div>
      <div class="rr-msg"></div>`);
    const msg = el.querySelector<HTMLElement>('.rr-msg')!;
    this.on(el, '[data-a=copy]', () => {
      void navigator.clipboard?.writeText(code).then(() => (msg.textContent = 'コピーしました'));
    });
    this.on(el, '[data-a=apply]', async () => {
      const v = el.querySelector<HTMLInputElement>('input')!.value;
      msg.style.color = '#ffd58a';
      msg.textContent = '確認中…';
      try {
        const err = await applyTransferCode(p, v);
        msg.style.color = err ? '#ff8a8a' : '#9fe39f';
        msg.textContent = err ?? `「${p.name}」として引き継ぎました`;
      } catch (e) {
        msg.style.color = '#ff8a8a';
        msg.textContent = e instanceof NetworkError ? '通信できませんでした' : '引き継ぎできませんでした';
      }
    });
    this.on(el, '[data-a=back]', o.onDone);
  }
}
