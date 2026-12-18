// コースのデータの型（地形は点列・路面区間・水面などのデータだけで表す）

export type Surface = 'hard' | 'mud' | 'water' | 'sand' | 'quicksand';
/** 砂（流砂も含む） */
export const isSand = (s: Surface) => s === 'sand' || s === 'quicksand';

/** コースID：元のID＋バージョン（例：ridge-trial-v2）。地形を変えたらバージョンを上げる */
export const courseId = (baseId: string, version: number) => `${baseId}-v${version}`;

export interface CourseData {
  /** 見た目の種類（ridge：観客のいる尾根、forest：森、desert：夕暮れの砂漠）。なし＝ridge */
  theme?: 'ridge' | 'forest' | 'desert';
  /** バージョンつきのコースID。自己ベスト・記録・ランキングはこの単位で分かれる */
  id: string;
  baseId: string;
  /** 地形を変えたら上げる（古いバージョンの記録は使わない） */
  version: number;
  name: string;
  /** メダルのタイム（秒）。これ以内なら獲得 */
  medals: { gold: number; silver: number; bronze: number };
  points: [number, number][]; // 地形の点列（x は単調増加, m）
  surfaces: { from: number; to: number; type: Surface }[]; // 指定がない区間はハードパック
  water: { from: number; to: number; level: number; mud?: boolean }[]; // 水面の高さ（mud：深い泥だまり）
  start: number;
  finish: number;
  /** ゲート（アーチ）。通過すると花火が上がる */
  gates: Gate[];
  /** 旗を振るコース員の位置 */
  marshals: number[];
  /** 障害物。at はその手前のチェックポイント（クラッシュしたらここから再開） */
  obstacles: Obstacle[];
  /** 丸太と岩（地形の線とは別の当たり判定を持つ） */
  props: Prop[];
  /** カメラを大きく引く区間（height：画面の縦に映す高さ m） */
  wide: { from: number; to: number; height: number }[];
  /** スローモーションをかける踏み切りの位置（大ジャンプの先端） */
  slowmo: number[];
  /** コースを横切る動物（ぶつかると失速してよろける。クラッシュはしない） */
  crossings?: Crossing[];
  /** 背景・道の脇にいる動物（見た目だけ。近づくと反応する） */
  animals?: AnimalSpot[];
  /** サルがツタを渡って追いかけてくる区間 */
  monkey?: { from: number; to: number }[];
}

export type AnimalKind = 'monkey' | 'deer' | 'boar' | 'rhino' | 'elephant' | 'hippo';

export interface Crossing {
  kind: 'boar' | 'deer';
  x: number; // コースを横切る位置
  trigger: number; // バイクがここを越えたら奥から走り出す
}

export interface AnimalSpot {
  kind: AnimalKind;
  x: number;
  /** 奥行き（0＝コースのすぐ奥、1＝遠く）。遠いほど小さく薄い */
  depth: number;
  /** 動き：idle（その場）、walk（うろうろ）、run（バイクと並走）、pop（泥・水から顔を出す）、spray（鼻で水しぶき） */
  act: 'idle' | 'walk' | 'run' | 'pop' | 'spray';
  /** run：並走する区間の終わり */
  to?: number;
}

export interface Prop {
  kind: 'log' | 'rock';
  x: number; // 中心
  y: number;
  r: number; // 半径
  /** roll：転がる丸太、sink：乗ると少し沈む丸太。なし＝固定 */
  move?: 'roll' | 'sink';
  seed?: number; // 岩の形
}

export interface Obstacle {
  id: string;
  name: string;
  at: number; // チェックポイントの位置（平らな助走路の上）
  marks: number[]; // 障害物の要所（段差の位置など）。テストの操作パターンが使う
  sign?: string; // 手前の看板に出す一言（その技が初めて出てくる障害物だけ）
  tip: string; // 攻略法
}

export interface Gate {
  x: number;
  kind: 'start' | 'finish' | 'jump';
  title: string; // 架空の大会名・スポンサー名
  sub: string;
}

