// ホーム画面用のアイコンを、コードで描いて PNG に書き出す（ビルド前に実行。画像ファイルは置かない）
// 夕焼けの空・尾根のシルエット・バイクを、4倍の大きさで描いてから縮めてなめらかにする。
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');
const SS = 4; // 縮める前の倍率

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

function draw(size) {
  const N = size * SS;
  const px = new Float32Array(N * N * 3);
  const set = (x, y, c) => {
    const i = (y * N + x) * 3;
    px[i] = c[0];
    px[i + 1] = c[1];
    px[i + 2] = c[2];
  };
  // 座標は 0〜1 で指定する
  const box = (x0, y0, x1, y1, inside, c) => {
    const ax = Math.max(0, Math.floor(x0 * N)), bx = Math.min(N - 1, Math.ceil(x1 * N));
    const ay = Math.max(0, Math.floor(y0 * N)), by = Math.min(N - 1, Math.ceil(y1 * N));
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) if (inside((x + 0.5) / N, (y + 0.5) / N)) set(x, y, c);
  };
  const circle = (cx, cy, r, c) => box(cx - r, cy - r, cx + r, cy + r, (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r, c);
  const ring = (cx, cy, r, w, c) =>
    box(cx - r, cy - r, cx + r, cy + r, (x, y) => Math.abs(Math.hypot(x - cx, y - cy) - (r - w / 2)) <= w / 2, c);
  const line = (x0, y0, x1, y1, w, c) => {
    const dx = x1 - x0, dy = y1 - y0, L = dx * dx + dy * dy;
    box(Math.min(x0, x1) - w, Math.min(y0, y1) - w, Math.max(x0, x1) + w, Math.max(y0, y1) + w, (x, y) => {
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / L));
      return Math.hypot(x - x0 - dx * t, y - y0 - dy * t) <= w / 2;
    }, c);
  };
  // 下側を高さの関数 h(x) で塗る（尾根・地面）
  const ground = (h, c) => box(0, 0, 1, 1, (x, y) => y >= h(x), c);

  // 空：上は紺、下は夕焼けのオレンジ
  const top = hex('#1b2a3a'), mid = hex('#7a4a6a'), low = hex('#f39a4a');
  for (let y = 0; y < N; y++) {
    const t = y / N;
    const a = t < 0.55 ? top : mid, b = t < 0.55 ? mid : low, k = t < 0.55 ? t / 0.55 : (t - 0.55) / 0.45;
    const c = a.map((v, i) => v + (b[i] - v) * k);
    for (let x = 0; x < N; x++) set(x, y, c);
  }
  circle(0.7, 0.42, 0.15, hex('#ffd36b'));
  ground((x) => 0.6 - 0.12 * Math.sin(x * 5.2 + 0.4) - 0.05 * Math.sin(x * 13), hex('#3c4f66'));
  ground((x) => 0.8 - 0.06 * Math.sin(x * 4 + 2.1), hex('#5b3a24'));
  ground((x) => 0.84 - 0.06 * Math.sin(x * 4 + 2.1), hex('#3d2616'));

  // バイク（少し前上がりでジャンプしているところ）
  const tilt = -0.18, cx = 0.5, cy = 0.6;
  const P = (x, y) => [cx + (x - cx) * Math.cos(tilt) - (y - cy) * Math.sin(tilt), cy + (x - cx) * Math.sin(tilt) + (y - cy) * Math.cos(tilt)];
  const [rx, ry] = P(0.31, 0.66), [fx, fy] = P(0.7, 0.66);
  const dark = hex('#14161c'), orange = hex('#ff7a1a'), white = hex('#f4f1ea');
  ring(rx, ry, 0.12, 0.045, dark);
  ring(fx, fy, 0.12, 0.045, dark);
  const seg = (a, b, w, c) => line(...P(...a), ...P(...b), w, c);
  seg([0.31, 0.66], [0.47, 0.56], 0.04, dark); // スイングアーム
  seg([0.7, 0.66], [0.6, 0.44], 0.035, white); // フロントフォーク
  seg([0.44, 0.5], [0.62, 0.48], 0.07, orange); // タンク
  seg([0.33, 0.49], [0.46, 0.5], 0.05, orange); // シート
  seg([0.47, 0.56], [0.6, 0.47], 0.05, dark); // フレーム
  seg([0.57, 0.42], [0.65, 0.41], 0.03, dark); // ハンドル
  // ライダー
  seg([0.44, 0.47], [0.5, 0.33], 0.07, white); // 胴
  seg([0.5, 0.35], [0.6, 0.42], 0.035, white); // 腕
  seg([0.44, 0.48], [0.52, 0.53], 0.045, dark); // もも
  seg([0.52, 0.53], [0.47, 0.6], 0.04, dark); // すね
  const [hx, hy] = P(0.52, 0.28);
  circle(hx, hy, 0.06, orange); // ヘルメット
  line(...P(0.53, 0.27), ...P(0.58, 0.29), 0.03, dark); // ゴーグル

  // 縮める（SS×SS の平均）
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      for (let j = 0; j < SS; j++)
        for (let i = 0; i < SS; i++) {
          const k = ((y * SS + j) * N + x * SS + i) * 3;
          acc[0] += px[k];
          acc[1] += px[k + 1];
          acc[2] += px[k + 2];
        }
      const o = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = Math.round(acc[c] / (SS * SS));
      out[o + 3] = 255;
    }
  return out;
}

// ── PNG の書き出し ──
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // ビット深度
  ihdr[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(OUT, { recursive: true });
for (const size of [180, 192, 512]) writeFileSync(join(OUT, `icon-${size}.png`), png(size, draw(size)));
console.log('アイコンを書き出しました:', OUT);
