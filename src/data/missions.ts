// ミッション（チャレンジ）と、クリアでもらえるバイクのカラー。遊び方のTIPS

export interface Mission {
  id: string;
  name: string;
  desc: string;
  /** ごほうびのカラー（タンク・サイドカバーの色と、その影の色） */
  color: { name: string; body: string; dark: string };
}

export const MISSIONS: Mission[] = [
  { id: 'start', name: 'スタートダッシュ', desc: '「2」が出たらアクセルを押して、GOOD START 以上を決める', color: { name: 'ライム', body: '#9ad12b', dark: '#64901a' } },
  { id: 'rocket', name: 'ROCKET START', desc: '「2」が出ているあいだに押し始めて、ROCKET START! を決める', color: { name: 'ロケットオレンジ', body: '#ff7a1a', dark: '#b8500a' } },
  { id: 'backboost', name: 'バックフリップでブースト', desc: '空中で後傾してバク転し、着地を決めてブースト', color: { name: 'ターコイズ', body: '#19c2b8', dark: '#0f857e' } },
  { id: 'frontboost', name: 'フロントフリップでブースト', desc: '空中で前傾して前転し、着地を決めてブースト', color: { name: 'マゼンタ', body: '#e0338f', dark: '#9c1f62' } },
  { id: 'double', name: '2回転フリップ', desc: '大きなジャンプで2回転して着地する（DOUBLE）', color: { name: 'パープル', body: '#8a4fe0', dark: '#5c2fa3' } },
  { id: 'perfect3', name: 'PERFECT LANDING を3回連続', desc: '前後輪をそろえたきれいな着地を、3回続けて決める', color: { name: 'サンイエロー', body: '#ffcf1f', dark: '#b8900a' } },
  { id: 'boost3', name: 'ブースト3回', desc: '1回の走りで、フリップのブーストを3回決める', color: { name: 'アイスブルー', body: '#6fd6ff', dark: '#3a95bd' } },
  { id: 'gold-ridge', name: '尾根の試練で金メダル', desc: 'コース「尾根の試練」で金メダルを取る', color: { name: 'ゴールド', body: '#d9a92b', dark: '#94701a' } },
  { id: 'gold-forest', name: 'けものみちの森で金メダル', desc: 'コース「けものみちの森」で金メダルを取る', color: { name: 'フォレストグリーン', body: '#2f8a3e', dark: '#1d5c28' } },
  { id: 'gold-desert', name: '夕陽の砂丘ラリーで金メダル', desc: 'コース「夕陽の砂丘ラリー」で金メダルを取る', color: { name: 'サンドベージュ', body: '#d8b27a', dark: '#9a7a4a' } },
  { id: 'quicksand', name: '流砂を止まらずに抜ける', desc: '砂漠の流砂ゾーンを、止まらずに最後まで走り抜ける', color: { name: 'デザートブラウン', body: '#a0643a', dark: '#6b4024' } },
  { id: 'nocp', name: 'ノーミス完走', desc: 'クラッシュせず、チェックポイントにも戻らずにゴールする', color: { name: 'パールホワイト', body: '#f2f2ee', dark: '#b9bcc2' } },
  { id: 'allcourses', name: '3コース完走', desc: '3つのコースをすべて完走する', color: { name: 'ミッドナイト', body: '#2a3550', dark: '#161d2e' } },
  { id: 'allbikes', name: '3台すべてで完走', desc: '3台のバイクそれぞれで、どこかのコースを完走する', color: { name: 'ガンメタル', body: '#5d6670', dark: '#3a4048' } },
  { id: 'cpuwin', name: 'CPUレースで1位', desc: 'CPUライダーと走って1位でゴールする', color: { name: 'チェリーピンク', body: '#ff8fb8', dark: '#c45c85' } },
  { id: 'rival', name: 'ゴーストに勝つ', desc: 'ランキングの人のゴーストと勝負して勝つ', color: { name: 'ブラック', body: '#2b2c31', dark: '#141417' } },
];

/** コースの読み込み中・ポーズ・リザルトに1つ出すTIPS */
export const TIPS = [
  'フリップを決めて着地するとブースト',
  '「2」が出たらアクセルでロケットスタート',
  '泥ではアクセルを開けすぎない',
  '登りは前傾、下りは後傾',
  '着地の坂に車体を合わせて前後輪で着くと PERFECT LANDING',
  '段差や丸太は、後傾＋アクセルで前輪を上げて越える',
  '砂の登りはアクセルをポンポンと開け閉め',
  '流砂では止まらずに、少し後傾して走り抜ける',
  '動けなくなったら T キー（スマホは ⚑ CP ボタン）で1つ前のチェックポイントへ',
  '大きなジャンプの前は、ブレーキで速さを合わせる',
  'バイクごとに得意な路面がある。コースに合わせて選ぼう',
  'ミッションをクリアすると、バイクの新しいカラーがもらえる',
];
