// 調整値はすべてここに集める。?debug=1 の調整パネルからその場で変えられる。

export const T = {
  // ── 世界 ──
  gravity: 13, // 少し重めにしてジャンプを締まった感じにする (m/s²)

  // ── エンジン・駆動 ──
  driveTorque: 560, // 1速での後輪トルク (N·m)
  idleRpm: 1500,
  maxRpm: 11000,
  shiftUpRpm: 10000,
  shiftDownRpm: 5200,
  shiftCutTime: 0.09, // シフトアップ時に駆動と音が途切れる時間 (秒)
  engineBrake: 30, // アクセルを閉じたときの抵抗トルク
  brakeTorque: 900,
  tireGrip: 1.0, // 路面摩擦に掛ける倍率

  // ── サスペンション ──
  // WheelJoint のバネはホイールの質量基準なので、数値はやや高め
  frontHz: 5.6,
  frontDamp: 1.1,
  rearHz: 6.0,
  rearDamp: 1.2,
  frontTravel: 0.3, // 底づきまでのストローク (m)
  rearTravel: 0.32,
  bottomOutBounce: 0.15, // 底づきで跳ね返る割合 (0=ドスッと止まる)

  // ── 体重移動 ──
  leanTorqueAir: 500, // 空中で車体を回す力（後半の小さなジャンプでも1回転フリップが決まり、大ジャンプの2回転はがんばれば出る強さ）
  leanTorqueGround: 140, // 地上での回す力（ウィリー・ジャックナイフ）
  leanShift: 0.2, // 重心を前後にずらす量 (m)
  wheelieGain: 0.35, // 駆動の力でフロントが持ち上がる強さ（急な登りで開けすぎるとループアウト）
  airSpinDamp: 1.6, // 空中の回転の止まりやすさ
  riderSquatGain: 0.012, // 衝撃でライダーが膝・肘を曲げる量
  riderSquatHz: 4.0,

  // ── ライダー（立ち乗りの姿勢。足はステップ、手はグリップに固定） ──
  riderStandHeight: 0.78, // ステップから腰までの高さ (m)
  riderHipBack: -0.08, // 腰の前後位置（ステップ基準、-が後ろ）(m)
  riderKneeAbsorb: 0.24, // 沈み込みで腰が下がる量 (m)
  riderLeanRange: 0.26, // 体重移動で腰が前後に動く幅 (m)
  riderTorsoBase: 0.55, // 上半身の基本の前傾 (rad)
  riderTorsoLean: 0.35, // 体重移動で上半身が傾く量 (rad)
  riderSmooth: 12, // 体重移動のなめらかさ（大きいほど素早く追従）

  // ── 着地 ──
  landMedium: 6.5, // この速さ(m/s)以上で「中」
  landLarge: 10.5, // この速さ以上で「大」
  cleanLandWindow: 0.12, // 前後輪がこの秒数以内に着地したら「きれいな着地」
  cleanLandAngle: 15, // 斜面とのずれがこの角度以内ならきれい (度)
  cleanLandBoost: 1.5, // きれいな着地での加速 (m/s)
  crashLandAngle: 50, // 「中」以上の着地で地面とこれ以上ずれていたらクラッシュ (度)
  // ここから下は転ばずに「タイムロス」：車体がグラッと揺れて大きく減速する
  badLandAngle: 22, // 「中」以上の着地で地面とこれ以上ずれていたら着地が乱れる (度)
  noseLandAngle: 15, // 前輪だけで着地して、これ以上前下がりなら着地が乱れる (度)
  tailLandAngle: 28, // 後輪だけで着地して、これ以上前上がりなら着地が乱れる (度)
  slamImpact: 15, // この速さ(m/s)以上で叩きつけたら着地が乱れる（飛びすぎ）
  badLandSlow: 0.5, // 乱れた着地で失う速さの割合
  badLandSquash: 2.5, // 乱れた着地でサスを押し込む強さ (m/s)
  headCrashSpeed: 4, // ライダーの頭がこれ以上の速さで地面に当たったらクラッシュ (m/s)
  loopoutAngle: 75, // 後輪だけで走っていて、これ以上前上がりならひっくり返る (度)
  endoAngle: 45, // 前輪だけで、これ以上前下がりなら前につんのめって失速する (度)
  endoSlow: 2.5, // つんのめっている間に速さが落ちる割合 (1/秒)
  endoRecover: 220, // つんのめりから立て直す力（前を持ち上げる）
  flipHold: 0.2, // ループアウト・つんのめりの角度がこの秒数続いたらクラッシュ
  respawnDelay: 0.6, // クラッシュから再開までの秒数

  // ── カメラ ──
  camViewHeight: 9.5, // 縦に見える範囲 (m)。大きいほど広角
  camZoomOut: 0.4, // 最高速付近でのズームアウト量（割合）
  camLookAhead: 0.45, // 進む方向の先を見る量（速度×秒）
  camFollowX: 9, // 横の追従の速さ
  camFollowY: 4.5, // 縦の追従の速さ（低いほど着地でカメラが沈む）
  camScreenY: 0.12, // バイクを画面中央からどれだけ下に置くか（割合）
  shakeScale: 1.0, // 揺れ全体の倍率（0で揺れなし）
  shakeMaxOffset: 0.45, // 最大の揺れ幅 (m)
  shakeMaxAngle: 0.045, // 最大の傾き (rad)
  shakeFreq: 22, // 揺れの細かさ
  traumaDecay: 1.6, // トラウマ値が減る速さ (/秒)
  traumaSmall: 0.1,
  traumaMedium: 0.35,
  traumaLarge: 0.7,
  zoomPunch: 0.08, // 大きな着地で画面が縮む量

  // ── パーティクル ──
  particleMax: 800,
  dustAmount: 1.0,
  dustSize: 1.0,
  dustLife: 1.0,
  mudAmount: 1.0,
  sandAmount: 1.0, // 砂ぼこりの量（固い土の何倍も出る）
  waterAmount: 1.0,
  landDustAmount: 1.0,

  // ── 演出（着地・トリックの文字） ──
  trickTextOn: 1, // 文字を出すか（1=出す, 0=出さない）
  trickTextSize: 1.0, // 文字の大きさの倍率
  trickTextTime: 1.1, // 表示時間 (秒)
  trickMinAir: 0.55, // これ以上の滞空 (秒) で NICE! などを出す
  trickBigAir: 1.1, // 滞空がこれ以上で BIG AIR! (秒)
  trickBigDist: 12, // または飛距離がこれ以上 (m)
  trickHugeAir: 1.5, // 滞空がこれ以上で HUGE AIR! (秒)
  trickHugeDist: 18, // または飛距離がこれ以上 (m)
  // ── スコア ──
  scoreNice: 100, // NICE!
  scorePerfect: 300, // PERFECT LANDING!（きれいな着地）
  scoreBigAir: 500, // BIG AIR!（＋飛距離・高さに応じて加点）
  scoreHugeAir: 1000, // HUGE AIR!
  scorePerMeter: 25, // 大ジャンプの飛距離 1m ごとの加点
  scorePerHeight: 60, // 大ジャンプの高さ 1m ごとの加点
  scoreFlip: 2000, // 1回転。2回転で2倍、3回転で4倍…
  comboMax: 10, // コンボ倍率の上限

  // ── フリップのブースト（乱れずに着地すると前へ加速） ──
  boostAccel: 8, // 1回転の加速 (m/s²)
  boostTurnGain: 0.35, // 1回転ふえるごとの加速の上乗せ（0.35 = 35%）
  boostTime1: 1.0, // 1回転のブーストの長さ (秒)
  boostTime2: 1.5, // 2回転 (秒)
  boostTime3: 2.0, // 3回転以上 (秒)
  boostPerfect: 1.2, // きれいな着地での上乗せ（加速と長さに掛ける）
  boostRoughTime: 0.75, // 少し乱れたフリップの着地：ブーストの長さに掛ける
  boostRoughAccel: 0.67, // 少し乱れたフリップの着地：加速に掛ける（長さ×加速で約半分）
  flipLandAngle: 35, // フリップの着地で「決まった」とみなす地面とのずれ (度)。普通のジャンプは badLandAngle
  flipNoseAngle: 25, // フリップの着地で、前輪からはこの角度まで許す (度)。普通のジャンプは noseLandAngle
  boostCamZoom: 0.12, // ブースト中にカメラを引く量（0.12 = 12%広く見せる）
  boostMaxSpeed: 30, // この速さ (m/s) を超えたらブーストで押さない（速くなりすぎないための上限）

  // ── 大ジャンプの演出 ──
  slowmoOn: 1, // 大ジャンプの踏み切りでスローモーション（1=オン 0=オフ）
  slowmoScale: 0.35, // スローのときの速さ（1=ふつう）
  slowmoTime: 0.9, // スローを続ける時間（実時間の秒）
  wideZoom: 1, // 大ジャンプの区間でカメラを引く強さ（0=引かない, 1=コースの指定どおり）
  scoreBigJump: 2, // 大ジャンプでの得点の倍率（フリップも含む）

  // ── 丸太 ──
  logSink: 0.14, // 乗ると沈む丸太が沈む深さ (m)

  // ── 大会の雰囲気 ──
  crowdAmount: 1.0, // 観客の人数（0〜1の割合）。重いと自動で減る
  flagAmount: 1.0, // 旗の数（0〜1の割合）。重いと自動で減る
  crowdFade: 0.45, // 観客を空の色に溶かす量
  crowdReact: 9, // バイクがこの距離(m)まで近づくと観客が反応
  fireworkAmount: 1.0, // 花火の粒の量

  // ── 路面 ──
  frictionHard: 1.1,
  frictionMud: 0.6,
  frictionWater: 0.75,
  dragMud: 55, // 泥の転がり抵抗 (N/(m/s))
  softDragGrip: 3, // 泥・砂の抵抗がバイクのグリップでどれだけ変わるか（抵抗 × グリップ^-この値）
  dragWater: 18, // 水の抵抗 (N/(m/s)²)
  dragMudPool: 2.4, // 深い泥だまりの抵抗（水の何倍か）
  animalHitSlow: 0.45, // 横切る動物にぶつかったときに残る速さの割合
  spinGripLoss: 0.25, // 後輪が空転したときに落ちるグリップの割合（固い土）
  spinGripLossMud: 0.45, // 同じく泥（開けすぎると登れない）
  frictionSand: 0.5,
  dragSand: 32, // 砂の転がり抵抗 (N/(m/s))。タイヤが沈んで失速する
  spinGripLossSand: 0.6, // 砂で空転したときのグリップ低下（開けすぎると掘って進まない）
  dragSandDig: 100, // 砂で後輪が空転すると、砂を掘って沈む抵抗 (N/(空転の量))
  // 流砂：遅いと沈んでいき（sink 0→1）、沈むほど進みにくく空転しやすい。1 で飲み込まれてチェックポイントへ
  frictionQuicksand: 0.42,
  dragQuicksand: 45, // 流砂の転がり抵抗 (N/(m/s))
  sinkRate: 0.42, // 止まっているときに沈む速さ（1秒あたり）。速いほど遅く沈む
  sinkSafeSpeed: 8, // これより速いと沈まない (m/s)
  sinkRecover: 0.5, // 速く走っているときに浮き上がる速さ（1秒あたり）
  sinkFrontLift: 0.35, // 前輪が浮いているときの沈む速さの割合（後傾して前輪を浮かせると沈みにくい）
  sinkSpin: 0.08, // 後輪の空転で掘って沈む速さ（空転の量あたり）
  sinkDrag: 900, // 沈んだぶんの抵抗 (N、sink=1 のとき)
  sinkGripLoss: 0.6, // 沈んだぶんの後輪のグリップ低下の割合
  swallowDelay: 0.5, // 飲み込まれてから再開までの秒数（すぐ再開）

  // ── 音 ──
  masterVolume: 0.8,
  engineVolume: 0.55,
  sfxVolume: 0.9,
  engineBrightness: 1.0, // ローパスの開き具合
  engineResonance: 3.0, // ローパスのクセ（Q）
  engineRoughness: 1.0, // 吸排気ノイズの量
  engineDrive: 2.2, // 歪みの強さ
  engineThump: 0.55, // 単気筒のバラバラ感（音量の揺れの深さ）
  engineSub: 0.4, // 低い唸り（半分の周波数）の量
  afterfireChance: 0.5, // アクセルを急に閉じたときのパンッの確率

  // ── スタートダッシュ（カウントダウンの「2」のあいだにアクセルを押し始め、GO まで押し続ける） ──
  startDashCenter: 1.5, // ちょうどいいタイミング（GO までの残り秒。1.5＝「2」の真ん中）
  startDashPerfect: 0.5, // PERFECT（ROCKET START!）になる幅（± 秒）。1.5±0.5＝「2」が出ているあいだずっと
  startDashGood: 0.8, // GOOD START になる幅（± 秒）。「1」になって0.3秒以内。「3」のうちから押していたら空転
  startBoostAccel: 6, // ブーストの加速（m/s²。GOOD はこの6割）
  startBoostTime: 1.6, // ブーストの長さ（秒）
  startSpinTime: 0.8, // 早すぎたときに後輪が空転する長さ（秒）

  // ── バイクごとの性能（mx＝ジンライ RX450、enduro＝ツチグモ EN300、trail＝マメシバ TR250） ──
  // 倍率は上の共通の値に掛ける。trail（今までのバイク）がおおむね基準（1）
  // power：トルク／topSpeed：最高速（ギア比）／lowEnd：低い回転でのトルクの残り方（0〜1、大きいほど粘る）／maxRpm：最高回転（音の高さ・変速）
  // mass：重さ／gripHard・gripMud・gripSand・gripRock：固い土・泥と水・砂・岩や丸太のグリップ／spin：空転でグリップが落ちる量
// spinSoft：泥と砂でのさらに空転しやすさ（spin に掛ける）／sink：流砂での沈みやすさ
  // suspHz・suspDamp：サスの硬さ・減衰／airSpin：空中での回しやすさ／lift：前輪の上げやすさ／landTol：着地の許容範囲（大きいほど転びにくい）
// landBoost：きれいな着地での加速（サスが硬く着地に強いバイクほど、着地から伸びる）
  mx_power: 1.16,
  mx_topSpeed: 1.07,
  mx_lowEnd: 0.6,
  mx_maxRpm: 12800,
  mx_mass: 0.94,
  mx_gripHard: 1.05,
  mx_gripMud: 0.95,
  mx_gripRock: 0.95,
  mx_spin: 1.3,
  mx_gripSand: 0.85,
  mx_spinSoft: 1.6,
  mx_sink: 1.5,
  mx_suspHz: 1.05,
  mx_suspDamp: 1.05,
  mx_airSpin: 1.2,
  mx_boost: 1.0,
  mx_lift: 0.9,
  mx_landTol: 1.0,
  mx_landBoost: 3.5,

  enduro_power: 1.0,
  enduro_topSpeed: 0.94,
  enduro_lowEnd: 0.92,
  enduro_maxRpm: 10000,
  enduro_mass: 1.06,
  enduro_gripHard: 0.98,
  enduro_gripMud: 1.35,
  enduro_gripRock: 1.4,
  enduro_spin: 0.55,
  enduro_gripSand: 0.85,
  enduro_spinSoft: 1.1,
  enduro_sink: 0.9,
  enduro_suspHz: 0.9,
  enduro_suspDamp: 0.95,
  enduro_airSpin: 0.9,
  enduro_boost: 1.1,
  enduro_lift: 1.15,
  enduro_landTol: 1.05,
  enduro_landBoost: 0.6,

  trail_power: 1.0,
  trail_topSpeed: 1.0,
  trail_lowEnd: 0.72,
  trail_maxRpm: 11000,
  trail_mass: 1.0,
  trail_gripHard: 0.97,
  trail_gripMud: 1.0,
  trail_gripRock: 1.05,
  trail_spin: 1.0,
  trail_gripSand: 1.3,
  trail_spinSoft: 0.45,
  trail_sink: 0.45,
  trail_suspHz: 1.0,
  trail_suspDamp: 1.0,
  trail_airSpin: 1.0,
  trail_boost: 1.2,
  trail_lift: 1.15,
  trail_landTol: 1.3,
  trail_landBoost: 0.7,
};

export type BikeId = 'mx' | 'enduro' | 'trail';
export const BIKE_IDS: BikeId[] = ['mx', 'enduro', 'trail'];
const BIKE_KEYS = ['power', 'topSpeed', 'lowEnd', 'maxRpm', 'mass', 'gripHard', 'gripMud', 'gripSand', 'gripRock', 'spin', 'spinSoft', 'sink', 'suspHz', 'suspDamp', 'airSpin', 'lift', 'landTol', 'landBoost', 'boost'] as const;
export type BikeKey = (typeof BIKE_KEYS)[number];
/** バイクごとの性能の値（調整パネルで変えた値がその場で効く） */
export const bikeStat = (id: BikeId, k: BikeKey): number => (T as Record<string, number>)[`${id}_${k}`] ?? 1;

export type TuningKey = keyof typeof T;

/** 調整パネルの項目 [キー, 表示名, 最小, 最大, 刻み] をグループごとに並べる */
const BIKE_PANEL: [BikeKey, string, number, number, number][] = [
  ['power', 'パワー（倍）', 0.5, 1.6, 0.01],
  ['topSpeed', '最高速（倍）', 0.7, 1.3, 0.01],
  ['lowEnd', '低回転のトルク（0〜1）', 0.2, 1, 0.01],
  ['maxRpm', '最高回転', 7000, 14000, 100],
  ['mass', '重さ（倍）', 0.7, 1.4, 0.01],
  ['gripHard', 'グリップ：固い土（倍）', 0.6, 1.5, 0.01],
  ['gripMud', 'グリップ：泥・水（倍）', 0.5, 1.6, 0.01],
  ['gripSand', 'グリップ：砂（倍）', 0.5, 1.6, 0.01],
  ['gripRock', 'グリップ：岩・丸太（倍）', 0.5, 1.6, 0.01],
  ['spin', '空転しやすさ（倍）', 0, 3, 0.05],
  ['spinSoft', '泥・砂での空転しやすさ（倍）', 0, 3, 0.05],
  ['sink', '流砂での沈みやすさ（倍）', 0, 3, 0.05],
  ['suspHz', 'サスの硬さ（倍）', 0.6, 1.5, 0.01],
  ['suspDamp', 'サスの減衰（倍）', 0.5, 1.6, 0.01],
  ['airSpin', '空中での回しやすさ（倍）', 0.5, 1.6, 0.01],
  ['boost', 'フリップのブーストの強さ（倍）', 0.5, 2, 0.01],
  ['lift', '前輪の上げやすさ（倍）', 0.5, 1.6, 0.01],
  ['landTol', '着地の許容範囲（倍）', 0.7, 1.8, 0.01],
  ['landBoost', 'きれいな着地での加速（倍）', 0, 3, 0.05],
];
const BIKE_PANEL_NAME: Record<BikeId, string> = { mx: 'バイク：ジンライ RX450', enduro: 'バイク：ツチグモ EN300', trail: 'バイク：マメシバ TR250' };

export const TUNING_GROUPS: { name: string; items: [TuningKey, string, number, number, number][] }[] = [
  {
    name: 'サスペンション',
    items: [
      ['frontHz', 'フロントのバネ (Hz)', 1, 12, 0.1],
      ['frontDamp', 'フロントの減衰', 0.05, 3, 0.05],
      ['rearHz', 'リアのバネ (Hz)', 1, 12, 0.1],
      ['rearDamp', 'リアの減衰', 0.05, 3, 0.05],
      ['frontTravel', 'フロントのストローク (m)', 0.1, 0.5, 0.01],
      ['rearTravel', 'リアのストローク (m)', 0.1, 0.5, 0.01],
      ['bottomOutBounce', '底づきの跳ね返り', 0, 1, 0.05],
    ],
  },
  {
    name: 'ライダー',
    items: [
      ['riderStandHeight', '立ち乗りの高さ (m)', 0.5, 0.88, 0.01],
      ['riderHipBack', '腰の前後位置 (m)', -0.3, 0.15, 0.01],
      ['riderKneeAbsorb', '膝の吸収量 (m)', 0, 0.45, 0.01],
      ['riderSquatGain', '衝撃への反応', 0, 0.04, 0.001],
      ['riderSquatHz', '沈んでから戻る速さ', 1, 10, 0.1],
      ['riderLeanRange', '体重移動の幅 (m)', 0, 0.4, 0.01],
      ['riderTorsoBase', '上半身の前傾 (rad)', 0, 1.1, 0.01],
      ['riderTorsoLean', '体重移動での上半身の傾き', 0, 0.8, 0.01],
      ['riderSmooth', '動きのなめらかさ', 2, 30, 0.5],
    ],
  },
  {
    name: 'カメラ',
    items: [
      ['shakeScale', '揺れの倍率', 0, 3, 0.05],
      ['shakeMaxOffset', '揺れ幅 (m)', 0, 1.5, 0.01],
      ['shakeMaxAngle', '揺れの傾き', 0, 0.15, 0.005],
      ['shakeFreq', '揺れの細かさ', 2, 50, 1],
      ['traumaDecay', '揺れが収まる速さ', 0.3, 5, 0.1],
      ['traumaSmall', '着地「小」の揺れ', 0, 1, 0.01],
      ['traumaMedium', '着地「中」の揺れ', 0, 1, 0.01],
      ['traumaLarge', '着地「大」の揺れ', 0, 1, 0.01],
      ['zoomPunch', 'ズームパンチ', 0, 0.3, 0.01],
      ['camViewHeight', 'カメラの広さ（見える高さ m）', 4, 20, 0.5],
      ['camZoomOut', '速度でのズームアウト', 0, 1, 0.05],
      ['camLookAhead', '先読み', 0, 1.5, 0.05],
      ['camFollowX', '横の追従', 1, 20, 0.5],
      ['camFollowY', '縦の追従', 1, 20, 0.5],
      ['camScreenY', 'バイクの画面位置', -0.3, 0.4, 0.01],
    ],
  },
  {
    name: 'パーティクル',
    items: [
      ['particleMax', '上限', 100, 2000, 50],
      ['dustAmount', '土ぼこりの量', 0, 3, 0.05],
      ['dustSize', '土ぼこりの大きさ', 0.3, 3, 0.05],
      ['dustLife', '土ぼこりの残り時間', 0.3, 3, 0.05],
      ['mudAmount', '泥はねの量', 0, 3, 0.05],
      ['sandAmount', '砂ぼこりの量', 0, 3, 0.05],
      ['waterAmount', '水しぶきの量', 0, 3, 0.05],
      ['landDustAmount', '着地の土煙の量', 0, 3, 0.05],
    ],
  },
  {
    name: 'エンジン音',
    items: [
      ['masterVolume', '全体の音量', 0, 1, 0.01],
      ['engineVolume', 'エンジン音量', 0, 1, 0.01],
      ['sfxVolume', '効果音量', 0, 1, 0.01],
      ['engineBrightness', '明るさ（ローパス）', 0.2, 3, 0.05],
      ['engineResonance', 'クセ（Q）', 0.3, 12, 0.1],
      ['engineRoughness', '荒さ（ノイズ）', 0, 3, 0.05],
      ['engineDrive', '歪み', 0, 8, 0.1],
      ['engineThump', 'バラバラ感', 0, 1, 0.01],
      ['engineSub', '低い唸り', 0, 1, 0.01],
      ['afterfireChance', 'アフターファイア確率', 0, 1, 0.05],
    ],
  },
  {
    name: 'スタートダッシュ',
    items: [
      ['startDashCenter', 'ちょうどいい瞬間（GOまでの秒）', 1, 2, 0.05],
      ['startDashPerfect', 'ROCKET START の幅（±秒）', 0.02, 1, 0.01],
      ['startDashGood', 'GOOD START の幅（±秒）', 0.05, 1.5, 0.01],
      ['startBoostAccel', 'ブーストの加速', 0, 20, 0.5],
      ['startBoostTime', 'ブーストの長さ (秒)', 0, 4, 0.1],
      ['startSpinTime', '早すぎたときの空転 (秒)', 0, 2, 0.05],
    ],
  },
  {
    name: '駆動・体重移動',
    items: [
      ['gravity', '重力', 5, 25, 0.5],
      ['driveTorque', 'トルク', 100, 1500, 10],
      ['maxRpm', '回転数の上限', 6000, 14000, 100],
      ['shiftUpRpm', 'シフトアップ回転数', 5000, 13500, 100],
      ['shiftDownRpm', 'シフトダウン回転数', 2000, 9000, 100],
      ['shiftCutTime', 'シフトの途切れ (秒)', 0, 0.3, 0.01],
      ['engineBrake', 'エンジンブレーキ', 0, 200, 5],
      ['brakeTorque', 'ブレーキ', 100, 3000, 50],
      ['tireGrip', 'タイヤのグリップ', 0.3, 2, 0.05],
      ['leanTorqueAir', '空中の回転力', 0, 1000, 10],
      ['leanTorqueGround', '地上の回転力', 0, 600, 10],
      ['leanShift', '重心移動 (m)', 0, 0.5, 0.01],
      ['wheelieGain', 'アクセルでフロントが上がる強さ', 0, 1.5, 0.01],
      ['airSpinDamp', '空中の回転の止まりやすさ', 0, 6, 0.1],
    ],
  },
  {
    name: '着地',
    items: [
      ['landMedium', '「中」の速さ (m/s)', 1, 10, 0.1],
      ['landLarge', '「大」の速さ (m/s)', 3, 20, 0.1],
      ['cleanLandWindow', 'きれいな着地の時間差 (秒)', 0, 0.4, 0.01],
      ['cleanLandAngle', 'きれいな着地の角度 (度)', 0, 45, 1],
      ['cleanLandBoost', 'きれいな着地の加速', 0, 5, 0.1],
      ['crashLandAngle', '着地でクラッシュする角度のずれ (度)', 20, 90, 1],
      ['badLandAngle', '着地が乱れる角度のずれ (度)', 5, 60, 1],
      ['noseLandAngle', '前輪から着地で乱れる角度 (度)', 5, 60, 1],
      ['tailLandAngle', '後輪だけの着地で乱れる角度 (度)', 5, 80, 1],
      ['slamImpact', '叩きつけで乱れる速さ (m/s)', 8, 30, 0.5],
      ['badLandSlow', '乱れた着地の減速 (割合)', 0, 0.9, 0.05],
      ['badLandSquash', '乱れた着地でサスを押し込む強さ', 0, 6, 0.1],
      ['headCrashSpeed', '頭が当たって転ぶ速さ (m/s)', 0, 12, 0.5],
      ['loopoutAngle', 'ループアウトの角度 (度)', 40, 100, 1],
      ['endoAngle', 'つんのめって失速する角度 (度)', 20, 90, 1],
      ['endoSlow', 'つんのめりの失速', 0, 8, 0.1],
      ['endoRecover', 'つんのめりから立て直す力', 0, 600, 10],
      ['flipHold', 'ひっくり返りの判定時間 (秒)', 0, 0.6, 0.02],
      ['respawnDelay', '再開までの秒数', 0.2, 2, 0.05],
    ],
  },
  {
    name: 'トリック',
    items: [
      ['boostAccel', 'ブースト：1回転の加速 (m/s²)', 0, 20, 0.5],
      ['boostTurnGain', 'ブースト：1回転ふえるごとの上乗せ', 0, 1.5, 0.05],
      ['boostTime1', 'ブースト：1回転の長さ (秒)', 0, 4, 0.1],
      ['boostTime2', 'ブースト：2回転の長さ (秒)', 0, 4, 0.1],
      ['boostTime3', 'ブースト：3回転以上の長さ (秒)', 0, 5, 0.1],
      ['boostPerfect', 'ブースト：きれいな着地の上乗せ（倍）', 1, 2, 0.05],
      ['boostMaxSpeed', 'ブースト：押すのをやめる速さ (m/s)', 10, 40, 0.5],
      ['boostCamZoom', 'ブースト：カメラを引く量', 0, 0.5, 0.01],
      ['boostRoughTime', 'ブースト：少し乱れた着地の長さ（倍）', 0, 1, 0.05],
      ['boostRoughAccel', 'ブースト：少し乱れた着地の加速（倍）', 0, 1, 0.05],
      ['flipLandAngle', 'フリップの着地で許す角度のずれ (度)', 10, 60, 1],
      ['flipNoseAngle', 'フリップの着地で許す前輪からの角度 (度)', 5, 50, 1],
    ],
  },
  {
    name: '演出',
    items: [
      ['trickTextOn', '文字を出す（1=オン 0=オフ）', 0, 1, 1],
      ['trickTextSize', '文字の大きさ', 0.4, 2, 0.05],
      ['trickTextTime', '表示時間 (秒)', 0.4, 3, 0.05],
      ['trickMinAir', 'NICE! を出す滞空 (秒)', 0.2, 1.5, 0.05],
      ['trickBigAir', 'BIG AIR の滞空 (秒)', 0.5, 2.5, 0.05],
      ['trickBigDist', 'BIG AIR の飛距離 (m)', 4, 30, 0.5],
      ['trickHugeAir', 'HUGE AIR の滞空 (秒)', 0.8, 3, 0.05],
      ['trickHugeDist', 'HUGE AIR の飛距離 (m)', 8, 40, 0.5],
      ['scoreNice', 'スコア：NICE', 0, 1000, 10],
      ['scorePerfect', 'スコア：PERFECT LANDING', 0, 2000, 10],
      ['scoreBigAir', 'スコア：BIG AIR', 0, 5000, 50],
      ['scoreHugeAir', 'スコア：HUGE AIR', 0, 10000, 50],
      ['scorePerMeter', 'スコア：飛距離1mごと', 0, 200, 5],
      ['scorePerHeight', 'スコア：高さ1mごと', 0, 500, 5],
      ['scoreFlip', 'スコア：1回転', 0, 20000, 100],
      ['comboMax', 'コンボ倍率の上限', 1, 30, 1],
      ['slowmoOn', '大ジャンプでスロー（1=オン 0=オフ）', 0, 1, 1],
      ['slowmoScale', 'スローの速さ', 0.1, 1, 0.05],
      ['slowmoTime', 'スローの長さ (秒)', 0.2, 3, 0.1],
      ['wideZoom', '大ジャンプでカメラを引く強さ', 0, 1.5, 0.05],
      ['scoreBigJump', '大ジャンプの得点の倍率', 1, 5, 0.5],
    ],
  },
  {
    name: '大会の雰囲気',
    items: [
      ['crowdAmount', '観客の人数', 0, 1, 0.05],
      ['flagAmount', '旗の数', 0, 1, 0.05],
      ['crowdFade', '観客の薄さ', 0, 0.8, 0.02],
      ['crowdReact', '観客が反応する距離 (m)', 0, 20, 0.5],
      ['fireworkAmount', '花火の量', 0, 2, 0.05],
      ['camViewHeight', 'カメラの広さ（見える高さ m）', 4, 20, 0.5],
    ],
  },
  {
    name: '路面',
    items: [
      ['frictionHard', '固い土の摩擦', 0.1, 2, 0.05],
      ['frictionMud', '泥の摩擦', 0.05, 2, 0.05],
      ['logSink', '沈む丸太の深さ (m・リロードで反映)', 0, 0.4, 0.01],
      ['frictionWater', '水たまりの摩擦', 0.05, 2, 0.05],
      ['dragMud', '泥の抵抗', 0, 200, 1],
      ['softDragGrip', '泥・砂の抵抗のバイク差（グリップの何乗で割るか）', 0, 4, 0.1],
      ['frictionSand', '砂の摩擦', 0.05, 2, 0.05],
      ['dragSand', '砂の抵抗', 0, 200, 1],
      ['spinGripLossSand', '砂で空転したときのグリップ低下', 0, 1, 0.05],
      ['frictionQuicksand', '流砂の摩擦', 0.05, 2, 0.05],
      ['dragQuicksand', '流砂の抵抗', 0, 200, 1],
      ['sinkRate', '流砂：止まったときに沈む速さ', 0, 2, 0.02],
      ['sinkSafeSpeed', '流砂：沈まない速さ (m/s)', 1, 20, 0.5],
      ['sinkRecover', '流砂：浮き上がる速さ', 0, 2, 0.05],
      ['sinkFrontLift', '流砂：前輪を浮かせたときの沈む割合', 0, 1, 0.05],
      ['sinkSpin', '流砂：空転で掘って沈む速さ', 0, 0.5, 0.01],
      ['sinkDrag', '流砂：沈んだぶんの抵抗 (N)', 0, 3000, 50],
      ['sinkGripLoss', '流砂：沈んだぶんのグリップ低下', 0, 1, 0.05],
      ['swallowDelay', '流砂：飲み込まれてから再開まで（秒）', 0.1, 2, 0.1],
      ['dragSandDig', '砂で空転したときに掘って沈む抵抗', 0, 300, 5],
      ['dragWater', '水の抵抗', 0, 80, 1],
      ['dragMudPool', '泥だまりの抵抗（水の何倍）', 1, 6, 0.1],
      ['animalHitSlow', '動物にぶつかったときに残る速さ', 0.1, 1, 0.05],
      ['spinGripLoss', '空転でグリップが落ちる量', 0, 1, 0.05],
      ['spinGripLossMud', '泥で空転したときのグリップ低下', 0, 1, 0.05],
    ],
  },
];

// バイクごとの性能のグループは最後に足す
for (const id of BIKE_IDS)
  TUNING_GROUPS.push({ name: BIKE_PANEL_NAME[id], items: BIKE_PANEL.map(([k, ...r]) => [`${id}_${k}` as TuningKey, ...r] as [TuningKey, string, number, number, number]) });
