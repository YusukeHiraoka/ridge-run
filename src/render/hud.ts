import { fmtTime } from '../game/race';

// 走行中の画面表示：タイム（大きく）・ベストとの差・速度・自己ベストと次のメダル
// 位置は CSS ピクセルで決めてから dpr を掛ける。タッチ端末の右上のボタン（↺ Ⅱ）や左上のスコアと重ならないようにする

export interface Insets {
  t: number;
  r: number;
  b: number;
  l: number;
}

/** iPhone のノッチなどの safe-area（CSS ピクセル）を読む */
export function readSafeArea(): Insets {
  const el = document.createElement('div');
  el.style.cssText =
    'position:fixed;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(el);
  const cs = getComputedStyle(el);
  const r = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  el.remove();
  return r;
}

const MEDAL_COLOR = { gold: '#f2b81c', silver: '#c3ccd6', bronze: '#c9773a' };
const MEDAL_NAME = { gold: '金', silver: '銀', bronze: '銅' };

export interface HudState {
  time: number;
  best: number | null;
  medals: { gold: number; silver: number; bronze: number };
  speedKmh: number;
  gear: number;
  /** フリップのブーストの残り（0〜1。0なら出さない） */
  boost?: number;
  /** 最後に通ったチェックポイントの区間タイム（age：通ってからの秒数） */
  split: { index: number; total: number; time: number; diff: number | null; age: number } | null;
}

/** 上部の表示（タイム・区間タイム）の下端を返す（画面のピクセル） */
export function drawRaceHud(ctx: CanvasRenderingContext2D, W: number, H: number, dpr: number, safe: Insets, touch: boolean, s: HudState) {
  const cw = W / dpr;
  const ch = H / dpr;
  const k = Math.max(0.85, Math.min(1.5, Math.min(ch, cw) / 400));
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.textBaseline = 'middle';

  // タイムの箱。タッチ端末で右上のボタンにかかるなら、ボタンの下に下げる
  const tw = 150 * k;
  const th = 40 * k;
  const cx = cw / 2;
  const buttonsLeft = cw - 206 - safe.r; // 右上のボタン3つ（⚑ CP・Ⅱ・↺）の左端
  let top = 8 + safe.t;
  // 右に出す「ベスト・メダル」の文字（約110px）まで含めて、ボタンにかかるなら下げる
  if (touch && cx + tw / 2 + 8 * k + 110 * k > buttonsLeft) top = 62 + safe.t;

  const box = (x: number, y: number, w: number, h: number, a = 0.4) => {
    ctx.fillStyle = `rgba(15,22,32,${a})`;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10 * k);
    ctx.fill();
  };
  box(cx - tw / 2, top, tw, th, 0.45);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 ${28 * k}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.fillText(fmtTime(s.time), cx, top + th / 2 + 1);

  // その下：ベストとの差（チェックポイントごとに緑・赤）。通ってすぐは大きく、そのあとは少し薄く残す
  if (s.split) {
    const sp = s.split;
    const y = top + th + 13 * k;
    const head = `CP ${sp.index + 1}/${sp.total}`;
    const diff = sp.diff === null ? fmtTime(sp.time) : `${sp.diff <= 0 ? '−' : '+'}${Math.abs(sp.diff).toFixed(2)}`;
    ctx.globalAlpha = sp.age < 3 ? 1 : 0.6;
    const big = sp.age < 3 ? 1.15 : 1;
    ctx.font = `700 ${12 * k}px sans-serif`;
    const w1 = ctx.measureText(head).width;
    ctx.font = `800 ${16 * k * big}px ui-monospace, Menlo, monospace`;
    const w2 = ctx.measureText(diff).width;
    const x0 = cx - (w1 + w2 + 8 * k) / 2;
    box(x0 - 8 * k, y - 12 * k, w1 + w2 + 24 * k, 24 * k, 0.5);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = `700 ${12 * k}px sans-serif`;
    ctx.fillText(head, x0, y);
    ctx.fillStyle = sp.diff === null ? '#ffffff' : sp.diff <= 0 ? '#5dff8a' : '#ff5a5a';
    ctx.font = `800 ${16 * k * big}px ui-monospace, Menlo, monospace`;
    ctx.fillText(diff, x0 + w1 + 8 * k, y);
    ctx.globalAlpha = 1;
  }

  // 左：速度とギア
  const sw = 102 * k;
  const sx = cx - tw / 2 - 8 * k - sw;
  box(sx, top + 4 * k, sw, th - 8 * k, 0.35);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${18 * k}px sans-serif`;
  ctx.fillText(`${Math.max(0, Math.round(s.speedKmh))}`, sx + sw * 0.48, top + th / 2 + 1);
  ctx.textAlign = 'left';
  ctx.font = `600 ${10 * k}px sans-serif`;
  ctx.fillText(`km/h ${s.gear + 1}速`, sx + sw * 0.52, top + th / 2 + 2);
  // スピード表示の左：ブーストの残りのゲージ（下から減っていく縦の棒）
  if (s.boost && s.boost > 0) {
    const gw = 7 * k;
    const gh = th - 8 * k;
    const gx = sx - gw - 5 * k;
    const gy = top + 4 * k;
    box(gx - 2 * k, gy - 2 * k, gw + 4 * k, gh + 4 * k, 0.45);
    const grad = ctx.createLinearGradient(0, gy + gh, 0, gy);
    grad.addColorStop(0, '#1f8cff');
    grad.addColorStop(1, '#bff8ff');
    ctx.fillStyle = grad;
    ctx.fillRect(gx, gy + gh * (1 - s.boost), gw, gh * s.boost);
  }

  // 右：自己ベストと、まだ間に合うメダル
  const lx = cx + tw / 2 + 8 * k;
  ctx.textAlign = 'left';
  ctx.font = `700 ${11 * k}px sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(`ベスト ${s.best !== null ? fmtTime(s.best) : '--:--.--'}`, lx, top + 11 * k);
  const next = (['gold', 'silver', 'bronze'] as const).find((m) => s.time <= s.medals[m]);
  if (next) {
    ctx.fillStyle = MEDAL_COLOR[next];
    ctx.beginPath();
    ctx.arc(lx + 5 * k, top + 29 * k, 5 * k, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(`${MEDAL_NAME[next]} ${fmtTime(s.medals[next])}`, lx + 14 * k, top + 29 * k);
  }
  ctx.restore();
  // 区間タイムの行（出ていなくても場所を空けておく）の下まで
  return (top + th + 13 * k + 14 * k) * dpr;
}
