import type { BikeInput } from '../physics/bike';

/** キーボードとスマホのタッチボタンをまとめて、毎ステップの入力にする */
export class Input {
  private keys = new Set<string>();
  private touch = { throttle: false, brake: false, fwd: false, back: false };
  onRestart = () => {};
  onPause = () => {};
  /** 直前のチェックポイントに戻る（T キー・⚑ ボタン） */
  onCheckpoint = () => {};
  /** タッチ端末か（縦画面の案内を出すかどうかに使う） */
  readonly isTouch = 'ontouchstart' in window || matchMedia('(pointer: coarse)').matches;
  private throttleBtn: HTMLElement | null = null;

  /** カウントダウンのヒント：アクセルのボタンを光らせる */
  glowThrottle(on: boolean) {
    this.throttleBtn?.classList.toggle('hint', on);
  }

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyR' && !e.repeat) this.onRestart();
      if (e.code === 'KeyT' && !e.repeat) this.onCheckpoint();
      if (e.code === 'Escape' && !e.repeat) this.onPause();
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    if (this.isTouch) this.buildTouchUI();
    preventZoom();
  }

  read(): BikeInput {
    const k = this.keys;
    const fwd = k.has('ArrowUp') || k.has('KeyD') || this.touch.fwd;
    const back = k.has('ArrowDown') || k.has('KeyA') || this.touch.back;
    return {
      throttle: k.has('ArrowRight') || k.has('KeyW') || this.touch.throttle,
      brake: k.has('ArrowLeft') || k.has('KeyS') || this.touch.brake,
      lean: (fwd ? 1 : 0) - (back ? 1 : 0),
    };
  }

  private buildTouchUI() {
    const css = document.createElement('style');
    css.textContent = `
      .tb { position: fixed; border-radius: 50%; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; background: rgba(255,255,255,0.18);
        border: 2px solid rgba(255,255,255,0.45); color: rgba(255,255,255,0.9);
        display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 700;
        touch-action: none; -webkit-tap-highlight-color: transparent; z-index: 5; }
      .tb.on { background: rgba(255,200,90,0.55); border-color: rgba(255,230,160,0.9); }
      .tb.hint { animation: tb-glow .45s ease-in-out infinite alternate; }
      @keyframes tb-glow { from { box-shadow: 0 0 6px 2px rgba(255,214,90,0.5); } to { box-shadow: 0 0 26px 10px rgba(255,214,90,0.95); background: rgba(255,200,90,0.5); border-color: #ffe9a8; } }
      .tb.sm { border-radius: 14px; width: 56px; height: 44px; font-size: 13px; }
      /* タイトルなどの画面を開いているあいだは隠す */
      .rr-menuopen .tb { display: none; }
      /* 幅の狭い縦画面：ブレーキを前傾と重ならないようアクセルの上に置く */
      @media (max-width: 480px) { .tb.brake { right: calc(36px + env(safe-area-inset-right, 0px)) !important; bottom: calc(146px + env(safe-area-inset-bottom, 0px)) !important; } }
    `;
    document.head.appendChild(css);
    // iPhone のノッチや角の丸みにボタンが隠れないよう、safe-area の分だけ内側に置く
    const pad = 'env(safe-area-inset-left, 0px)';
    const padR = 'env(safe-area-inset-right, 0px)';
    const padB = 'env(safe-area-inset-bottom, 0px)';
    const padT = 'env(safe-area-inset-top, 0px)';
    const mk = (label: string, style: string, cls = '') => {
      const b = document.createElement('div');
      b.className = 'tb ' + cls;
      b.textContent = label;
      b.style.cssText = style;
      // ボタンを素早く連打しても、iOS がダブルタップ拡大や長押しメニューにしないように
      b.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      document.body.appendChild(b);
      return b;
    };
    const hold = (b: HTMLElement, key: 'throttle' | 'brake' | 'fwd' | 'back') => {
      const set = (v: boolean) => {
        this.touch[key] = v;
        b.classList.toggle('on', v);
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        set(true);
      });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => set(false));
    };
    hold((this.throttleBtn = mk('アクセル', `right: calc(22px + ${padR}); bottom: calc(22px + ${padB}); width: 112px; height: 112px;`)), 'throttle');
    hold(mk('ブレーキ', `right: calc(148px + ${padR}); bottom: calc(18px + ${padB}); width: 84px; height: 84px; font-size: 13px;`, 'brake'), 'brake');
    hold(mk('◀ 後傾', `left: calc(20px + ${pad}); bottom: calc(22px + ${padB}); width: 92px; height: 92px;`), 'back');
    hold(mk('前傾 ▶', `left: calc(126px + ${pad}); bottom: calc(22px + ${padB}); width: 92px; height: 92px;`), 'fwd');
    const tap = (b: HTMLElement, fn: () => void) =>
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        fn();
      });
    tap(mk('↺', `right: calc(16px + ${padR}); top: calc(12px + ${padT});`, 'sm'), () => this.onRestart());
    tap(mk('Ⅱ', `right: calc(82px + ${padR}); top: calc(12px + ${padT});`, 'sm'), () => this.onPause());
    // 直前のチェックポイントに戻る（旗の印で、↺ の最初からやり直しと見分ける）
    tap(mk('⚑ CP', `right: calc(148px + ${padR}); top: calc(12px + ${padT}); color: #9cf2a8; border-color: rgba(156,242,168,0.7);`, 'sm'), () => this.onCheckpoint());
  }
}

/** ダブルタップ・ピンチでページが拡大されないようにする（iOS Safari は user-scalable=no を無視するため） */
function preventZoom() {
  const stop = (e: Event) => e.preventDefault();
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(ev, stop, { passive: false });
  // 2本指で触ったらピンチ拡大させない
  document.addEventListener('touchmove', (e) => e.touches.length > 1 && e.preventDefault(), { passive: false });
  // 素早い2回目のタップ（ダブルタップ拡大）を止める。ゲームの入力は pointer イベントなので影響しない
  let lastEnd = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const now = e.timeStamp;
      if (now - lastEnd < 350) e.preventDefault();
      lastEnd = now;
    },
    { passive: false },
  );
}
