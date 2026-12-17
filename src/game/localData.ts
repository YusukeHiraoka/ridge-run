// 端末（localStorage）に保存しているコースの記録の片づけ。
// 自己ベスト・ゴースト（ridgerun.best.<コースID>）、記録一覧（ridgerun.records.<コースID>）、バイクごとのベスト（ridgerun.bikebest.<コースID>）、送信待ち（ridgerun.pending）。
// コースID にはバージョンが入っている（例：ridge-trial-v2）。地形を変えてバージョンを上げると、古い記録は別のコースとして扱われる

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

const RECORD_PREFIXES = ['ridgerun.best.', 'ridgerun.records.', 'ridgerun.bikebest.'];
const PENDING = 'ridgerun.pending';

function keys(store: Store) {
  const out: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k) out.push(k);
  }
  return out;
}

/** 今のコース（今のバージョン）以外の記録を消す。起動時に呼ぶ。消した数を返す */
export function pruneOldVersions(currentIds: string[], store: Store = localStorage) {
  let removed = 0;
  for (const k of keys(store)) {
    const prefix = RECORD_PREFIXES.find((p) => k.startsWith(p));
    if (prefix && !currentIds.includes(k.slice(prefix.length))) {
      store.removeItem(k);
      removed++;
    }
  }
  // 送信待ちからも古いコースの分を外す
  try {
    const list: { course: string }[] = JSON.parse(store.getItem(PENDING) ?? '[]');
    const keep = list.filter((s) => currentIds.includes(s.course));
    if (keep.length !== list.length) {
      removed += list.length - keep.length;
      if (keep.length) store.setItem(PENDING, JSON.stringify(keep));
      else store.removeItem(PENDING);
    }
  } catch {
    store.removeItem(PENDING); // 壊れていたら捨てる
  }
  return removed;
}

/** この端末の記録（全コースの自己ベスト・ゴースト・記録一覧・送信待ち）を消す。プレイヤー名と引き継ぎは残す */
export function resetLocalRecords(store: Store = localStorage) {
  for (const k of keys(store)) if (RECORD_PREFIXES.some((p) => k.startsWith(p)) || k === PENDING) store.removeItem(k);
}
