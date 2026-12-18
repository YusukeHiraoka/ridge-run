// アップデート情報（お知らせ）。新しい順に並べる。いちばん上のバージョンは package.json の version と同じにする（ビルドで確かめる）
// 遊ぶ人に向けた短い言葉で書く（プログラムの用語は使わない）

export type NewsKind = 'new' | 'tune' | 'fix' | 'important';

export interface NewsItem {
  version: string;
  date: string; // 2026-12-19
  title: string;
  kind: NewsKind;
  points: string[]; // 3〜6個
}

/** 種類の名前と色（新機能＝オレンジ、調整＝青、修正＝緑、大事なお知らせ＝赤） */
export const NEWS_KIND: Record<NewsKind, { label: string; color: string }> = {
  new: { label: '新機能', color: '#ff8a1f' },
  tune: { label: '調整', color: '#3f7bff' },
  fix: { label: '不具合の修正', color: '#2fae5a' },
  important: { label: '大事なお知らせ', color: '#e2343c' },
};

export const NEWS: NewsItem[] = [
  {
    version: '0.3.0',
    date: '2026-12-19',
    title: 'ミッションとゼッケン番号',
    kind: 'new',
    points: [
      'タイトルに「ミッション」を追加。16個のミッションをクリアすると、バイクの新しいカラーがもらえます',
      'もらったカラーは、バイクを選ぶ画面で変えられます',
      'ゼッケン番号を 0〜999 の好きな番号に変えられるように。ジャージとバイクのゼッケンに入ります',
      '走っている最中に、ロケットスタートやフリップのブーストのコツを教えてくれるように（設定でオフにできます）',
      'ゴールのあとに「次はこれを試そう」とワンポイントのTIPSが出るように',
      'タイトルに「お知らせ」を追加しました',
    ],
  },
  {
    version: '0.2.3',
    date: '2026-12-18',
    title: 'フリップのブーストがかかりにくかったのを直しました',
    kind: 'fix',
    points: [
      '下り坂に着地するジャンプでも、1回転がちゃんと数えられるように',
      'フリップの着地は、少しくらい傾いていてもブーストがかかるように',
      '強めに着地しても、ブーストは消えなくなりました（少しだけ減速します）',
      'アクセルを離して着地しても、ブーストがたまるように',
    ],
  },
  {
    version: '0.2.2',
    date: '2026-12-18',
    title: 'フリップでブースト！',
    kind: 'new',
    points: [
      '空中で回って着地すると、ブーストで一気に加速します',
      '1回転より2回転、2回転より3回転のほうが長く続きます',
      'きれいに着地すると、さらに強いブーストに',
      'バイクごとにブーストの強さが少しちがいます',
    ],
  },
  {
    version: '0.2.1',
    date: '2026-12-18',
    title: '砂漠に流砂ゾーン・バイクの調整',
    kind: 'tune',
    points: [
      '「夕陽の砂丘ラリー」に流砂ゾーンを追加。止まると沈んで飲み込まれます',
      'コースが変わったので、砂漠のランキングは新しくなりました',
      '尾根はジンライ、森はツチグモ、砂漠はマメシバがいちばん速くなるように調整しました',
    ],
  },
  {
    version: '0.2.0',
    date: '2026-12-18',
    title: 'コースとバイクが増えました',
    kind: 'new',
    points: [
      '新しいコース「けものみちの森」と「夕陽の砂丘ラリー」',
      'バイクが3台に。コースに合わせて選べます',
      'ランキングの人のゴーストや、CPUライダーと勝負できるように',
      '挑戦状のURLと、結果のシェア画像',
      'カウントダウンの「2」でアクセルを押すとロケットスタート',
      'タイトル画面が新しくなりました',
    ],
  },
  {
    version: '0.1.0',
    date: '2026-12-17',
    title: 'RIDGE RUN をはじめました',
    kind: 'new',
    points: [
      'オフロードバイクで駆け抜ける、横スクロールのタイムアタック',
      'コース「尾根の試練」：丸太・岩・泥の坂・大ジャンプ',
      'メダル・自己ベストのゴースト・ジャンプのスコア',
      'みんなと競えるオンラインランキング',
    ],
  },
];

/** バージョンの新しさを比べる（a が新しければ正） */
export function cmpVersion(a: string, b: string) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

const SEEN = 'ridgerun.newsSeen';

/** 最後に読んだお知らせのバージョン（なし＝"0"） */
export const newsSeen = () => localStorage.getItem(SEEN) ?? '0';
export const markNewsSeen = () => localStorage.setItem(SEEN, NEWS[0].version);
export const hasUnread = () => cmpVersion(NEWS[0].version, newsSeen()) > 0;
