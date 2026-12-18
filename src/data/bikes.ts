// バイク（すべて架空）。走りの性能は src/config/tuning.ts のバイクごとの値、ここは名前・見た目・音・値段

import { BIKE_IDS, bikeStat, type BikeId } from '../config/tuning';

/** 車体の見た目 */
export interface BikeLook {
  body: string; // タンク・サイドカバーの色
  dark: string; // 影の色
  plastic: string; // フェンダー・ゼッケンの色
  seatY: number; // シートの高さ（車体ローカル m）
  tank: 'slim' | 'round'; // スリムなタンクか、丸くて大きいタンクか
  light: boolean; // ヘッドライトとナンバープレート（エンデューロ）
}

/** エンジン音のクセ（共通の調整値に掛ける倍率） */
export interface EngineVoice {
  brightness: number; // 明るさ（甲高さ）
  thump: number; // 単気筒のバラバラ感（トコトコ）
  sub: number; // 低い唸り
  drive: number; // 歪み
  roughness: number; // 吸排気ノイズ
}

export interface BikeInfo {
  id: BikeId;
  name: string;
  kind: string;
  good: string; // 得意（一言）
  bad: string; // 苦手（一言）
  price: number; // あとでクレジットで買う仕組みにするときの値段（今は使わない）
  look: BikeLook;
  voice: EngineVoice;
}

export const BIKES: Record<BikeId, BikeInfo> = {
  mx: {
    id: 'mx',
    name: 'ジンライ RX450',
    kind: 'モトクロッサー',
    good: 'ジャンプと固い路面に強い（尾根で最速）',
    bad: '砂と泥で空転しやすく、流砂で一番沈む',
    price: 0,
    look: { body: '#e8452c', dark: '#a82e1b', plastic: '#f6f6f2', seatY: 0.5, tank: 'slim', light: false },
    voice: { brightness: 1.45, thump: 0.55, sub: 0.45, drive: 1.25, roughness: 1.15 },
  },
  enduro: {
    id: 'enduro',
    name: 'ツチグモ EN300',
    kind: 'エンデューロ',
    good: '泥・根・岩に強い（森で最速）。砂もそこそこ',
    bad: '最高速と大ジャンプは苦手',
    price: 0,
    look: { body: '#3a6fd8', dark: '#274d9c', plastic: '#e9edf2', seatY: 0.46, tank: 'slim', light: true },
    voice: { brightness: 0.8, thump: 1.0, sub: 1.4, drive: 1.1, roughness: 0.9 },
  },
  trail: {
    id: 'trail',
    name: 'マメシバ TR250',
    kind: 'トレール',
    good: '砂・泥で空転しにくく、流砂でも沈みにくい（砂漠で最速）',
    bad: 'パワーと最高速は控えめ。固い路面とジャンプは不利',
    price: 0,
    look: { body: '#1fb5a5', dark: '#168478', plastic: '#f2f2ef', seatY: 0.43, tank: 'round', light: false },
    voice: { brightness: 0.72, thump: 1.6, sub: 1.0, drive: 0.8, roughness: 0.8 },
  },
};

/** 古い記録のバイクID（'trail' 以外のものが来ても名前だけは出す） */
export const bikeName = (id: string) => BIKES[id as BikeId]?.name ?? id;
export const bikeInfo = (id: string): BikeInfo => BIKES[id as BikeId] ?? BIKES.trail;

/** 選べるかどうか（あとでクレジットで買う仕組みにするときはここで決める） */
export const bikeOwned = (_id: BikeId) => true;

const KEY = 'ridgerun.bike';
/** 前回選んだバイク */
export function selectedBike(): BikeId {
  try {
    const id = localStorage.getItem(KEY) as BikeId | null;
    if (id && BIKE_IDS.includes(id) && bikeOwned(id)) return id;
  } catch {
    // 読めなくても最初のバイクで遊べる
  }
  return 'trail';
}
export function selectBike(id: BikeId) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // 保存できなくても今回は選んだバイクで走る
  }
}

/** 性能の棒グラフ（1〜5）。調整値から作るので、パネルで変えれば棒も変わる。3台の中での比べ方 */
export function bikeBars(id: BikeId): { label: string; v: number }[] {
  const metric: [string, (b: BikeId) => number][] = [
    ['パワー', (b) => bikeStat(b, 'power') * (0.6 + 0.4 * bikeStat(b, 'lowEnd'))],
    ['最高速', (b) => bikeStat(b, 'topSpeed')],
    ['泥・岩', (b) => (bikeStat(b, 'gripMud') + bikeStat(b, 'gripRock')) / 2 - 0.08 * bikeStat(b, 'spin')],
    ['砂', (b) => bikeStat(b, 'gripSand') - 0.3 * bikeStat(b, 'spinSoft') - 0.2 * bikeStat(b, 'sink')],
    ['ジャンプ', (b) => bikeStat(b, 'airSpin') + 0.5 * bikeStat(b, 'suspHz') - 0.3 * bikeStat(b, 'mass')],
    ['扱いやすさ', (b) => bikeStat(b, 'landTol') + 0.5 * bikeStat(b, 'lift')],
  ];
  return metric.map(([label, f]) => {
    const all = BIKE_IDS.map(f);
    const lo = Math.min(...all);
    const hi = Math.max(...all);
    return { label, v: hi - lo < 1e-6 ? 3 : 1.5 + (3.5 * (f(id) - lo)) / (hi - lo) };
  });
}
