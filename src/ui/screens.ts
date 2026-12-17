import { fmtTime, type Medal } from '../game/race';
import { loadRecords, type RunRecord } from '../game/records';
import { BIKES, bikeName, bikeOwned, bikeBars } from '../data/bikes';
import { BIKE_IDS, type BikeId } from '../config/tuning';
import { GEO } from '../physics/bike';
import { drawBike, type BikePose } from '../render/draw';
import { Rider } from '../render/rider';
import { loadBikeBest } from '../game/race';
import { PLAYER_COLORS, registerName, transferCode, applyTransferCode, type Player } from '../net/player';
import { courseRankingWithMe, overallRankingWithMe, type RankRow } from '../net/ranking';
import { online, NetworkError } from '../net/supabase';
import { COURSES } from '../data/courses';
import { settings, saveSettings } from '../game/settings';

// タイトル・リザルト・記録・ランキング・名前登録・引き継ぎの画面（HTMLで重ねる。文字入力とスクロールのため）

const css = `
.rr-ov { position: fixed; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center;
  background: rgba(8,12,20,0.55); touch-action: pan-y; font-family: inherit; color: #f3f6fa;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
.rr-panel { background: rgba(18,26,40,0.94); border-radius: 16px; padding: 14px 18px; width: min(560px, 92vw);
  max-height: 92%; overflow-y: auto; box-shadow: 0 10px 40px rgba(0,0,0,0.4); text-align: center; -webkit-overflow-scrolling: touch; }
.rr-panel h2 { margin: 2px 0 8px; font-size: 18px; }
.rr-btns { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 10px; }
.rr-btn { font: inherit; font-weight: 800; font-size: 15px; border: 0; border-radius: 10px; padding: 9px 16px; color: #fff;
  background: #33465f; cursor: pointer; touch-action: manipulation; }
.rr-btn.main { background: #ff8a1f; }
.rr-btn:disabled { opacity: 0.5; }
.rr-time { font: 800 40px ui-monospace, Menlo, monospace; letter-spacing: 1px; }
.rr-sub { color: rgba(255,255,255,0.7); font-size: 12px; }
.rr-msg { min-height: 18px; font-size: 13px; font-weight: 700; margin-top: 6px; }
.rr-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.rr-table th { color: rgba(255,255,255,0.6); font-weight: 600; font-size: 11px; padding: 3px 4px; }
.rr-table td { padding: 5px 4px; border-top: 1px solid rgba(255,255,255,0.08); white-space: nowrap; }
.rr-table td.n { text-align: left; max-width: 9em; overflow: hidden; text-overflow: ellipsis; }
.rr-table tr.me td { background: rgba(255,200,80,0.22); font-weight: 800; }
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
.rr-tabs .rr-btn.on { background: #2f7bff; }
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
.rr-menu .rr-btn { width: min(320px, 82vw); min-height: 46px; font-size: 17px; transition: transform 0.12s, box-shadow 0.12s, background 0.12s; }
.rr-menu .rr-btn:hover, .rr-menu .rr-btn:focus-visible { transform: scale(1.05); box-shadow: 0 0 0 2px #ffd58a, 0 0 18px rgba(255,180,60,0.55); outline: none; }
.rr-slider { display: grid; grid-template-columns: 7em 1fr 3em; gap: 8px; align-items: center; width: min(360px, 90%); margin: 8px auto; text-align: left; font-weight: 700; }
.rr-slider input { width: 100%; accent-color: #ff8a1f; }
@media (max-height: 420px) { .rr-menu { gap: 6px; } .rr-menu .rr-btn { min-height: 40px; font-size: 15px; } }
@media (max-height: 420px) { .rr-time { font-size: 32px; } .rr-logo { font-size: 42px; } .rr-panel { padding: 10px 14px; } }
`;

const MEDAL_BG: Record<Exclude<Medal, null>, string> = {
  gold: 'radial-gradient(circle at 35% 35%, #fff4b0, #f2b81c 60%, #8a5a00)',
  silver: 'radial-gradient(circle at 35% 35%, #ffffff, #c3ccd6 60%, #5c6670)',
  bronze: 'radial-gradient(circle at 35% 35%, #ffd7b0, #c9773a 60%, #5e300e)',
};
const MEDAL_NAME = { gold: '金', silver: '銀', bronze: '銅' };

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 文字を HTML として安全に入れる */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export class Screens {
  private root: HTMLDivElement | null = null;
  /** 画面が開いている間はゲームを止める・キー操作をゲームに渡さない */
  get open() {
    return this.root !== null;
  }

  constructor() {
    const st = document.createElement('style');
    st.textContent = css;
    document.head.appendChild(st);
  }

  close() {
    this.root?.remove();
    this.root = null;
  }

  private show(html: string) {
    this.close();
    const ov = document.createElement('div');
    ov.className = 'rr-ov';
    ov.innerHTML = `<div class="rr-panel">${html}</div>`;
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
        e.preventDefault();
      }
    });
    btns()[0]?.focus();
  }

  // ───────── ポーズ ─────────
  pause(o: { onResume: () => void; onCheckpoint: () => void; onRestart: () => void; onSettings: () => void; onTitle: () => void; canCheckpoint: boolean }) {
    const el = this.show(`
      <h2>ポーズ</h2>
      <div class="rr-menu">
        <button class="rr-btn main" data-a="resume">再開</button>
        <button class="rr-btn" data-a="cp" ${o.canCheckpoint ? '' : 'disabled'}>チェックポイントに戻る</button>
        <button class="rr-btn" data-a="restart">リスタート（最初から）</button>
        <button class="rr-btn" data-a="settings">設定</button>
        <button class="rr-btn" data-a="title">タイトルに戻る</button>
      </div>`);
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
    course: string;
    best: number | null;
    player: Player;
    onStart: () => void;
    onRanking: () => void;
    onName: () => void;
    onTransfer: () => void;
    onSettings: () => void;
    onCourse: () => void;
  }) {
    const p = o.player;
    const el = this.show(`
      <p class="rr-logo">RIDGE RUN</p>
      <div class="rr-sub">オフロードバイク・タイムアタック</div>
      <div style="margin:10px 0 2px;font-weight:700">コース「${esc(o.course)}」 <button class="rr-btn" data-a="course" style="padding:4px 10px;font-size:12px">コースを選ぶ</button></div>
      <div class="rr-sub">自己ベスト ${o.best === null ? '--:--.--' : fmtTime(o.best)}</div>
      <div class="rr-sub" style="margin-top:4px">${p.name ? `プレイヤー名：<span class="rr-dot" style="background:${PLAYER_COLORS[p.color]}"></span>${esc(p.name)}${p.provisional ? '（仮・次に通信できたときに確認）' : ''}` : 'プレイヤー名：未登録'}</div>
      <div class="rr-btns">
        <button class="rr-btn main" data-a="start">スタート</button>
        <button class="rr-btn" data-a="rank">ランキング</button>
        <button class="rr-btn" data-a="name">${p.name ? '名前・色を変える' : 'プレイヤー名を登録'}</button>
        <button class="rr-btn" data-a="transfer">引き継ぎコード</button>
        <button class="rr-btn" data-a="settings">設定</button>
      </div>
      ${'ontouchstart' in window ? '' : '<div class="rr-sub" style="margin-top:8px">キーボード：→ アクセル ／ ← ブレーキ ／ ↑↓ 体重移動 ／ T チェックポイントに戻る ／ R 最初から</div>'}`);
    this.on(el, '[data-a=start]', o.onStart);
    this.on(el, '[data-a=rank]', o.onRanking);
    this.on(el, '[data-a=name]', o.onName);
    this.on(el, '[data-a=transfer]', o.onTransfer);
    this.on(el, '[data-a=settings]', o.onSettings);
    this.on(el, '[data-a=course]', o.onCourse);
    el.querySelector<HTMLElement>('[data-a=start]')?.focus();
  }

  // ───────── バイクセレクト ─────────
  bikes(o: { course: string; current: BikeId; onShow: (id: BikeId) => void; onPick: (id: BikeId) => void; onBack: () => void }) {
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
      go.disabled = !owned;
      go.textContent = owned ? 'このバイクで走る' : 'まだ選べません';
      since = 0;
      o.onShow(id);
    };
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
      drawBike(c, pose, rider.update(dt, 0, 0), 0, BIKES[BIKE_IDS[i]].look);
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
  settings(o: { onReset?: () => void; onBack: () => void; done?: boolean }) {
    const slider = (key: 'volume' | 'shake', label: string) =>
      `<label class="rr-slider">${label}<input type="range" min="0" max="100" step="5" data-k="${key}" value="${Math.round(settings[key] * 100)}"><span>${Math.round(settings[key] * 100)}%</span></label>`;
    const el = this.show(`
      <h2>設定</h2>
      ${slider('volume', '音量')}
      ${slider('shake', 'カメラの揺れ')}
      ${
        o.onReset
          ? `<div class="rr-sub" style="margin-top:10px">この端末の記録をリセット：自己ベスト・ゴースト・記録一覧・送信待ちのタイムを消します。<br>プレイヤー名・色・引き継ぎコードと、オンラインのランキングは消えません</div>
      ${o.done ? '<div class="rr-msg ok">この端末の記録をリセットしました</div>' : ''}`
          : ''
      }
      <div class="rr-menu">
        <button class="rr-btn main" data-a="back">もどる</button>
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
    this.on(el, '[data-a=back]', o.onBack);
    const reset = o.onReset;
    if (reset) this.on(el, '[data-a=reset]', () => this.confirmReset({ ...o, onReset: reset }));
    this.menuKeys(el, o.onBack);
  }

  /** 本当に消すか確かめる（元に戻せないので、初期の選択は「やめる」） */
  private confirmReset(o: { onReset: () => void; onBack: () => void }) {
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
    msg?: string; // 最初に出しておく一言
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
      <div class="rr-btns">
        <button class="rr-btn main" data-a="retry">もう一度</button>
        <button class="rr-btn" data-a="send" ${online ? '' : 'disabled'}>ランキングに送信</button>
        <button class="rr-btn" data-a="rec">記録を見る</button>
        <button class="rr-btn" data-a="title">タイトルへ</button>
      </div>
      <div class="rr-msg"></div>`);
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
  ranking(o: { course: string; courseName: string; player: Player; onBack: () => void; tab?: 'course' | 'overall' }) {
    const tab = o.tab ?? 'course';
    const el = this.show(`
      <h2>ランキング</h2>
      <div class="rr-tabs">
        <button class="rr-btn ${tab === 'course' ? 'on' : ''}" data-a="course">${esc(o.courseName)}</button>
        <button class="rr-btn ${tab === 'overall' ? 'on' : ''}" data-a="overall">総合（全コースの合計）</button>
      </div>
      <div class="rr-ctitle">${tab === 'course' ? `コース「${esc(o.courseName)}」` : '総合ランキング'}</div>
      <div class="body"><div class="rr-sub">読み込み中…</div></div>
      <div class="rr-btns"><button class="rr-btn main" data-a="back">もどる</button></div>`);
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
          `<td>${r.rank}</td><td class="n"><span class="rr-dot" style="background:${PLAYER_COLORS[r.color] ?? '#fff'}"></span>${esc(r.name)}</td>`;
        const mine = (r: RankRow) => (r.player_id === o.player.id ? 'me' : '');
        // コース別：順位・名前・タイム・スコア・バイク・日付
        const courseLine = (r: RankRow) =>
          `<tr class="${mine(r)}">${who(r)}<td>${fmtTime(r.time_ms / 1000)}</td><td>${Number(r.score).toLocaleString()}</td><td>${esc(bikeName(r.bike_id))}</td><td>${fmtDate(r.created_at)}</td></tr>`;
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
      })
      .catch((e) => {
        if (this.root !== el) return;
        body.innerHTML = `<div class="rr-sub">${e instanceof NetworkError ? '通信できませんでした。電波のよいところでもう一度開いてください' : 'ランキングを読み込めませんでした'}</div>`;
      });
  }

  // ───────── 名前と色の登録・変更 ─────────
  register(o: { player: Player; onDone: () => void; onCancel: () => void; note?: string; okLabel?: string }) {
    const p = o.player;
    let color = p.color;
    const el = this.show(`
      <h2>${p.name && !p.provisional ? '名前・色を変える' : 'プレイヤー名の登録'}</h2>
      ${o.note ? `<div style="margin-bottom:6px;font-weight:700;color:#ffd58a">${esc(o.note)}</div>` : ''}
      <input class="rr-input" maxlength="12" placeholder="名前（1〜12文字）" value="${esc(p.name ?? '')}" />
      <div class="rr-colors">${PLAYER_COLORS.map((c, i) => `<button data-c="${i}" style="background:${c}" class="${i === color ? 'on' : ''}" aria-label="色${i + 1}"></button>`).join('')}</div>
      <div class="rr-sub">名前はあとから変更できます。ランキングで同じ名前は使えません</div>
      <div class="rr-btns"><button class="rr-btn main" data-a="ok">${esc(o.okLabel ?? '登録する')}</button><button class="rr-btn" data-a="cancel">やめる</button></div>
      <div class="rr-msg"></div>`);
    const input = el.querySelector<HTMLInputElement>('input')!;
    const msg = el.querySelector<HTMLElement>('.rr-msg')!;
    el.querySelectorAll<HTMLButtonElement>('[data-c]').forEach((b) =>
      b.addEventListener('click', () => {
        color = Number(b.dataset.c);
        el.querySelectorAll('[data-c]').forEach((x) => x.classList.toggle('on', x === b));
      }),
    );
    const ok = el.querySelector<HTMLButtonElement>('[data-a=ok]')!;
    const submit = async () => {
      ok.disabled = true;
      msg.style.color = '#ffd58a';
      msg.textContent = '登録中…';
      try {
        const err = await registerName(p, input.value, color);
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
    input.addEventListener('keydown', (e) => e.key === 'Enter' && !e.isComposing && submit());
    this.on(el, '[data-a=cancel]', o.onCancel);
    if (!online) {
      ok.disabled = true;
      msg.textContent = 'オンラインランキングは設定されていません';
    }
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
