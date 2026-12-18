// コースの難易度テスト（物理だけのシミュレーション。画面・音は使わない）
//  1. アクセル押しっぱなしだけでは、ゴールできないか、できても銅メダルのタイムに届かない（クラッシュ回数も記録）
//  2. 障害物ごとに「正しい操作」の入力パターンでクリアできる（クリア不可能な障害物がない）
//     さらに、その障害物のコツ（前傾・後傾・アクセルの加減・ブレーキ）を抜くと、転ぶか遅くなることを確かめる
//  3. 正しい操作でスタートからゴールまでノークラッシュで、金メダルのタイムで走りきれる
//  5. すべてのチェックポイントから止まった状態で再開して、正しい操作でその先の障害物をクリアできる（詰む場所がない）。
//     少し遅めの人（目標の速さの8割）でもクリアできることを確かめ、助走の足りない場所を見つける
// 操作はプレイヤーと同じデジタル入力（アクセル・ブレーキ・前傾/後傾 を押す/離す）だけを使う。
//
// 実行: npm run test:course
// COURSE=forest でコース2（けものみちの森）、COURSE=desert でコース3（夕陽の砂丘ラリー）を走らせる（コースによらない確認 4・6〜9 は尾根の試練のときだけ）
// BIKE=mx / enduro でそのバイクで 1〜9 を走らせる（10 では3台を比べる）
// 調整用: ONLY=<障害物id> で1つだけ走らせる。NAIVE=1 で押しっぱなし、TECH='{"speed":8}' でコツの値を上書き、TRACE=1 で経過を表示

import { Game, STEP, CROSS_TIME } from '../src/game/game';
import { testCourse, courseId, type Obstacle } from '../src/data/courses/test';
import { forestCourse } from '../src/data/courses/forest';
import { desertCourse } from '../src/data/courses/desert';
import { pruneOldVersions, resetLocalRecords } from '../src/game/localData';
import type { BikeInput } from '../src/physics/bike';
import { T, BIKE_IDS, type BikeId } from '../src/config/tuning';
import { judgeAir, scoreAir } from '../src/game/tricks';
import { Race, ghostTimeAtX, GHOST_STRIDE, GHOST_EVERY } from '../src/game/race';
import fs from 'node:fs';
import path from 'node:path';
import { CPU_LEVELS, cpuFile, cpuTimeOk, packGhost, unpackGhost, type CpuFile } from '../src/game/cpu';
import { state, landingSlope, skilledFor, TECH, Autopilot, FLIP_RUNS, type Technique } from '../src/game/autopilot';

const course = process.env.COURSE === 'forest' ? forestCourse : process.env.COURSE === 'desert' ? desertCourse : testCourse;

// CPUライダーの走り：このコースの 強さ×バイク がそろっていて、タイムが強さの範囲に入っているか（コースを変えたら npm run cpu で作り直す。
// コースを作っている途中は SKIPCPU=1 で飛ばせる）
if (!process.env.SKIPCPU) {
  const ng: string[] = [];
  for (const level of CPU_LEVELS)
    for (const bike of BIKE_IDS) {
      const f = path.join('public', cpuFile(course.id, level, bike));
      if (!fs.existsSync(f)) {
        ng.push(`${f} がない`);
        continue;
      }
      const d = JSON.parse(fs.readFileSync(f, 'utf8')) as CpuFile;
      const g = unpackGhost(d.ghost);
      const frames = g.length / GHOST_STRIDE;
      if (!cpuTimeOk(course, level, d.time)) ng.push(`${f} のタイム ${d.time.toFixed(2)}秒が強さの範囲の外`);
      if (Math.abs(frames * STEP * GHOST_EVERY - d.time) > 0.2) ng.push(`${f} のゴーストの長さがタイムと合わない`);
    }
  // 間引いて戻すと、偶数コマは元のまま・奇数コマはあいだになる
  const src = new Float32Array(5 * GHOST_STRIDE).map((_, i) => Math.floor(i / GHOST_STRIDE) * 0.5);
  const back = unpackGhost(packGhost(src));
  if (back.length !== src.length || back[GHOST_STRIDE] !== 0.5 || back[4 * GHOST_STRIDE] !== 2) ng.push('ゴーストの間引き・補間がおかしい');
  if (ng.length) throw new Error('CPUライダー：' + ng.join(' / '));
  console.log('CPUライダーの走り：OK');
}
// 1〜9 を走らせるバイク（BIKE=mx / enduro / trail）。10 では3台すべてを比べる
const BIKE = (process.env.BIKE ?? 'trail') as BikeId;
// 調整用：OVR='{"mx_power":1.2}' で調整値を上書きして走らせる
Object.assign(T, JSON.parse(process.env.OVR ?? '{}'));

// 勝負の相手との差に使う「ゴーストが x に着いた時刻」の確かめ（x = 2×(コマ番号+1) で進む作りもののゴースト）
{
  const g = new Float32Array(10 * GHOST_STRIDE);
  for (let i = 0; i < 10; i++) g[i * GHOST_STRIDE] = 2 * (i + 1);
  const dt = STEP * GHOST_EVERY;
  const near = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-9);
  if (!near(ghostTimeAtX(g, 2), dt) || !near(ghostTimeAtX(g, 5), 2.5 * dt) || !near(ghostTimeAtX(g, 21), null)) throw new Error('ghostTimeAtX がおかしい');
}
const HZ = 1 / STEP;

/** その障害物のコツを1つ抜いた操作（抜くと失敗するなら、そのコツは必要） */
const WITHOUT: Record<string, [string, Partial<Technique>]> = {
  climb: ['前傾もアクセルを緩めるのもしない', { forbid: ['forward', 'ease'], speed: 99 }],
  drop: ['後傾しない', { forbid: ['back'] }],
  whoops: ['速さを抑えない（全開）', { speed: 99 }],
  downjump: ['空中で前傾しない', { forbid: ['forward'] }],
  logs: ['前輪を上げない', { wheelie: null }],
  mudclimb: ['アクセルを加減しない', { gentle: false }],
  stepup: ['前輪を上げない', { wheelie: null }],
  kicker: ['後傾しない', { forbid: ['back'] }],
  triple: ['ブレーキを使わない（全開）', { speed: 99, forbid: ['brake'] }],
  logzone: ['前輪を上げない', { wheelie: null }],
  rocks: ['速さを抑えない（全開）', { speed: 99 }],
  bigjump: ['ブレーキを使わない（全開）', { speed: 99, forbid: ['brake'] }],
  'f-roots': ['前輪を上げない', { wheelie: null }],
  'f-mudpit': ['アクセルを加減しない', { gentle: false, speed: 99 }],
  'f-ruts': ['速さを抑えない（全開）', { speed: 99, gentle: false }],
  'f-fallen': ['前輪を上げない', { wheelie: null }],
  'f-stream': ['前輪を上げない', { wheelie: null }],
  'f-trail': ['速さを抑えない（全開）', { speed: 99 }],
  'f-mudclimb': ['アクセルを加減しない', { gentle: false }],
  'f-gully': ['空中で車体を合わせない', { forbid: ['forward', 'back'] }],
  'f-rockroot': ['前輪を上げない', { wheelie: null }],
  'f-logstep': ['前輪を上げない', { wheelie: null }],
  'f-double': ['ブレーキを使わない（全開）', { speed: 99, forbid: ['brake'] }],
  'f-final': ['速さを抑えない（全開）', { speed: 99 }],
  'd-dunes': ['アクセルを加減しない', { gentle: false, speed: 99 }],
  'd-climb': ['アクセルを加減しない', { gentle: false }],
  'd-quicksand': ['ゆっくり（時速15km）で入る', { speed: 4, minPitch: 0.3 }],
  'd-rocks': ['速さを抑えない（全開）', { speed: 99 }],
  'd-wash': ['前輪を上げない', { wheelie: null }],
  'd-ruins': ['前輪を上げない', { wheelie: null }],
  'd-ripples': ['速さを抑えない（全開）', { speed: 99, gentle: false }],
  'd-bigdune': ['ブレーキを使わない（全開）', { speed: 99, forbid: ['brake'] }],
  'd-final': ['アクセルを加減しない', { gentle: false, speed: 99 }],
};

const skilled = (g: Game, tech: Technique, marks: number[]) => skilledFor(course, g, tech, marks);

const fullThrottle = (): BikeInput => ({ throttle: true, brake: false, lean: 0 });

/** 初心者：正しい操作を知っているが、少し遅めで、空中では大きくずれたときしか車体の角度を直さない（細かく合わせられない） */
function beginnerAuto(g: Game) {
  const x = g.bike.chassis.getPosition().x;
  let o: Obstacle | null = null;
  for (const ob of course.obstacles) if (ob.at <= x + 12) o = ob;
  const t = TECH[o ? o.id : 'start'];
  const inp = skilled(g, { ...t, speed: t.speed * 0.85 }, o ? o.marks : []);
  const air = g.bike.rearContacts === 0 && g.bike.frontContacts === 0;
  if (!air) return inp;
  const s = state(g);
  return Math.abs(landingSlope(g, s) - s.a) > 0.35 ? inp : { ...inp, lean: 0 };
}

/** 今いる区間のコツで走る。人が先を見て準備するように、次の障害物の12m手前から切り替える */
function skilledAuto(g: Game) {
  const x = g.bike.chassis.getPosition().x;
  let o: Obstacle | null = null;
  for (const ob of course.obstacles) if (ob.at <= x + 12) o = ob;
  return skilled(g, TECH[o ? o.id : 'start'], o ? o.marks : []);
}

// ───────── 走らせる ─────────

interface Result {
  ok: boolean;
  x: number;
  time: number;
  reason?: string;
  section?: string;
  stumbles: number; // 乱れた着地（転ばないタイムロス）の回数
}

const sectionName = (g: Game) => (g.checkpoint >= 0 ? course.obstacles[g.checkpoint].name : 'スタート直後');

/** from から until まで走らせる。最初のクラッシュで止める */
function run(_: Game, from: number, until: number, control: (g: Game) => BikeInput, maxTime = 40, bike: BikeId = BIKE): Result {
  const g = new Game(course, bike); // 毎回まっさらな世界で走らせる（前の走りの影響を残さない）
  if (from !== course.start) {
    g.respawn(from);
    g.checkpoint = course.obstacles.findIndex((o) => o.at === from);
  }
  let stumbles = 0;
  for (let i = 0; i < maxTime * HZ; i++) {
    const inp = control(g);
    g.step(inp);
    if (process.env.TRACE && i % 6 === 0) {
      const s = state(g);
      console.log(`${(i / HZ).toFixed(2)} x=${s.x.toFixed(1)} v=${s.v.toFixed(1)} 傾き=${(s.pitch * 57.3).toFixed(0)}° ${s.rearG ? '後' : '-'}${s.frontG ? '前' : '-'} ${JSON.stringify(inp)}`);
    }
    for (const e of g.events) {
      if (process.env.AIR && e.type === 'air') console.log(`air x=${g.bike.chassis.getPosition().x.toFixed(0)} t=${e.time.toFixed(2)} h=${e.height.toFixed(1)} d=${e.dist.toFixed(1)} rot=${((e.rot * 180) / Math.PI).toFixed(0)} clean=${e.clean} s=${e.strength}`);
      if (e.type === 'stumble' || e.type === 'animal') stumbles++;
      if (e.type === 'crash') return { ok: false, x: g.bike.chassis.getPosition().x, time: i / HZ, reason: e.reason, section: sectionName(g), stumbles };
    }
    g.events.length = 0;
    if (g.bike.chassis.getPosition().x >= until) return { ok: true, x: until, time: i / HZ, stumbles };
  }
  return { ok: false, x: g.bike.chassis.getPosition().x, time: maxTime, reason: `${maxTime}秒で抜けられない`, section: sectionName(g), stumbles };
}

const goalOf = (i: number) => (i + 1 < course.obstacles.length ? course.obstacles[i + 1].at : course.finish);
const fmt = (r: Result, ref?: Result) =>
  r.ok
    ? `${r.time.toFixed(1)}秒${ref?.ok ? `（${r.time - ref.time >= 0 ? '+' : '−'}${Math.abs(r.time - ref.time).toFixed(1)}）` : ''}${r.stumbles ? `・乱れ${r.stumbles}回` : ''}`
    : `✗ ${r.reason}`;

// ───────── テスト ─────────

const game = new Game(course, BIKE);

if (process.env.ONLY) {
  const i = course.obstacles.findIndex((q) => q.id === process.env.ONLY);
  const o = course.obstacles[i];
  const tech = { ...TECH[o.id], ...JSON.parse(process.env.TECH ?? '{}') };
  console.log(fmt(run(game, o.at, goalOf(i), process.env.NAIVE ? fullThrottle : (g) => skilled(g, tech, o.marks))));
  process.exit(0);
}

let failed = 0;

// ───────── 10. バイクの比較（各バイクで正しい操作のタイムアタック） ─────────
/** このコースで一番速くなるべきバイク（バランスの目標） */
// 尾根（ジャンプ・固い路面）はジンライ、森（泥・根・岩）はツチグモ、砂漠（砂・流砂）は空転しにくく沈みにくいマメシバ
const FASTEST: Record<string, BikeId> = { [testCourse.id]: 'mx', [forestCourse.id]: 'enduro', [desertCourse.id]: 'trail' };
function raceWith(id: BikeId) {
  const g = new Game(course, id);
  const race = new Race(g, null);
  let crashes = 0;
  let stumbles = 0;
  for (let i = 0; i < 300 * HZ && race.state !== 'finished'; i++) {
    const inp = skilledAuto(g);
    race.step(inp);
    if (process.env.TRACEX && id === BIKE && i % 6 === 0) {
      const [a0, a1] = process.env.TRACEX.split(',').map(Number);
      const st = state(g);
      if (st.x > a0 && st.x < a1 && i / HZ < 120) console.log(`${(i / HZ).toFixed(2)} x=${st.x.toFixed(1)} v=${st.v.toFixed(1)} 傾き=${(st.pitch * 57.3).toFixed(0)}° ${st.rearG ? '後' : '-'}${st.frontG ? '前' : '-'} g${g.bike.gear} ${JSON.stringify(inp)}`);
    }
    for (const e of g.events) {
      if (e.type === 'crash') crashes++;
      if (e.type === 'stumble' || e.type === 'animal') stumbles++;
    }
    g.events.length = 0;
  }
  if (process.env.SPLITS && !race.result) console.log(id, 'stopped at x=', g.bike.chassis.getPosition().x.toFixed(1), 'v=', g.bike.speed.toFixed(2), 'gear', g.bike.gear, 'rpm', g.bike.rpm.toFixed(0));
  if (process.env.SPLITS) console.log(id, race.splits.map((t, i) => (t - (race.splits[i - 1] ?? 0)).toFixed(2)).join(' '));
  return { res: race.result, crashes, stumbles };
}
function compareBikes() {
  console.log(`\n## 10. バイクの比較（正しい操作のタイムアタック。得意なバイクが最速で、2番目との差は3〜5%くらい。マメシバは金が取れる）\n`);
  console.log('| バイク | タイム | メダル | 最速との差 | クラッシュ | 乱れた着地 |\n|---|---|---|---|---|---|');
  const rows = BIKE_IDS.map((id) => ({ id, ...raceWith(id) }));
  const best = Math.min(...rows.map((r) => r.res?.time ?? Infinity));
  for (const r of rows) {
    const t = r.res?.time;
    console.log(`| ${BIKE_NAME[r.id]} | ${t ? t.toFixed(2) + '秒' : 'ゴールできない'} | ${r.res?.medal ?? '—'} | ${t ? `+${(((t - best) / best) * 100).toFixed(1)}%` : '—'} | ${r.crashes} | ${r.stumbles} |`);
  }
  // クリアしやすさ：初心者の走り（少し遅め＝目標の85%の速さ、空中では20°以上ずれたときだけ直す）で通したときの、クラッシュと乱れた着地の数
  const easy = BIKE_IDS.map((id) => {
    const r = fullRun(beginnerAuto, 300, id);
    if (process.env.SPLITS && r.crashes.length) console.log(id, 'beginner crash:', r.crashes[0].text);
    return { id, n: r.crashes.length * 3 + r.stumbles, crashes: r.crashes.length, stumbles: r.stumbles, finished: r.finished, time: r.time };
  });
  console.log(
    `\n初心者の走り（目標の85%の速さ・空中では大きくずれたときだけ直す）：${easy.map((e) => `${BIKE_NAME[e.id]} ${e.finished ? e.time.toFixed(1) + '秒' : 'ゴールできない'}・クラッシュ${e.crashes}回・乱れ${e.stumbles}回`).join('／')}`,
  );
  const want = FASTEST[course.id];
  const fastest = rows.reduce((a, b) => ((b.res?.time ?? Infinity) < (a.res?.time ?? Infinity) ? b : a));
  const times = rows.map((r) => r.res?.time ?? Infinity).sort((a, b) => a - b);
  const lead = (times[1] - times[0]) / times[0];
  const checks: [string, boolean][] = [
    ['3台ともゴールできる', rows.every((r) => r.res)],
    [`最速は ${BIKE_NAME[want]}`, fastest.id === want],
    [`最速と2番目の差が2.5〜6%（今 ${(lead * 100).toFixed(1)}%。腕で逆転できる範囲）`, lead >= 0.025 && lead <= 0.06],
    ['初心者の走りでも3台ともゴールできる', easy.every((e) => e.finished)],
    ['マメシバで金メダル', rows.find((r) => r.id === 'trail')!.res?.medal === 'gold'],
    ['マメシバが一番クリアしやすい（初心者の走りでクラッシュ×3＋乱れた着地が一番少ない）', easy.every((e) => e.n >= easy.find((q) => q.id === 'trail')!.n)],
    ['最速と最遅の差が8％以内（大きすぎない）', rows.every((r) => r.res && (r.res.time - best) / best <= 0.08)],
  ];
  for (const [name, ok] of checks) {
    if (!ok) failed++;
    console.log(`- ${name}：${ok ? 'OK' : '**NG**'}`);
  }
  compareFlips(rows);
}

/** フリップを決める走り（上手い人がブーストを狙う）。フリップの数・ブーストの数・乱れた着地も数える */
function raceFlip(id: BikeId) {
  const g = new Game(course, id);
  const race = new Race(g, null);
  const ap = new Autopilot(course, { flips: FLIP_RUNS[course.baseId] });
  ap.reset(g);
  let crashes = 0;
  let boosts = 0;
  let rough = 0;
  for (let i = 0; i < 300 * HZ && race.state !== 'finished'; i++) {
    race.step(ap.read(g)); // フリップしない走り（raceWith）と同じく、カウントダウン中からアクセルを押す
    for (const e of g.events) {
      if (e.type === 'crash') crashes++;
      if (e.type === 'boost') boosts++;
      if (e.type === 'air' && e.rough && Math.abs(e.rot) > Math.PI * 1.6) rough++;
    }
    g.events.length = 0;
  }
  return { res: race.result, crashes, boosts, rough };
}
function compareFlips(rows: { id: BikeId; res: { time: number } | null }[]) {
  const plan = FLIP_RUNS[course.baseId] ?? {};
  const where = Object.keys(plan).map((k) => `${course.obstacles.find((o) => o.id === k)?.name ?? k}で${plan[k].turns}回転`).join('・');
  console.log(`\n## 11. フリップのブースト（フリップを決める走りとフリップしない走り。決める場所：${where || 'なし'}）\n`);
  console.log('| バイク | フリップしない | フリップを決める | 差 | ブースト | 乱れた着地 | クラッシュ |\n|---|---|---|---|---|---|---|');
  const out = rows.map((r) => {
    const f = raceFlip(r.id);
    const a = r.res?.time ?? NaN;
    const b = f.res?.time ?? NaN;
    console.log(`| ${BIKE_NAME[r.id]} | ${a.toFixed(2)}秒 | ${f.res ? b.toFixed(2) + '秒' : 'ゴールできない'} | ${(((b - a) / a) * 100).toFixed(1)}% | ${f.boosts}回 | ${f.rough}回 | ${f.crashes}回 |`);
    return { a, b, ...f };
  });
  const gain = out.reduce((s, o) => s + (o.a - o.b) / o.a, 0) / out.length;
  const checks: [string, boolean][] = [
    ['フリップを決める走りでも3台ともゴールでき、クラッシュしない', out.every((o) => o.res && o.crashes === 0)],
    ['フリップでブーストが出る', out.some((o) => o.boosts > 0)],
    [`3台の平均で、フリップを決める走りのほうが速い（今 ${(gain * 100).toFixed(1)}%）`, gain > 0],
    ['速くなりすぎない（どのバイクも6%以内）', out.every((o) => (o.a - o.b) / o.a <= 0.06)],
  ];
  for (const [name, ok] of checks) {
    if (!ok) failed++;
    console.log(`- ${name}：${ok ? 'OK' : '**NG**'}`);
  }
}
const BIKE_NAME: Record<BikeId, string> = { mx: 'ジンライ RX450', enduro: 'ツチグモ EN300', trail: 'マメシバ TR250' };
if (process.env.BIKES) {
  // 調整用：バイクの比較だけ
  compareBikes();
  process.exit(failed ? 1 : 0);
}

console.log(`# コース「${course.name}」の難易度テスト${BIKE !== 'trail' ? `（バイク：${BIKE}）` : ''}\n`);

const medals = course.medals;
/** スタートからゴールまで通しで走らせる（クラッシュしたらチェックポイントから再開し続ける） */
function fullRun(control: (g: Game) => BikeInput, limit = 300, bike: BikeId = BIKE) {
  const g = new Game(course, bike);
  const crashes: { section: number; text: string }[] = [];
  let stumbles = 0;
  const stumbleAt: string[] = [];
  let finished = false;
  let i = 0;
  for (; i < limit * HZ && !finished; i++) {
    const inp = control(g);
    g.step(inp);
    if (process.env.TRACEX) {
      const [a0, a1] = process.env.TRACEX.split(',').map(Number);
      const st = state(g);
      if (st.x > a0 && st.x < a1 && i % 6 === 0 && i / HZ < 120)
        console.log(`${(i / HZ).toFixed(2)} x=${st.x.toFixed(1)} v=${st.v.toFixed(1)} 傾き=${(st.pitch * 57.3).toFixed(0)}° ${st.rearG ? '後' : '-'}${st.frontG ? '前' : '-'} ${JSON.stringify(inp)}`);
    }
    for (const e of g.events) {
      if (e.type === 'crash') crashes.push({ section: g.checkpoint, text: `${sectionName(g)}で「${e.reason}」` });
      if (e.type === 'stumble') {
        stumbles++;
        stumbleAt.push(`${sectionName(g)}（${e.reason}）`);
      }
      if (e.type === 'animal') {
        stumbles++;
        stumbleAt.push(`${sectionName(g)}（${e.kind === 'boar' ? 'イノシシ' : 'シカ'}にぶつかった）`);
      }
    }
    g.events.length = 0;
    finished = g.bike.chassis.getPosition().x >= course.finish;
  }
  return { finished, time: i / HZ, crashes, stumbles, stumbleAt, reached: g.checkpoint, x: g.bike.chassis.getPosition().x };
}
const medalOf = (t: number) => (t <= medals.gold ? '金' : t <= medals.silver ? '銀' : t <= medals.bronze ? '銅' : 'メダルなし');

// 1. アクセル押しっぱなしで通し
{
  const r = fullRun(fullThrottle);
  console.log(`## 1. アクセル押しっぱなしだけで走る（最大300秒、クラッシュしたらチェックポイントから再開）\n`);
  console.log(`- ${r.finished ? `ゴール：${r.time.toFixed(1)}秒（${medalOf(r.time)}）` : `300秒でゴールできない（たどり着いた一番先：${r.reached >= 0 ? course.obstacles[r.reached].name : 'スタート直後'}）`}`);
  console.log(`- クラッシュ ${r.crashes.length}回・乱れた着地 ${r.stumbles}回`);
  const where = new Map<string, number>();
  for (const c of r.crashes) where.set(c.text, (where.get(c.text) ?? 0) + 1);
  for (const [t, n] of where) console.log(`  - ${t} ×${n}`);
  if (r.finished && r.time <= medals.bronze) {
    console.log('- **押しっぱなしで銅メダル以内に入ってしまう（NG）**');
    failed++;
  } else console.log(`- 銅メダル（${medals.bronze}秒）に届かない（OK）`);
  console.log('');
}

// 2. 障害物ごと
console.log('## 2. 障害物ごとの結果（チェックポイントで止まった状態からスタート）\n');
console.log('| # | 障害物 | 正しい操作 | アクセル押しっぱなし | コツを1つ抜くと |');
console.log('|---|---|---|---|---|');
course.obstacles.forEach((o, i) => {
  const naive = run(game, o.at, goalOf(i), fullThrottle);
  const good = run(game, o.at, goalOf(i), (g) => skilled(g, TECH[o.id], o.marks));
  const [what, change] = WITHOUT[o.id];
  const without = run(game, o.at, goalOf(i), (g) => skilled(g, { ...TECH[o.id], ...change }, o.marks));
  console.log(`| ${i + 1} | ${o.name} | ${good.ok ? fmt(good) : `**${fmt(good)}（NG）**`} | ${fmt(naive, good)} | ${what} → ${fmt(without, good)} |`);
  if (!good.ok) failed++;
});

// 3. 正しい操作で通し（タイムアタックと同じ進め方：カウントダウン → 走行 → ゴール）
{
  const r = fullRun(skilledAuto);
  console.log(`\n## 3. 正しい操作でスタートからゴールまで\n`);
  console.log(`- ${r.finished ? `ゴール：${r.time.toFixed(1)}秒（${medalOf(r.time)}）` : `**ゴールできない（NG。止まった位置 x=${r.x.toFixed(0)}m）**`}・クラッシュ ${r.crashes.length}回・乱れた着地 ${r.stumbles}回${r.stumbleAt.length ? `（${r.stumbleAt.join('、')}）` : ''}`);
  for (const c of r.crashes) console.log(`  - ${c.text}`);
  if (!r.finished || r.crashes.length || r.time > medals.gold) {
    console.log(`- **ノークラッシュで金メダル（${medals.gold}秒）に届いていない（NG）**`);
    failed++;
  }
  const g = new Game(course, BIKE);
  const race = new Race(g, null);
  for (let i = 0; i < 300 * HZ && race.state !== 'finished'; i++) {
    race.step(skilledAuto(g));
    g.events.length = 0;
  }
  const m = course.medals;
  const res = race.result;
  console.log(`- タイムアタックとして走ると ${res ? res.time.toFixed(2) + '秒・' + (res.medal ?? 'メダルなし') : 'ゴールできない'}（金 ${m.gold}秒 / 銀 ${m.silver}秒 / 銅 ${m.bronze}秒）`);
  if (!res || res.medal !== 'gold') {
    console.log('- **正しい操作で金メダルが取れない（NG）**');
    failed++;
  }
  if (res && m.gold - res.time < 3) console.log('- **金のタイムがきびしすぎる（NG）**'), failed++;
}

// 4. 文字演出の言葉の決め方（コースによらないので、尾根の試練のときだけ）
if (course === testCourse) {
  const a = (e: Parameters<typeof judgeAir>[0]) => judgeAir(e)?.word ?? null;
  const base = { time: 0.7, dist: 5, rot: 0, clean: false, strength: 1 };
  const cases: [string | null, Parameters<typeof judgeAir>[0]][] = [
    [null, { ...base, time: 0.3, strength: 0 }],
    ['NICE!', base],
    ['PERFECT LANDING!', { ...base, clean: true }],
    ['BIG AIR!', { ...base, time: 1.2 }],
    ['HUGE AIR!', { ...base, time: 1.6 }],
    ['EXCITING!', { ...base, time: 1.2, clean: true }],
    ['BACKFLIP!', { ...base, time: 1.6, rot: Math.PI * 2 }],
    ['FRONTFLIP!', { ...base, rot: -Math.PI * 1.9 }],
    ['DOUBLE BACKFLIP!', { ...base, rot: Math.PI * 4.1 }],
    // 着地が乱れたら：フリップ以外は出さない、フリップは（小さく）出す
    [null, { ...base, rough: true }],
    [null, { ...base, time: 1.6, clean: true, rough: true }],
    ['FRONTFLIP!', { ...base, rot: -Math.PI * 2, rough: true }],
    ['DOUBLE BACKFLIP!', { ...base, rot: Math.PI * 4, rough: true }],
  ];
  // 乱れた着地のフリップは小さく、きれいなフリップは大きく
  if (!judgeAir({ ...base, rot: Math.PI * 2, rough: true })?.small) bad.push(['乱れた着地のフリップが小さくならない', base]);
  if (judgeAir({ ...base, rot: Math.PI * 2 })?.small) bad.push(['きれいなフリップが小さくなる', base]);
  const bad = cases.filter(([w, e]) => a(e) !== w);
  // スコア：基本点・きれいな着地・大ジャンプの加点・回転の倍々
  const sc = (e: Parameters<typeof judgeAir>[0] & { height?: number }) => scoreAir({ height: 0, ...e }, a(e) ?? '');
  const scoreCases: [string, number, number][] = [
    ['NICE', sc(base), T.scoreNice],
    ['PERFECT', sc({ ...base, clean: true }), T.scorePerfect],
    ['BIG AIR（10m・高さ2m）', sc({ ...base, time: 1.2, dist: 10, height: 2 }), T.scoreBigAir + 10 * T.scorePerMeter + 2 * T.scorePerHeight],
    ['2回転は1回転より scoreFlip 分多い', sc({ ...base, rot: Math.PI * 4 }) - sc({ ...base, rot: Math.PI * 2 }), T.scoreFlip],
    ['3回転は2回転より 2×scoreFlip 多い', sc({ ...base, rot: Math.PI * 6 }) - sc({ ...base, rot: Math.PI * 4 }), T.scoreFlip * 2],
    ['乱れた着地のフリップは回転の点の半分', sc({ ...base, time: 1.6, dist: 15, rot: Math.PI * 2, rough: true }), T.scoreFlip / 2],
    ['乱れた着地の2回転は scoreFlip（倍々の半分）', sc({ ...base, rot: Math.PI * 4, rough: true }), T.scoreFlip],
    ['乱れた着地（回転なし）は0点', sc({ ...base, time: 1.6, rough: true }), 0],
  ];
  for (const [name, got, want] of scoreCases) if (got !== want) bad.push([`スコア ${name}: ${got}（期待 ${want}）`, base]);
  console.log(`\n## 4. 文字演出の言葉とスコア\n\n- ${bad.length ? `**${bad.length}件まちがい（NG）**: ` + bad.map(([w, e]) => `${w}→${a(e)}`).join(', ') : `${cases.length + scoreCases.length}件すべて正しい`}`);
  failed += bad.length;
}

// 5. 詰む場所がないか：クラッシュ後の再開と同じく、各チェックポイントに止まった状態で置いて走らせる
{
  console.log('\n## 5. チェックポイントから止まった状態で再開してクリアできるか（詰む場所がないか）\n');
  console.log('| # | チェックポイント | 助走（平らな区間） | 正しい操作 | 少し遅め（速さ8割） |');
  console.log('|---|---|---|---|---|');
  course.obstacles.forEach((o, i) => {
    const t = TECH[o.id];
    const good = run(game, o.at, goalOf(i), (g) => skilled(g, t, o.marks));
    const slow = run(game, o.at, goalOf(i), (g) => skilled(g, { ...t, speed: t.speed * 0.8 }, o.marks));
    // チェックポイントから先の平らな区間の長さ（高さが 5cm 以上変わるまで）
    const h0 = game.terrain.heightAt(o.at);
    let flat = 0;
    while (flat < 60 && Math.abs(game.terrain.heightAt(o.at + flat + 0.5) - h0) < 0.05) flat += 0.5;
    const mark = (r: Result) => (r.ok ? fmt(r) : `**${fmt(r)}（NG）**`);
    console.log(`| ${i + 1} | ${o.name}（x=${o.at.toFixed(0)}m） | ${flat.toFixed(0)}m | ${mark(good)} | ${mark(slow)} |`);
    if (!good.ok) failed++;
    if (!slow.ok) failed++;
  });
}

// 人の操作は着地の坂にぴったり合わない：20〜30°ずれたフリップの着地でも、ブーストが付くか
{
  console.log('\n## 12. 人っぽく少し角度がずれたフリップの着地でもブーストが付くか（チェックポイントから1回だけ跳ぶ）\n');
  console.log('| ジャンプ | 着地のずれ（ねらい） | 地面に対する回転 | 着地の判定 | 理由 | ブースト | 結果 |\n|---|---|---|---|---|---|---|');
  for (const [id, plan] of Object.entries(FLIP_RUNS[course.baseId] ?? {})) {
    const o = course.obstacles.find((q) => q.id === id)!;
    const next = course.obstacles[course.obstacles.indexOf(o) + 1]?.at ?? course.finish;
    for (const miss of [20, 30, -20, -30, -45]) {
      const g = new Game(course, BIKE);
      g.respawn(o.at);
      g.checkpoint = course.obstacles.indexOf(o);
      const ap = new Autopilot(course, { flips: { [id]: { ...plan, miss } } });
      ap.reset(g);
      let boost: { half: boolean; perfect: boolean } | null = null;
      let crashed = '';
      for (let i = 0; i < 30 * HZ && g.bike.chassis.getPosition().x < next && !crashed; i++) {
        g.step(ap.read(g));
        for (const e of g.events) {
          if (e.type === 'boost') boost = e;
          if (e.type === 'crash') crashed = e.reason;
        }
        g.events.length = 0;
      }
      const j = g.lastJump;
      // 20〜30°ずれても転ばずにブーストが付く。前輪から45°（広げた範囲の外）は、転ばなければブーストが付く
      // （強い着地なら半分。下り坂にそっと降りた柔らかい着地は角度を見ないので満額）
      const wantHalf = miss <= -45;
      const ok = wantHalf ? !!crashed || !!boost : !!boost && !crashed;
      if (!ok) failed++;
      console.log(
        `| ${o.name} | ${miss > 0 ? '前上がり' : '前下がり'} ${Math.abs(miss)}° | ${j ? j.rot.toFixed(0) + '°' : '—'} | ${j ? `${j.judge}（実際のずれ ${j.diff.toFixed(0)}°）` : crashed ? 'クラッシュ' : '—'} | ${j?.note || crashed || '—'} | ${boost ? (boost.half ? '半分' : '満額') : 'なし'} | ${ok ? 'OK' : '**NG**'}（${wantHalf ? '転ばなければ付けばよい' : 'ブーストが付けばよい'}） |`,
      );
    }
  }
}

// 横切る動物：突っ込むとぶつかって失速し（クラッシュはしない）、少し緩めて待てばぶつからない
if (course.crossings?.length) {
  console.log('\n## 横切る動物（ぶつかると失速してよろける。クラッシュはしない）\n');
  console.log('| 動物 | 走り方 | 結果 | 判定 |\n|---|---|---|---|');
  for (const c of course.crossings) {
    const i = course.obstacles.findLastIndex((o) => o.at < c.x);
    const o = course.obstacles[i];
    const name = c.kind === 'boar' ? 'イノシシ' : 'シカ';
    for (const [how, tech, wantHit] of [
      ['時速65kmで突っ込む', { ...TECH[o.id], speed: 18, gentle: false, forbid: ['wait'] }, true],
      ['時速65kmで走り、動物を見たら緩めて待つ', { ...TECH[o.id], speed: 18, gentle: false }, false],
    ] as [string, Technique, boolean][]) {
      const g = new Game(course, BIKE);
      g.respawn(o.at);
      let hit = false;
      let crash = false;
      for (let k = 0; k < 40 * HZ && g.bike.chassis.getPosition().x < c.x + 5; k++) {
        g.step(skilled(g, tech, o.marks));
        for (const e of g.events) {
          if (e.type === 'animal') hit = true;
          if (e.type === 'crash') crash = true;
        }
        g.events.length = 0;
      }
      const ok = hit === wantHit && !crash;
      if (!ok) failed++;
      console.log(`| ${name}（${o.name}のあと） | ${how} | ${hit ? 'ぶつかった' : 'ぶつからない'}${crash ? '・クラッシュ' : ''} | ${ok ? 'OK' : '**NG**'} |`);
    }
  }
}

// ここから先（6〜9）はコースによらない確認なので、尾根の試練のときだけ
if (course !== testCourse) done();

// ───────── 6. 後半のジャンプで、空中で回転するとフリップが判定され、点が入るか ─────────
{
  console.log(`\n## 6. 空中で回転する入力をするとフリップが判定され、スコアが入るか（ダブル＆トリプルでもきれいに1回転できる）\n`);
  console.log('| ジャンプ | 操作 | 回転 | 判定 | 着地 | スコア | 結果 |');
  console.log('|---|---|---|---|---|---|---|');
  /** 障害物の手前から走り、空中で回転させる。aim：1回転したら着地の斜面に合わせる、hold：空中ずっと押し続ける */
  /** ant：回転を止めはじめる先読み（秒）。大きいほど早めに逆へ押す */
  const flipRun = (id: string, speed: number, dir: 1 | -1, mode: 'aim' | 'hold', ant = 0.15, turns = 1) => {
    const g = new Game(course, BIKE);
    const oi = course.obstacles.findIndex((q) => q.id === id);
    g.respawn(course.obstacles[oi].at);
    const end = course.obstacles[oi + 1]?.at ?? course.finish;
    let unwrapped = g.bike.chassis.getAngle();
    let last = unwrapped;
    let a0 = 0;
    let wasAir = false;
    for (let i = 0; i < 25 * HZ && g.bike.chassis.getPosition().x < end; i++) {
      const b = g.bike;
      const s = state(g);
      const air = !s.rearG && !s.frontG;
      unwrapped += s.a - last;
      last = s.a;
      if (air && !wasAir) a0 = unwrapped;
      wasAir = air;
      let inp: BikeInput;
      if (air) {
        const slope = landingSlope(g, s);
        const target = Math.round((a0 - slope) / (2 * Math.PI)) * 2 * Math.PI + slope + dir * turns * 2 * Math.PI + 0.03;
        const e = target - (unwrapped + s.w * ant);
        inp = { throttle: false, brake: false, lean: mode === 'hold' ? -dir : e > 0.05 ? -1 : e < -0.05 ? 1 : 0 };
      } else inp = { throttle: b.speed < speed, brake: b.speed > speed + 1.5, lean: 0 };
      if (inp.throttle) inp.brake = false;
      g.step(inp);
      for (const e of g.events) {
        if (e.type === 'crash') return { e: null, crash: e.reason };
        if (e.type === 'air' && Math.abs(e.rot) > Math.PI) return { e, crash: null };
      }
      g.events.length = 0;
    }
    return { e: null, crash: null };
  };
  // [障害物, 操作, 速さ, 向き, 操作のしかた, 乱れた着地になるはずか, 先読み, 回転数]
  const cases: [string, string, number, 1 | -1, 'aim' | 'hold', boolean, number, number][] = [
    ['triple', '時速58kmで前転し、着地の坂に合わせる', 16, -1, 'aim', false, 0.1, 1],
    ['triple', '時速58kmでバク転し、早めに止める', 16, 1, 'aim', false, 0.3, 1],
    ['bigjump', 'バク転して着地の坂に合わせる', 20, 1, 'aim', false, 0.15, 1],
    ['bigjump', '2回転のバク転（がんばれば出る）', 20.5, 1, 'aim', false, 0.2, 2],
    ['downjump', '前傾を押し続ける（少し回りすぎて前輪から。フリップの着地は広く許すので決まる）', 12, -1, 'hold', false, 0.15, 1],
  ];
  for (const [id, how, sp, dir, mode, rough, ant, turns] of cases) {
    const r = flipRun(id, sp, dir, mode, ant, turns);
    const name = course.obstacles.find((q) => q.id === id)!.name;
    const j = r.e ? judgeAir(r.e) : null;
    const pts = r.e && j ? scoreAir(r.e, j.word) : 0;
    const wantFlip = T.scoreFlip * (rough ? 0.5 : 1);
    const ok =
      !!r.e && !!j && j.word.includes(dir > 0 ? 'BACKFLIP' : 'FRONTFLIP') && (turns < 2 || j.word.startsWith('DOUBLE')) && !!j.small === rough && pts >= wantFlip;
    if (!ok) failed++;
    const rot = r.e ? `${Math.round((r.e.rot * 180) / Math.PI)}°` : '-';
    console.log(`| ${name} | ${how} | ${rot} | ${j ? j.word + (j.small ? '（小さく）' : '') : r.crash ? `✗ ${r.crash}` : '出ない'} | ${r.e ? (r.e.rough ? '乱れ' : 'OK') : '-'} | ${pts} | ${ok ? 'OK' : '**NG**'} |`);
  }
}

// ───────── 7. カウントダウン中・再開直後に勝手に動かないか ─────────
{
  console.log(`\n## 7. カウントダウン中・再開直後に、何も入力しなければその場から動かないか（前後のずれ 5cm まで）\n`);
  console.log('サスペンションが沈んで落ち着く縦の動きは許す（沈み込みの量も表に出す）\n');
  console.log('| 場面 | 前後のずれ（最大） | 沈み込み（最大） | 結果 |');
  console.log('|---|---|---|---|');
  const none: BikeInput = { throttle: false, brake: false, lean: 0 };
  const allKeys: BikeInput = { throttle: true, brake: true, lean: 1 };
  const LIMIT = 0.05;
  /** step を n 回進めて、最初の位置からのずれの最大と、最初の数ステップの縦の速さの最大を測る */
  const drift = (g: Game, stepOnce: () => void, seconds: number) => {
    const p0 = g.bike.chassis.getPosition().clone();
    let maxD = 0;
    let maxDy = 0;
    for (let i = 0; i < seconds * HZ; i++) {
      stepOnce();
      g.events.length = 0;
      const p = g.bike.chassis.getPosition();
      maxD = Math.max(maxD, Math.abs(p.x - p0.x));
      maxDy = Math.max(maxDy, Math.abs(p.y - p0.y));
    }
    return { maxD, maxDy };
  };
  const row = (name: string, r: { maxD: number; maxDy: number }) => {
    const ok = r.maxD <= LIMIT;
    if (!ok) failed++;
    console.log(`| ${name} | ${(r.maxD * 100).toFixed(1)}cm | ${(r.maxDy * 100).toFixed(1)}cm | ${ok ? 'OK' : '**NG**'} |`);
  };
  // スタートのカウントダウン（何も押さない／全部押す）→ GO のあと何も押さずに3秒
  for (const [name, inp] of [['スタートのカウントダウン（何も押さない）', none], ['スタートのカウントダウン（アクセル・ブレーキ・体重移動を全部押す）', allKeys]] as const) {
    const race = new Race(new Game(course, BIKE));
    const cd = drift(race.game, () => race.step(inp), 2.95);
    row(name, cd);
  }
  {
    const race = new Race(new Game(course, BIKE));
    while (race.state === 'countdown') race.step(none);
    row('GO のあと何も押さずに3秒', drift(race.game, () => race.step(none), 3));
  }
  {
    // 少し走ってからリスタート → カウントダウン＋GO後3秒
    const race = new Race(new Game(course, BIKE));
    while (race.state === 'countdown') race.step(none);
    for (let i = 0; i < 4 * HZ; i++) race.step({ throttle: true, brake: false, lean: 0 });
    race.restart();
    row('リスタート後のカウントダウン＋GO後3秒', drift(race.game, () => race.step(none), 6));
  }
  // T キー（直前のチェックポイントに戻る）
  {
    const checks: [string, boolean][] = [];
    const race = new Race(new Game(course, BIKE));
    const g = race.game;
    const none2: BikeInput = { throttle: false, brake: false, lean: 0 };
    while (race.state === 'countdown') race.step(none2);
    for (let i = 0; i < 1 * HZ; i++) race.step({ throttle: true, brake: false, lean: 0 });
    checks.push(['カウントダウン中は戻れない（走り出す前）', !new Race(new Game(course, BIKE)).rewind()]);
    checks.push(['チェックポイント前ならスタートに戻る', race.rewind() && Math.abs(g.bike.chassis.getPosition().x - course.start) < 0.5]);
    // 最初のチェックポイントを越えるまで走る
    for (let i = 0; i < 20 * HZ && g.checkpoint < 0; i++) race.step({ throttle: true, brake: false, lean: 1 });
    for (let i = 0; i < 1 * HZ; i++) race.step({ throttle: true, brake: false, lean: 0 });
    const t0 = race.time;
    const ok1 = race.rewind();
    const cpx = course.obstacles[0].at;
    checks.push(['直前のチェックポイントに戻る', ok1 && Math.abs(g.bike.chassis.getPosition().x - cpx) < 0.5]);
    checks.push(['0.5秒以内にもう一度押しても無視', !race.rewind()]);
    const d = drift(g, () => race.step(none2), 3);
    checks.push([`戻ったあと何も押さなければ動かない（前後 ${(d.maxD * 100).toFixed(1)}cm）`, d.maxD <= LIMIT]);
    checks.push(['タイムは止まらずに進む', race.time > t0 + 2.9]);
    checks.push(['0.5秒たてばまた戻れる', race.rewind()]);
    for (const [name, ok] of checks) {
      if (!ok) failed++;
      console.log(`| T キー：${name} | | | ${ok ? 'OK' : '**NG**'} |`);
    }
  }
  // 各チェックポイントから再開（クラッシュ後と同じ）して何も押さずに3秒
  const g = new Game(course, BIKE);
  course.obstacles.forEach((o, i) => {
    g.respawn(o.at);
    row(`チェックポイント ${i + 1}（${o.name}）から再開して3秒`, drift(g, () => g.step(none), 3));
  });
}


// ───────── 8. コースのバージョンと端末の記録 ─────────
{
  console.log('\n## 8. コースのバージョンと端末の記録（古いバージョンの記録を使わないか・リセット）');
  /** localStorage の代わり（メモリだけ） */
  const mem = () => {
    const m = new Map<string, string>();
    return {
      get length() { return m.size; },
      key: (i: number) => [...m.keys()][i] ?? null,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      has: (k: string) => m.has(k),
    };
  };
  const cur = course.id;
  const old = courseId(course.baseId, course.version - 1);
  const fill = () => {
    const st = mem();
    for (const id of [cur, old, 'ridge-trial-2', 'ridge-trial']) {
      st.setItem(`ridgerun.best.${id}`, JSON.stringify({ v: 1, time: 99, splits: [], ghost: '' }));
      st.setItem(`ridgerun.records.${id}`, '[]');
    }
    st.setItem('ridgerun.pending', JSON.stringify([{ course: cur }, { course: old }]));
    st.setItem('ridgerun.player', '{"name":"テスト"}');
    st.setItem('ridgerun.signsSeen', '[]');
    return st;
  };
  const checks: [string, boolean][] = [];
  checks.push([`コースID にバージョンが入っている（${cur}）`, cur === `${course.baseId}-v${course.version}`]);
  const st = fill();
  pruneOldVersions([cur], st);
  const pend = JSON.parse(st.getItem('ridgerun.pending') ?? '[]');
  checks.push(['起動時に古いバージョンの自己ベスト・ゴースト・記録一覧が消える', ['ridgerun.best.', 'ridgerun.records.'].every((p) => [old, 'ridge-trial-2', 'ridge-trial'].every((id) => !st.has(p + id)))]);
  checks.push(['今のバージョンの記録は残る', st.has(`ridgerun.best.${cur}`) && st.has(`ridgerun.records.${cur}`)]);
  checks.push(['送信待ちからも古いバージョンの分だけ外れる', pend.length === 1 && pend[0].course === cur]);
  checks.push(['プレイヤー情報・看板の既読は残る', st.has('ridgerun.player') && st.has('ridgerun.signsSeen')]);
  // 消し忘れがあっても、Race は今のバージョンのキーしか読まない
  const st2 = mem();
  st2.setItem(`ridgerun.best.${old}`, JSON.stringify({ v: 1, time: 50, splits: [], ghost: '' }));
  checks.push(['自己ベストは今のバージョンのものしか読まない', new Race(new Game(course, BIKE), st2).best === null]);
  const st3 = fill();
  resetLocalRecords(st3);
  checks.push(['「この端末の記録をリセット」で記録・ゴースト・送信待ちが全部消える', st3.length === 2]);
  checks.push(['リセットしてもプレイヤー情報（引き継ぎ）は残る', st3.has('ridgerun.player') && st3.has('ridgerun.signsSeen')]);
  console.log('| 確認 | 結果 |\n|---|---|');
  for (const [name, ok] of checks) {
    if (!ok) failed++;
    console.log(`| ${name} | ${ok ? 'OK' : '**NG**'} |`);
  }
}


// ───────── 9. スタートダッシュ ─────────
{
  console.log('\n## 9. スタートダッシュ（アクセルを押し始めるタイミングと、GO から 25m 進むまでの時間）');
  const run = (pressAt: number | null) => {
    const g = new Game(course, BIKE);
    const r = new Race(g, null);
    const x0 = g.bike.chassis.getPosition().x;
    let kind: unknown = '-', drift = 0, t = 0, t25 = 0;
    for (let i = 0; i < 12 / STEP && !t25; i++) {
      const th = r.state === 'racing' || (pressAt !== null && r.countdown <= pressAt + 1e-9);
      r.step({ throttle: th, brake: false, lean: 0 });
      for (const e of r.events) if (e.type === 'go') kind = e.start;
      r.events.length = 0;
      const x = g.bike.chassis.getPosition().x;
      if (r.state === 'countdown') drift = Math.max(drift, Math.abs(x - x0));
      else {
        t += STEP;
        if (x - x0 >= 25) t25 = t;
      }
    }
    return { kind, drift, t25 };
  };
  const base = run(null);
  console.log('| 押し始め | 判定 | カウントダウン中の前後のずれ | 25m まで | 普通のスタートとの差 | 結果 |\n|---|---|---|---|---|---|');
  const cases: [string, number | null, unknown, (d: number) => boolean][] = [
    ['押さない', null, null, (d) => d === 0],
    ['「3」のうち（早すぎ）', 2.5, 'early', (d) => d >= 0.5 && d <= 1],
    ['「2」の出はじめ', 1.95, 'perfect', (d) => d < -0.4],
    ['「2」のちょうどいい瞬間', 1.5, 'perfect', (d) => d < -0.4],
    ['「2」の終わりぎわ', 1.05, 'perfect', (d) => d < -0.4],
    ['「1」になってすぐ', 0.8, 'good', (d) => d < -0.15],
    ['「1」の真ん中', 0.5, null, (d) => Math.abs(d) < 0.15],
  ];
  for (const [name, at, want, okD] of cases) {
    const r = run(at);
    const d = r.t25 - base.t25;
    const ok = r.kind === want && okD(d) && r.drift <= 0.05;
    if (!ok) failed++;
    console.log(`| ${name} | ${r.kind ?? '普通'} | ${(r.drift * 100).toFixed(1)}cm | ${r.t25.toFixed(2)}秒 | ${d >= 0 ? '+' : ''}${d.toFixed(2)}秒 | ${ok ? 'OK' : '**NG**'} |`);
  }
  // チェックポイントからの再開ではブーストしない（判定は GO の瞬間だけ）
  const g = new Game(course, BIKE);
  const race = new Race(g, null);
  while (race.state === 'countdown') race.step({ throttle: false, brake: false, lean: 0 });
  for (let i = 0; i < 2 / STEP; i++) race.step({ throttle: true, brake: false, lean: 0 });
  race.rewind();
  for (let i = 0; i < 0.5 / STEP; i++) race.step({ throttle: true, brake: false, lean: 0 });
  const ok = g.startBoost === 0 && g.startSpin === 0;
  if (!ok) failed++;
  console.log(`| チェックポイントから再開したときは使えない | | | | | ${ok ? 'OK' : '**NG**'} |`);
}

done();

function done(): never {
  compareBikes();
  console.log(failed ? `\n**NG：${failed}件**` : '\n**すべてOK**');
  process.exit(failed ? 1 : 0);
}
process.exit(failed ? 1 : 0);
