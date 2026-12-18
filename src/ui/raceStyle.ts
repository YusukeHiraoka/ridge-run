// レースゲームらしいボタン（斜めのプレート）の見た目と動き。タイトル・コース選択・バイクセレクト・ポーズ・リザルト・ランキング・設定で共通。
// ロゴと同じ「太い斜体・黄色→オレンジ→赤のグラデーション・黒い縁取り」を引き継ぐ。
// 動きは transform と opacity が中心（60fpsを保つため）。端末の「視差効果を減らす」がオンなら動きを控える

const EN = '"Barlow Condensed", "Arial Narrow", Impact, sans-serif';
// 日本語：見出しとテープは Dela Gothic One、ボタンなどの小さい文字は読みやすい M PLUS 1p の極太
const JP = '"Dela Gothic One", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
const JPB = '"M PLUS 1p", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif';
const SKEW = 'skewX(-12deg)'; // ロゴの斜体と同じくらいの傾き

/** ホバー（マウスがある端末だけ）・キーボードで選んだとき・指で触れたとき（.hot）に効かせるセレクタ */
const hot = (inner = '') => `.rr-btn.hot${inner}, .rr-kbd .rr-btn:focus${inner}`;
const hover = (inner = '') => `.rr-btn:not(:disabled):hover${inner}`;
/** 両方に同じ宣言を書く（:hover は触る端末では押したあとに残るので、マウスのある端末だけ） */
const both = (inner: string, body: string) => `${hot(inner)} { ${body} }\n@media (hover: hover) { ${hover(inner)} { ${body} } }\n`;

const SPRING = 'cubic-bezier(.3, 1.9, .45, 1)'; // 勢いよく動いて、少し行き過ぎて戻る

export const RACE_CSS = `
.rr-btn { position: relative; overflow: hidden; isolation: isolate; font-family: ${EN.replace(', sans-serif', '')}, ${JPB}; font-weight: 800; font-size: 15px;
  font-synthesis: none; letter-spacing: 0.02em; padding: 9px 22px 9px 20px; color: #fff; border: 1px solid rgba(255,255,255,0.22);
  border-left: 5px solid #ff8a1f; border-radius: 2px; background: rgba(12,18,30,0.74); box-shadow: 0 3px 10px rgba(0,0,0,0.35);
  transform: ${SKEW}; transition: transform .26s ease-out, background-color .15s, color .15s, box-shadow .2s, border-color .15s;
  cursor: pointer; touch-action: manipulation; -webkit-tap-highlight-color: transparent; outline: none; }
.rr-btn.main { background: linear-gradient(180deg, #ff9a2a, #e8452a); border-color: #3a0d0d; border-left-color: #ffe56b; text-shadow: 0 1px 0 #5c0710; }
.rr-btn:disabled { opacity: 0.45; cursor: default; }
/* 表面を走る光の筋 */
.rr-btn::after, .rr-course::after { content: ''; position: absolute; top: -10%; bottom: -10%; left: 0; width: 45%; z-index: 1; pointer-events: none;
  background: linear-gradient(100deg, transparent, rgba(255,255,255,0.85) 50%, transparent); transform: translateX(-130%); opacity: 0; }
${both('', `transform: ${SKEW} translateX(8px) scale(1.04); transition: transform .4s ${SPRING}, background-color .12s, color .12s, box-shadow .2s;
  background: linear-gradient(180deg, #fff36b, #ffb52a 55%, #ff7a1f); color: #1a0b04; border-color: #3a0d0d; border-left-color: #e8202a;
  text-shadow: none; box-shadow: 0 0 0 1px #3a0d0d, 0 4px 18px rgba(255,150,40,0.55);`)}
${both('::after', 'animation: rr-sheen .55s ease-out;')}
.rr-course.hot::after, .rr-kbd .rr-course:focus::after { animation: rr-sheen .55s ease-out; }
@media (hover: hover) { .rr-course:hover::after { animation: rr-sheen .55s ease-out; } }
.rr-btn.press, .rr-course.press, .rr-arrow.press { transform: ${SKEW} translate(6px, 2px) scale(0.94) !important; transition: transform .07s ease-out !important; }
@keyframes rr-sheen { 0% { transform: translateX(-130%); opacity: 1; } 100% { transform: translateX(330%); opacity: 1; } }

/* コース選択のカード・バイクセレクトの矢印も同じ雰囲気に */
.rr-course { position: relative; overflow: hidden; border-radius: 3px !important; border: 1px solid rgba(255,255,255,0.14) !important;
  border-left: 5px solid #ff8a1f !important; background: rgba(12,18,30,0.8) !important; transition: transform .26s ease-out, background-color .15s, border-color .15s;
  -webkit-tap-highlight-color: transparent; outline: none; }
.rr-course.on { border-color: #ffb52a !important; border-left-color: #e8202a !important; box-shadow: 0 0 0 1px #ffb52a inset; }
.rr-course.hot, .rr-kbd .rr-course:focus { transform: translateX(6px); transition: transform .4s ${SPRING}; background: rgba(40,28,14,0.92) !important; border-color: #ffb52a !important; }
@media (hover: hover) { .rr-course:hover { transform: translateX(6px); transition: transform .4s ${SPRING}; background: rgba(40,28,14,0.92) !important; border-color: #ffb52a !important; } }
.rr-course.press { transform: translateX(4px) scale(0.98) !important; }
.rr-arrow { border-radius: 2px !important; transform: ${SKEW}; background: rgba(12,18,30,0.8) !important; border: 1px solid rgba(255,255,255,0.25) !important;
  border-left: 4px solid #ff8a1f !important; transition: transform .26s ease-out, background-color .15s; -webkit-tap-highlight-color: transparent; outline: none; }
.rr-arrow.hot, .rr-kbd .rr-arrow:focus { transform: ${SKEW} scale(1.12); transition: transform .4s ${SPRING}; background: linear-gradient(180deg, #fff36b, #ff9a1f) !important; color: #1a0b04 !important; }
@media (hover: hover) { .rr-arrow:hover { transform: ${SKEW} scale(1.12); transition: transform .4s ${SPRING}; background: linear-gradient(180deg, #fff36b, #ff9a1f) !important; color: #1a0b04 !important; } }

/* パネル：角を立て、上にオレンジの線、見出しは力強い斜体 */
.rr-panel { border-radius: 4px !important; border-top: 4px solid #ff8a1f; background: linear-gradient(180deg, rgba(20,28,44,0.95), rgba(12,18,30,0.95)) !important; }
.rr-panel h2 { font-family: ${JP}; font-weight: 400; font-synthesis: none; font-size: 20px; letter-spacing: 0.04em; transform: ${SKEW};
  background: linear-gradient(#fff36b, #ff9a1f 60%, #ff5a2a); -webkit-background-clip: text; background-clip: text; color: transparent;
  filter: drop-shadow(2px 2px 0 #3a0d0d); }

/* ───────── タイトル ───────── */
.rr-ov.rr-titleov { background: radial-gradient(ellipse 75% 70% at 50% 50%, rgba(6,10,18,0) 35%, rgba(6,10,18,0.6) 100%); }
.rr-title { display: flex; flex-direction: column; align-items: center; width: 100%; height: 100%; box-sizing: border-box; overflow-y: auto;
  padding: max(5vh, 14px) 12px max(3vh, 12px); text-align: center; }
.rr-tlogo { position: relative; }
.rr-tlogo canvas { display: block; max-width: min(92vw, 640px); max-height: 22vh; width: auto; height: auto; filter: drop-shadow(0 6px 10px rgba(0,0,0,0.45)); }
.rr-intro .rr-tlogo canvas { animation: rr-drop .75s cubic-bezier(.3, .0, .5, 1) backwards; }
@keyframes rr-drop {
  0% { transform: translateY(-70vh) scale(1.15); opacity: 0; }
  55% { transform: translateY(0) scale(1.06, 0.86); opacity: 1; }
  72% { transform: translateY(-14px) scale(0.98, 1.04); }
  86% { transform: translateY(0) scale(1.01, 0.98); }
  100% { transform: none; } }
.rr-tdust { position: absolute; left: 50%; bottom: 8%; width: 0; height: 0; pointer-events: none; }
.rr-tdust i { position: absolute; left: -18px; top: -18px; width: 36px; height: 36px; border-radius: 50%; opacity: 0;
  background: radial-gradient(circle, rgba(226,199,159,0.85), rgba(201,165,122,0.4) 55%, transparent 70%);
}
.rr-intro .rr-tdust i { animation: rr-puff 1.1s ease-out .42s backwards; }
@keyframes rr-puff { 0% { transform: translate(0, 0) scale(0.3); opacity: 0.95; } 100% { transform: translate(var(--dx), var(--dy)) scale(2.6); opacity: 0; } }
/* キャッチコピーを載せた斜めのコーステープ */
.rr-tape { margin: 6px 0 4px; padding: 4px 26px; transform: rotate(-3deg) ${SKEW}; color: #1a0b04; font-family: ${JP}; font-weight: 400; font-size: 13px;
  letter-spacing: 0.08em; background:
    repeating-linear-gradient(-45deg, #1a0b04 0 8px, transparent 8px 16px) left / 22px 100% no-repeat,
    repeating-linear-gradient(-45deg, #1a0b04 0 8px, transparent 8px 16px) right / 22px 100% no-repeat, #ffd23f;
  box-shadow: 0 3px 8px rgba(0,0,0,0.45); }
.rr-intro .rr-tape { animation: rr-fade .4s ease-out .6s backwards; }
.rr-tape b { font-family: ${EN}; font-weight: 900; font-size: 15px; margin-right: 8px; letter-spacing: 0.06em; }
.rr-tmenu { margin-top: auto !important; gap: 9px !important; }
.rr-mb { display: flex; align-items: center; gap: 12px; width: min(340px, 86vw) !important; min-height: 50px; padding: 6px 18px 6px 14px; text-align: left; }
.rr-mb .ic { flex: none; width: 28px; height: 28px; position: relative; z-index: 2; }
.rr-mb .ic svg { width: 100%; height: 100%; overflow: visible; }
.rr-mb .lb { display: flex; flex-direction: column; line-height: 1; position: relative; z-index: 2; }
.rr-mb .lb b { font-family: ${EN}; font-weight: 900; font-size: 26px; letter-spacing: 0.04em; }
.rr-mb .lb small { font-family: ${JPB}; font-weight: 800; font-size: 11px; margin-top: 3px; opacity: 0.85; letter-spacing: 0.06em; }
.rr-mb .chev { margin-left: auto; font-family: ${EN}; font-weight: 900; font-size: 26px; line-height: 1; opacity: 0; position: relative; z-index: 2; }
.rr-mb.big { min-height: 62px; }
.rr-mb.big .lb b { font-size: 34px; }
.rr-mb.big .ic { width: 34px; height: 34px; }
.rr-intro .rr-tmenu .rr-mb { animation: rr-slidein .5s ${SPRING} backwards; animation-delay: calc(.62s + var(--i) * .08s); }
@keyframes rr-slidein { 0% { transform: ${SKEW} translateX(-110vw); } 100% { transform: ${SKEW}; } }
@keyframes rr-fade { 0% { opacity: 0; } }
${both(' .chev', 'opacity: 1; animation: rr-chev .7s linear infinite;')}
@keyframes rr-chev { 0% { transform: translateX(-4px); opacity: 0.3; } 50% { opacity: 1; } 100% { transform: translateX(6px); opacity: 0.3; } }
/* アイコンの動き（それぞれ） */
.rr-mb .ic .fl, .rr-mb .ic .tr, .rr-mb .ic .sp, .rr-mb .ic .pg, .rr-mb .ic .gr, .rr-mb .ic .rl { transform-box: fill-box; }
${both(' .fl', 'animation: rr-wave .55s ease-in-out infinite; transform-origin: left center;')}
@keyframes rr-wave { 0%, 100% { transform: skewY(0) scaleX(1); } 25% { transform: skewY(-8deg) scaleX(0.94); } 75% { transform: skewY(7deg) scaleX(1.02); } }
${both(' .tr', 'animation: rr-hop .6s ease-out;')}
${both(' .sp', 'animation: rr-spark .6s ease-out;')}
@keyframes rr-hop { 0% { transform: none; } 35% { transform: translateY(-4px) rotate(-6deg); } 70% { transform: translateY(0) rotate(3deg); } 100% { transform: none; } }
@keyframes rr-spark { 0% { transform: scale(0); opacity: 0; } 40% { transform: scale(1.4) rotate(45deg); opacity: 1; } 100% { transform: scale(0) rotate(90deg); opacity: 0; } }
.rr-mb .sp { opacity: 0; transform-origin: center; }
${both(' .pg', 'animation: rr-flip .38s ease-in-out infinite; transform-origin: left center;')}
@keyframes rr-flip { 0% { transform: scaleX(1); } 50% { transform: scaleX(-0.2); } 100% { transform: scaleX(-1); opacity: 0.3; } }
${both(' .gr', 'animation: rr-spin 1.4s linear infinite; transform-origin: center;')}
${both(' .rl', 'animation: rr-spin 1s linear infinite; transform-origin: center;')}
@keyframes rr-spin { to { transform: rotate(360deg); } }
/* ゼッケンプレート風のプレイヤー名 */
.rr-plate { margin: 14px 0 auto; display: inline-flex; align-items: center; gap: 10px; padding: 6px 16px 6px 10px; border: 2px solid #1a0b04; border-radius: 4px;
  background: linear-gradient(180deg, color-mix(in srgb, var(--pc) 85%, #fff), var(--pc)); color: #fff; transform: ${SKEW}; cursor: pointer;
  box-shadow: 0 3px 0 #1a0b04, 0 6px 14px rgba(0,0,0,0.45); font-family: ${JPB}; font-weight: 900; touch-action: manipulation; outline: none;
  -webkit-tap-highlight-color: transparent; transition: transform .26s ease-out; }
.rr-intro .rr-plate { animation: rr-fade .4s ease-out 1.1s backwards; }
.rr-plate .no { font-family: "Russo One", ${EN}; font-weight: 400; font-size: 26px; line-height: 1; padding: 2px 8px; background: #fff; color: #1a0b04; border-radius: 3px; }
.rr-plate .nm { font-size: 17px; text-shadow: 0 1px 0 rgba(0,0,0,0.6), 0 0 3px rgba(0,0,0,0.5); max-width: 12em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rr-plate .ch { font-size: 10px; opacity: 0.9; text-shadow: 0 1px 2px rgba(0,0,0,0.7); }
.rr-plate.hot, .rr-kbd .rr-plate:focus { transform: ${SKEW} scale(1.06); transition: transform .4s ${SPRING}; }
@media (hover: hover) { .rr-plate:hover { transform: ${SKEW} scale(1.06); transition: transform .4s ${SPRING}; } }
.rr-plate.press { transform: ${SKEW} scale(0.95) !important; transition: transform .07s !important; }
.rr-ver { position: fixed; right: calc(10px + env(safe-area-inset-right)); bottom: calc(6px + env(safe-area-inset-bottom)); font: 700 11px ${EN}; letter-spacing: 0.08em; color: rgba(255,255,255,0.55); }
/* 手前をゆっくり舞う土ぼこり */
.rr-floaty { position: fixed; inset: 0; pointer-events: none; overflow: hidden; z-index: 3; }
.rr-floaty i { position: absolute; border-radius: 50%; background: radial-gradient(circle, rgba(236,214,178,0.55), transparent 70%); animation: rr-float linear infinite; }
@keyframes rr-float { 0% { transform: translate(0, 0); opacity: 0; } 15% { opacity: 1; } 85% { opacity: 1; } 100% { transform: translate(var(--dx), -30vh); opacity: 0; } }
@media (max-width: 480px) { .rr-tape { white-space: nowrap; font-size: 12px; padding: 4px 22px; } .rr-tape b { display: none; } }
/* 大きな画面ではメニューも大きく */
@media (min-height: 700px) and (min-width: 900px) { .rr-mb { width: 400px !important; min-height: 58px; } .rr-mb.big { min-height: 72px; } .rr-mb .lb b { font-size: 30px; } .rr-mb.big .lb b { font-size: 40px; } }
/* 横画面：ロゴ（とテープ・名前）を左、メニューを右に並べる */
@media (orientation: landscape) and (min-aspect-ratio: 5/4) {
  .rr-title { display: grid; grid-template-columns: auto auto; grid-template-rows: 1fr auto auto 1fr; column-gap: 6vw; align-items: center; justify-content: center; padding: 10px 16px; }
  .rr-tlogo { grid-column: 1; grid-row: 2; }
  .rr-tape { grid-column: 1; grid-row: 3; justify-self: center; }
  .rr-plate { grid-column: 1; grid-row: 4; align-self: start; justify-self: center; margin: 14px 0 0; }
  .rr-tmenu { grid-column: 2; grid-row: 1 / span 4; align-self: center; margin: 0 !important; }
  .rr-tlogo canvas { max-width: 46vw; max-height: 34vh; }
  .rr-mb { width: min(330px, 40vw) !important; }
}
@media (orientation: landscape) and (max-height: 430px) {
  .rr-mb { min-height: 38px; padding-top: 2px; padding-bottom: 2px; } .rr-mb.big { min-height: 48px; }
  .rr-mb .lb b { font-size: 22px; } .rr-mb.big .lb b { font-size: 28px; } .rr-mb .lb small { font-size: 10px; margin-top: 1px; }
  .rr-tmenu { gap: 5px !important; }
}

/* 動きを控える設定の端末：登場の演出・飛び跳ね・回転・光の筋を止め、色だけ変える */
@media (prefers-reduced-motion: reduce) {
  .rr-ov *, .rr-ov *::after { animation: none !important; }
  .rr-btn, .rr-course, .rr-arrow, .rr-plate { transition-duration: .01s !important; }
  .rr-floaty { display: none; }
}
`;

/** 動きを控える設定か */
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ───────── アイコン（コードで描く SVG。色は文字の色） ─────────
const svg = (body: string) => `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${body}</svg>`;
let flagCells = '';
for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) if ((r + c) % 2 === 0) flagCells += `<rect x="${5 + c * 4}" y="${3 + r * 4}" width="4" height="4" stroke="none"/>`;
export const ICONS = {
  // チェッカーフラッグ（はためく）
  flag: svg(`<line x1="4" y1="2" x2="4" y2="23" stroke-width="2.2" fill="none"/><g class="fl"><rect x="5" y="3" width="16" height="12" fill="none" stroke-width="1.4"/>${flagCells}</g>`),
  // トロフィー（光って跳ねる）
  trophy: svg(
    `<g class="tr"><path d="M7 3h10v5a5 5 0 0 1-10 0z" stroke="none"/><path d="M7 5H4a3 3 0 0 0 3 5M17 5h3a3 3 0 0 1-3 5" fill="none" stroke-width="1.8"/>` +
      `<rect x="11" y="13" width="2" height="4" stroke="none"/><path d="M8 21h8l-1-4H9z" stroke="none"/></g><path class="sp" d="M19 1l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" stroke="none" fill="#fff"/>`,
  ),
  // 本（ページがめくれる）
  book: svg(`<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1z" fill="none" stroke-width="1.8"/><path d="M12 6c3-2 7-2 10-1v14c-3-1-7-1-10 1z" fill="none" stroke-width="1.8"/><path class="pg" d="M12 6c2.5-1.5 5.5-1.5 8-.8v12.6c-2.5-.7-5.5-.7-8 .8z" stroke="none" opacity="0.55"/>`),
  // 歯車（回る）
  gear: svg(
    `<g class="gr">${Array.from({ length: 8 }, (_, i) => `<rect x="10.5" y="1" width="3" height="5" rx="0.6" stroke="none" transform="rotate(${i * 45} 12 12)"/>`).join('')}` +
      `<circle cx="12" cy="12" r="7" stroke="none"/><circle cx="12" cy="12" r="2.8" fill="#0c121e" stroke="none" class="hole"/></g>`,
  ),
  // メダル（跳ねる）：ミッション
  medal: svg(`<g class="tr"><path d="M7 2h4l2 6H9zM13 2h4l-2 6h-2z" stroke="none" opacity="0.7"/><circle cx="12" cy="15" r="7" stroke="none"/><path d="M12 11l1.2 2.5 2.7.3-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.3z" fill="#0c121e" stroke="none" class="hole"/></g>`),
  // ベル（揺れる）：お知らせ
  bell: svg(`<g class="tr"><path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6z" stroke="none"/><path d="M10 18.5a2 2 0 0 0 4 0z" stroke="none"/></g>`),
  // フィルムのリール（回る）
  reel: svg(
    `<g class="rl"><circle cx="12" cy="12" r="10" stroke="none"/>${[0, 72, 144, 216, 288]
      .map((a) => `<circle cx="${12 + 5.4 * Math.cos((a * Math.PI) / 180)}" cy="${12 + 5.4 * Math.sin((a * Math.PI) / 180)}" r="2.3" fill="#0c121e" stroke="none" class="hole"/>`)
      .join('')}<circle cx="12" cy="12" r="1.4" fill="#0c121e" stroke="none" class="hole"/></g>`,
  ),
};

/** 押せるもの（斜めのプレート・カード・矢印・名前のプレート） */
const PRESSABLE = '.rr-btn, .rr-course, .rr-arrow, .rr-plate';

/**
 * ボタンの押し方：
 * - マウス：乗せたら「カチッ」。押すと縮み、離すと弾んで戻ってから決定（0.17秒待つ）
 * - 指：触れた瞬間にホバーと同じ動き＋「カチッ」＋軽い振動。押し込むと縮み、離すと弾んで戻ってから決定。押したまま外にずらしたら取り消し
 * - キーボード：選んだボタンにホバーと同じ動き（:focus-visible）。Enter はすぐ決定
 */
export function armButtons(ov: HTMLElement, sfx: { hover: () => void; press: (big: boolean) => void }) {
  const wait = () => (reducedMotion() ? 0 : 170);
  let active: HTMLElement | null = null; // 押しているもの
  let pending: HTMLElement | null = null; // 離したあと、決定を待っているもの
  let cancelled: HTMLElement | null = null; // ずらして取り消したもの（このあと来る click は捨てる）
  let busy = false; // 決定を待っているあいだは、ほかの click を受けない
  let bypass = false;
  const target = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>(PRESSABLE);
  const usable = (b: HTMLElement | null) => !!b && !(b as HTMLButtonElement).disabled;

  // キーボードで動かしたら、選んでいるボタンを光らせる。マウス・指を使ったらやめる
  ov.addEventListener('keydown', (e) => {
    if (e.key.startsWith('Arrow') || e.key === 'Tab') ov.classList.add('rr-kbd');
  });
  ov.addEventListener('pointerdown', () => ov.classList.remove('rr-kbd'));
  ov.addEventListener('pointerover', (e) => {
    const b = target(e);
    if (e.pointerType === 'mouse' && usable(b) && !b!.contains(e.relatedTarget as Node)) sfx.hover();
  });
  ov.addEventListener('pointerdown', (e) => {
    const b = target(e);
    if (!usable(b) || e.button > 0) return;
    active = b;
    cancelled = null;
    b!.classList.add('press');
    if (e.pointerType !== 'mouse') {
      b!.classList.add('hot');
      sfx.hover();
      navigator.vibrate?.(8); // 振動できる端末だけ（iPhone は対応していないので何もしない）
    }
  });
  ov.addEventListener('pointermove', (e) => {
    if (!active || e.pointerType === 'mouse') return;
    const r = active.getBoundingClientRect();
    const out = e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8;
    if (out) {
      // 押したまま外にずらした：取り消して元に戻す
      active.classList.remove('press', 'hot');
      cancelled = active;
      active = null;
    }
  });
  const release = (e: PointerEvent, ok: boolean) => {
    const b = active;
    active = null;
    if (!b) return;
    b.classList.remove('press');
    if (ok) pending = b;
    if (e.pointerType !== 'mouse') {
      if (!ok) b.classList.remove('hot');
      else setTimeout(() => b.classList.remove('hot'), wait() + 260);
    }
  };
  ov.addEventListener('pointerup', (e) => release(e, true));
  ov.addEventListener('pointercancel', (e) => {
    if (active) cancelled = active;
    release(e, false);
  });

  // 決定：音を鳴らし、押した直後なら戻る動きを見せてから元の click を通す
  ov.addEventListener(
    'click',
    (e) => {
      if (bypass) return;
      const b = (e.target as HTMLElement).closest<HTMLElement>('button:not(:disabled)');
      if (!b) return;
      const stop = () => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      if (busy || (cancelled && cancelled.contains(b))) {
        cancelled = null;
        return stop();
      }
      sfx.press(b.matches(PRESSABLE));
      if (pending && pending.contains(b) && wait() > 0) {
        stop();
        pending = null;
        busy = true;
        setTimeout(() => {
          busy = false;
          if (!b.isConnected) return; // 待っているあいだに画面が変わった
          bypass = true;
          b.click();
          bypass = false;
        }, wait());
      }
      pending = null;
    },
    true,
  );
}
