// CPUライダーの走りを作る：自動運転の速さの倍率を変えて走らせ、強さごとのねらいのタイムに一番近い走りを記録する
// 使い方：npm run cpu（COURSE=コースID で1コースだけ）。public/data/cpu/<コースID>/<強さ>-<バイク>.json に書く
import fs from 'node:fs';
import path from 'node:path';
import { Game } from '../src/game/game';
import { Race } from '../src/game/race';
import { Autopilot, FLIP_RUNS } from '../src/game/autopilot';
import { COURSES } from '../src/data/courses';
import { BIKE_IDS, type BikeId } from '../src/config/tuning';
import { CPU_LEVELS, cpuTarget, cpuTimeOk, cpuFile, packGhost, type CpuFile, type CpuLevel } from '../src/game/cpu';
import type { CourseData } from '../src/data/courses/types';

const none = { throttle: false, brake: false, lean: 0 };

function runAt(c: CourseData, bike: BikeId, scale: number, flips = false) {
  const race = new Race(new Game(c, bike), null);
  const ap = new Autopilot(c, { speedScale: scale, flips: flips ? FLIP_RUNS[c.baseId] : undefined });
  ap.reset(race.game);
  for (let i = 0; i < 400 * 60 && race.state !== 'finished'; i++) race.step(race.state === 'racing' ? ap.read(race.game) : none);
  return race.result ? { time: race.result.time, ghost: race.lastGhost! } : null;
}

const only = process.env.COURSE;
const rows: string[] = [];
let bad = 0;
for (const c of COURSES.filter((q) => !only || q.id === only || q.baseId === only)) {
  // 倍率ごとのタイムを1度だけ測り、強さごとにねらいに一番近いものを使う
  for (const bike of BIKE_IDS) {
    const tried: { scale: number; time: number; ghost: Float32Array }[] = [];
    for (let scale = 1; scale >= 0.38; scale = Math.round((scale - 0.03) * 100) / 100) {
      const r = runAt(c, bike, scale);
      if (r) tried.push({ scale, ...r });
    }
    // チャンピオンはフリップを決めてブーストを使う
    const flipTried: typeof tried = [];
    for (let scale = 1; scale >= 0.76; scale = Math.round((scale - 0.03) * 100) / 100) {
      const r = runAt(c, bike, scale, true);
      if (r) flipTried.push({ scale, ...r });
    }
    for (const level of CPU_LEVELS as CpuLevel[]) {
      const want = cpuTarget(c, level);
      const pool = level === 'champion' && flipTried.length ? flipTried : tried;
      const best = pool.reduce((a, b) => (Math.abs(b.time - want) < Math.abs(a.time - want) ? b : a));
      const ok = cpuTimeOk(c, level, best.time);
      if (!ok) bad++;
      const file: CpuFile = { v: 1, course: c.id, level, bike, time: best.time, scale: best.scale, ghost: packGhost(best.ghost) };
      const out = path.join('public', cpuFile(c.id, level, bike));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, JSON.stringify(file));
      rows.push(`| ${c.name} | ${bike} | ${level} | ${want.toFixed(0)}秒 | ${best.time.toFixed(2)}秒 | ×${best.scale} | ${ok ? 'OK' : '**NG**'} |`);
    }
  }
}
console.log('| コース | バイク | 強さ | ねらい | タイム | 速さの倍率 | 結果 |\n|---|---|---|---|---|---|---|\n' + rows.join('\n'));
if (bad) {
  console.log(`\n**NG：${bad}件**（ねらいのタイムに近い走りが作れなかった）`);
  process.exit(1);
}
