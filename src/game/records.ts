// 端末に保存する走行記録（コースごとに速い順の上位10件）。ゴーストは自己ベストだけ race.ts が保存する

export interface RunRecord {
  time: number; // 秒
  date: string; // ISO 形式の日時
  course: string;
  bike: string;
  score: number;
  crashes: number;
}

const key = (course: string) => `ridgerun.records.${course}`;

export function loadRecords(course: string): RunRecord[] {
  try {
    return JSON.parse(localStorage.getItem(key(course)) ?? '[]');
  } catch {
    return [];
  }
}

/** 記録を足して、速い順に10件だけ残す。今回の順位（1〜10、圏外は null）を返す */
export function addRecord(r: RunRecord): number | null {
  const list = [...loadRecords(r.course), r].sort((a, b) => a.time - b.time).slice(0, 10);
  try {
    localStorage.setItem(key(r.course), JSON.stringify(list));
  } catch {
    // 保存できなくても遊ぶのは続けられる
  }
  const i = list.indexOf(r);
  return i < 0 ? null : i + 1;
}
