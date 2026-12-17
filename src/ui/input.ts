import type { BikeInput } from '../physics/bike';

/** キーボードとスマホのタッチボタンをまとめて、毎ステップの入力にする */
export class Input {
  private keys = new Set<string>();
  private touch = { throttle: false, brake: false, fwd: false, back: false };
  onRestart = () => {};
  onPause = () => {};
  /** タッチ端末か（縦画面の案内を出すかどうかに使う） */
  readonly isTouch = 'ontouchstart' in window || matchMedia('(pointer: coarse)').matches;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyR' && !e.repeat) this.onRestart();
      if (e.code === 'Escape' && !e.repeat) this.onPause();
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    if (this.isTouch) this.buildTouchUI();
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
      .tb { position: fixed; border-radius: 50%; background: rgba(255,255,255,0.18);
        border: 2px solid rgba(255,255,255,0.45); color: rgba(255,255,255,0.9);
        display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 700;
        touch-action: none; -webkit-tap-highlight-color: transparent; z-index: 5; }
      .tb.on { background: rgba(255,200,90,0.55); border-color: rgba(255,230,160,0.9); }
      .tb.sm { border-radius: 14px; width: 56px; height: 44px; font-size: 13px; }
    `;
    document.head.appendChild(css);
    const pad = 'env(safe-area-inset-left, 0px)';
    const padR = 'env(safe-area-inset-right, 0px)';
    const mk = (label: string, style: string, cls = '') => {
      const b = document.createElement('div');
      b.className = 'tb ' + cls;
      b.textContent = label;
      b.style.cssText = style;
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
    hold(mk('アクセル', `right: calc(22px + ${padR}); bottom: 22px; width: 112px; height: 112px;`), 'throttle');
    hold(mk('ブレーキ', `right: calc(148px + ${padR}); bottom: 18px; width: 84px; height: 84px; font-size: 13px;`), 'brake');
    hold(mk('◀ 後傾', `left: calc(20px + ${pad}); bottom: 22px; width: 92px; height: 92px;`), 'back');
    hold(mk('前傾 ▶', `left: calc(126px + ${pad}); bottom: 22px; width: 92px; height: 92px;`), 'fwd');
    const tap = (b: HTMLElement, fn: () => void) =>
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        fn();
      });
    tap(mk('↺', `right: calc(16px + ${padR}); top: 12px;`, 'sm'), () => this.onRestart());
    tap(mk('Ⅱ', `right: calc(82px + ${padR}); top: 12px;`, 'sm'), () => this.onPause());
  }
}
