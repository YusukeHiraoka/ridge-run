import { T, bikeStat, BIKE_IDS, type BikeId } from './config/tuning';
import { BIKES, selectedBike, selectBike } from './data/bikes';
import { Game, STEP } from './game/game';
import { COURSES, selectedCourse, selectCourse } from './data/courses';
import type { CourseData } from './data/courses/types';
import { Camera } from './render/camera';
import { drawBackground, drawBike, drawBoostFlame, drawProps, drawSpeedLines, drawTerrain, drawWater, type BikePose } from './render/draw';
import { Rider } from './render/rider';
import { CourseDecor, signWidth } from './render/course';
import { Fireworks } from './render/fireworks';
import { makeRng } from './game/rng';
import { AudioSystem } from './audio/sfx';
import { Input } from './ui/input';
import { DebugPanel } from './ui/debugPanel';
import { Race, ghostToBase64 } from './game/race';
import { addRecord, type RunRecord } from './game/records';
import { pruneOldVersions, resetLocalRecords } from './game/localData';
import { drawRaceHud, readSafeArea } from './render/hud';
import { Screens } from './ui/screens';
import { loadPlayer } from './net/player';
import { submit, flushPending, addPending, fetchRival, type Submission, type Rival } from './net/ranking';
import { NetworkError } from './net/supabase';
import { ghostTimeAtX } from './game/race';
import { CPU_RIDERS, cpuFile, cpuLevelOf, unpackGhost, type CpuFile } from './game/cpu';
import { settings } from './game/settings';
import { registerName, savePlayer, ERROR_TEXT } from './net/player';
import { judgeAir, scoreAir } from './game/tricks';
import { ScoreHud } from './render/scoreHud';
import { SignPopup } from './render/signPopup';
import { AnimalsView } from './render/animals';
import { MonkeyTarzan } from './render/monkey';
import { drawForestBackground } from './render/forest';
import { drawDesertBackground, drawSinkSand } from './render/desert';
import { TrickTexts, bakeWord, rankLevel, type TrickRank } from './render/trickText';
import { GhostView } from './render/ghost';
import { makeShareImage, shareImage } from './render/shareImage';
import { PLAYER_COLORS } from './net/player';
import { fmtTime } from './game/race';
import { Autopilot, DEMO_FLIPS, FLIP_RUNS } from './game/autopilot';
import { progress, saveProgress, resetHints, clearMission, bikeLook } from './game/progress';
import { TIPS } from './data/missions';
import { loadBikeBest, type StartKind } from './game/race';
import type { Obstacle } from './data/courses/types';
import { NEWS, hasUnread, markNewsSeen } from './data/news';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
let W = 0;
let H = 0;
let dpr = 1;
let safe = { t: 0, r: 0, b: 0, l: 0 };
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  safe = readSafeArea();
  W = Math.round(canvas.clientWidth * dpr);
  H = Math.round(canvas.clientHeight * dpr);
  canvas.width = W;
  canvas.height = H;
}
window.addEventListener('resize', resize);
resize();

// 地形を変えてバージョンが上がったコースの古い記録は、自己ベストを読む前に片づける
pruneOldVersions(COURSES.map((c) => c.id));
// ── シーン：コースごとのゲーム・景色・動物・サル。ふだんは選んだコースだけ。クレジットでは景色を順に切り替える ──
interface Scene {
  game: Game;
  decor: CourseDecor;
  forest: boolean;
  animals: AnimalsView;
  monkey: MonkeyTarzan;
}
function makeScene(c: CourseData, bike: BikeId): Scene {
  const g = new Game(c, bike);
  return { game: g, decor: new CourseDecor(g.terrain), forest: c.theme === 'forest', animals: new AnimalsView(c, g.terrain), monkey: new MonkeyTarzan(c.monkey ?? []) };
}
const home = makeScene(selectedCourse(), selectedBike());
let { game, decor, forest, animals, monkey } = home;
function useScene(sc: Scene) {
  ({ game, decor, forest, animals, monkey } = sc);
}
const race = new Race(game);
const tricks = new TrickTexts();
const ghostView = new GhostView();
const cam = new Camera();
const audio = new AudioSystem();
const input = new Input();
const rider = new Rider();
const fireworks = new Fireworks();
fireworks.onLaunch = () => audio.fireworkLaunch();
fireworks.onBurst = (p) => audio.fireworkBoom(p);
const fwRng = makeRng(31);
const debug = new URLSearchParams(location.search).get('debug') === '1' ? new DebugPanel() : null;
let paused = false;
// 調整・確認用：?debug=1 のときだけコンソールから触れるようにする
// ── 画面（タイトル・リザルト・ランキング…） ──
const screens = new Screens();
// 初めて遊ぶ人（まだプレイヤーを作っていない）には、アップデート情報を出さない
if (localStorage.getItem('ridgerun.player') === null) markNewsSeen();
/** アップデート後に初めて開いた：タイトルに1回だけアップデート情報を出す（レース中には出さない）。NEW の印は NEWS を開くまで残す */
const POPPED = 'ridgerun.newsPopup';
let newsPopup = hasUnread() && localStorage.getItem(POPPED) !== NEWS[0].version;
const player = loadPlayer();
void document.fonts?.load('16px "Russo One"'); // ゼッケンの数字のフォント（キャンバスで使う前に読み込みを始める）
let screen: 'title' | 'result' | 'bikes' | 'pause' | 'other' | null = null;
let lastRecord: RunRecord | null = null;
let lastLocalRank: number | null = null;
const course = game.terrain.course; // レースのコース（クレジットで景色を切り替えても変わらない）

/** ほかのコースの自己ベスト（端末に保存したもの） */
function savedBest(id: string): number | null {
  try {
    const o = JSON.parse(localStorage.getItem(`ridgerun.best.${id}`) ?? 'null');
    return typeof o?.time === 'number' ? o.time : null;
  } catch {
    return null;
  }
}

/** タイトルまわり（デモ走行中）とバイクセレクトでは、タイム・スコアなどの表示を出さない */
const menuOpen = () => screen === 'title' || screen === 'bikes' || demo !== null;

// ── デモ走行（タイトルの背景）：自動運転で走り続ける。看板・スコア・記録には影響させない ──
let demo: Autopilot | null = null;
/** from：走り始める位置（クレジットでは見どころの手前から） */
function startDemo(from?: number) {
  demo = new Autopilot(game.terrain.course, { flips: DEMO_FLIPS });
  game.restart();
  if (from !== undefined) game.respawn(from);
  demo.reset(game);
  fireworks.clear();
  animals.reset();
  monkey.reset();
  rider.snap();
  snapshot(prev);
  snapshot(curr);
  cam.snap(curr[0], curr[1]);
}

// ── クレジット：背景で景色（コース）とバイクを順に切り替えながら、デモ走行を続ける ──
/** コースごとの見どころの少し手前から走り始める（障害物のID） */
const CREDIT_FROM: Record<string, string> = { ridge: 'kicker', forest: 'f-gully', desert: 'd-bigdune' };
const CREDIT_SCENE_TIME = 24; // 1つの景色を見せる長さ（秒）
const sceneCache = new Map<string, Scene>([[home.game.terrain.course.id, home]]);
let credits: { i: number; t: number; fw: number } | null = null;
function playCreditScene(i: number) {
  credits = { i, t: 0, fw: 4 };
  const c = COURSES[i % COURSES.length];
  let sc = sceneCache.get(c.id);
  if (!sc) sceneCache.set(c.id, (sc = makeScene(c, BIKE_IDS[i % BIKE_IDS.length])));
  useScene(sc);
  game.setBike(BIKE_IDS[i % BIKE_IDS.length]); // 景色ごとにバイクも替える
  const o = c.obstacles.find((q) => q.id === CREDIT_FROM[c.theme ?? 'ridge']);
  startDemo(o ? o.at - 25 : undefined);
  audio.ambience(forest ? 'forest' : 'wind');
}
const nextCreditScene = () => playCreditScene(credits!.i + 1);
function showCredits() {
  screen = 'other';
  playCreditScene(0);
  const k = Math.min(2, dpr);
  screens.credits({
    logo: bakeWord('RIDGE RUN', 'hype', 110 * k),
    thanks: bakeWord('THANK YOU FOR PLAYING!', 'flip', 64 * k),
    onExit: () => {
      credits = null;
      audio.ambience(null);
      useScene(home);
      game.setBike(selectedBike()); // クレジットで替えたバイクを、選んでいるバイクに戻す
      demo = null;
      showTitle();
    },
  });
}
/** クレジット中：景色の切り替えと、ときどき花火と歓声 */
function tickCredits(dt: number) {
  if (!credits) return;
  credits.t += dt;
  credits.fw -= dt;
  if (credits.fw <= 0) {
    credits.fw = 6 + fwRng() * 4;
    launchVolley(4, 2);
    if ((game.terrain.course.theme ?? 'ridge') === 'ridge') audio.cheer(); // 観客がいるのは尾根だけ
  }
  if (credits.t > CREDIT_SCENE_TIME) nextCreditScene();
}

/** コースを切り替えるときは読み込み直すので、読み込み後に開く画面を覚えておく */
const AFTER = 'ridgerun.after';
function switchCourse(i: number, after: 'bikes' | 'start') {
  selectCourse(COURSES[i]);
  sessionStorage.setItem(AFTER, after);
  location.reload();
}
/** レースを始める（バイクセレクトのあと・練習） */
function startRace() {
  screens.close();
  screen = null;
  restart();
}
const COURSE_DESC: Record<string, string> = {
  forest: '森の中を縫って走る。泥・木の根・倒木・小川、動物たち',
  desert: '夕暮れの砂漠ラリー。砂丘・岩場・涸れ川・遺跡の石段、最後は大砂丘ジャンプ',
  ridge: '観客の尾根を走る。登り・ジャンプ・丸太・岩、最後は大ジャンプ',
};

// ── バイクセレクト（スタートを押したあと） ──
let revBike: BikeId = game.bike.id;
let revAt = -1e9;
function showBikes() {
  screen = 'bikes';
  screens.bikes({
    course: course.id,
    num: player.num,
    current: game.bike.id,
    onShow: (id) => {
      revBike = id;
      revAt = performance.now();
    },
    onPick: (id) => {
      selectBike(id);
      game.setBike(id);
      showCpuChoice();
    },
    onBack: showTitle,
  });
}

function showTitle() {
  if (!demo) startDemo();
  rivals = []; // 勝負はタイトルに戻ったら終わり
  screen = 'title';
  const pop = newsPopup;
  if (pop) {
    newsPopup = false;
    localStorage.setItem(POPPED, NEWS[0].version); // 1回だけ
  }
  screens.title({
    player,
    logo: bakeWord('RIDGE RUN', 'hype', 150 * Math.min(2, dpr)), // 大きく作って、画面に合わせて縮める
    version: __APP_VERSION__,
    onRace: showCourses,
    onRanking: () => showRanking(showTitle),
    onHowto: () => {
      screen = 'other';
      screens.howto({
        touch: input.isTouch,
        onBack: showTitle,
        // コース1（尾根の試練）ですぐ走る
        onPractice: () => (course.id === COURSES[0].id ? startRace() : switchCourse(0, 'start')),
      });
    },
    onCredits: showCredits,
    onMissions: () => {
      screen = 'other';
      screens.missions({ onBack: showTitle });
    },
    onNews: () => {
      screen = 'other';
      markNewsSeen();
      screens.news({ onBack: showTitle });
    },
    popup: pop ? NEWS[0] : undefined,
    onNewsClose: () => showTitle(),
    onName: () => {
      screen = 'other';
      screens.register({
        player,
        onDone: () => {
          showTitle();
          void flush(); // 仮の名前が確かめられたら、保留していた記録も送る
        },
        onCancel: showTitle,
      });
    },
    onSettings: showSettings,
  });
}

// ── CPUライダー：記録した走り（ゴースト）で走る3人。自分のゴースト・勝負の相手とは別に出す ──
interface Cpu {
  name: string;
  color: string;
  bike: BikeId;
  num: string;
  time: number;
  ghost: Float32Array;
  view: GhostView;
}
let cpus: Cpu[] = [];
let cpusKey = 'off'; // 今の cpus がどの設定のものか
const cpuCache = new Map<string, Promise<Cpu>>();
function loadCpu(i: number, file: string) {
  let p = cpuCache.get(file);
  if (!p) {
    p = fetch(import.meta.env.BASE_URL + file)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<CpuFile>;
      })
      .then((f) => ({ ...CPU_RIDERS[i], time: f.time, ghost: unpackGhost(f.ghost), view: new GhostView() }));
    p.catch(() => cpuCache.delete(file)); // 失敗したら次はもう一度読む
    cpuCache.set(file, p);
  }
  return p;
}
/** 設定に合わせてCPUを読み込む（なしなら空にする） */
async function syncCpus() {
  const s = settings.cpu;
  const key = `${course.id}:${s}`;
  if (s === 'off') {
    cpus = [];
    cpusKey = key;
    return;
  }
  if (key === cpusKey) return;
  const list = await Promise.all(CPU_RIDERS.map((r, i) => loadCpu(i, cpuFile(course.id, cpuLevelOf(s, i), r.bike))));
  // 同じ走りを使い回すので、見た目の状態だけ新しくする
  cpus = list.map((c) => ({ ...c, view: new GhostView() }));
  cpusKey = key;
}
/** バイクのあと：CPUと走るか選ぶ → 読み込んでスタート */
function showCpuChoice() {
  screen = 'other';
  screens.cpuChoice({
    onBack: showBikes,
    onGo: async () => {
      const token = ++battleToken;
      if (settings.cpu !== 'off') screens.notice({ title: 'CPUライダーを読み込み中…', tip: tip(), onBack: () => (battleToken++, showCpuChoice()) });
      try {
        await syncCpus();
        if (token === battleToken) startRace();
      } catch {
        if (token !== battleToken) return;
        screens.notice({
          title: 'CPUライダーを読み込めませんでした',
          text: '通信できませんでした。CPUなしで走るか、もう一度ためしてください',
          onRetry: () => showCpuChoice(),
          onBack: () => {
            cpus = [];
            cpusKey = 'off';
            startRace();
          },
        });
      }
    },
  });
}
/** CPUとのレースでの自分の順位（1位なら1） */
function cpuPlace() {
  const t = race.result?.time;
  return 1 + cpus.filter((c) => (t !== undefined ? c.time < t : race.time >= c.time || (c.view.visible && c.view.x > curr[0]))).length;
}

function showSettings() {
  screen = 'other';
  screens.settings({
    onReset: () => {
      resetLocalRecords();
      race.best = null; // 読み込み済みの自己ベストとゴーストも消す
    },
    onTransfer: () => screens.transfer({ player, onDone: showSettings }),
    onResetHints,
    onBack: showTitle,
  });
}
/** ヒントをもう一度出す：カウントダウンのヒント・フリップの看板・技の看板 */
function onResetHints() {
  resetHints();
  signsSeen.clear();
  localStorage.removeItem(SIGNS_KEY);
}

/** レース：コースを選ぶ → バイクセレクト → スタート */
function showCourses() {
  screen = 'other';
  screens.courses({
    list: COURSES.map((c) => ({
      id: c.id,
      name: c.name,
      desc: COURSE_DESC[c.theme ?? 'ridge'] ?? '',
      best: c.id === course.id ? race.best?.time ?? null : savedBest(c.id),
      medals: c.medals,
      current: c.id === course.id,
    })),
    // ほかのコースは読み込み直す（コースごとの状態を最初から作り直す）
    onPick: (i) => (COURSES[i].id === course.id ? showBikes() : switchCourse(i, 'bikes')),
    onBack: showTitle,
  });
}

function showRanking(back: () => void) {
  screen = 'other';
  screens.ranking({ course: course.id, courseName: course.name, player, onBack: back, onBattle: (ids) => battle(ids, () => showRanking(back)) });
}

// ── 勝負：ランキングの人のゴーストと並んで走る（自分のベストのゴーストと合わせて最大3体） ──
let rivals: { r: Rival; view: GhostView }[] = [];
let battleToken = 0;
/** 相手のゴーストを読み込んで、バイクセレクトへ。読み込み中に戻ったら何もしない */
async function battle(ids: string[], back: () => void) {
  const token = ++battleToken;
  screen = 'other';
  const cancel = () => {
    battleToken++;
    back();
  };
  screens.notice({ title: '相手のゴーストを読み込み中…', tip: tip(), onBack: cancel });
  try {
    const list = await Promise.all(ids.map((id) => fetchRival(course.id, id)));
    if (token !== battleToken) return;
    rivals = list.map((r) => ({ r, view: new GhostView() }));
    showBikes();
  } catch (e) {
    if (token !== battleToken) return;
    screens.notice({
      title: '相手のゴーストを読み込めませんでした',
      text: e instanceof NetworkError ? '通信できませんでした。電波のよいところでもう一度ためしてください' : 'この人の走りのデータが見つかりませんでした',
      onRetry: () => battle(ids, back),
      onBack: cancel,
    });
  }
}
/** 相手との差（秒）。+ は自分が遅れている。ゴール後は最終タイムの差 */
function rivalGap(r: Rival) {
  if (race.result) return race.result.time - r.time;
  const tr = ghostTimeAtX(r.ghost, curr[0]);
  return tr === null ? null : race.time - tr;
}

function showResult(msg?: string) {
  const r = race.result!;
  screen = 'result';
  return screens.result({
    msg,
    vs: rivals.map(({ r }) => ({ name: r.name, color: r.color, time: r.time })),
    place: cpus.length && race.result ? `CPUとのレース：${cpuPlace()}位／${cpus.length + 1}人中` : undefined,
    next: nextTry(),
    tip: tip(),
    finishImg: bakeWord('FINISH!', 'hype', 50 * Math.min(2, dpr)),
    course: course.name,
    time: r.time,
    medal: r.medal,
    newBest: r.newBest,
    prevBest: r.prevBest,
    crashes: race.crashes,
    score: scoreHud.total,
    localRank: lastLocalRank,
    medals: course.medals,
    onRetry: () => {
      screens.close();
      screen = null;
      restart();
    },
    onSubmit: (setMsg, btn) => void sendResult(setMsg, btn),
    onChallenge: (setMsg, btn) => void sendChallenge(setMsg, btn),
    onShareImage: () => showShareImage(),
    onRecords: () => {
      screen = 'other';
      screens.records(course.id, course.name, lastRecord, showResult);
    },
    onTitle: showTitle,
  });
}

/** 名前を決めてもらってから、そのまま送る（未登録・名前がかぶっていたとき）。やめても記録は保留に残る */
function askName(note: string) {
  screen = 'other';
  screens.register({
    player,
    note,
    okLabel: 'この名前で送信',
    onDone: () => showResult()(),
    onCancel: () => showResult('記録は「未送信の記録」として端末に残しています。名前を決めて送信すると送ります'),
  });
}

/** ランキングに送信。名前が未登録・仮の名前なら先にサーバーに登録する */
async function sendResult(setMsg: (m: string, ok?: boolean) => void, btn: HTMLButtonElement, retried = false): Promise<boolean> {
  const r = race.result!;
  const s: Submission = {
    course: course.id,
    timeMs: Math.round(r.time * 1000),
    score: scoreHud.total,
    bike: game.bike.id,
    ghost: race.lastGhost ? ghostToBase64(race.lastGhost) : null,
  };
  addPending(s); // 送れるまで端末に残す（途中で画面を閉じても、次に通信できたときに送る）
  if (!player.name) {
    askName('ランキングに出す名前と色を決めてください');
    return false;
  }
  btn.disabled = true;
  setMsg('送信中…');
  if (player.provisional) {
    const err = await registerName(player, player.name, player.color).catch(() => '登録できませんでした');
    if (err === ERROR_TEXT.name_taken) {
      askName(err);
      return false;
    }
    if (err || player.provisional) {
      setMsg(err ?? '通信できないので保留しました。次に通信できたときに送ります', !err);
      btn.disabled = !err; // 保留したら押せないまま（次に通信できたときに送る）
      return false;
    }
  }
  const res = await submit(player, s);
  if (res.status === 'unregistered' && !retried) {
    // サーバーにこのプレイヤーがいない：仮の名前に戻して登録し直してから送る
    player.provisional = true;
    savePlayer(player);
    return sendResult(setMsg, btn, true);
  }
  if (res.status === 'sent') {
    sentRun = race.result;
    setMsg(`送信しました！${res.rank ? ` このコースで ${res.rank}位` : ''}${res.improved ? '' : '（ランキングのベストは前のタイムのまま）'}`);
    return true;
  }
  if (res.status === 'pending') setMsg('通信できないので保留しました。次に通信できたときに送ります');
  else {
    setMsg(res.status === 'error' ? res.message : '送信できませんでした', false);
    btn.disabled = false;
  }
  return false;
}
/** ランキングに送った走り（挑戦状を送る前に、送ってあるか確かめる） */
let sentRun: typeof race.result = null;

// ── 挑戦状：コースとプレイヤーIDだけのURL（合言葉・個人の情報は入れない）。開くと相手のゴーストと勝負 ──
async function sendChallenge(setMsg: (m: string, ok?: boolean) => void, btn: HTMLButtonElement) {
  const r = race.result!;
  // 相手はサーバーのゴーストを読むので、まだならランキングに送ってから
  if (sentRun !== r && !(await sendResult(setMsg, btn))) return;
  const url = `${location.origin}${import.meta.env.BASE_URL}?vs=${encodeURIComponent(player.id)}&c=${encodeURIComponent(course.id)}`;
  const text = `${course.name}で${fmtTime(r.time)}を出した！抜けるか？`;
  try {
    if (navigator.share) {
      await navigator.share({ title: 'RIDGE RUN', text, url });
      setMsg('挑戦状を送りました！');
      return;
    }
  } catch (e) {
    if ((e as Error).name === 'AbortError') return setMsg('');
    // 共有できなければコピーにする
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`);
    setMsg('挑戦状のURLをコピーしました。LINEなどに貼り付けて送ってね');
  } catch {
    // コピーもできない端末（アプリ内ブラウザなど）では、URLを見せて手でコピーしてもらう
    window.prompt('このURLをコピーして送ってね', `${text} ${url}`);
  }
}
/** 挑戦状のURLで開いたとき：そのコースで相手のゴーストと勝負（タイトルは飛ばして、バイクセレクトから） */
function openChallenge(): boolean {
  const q = new URLSearchParams(location.search);
  const vs = q.get('vs');
  const c = q.get('c');
  if (!vs || !c) return false;
  const i = COURSES.findIndex((x) => x.id === c);
  if (i < 0) {
    history.replaceState(null, '', location.pathname);
    startDemo();
    screen = 'other';
    screens.notice({ title: 'この挑戦状は使えません', text: 'コースが新しくなったため、前のコースの挑戦状は使えません', onBack: showTitle });
    return true;
  }
  if (COURSES[i].id !== course.id) {
    selectCourse(COURSES[i]);
    location.reload(); // URLはそのまま、読み込み直してから勝負する
    return true;
  }
  history.replaceState(null, '', location.pathname); // 再読み込みでもう一度始まらないように
  startDemo();
  void battle([vs], showTitle);
  return true;
}

// ── シェア画像 ──
/** ゴールの瞬間のバイクの姿勢（画像に描く） */
let finishPose: BikePose | null = null;
function showShareImage(msg = '') {
  screen = 'other';
  screens.shareChoice({
    msg,
    onBack: () => showResult(),
    onPick: async (kind) => {
      try {
        const res = await shareImage(shareCanvas(kind), `ridgerun-${kind}.png`, `${course.name}で${fmtTime(race.result!.time)}！ #RIDGERUN`);
        showShareImage(res === 'shared' ? 'シェアしました！' : res === 'downloaded' ? '画像を保存しました' : '');
      } catch {
        showShareImage('画像を作れませんでした');
      }
    },
  });
}
/** シェア画像を作る（縦 1080×1920・横 1200×630） */
function shareCanvas(kind: 'tall' | 'wide') {
  const r = race.result!;
  const [w, h] = kind === 'tall' ? [1080, 1920] : [1200, 630];
  return makeShareImage(
    {
      terrain: game.terrain,
      decor,
      theme: game.terrain.course.theme ?? 'ridge',
      pose: finishPose ?? poseOf(curr),
      look: bikeLook(game.bike.id),
      course: course.name,
      time: r.time,
      medal: r.medal,
      score: scoreHud.total,
      bike: BIKES[game.bike.id].name,
      player: player.name ? { name: player.name, color: PLAYER_COLORS[player.color] } : null,
      num: player.num,
    },
    w,
    h,
  );
}
/** 姿勢の配列（chassis・後輪・前輪の x, y, 角度）から描く姿勢を作る */
function poseOf(a: Float64Array): BikePose {
  const b = game.bike;
  return { cx: a[0], cy: a[1], ca: a[2], rx: a[3], ry: a[4], ra: a[5], fx: a[6], fy: a[7], fa: a[8], rearSpin: 0, frontSpin: 0, lean: b.lean, squat: b.squat };
}

/** 仮の名前の確認と、保留していた記録の送信。名前がかぶっていたら、メニューを開いているときに変えてもらう */
async function flush() {
  if ((await flushPending(player)) !== 'name_taken' || (screen !== 'title' && screen !== 'result')) return;
  const back = screen === 'result' ? () => showResult() : showTitle;
  screen = 'other';
  screens.register({
    player,
    note: ERROR_TEXT.name_taken,
    okLabel: 'この名前で送信',
    onDone: () => {
      back();
      void flush();
    },
    onCancel: back,
  });
}
void flush();
window.addEventListener('online', () => void flush());

input.onRestart = () => {
  if (screen === 'result') {
    screens.close();
    screen = null;
  }
  if (!screen) restart();
};
function restart() {
  demo = null;
  scoreHud.reset();
  slowLeft = 0;
  slowPrevX = game.terrain.course.start;
  race.restart();
  rider.snap();
  ghostView.reset();
  tricks.clear();
  signPopup.clear();
  flipSignShown.clear();
  resetRun();
  animals.reset();
  monkey.reset();
  toast.time = 0;
  split = null;
  resultDelay = 0;
  combo = 0;
  fireworks.clear();
  lastJumpGate = -99;
  snapshot(prev);
  snapshot(curr);
  cam.snap(curr[0], curr[1]);
}
input.onCheckpoint = () => {
  if (screen || paused) return;
  if (!race.rewind()) return;
  combo = 0; // コンボはここで切れる
  run.rewinds++;
  run.streak = 0;
  rider.snap();
  tricks.clear();
  trick('CHECKPOINT', 'gate');
  snapshot(prev);
  snapshot(curr);
  cam.snap(curr[0], curr[1]);
};
input.onPause = () => {
  if (!screen) showPause();
  else if (screen === 'pause') resume();
};
function resume() {
  paused = false;
  screen = null;
  screens.close();
}
/** ポーズ：ゲームを止めてメニューを出す */
function showPause() {
  paused = true;
  screen = 'pause';
  screens.pause({
    tip: tip(),
    canCheckpoint: race.state === 'racing',
    onResume: resume,
    onCheckpoint: () => {
      resume();
      input.onCheckpoint();
    },
    onRestart: () => {
      resume();
      restart();
    },
    onSettings: () =>
      screens.settings({
        onResetHints,
        onBack: () => {
          syncCpus().catch(() => showToast('CPUライダーを読み込めませんでした'));
          showPause();
        },
      }),
    onTitle: () => {
      paused = false;
      showTitle();
    },
  });
}

// 描画の補間用に、直前と現在のステップの姿勢を持つ
const prev = new Float64Array(9);
const curr = new Float64Array(9);
function snapshot(out: Float64Array) {
  const b = game.bike;
  const bodies = [b.chassis, b.rear, b.front];
  for (let i = 0; i < 3; i++) {
    const p = bodies[i].getPosition();
    out[i * 3] = p.x;
    out[i * 3 + 1] = p.y;
    out[i * 3 + 2] = bodies[i].getAngle();
  }
}
snapshot(prev);
snapshot(curr);
cam.snap(curr[0], curr[1]);

// 画面に出す一言（ナイス着地など）
let toast = { text: '', time: 0 };
const showToast = (text: string, time = 1.2) => (toast = { text, time });

// 看板（操作のヒント）は一度通り過ぎたら二度と出さない
const SIGNS_KEY = 'ridgerun.signsSeen';
const signsSeen = new Set<string>(JSON.parse(localStorage.getItem(SIGNS_KEY) ?? '[]'));
const signPopup = new SignPopup();
const markSign = (id: string) => {
  signsSeen.add(id);
  localStorage.setItem(SIGNS_KEY, JSON.stringify([...signsSeen]));
};
function updateSigns(x: number) {
  // 見えないうちに通り過ぎた看板（チェックポイントから先で再開したときなど）は、読んだことにする
  for (const o of game.terrain.course.obstacles) if (x > o.at + 8 && signOf(o)) markSignOf(o);
}
/** 看板が画面の右から見えてきたら、画面の上へ飛ばして読めるようにする（コース上の看板は消える） */
/**
 * 看板の置き場所（画面のピクセル）。上：HUD の下。下：タッチ端末では操作ボタンのあいだ
 * （ボタンの位置は ui/input.ts と同じ。あいだが狭い縦画面ではボタンの上）
 */
function signSlots(hudBottom: number) {
  const cw = W / dpr,
    ch = H / dpr;
  const top = { x: W / 2, y: hudBottom };
  if (!input.isTouch) return { top, bottom: { x: W / 2, y: (ch - 20 - safe.b) * dpr }, maxW: W * 0.6 };
  const gapL = 226 + safe.l,
    gapR = cw - 240 - safe.r;
  if (gapR - gapL >= 260) return { top, bottom: { x: ((gapL + gapR) / 2) * dpr, y: (ch - 12 - safe.b) * dpr }, maxW: Math.min(W * 0.6, (gapR - gapL) * dpr) };
  // 幅の狭い縦画面ではブレーキがアクセルの上にあるので、その上に出す
  return { top, bottom: { x: W / 2, y: (ch - (cw <= 480 ? 245 : 150) - safe.b) * dpr }, maxW: W * 0.6 };
}
function popSigns(toScreen: (x: number, y: number) => number[], bikeX: number, ppm: number) {
  if (race.state !== 'racing' || paused || screen) return;
  for (const o of game.terrain.course.obstacles) {
    const text = signOf(o);
    if (!text) continue;
    const sx = o.at + 3.5; // コース上の看板の位置（course.ts と同じ）
    const [px, py] = toScreen(sx, game.terrain.heightAt(sx) + 0.3 + 1.65);
    if (px < W * 0.95 && bikeX < sx + 1) {
      markSignOf(o);
      signPopup.start(text, px, py, signWidth(text) * ppm);
      break;
    }
  }
}
debug?.addButton('看板を戻す', () => {
  signsSeen.clear();
  localStorage.removeItem(SIGNS_KEY);
});

// ── 花火 ──
/** n 発を、バイクが約1.5秒後にいる位置のあたりの空に打ち上げる */
function launchVolley(n: number, power: number) {
  const t = game.terrain;
  const x = game.bike.chassis.getPosition().x + Math.max(0, game.bike.chassis.getLinearVelocity().x) * 1.6;
  for (let i = 0; i < n; i++) {
    const fx = x + (i - (n - 1) / 2) * 2.6 + fwRng() * 1.5;
    const gy = t.heightAt(fx) + 0.5;
    // 画面の上のほう（カメラの見える範囲）で開くように高さを決める
    const sky = cam.viewY + cam.viewHeight * (0.2 + fwRng() * 0.15);
    fireworks.launch(fx, gy, Math.max(3, sky - gy), power, i * 0.22 + fwRng() * 0.1);
  }
}
let lastJumpGate = -99; // ジャンプ台のゲートを通過した時刻
let lavishDone = true;
/** ゲート通過直後の大ジャンプ・きれいな着地で花火を豪華にする */
function lavish() {
  if (lavishDone || game.time - lastJumpGate > 5) return;
  lavishDone = true;
  if (bigZone()) launchVolley(9, 3.2);
  else launchVolley(5, 2.6);
}
/** 大ジャンプの区間にいるか（カメラを引き、得点を増やし、花火を豪華にする） */
function bigZone(x = game.bike.chassis.getPosition().x) {
  return game.terrain.course.wide.find((z) => x >= z.from && x <= z.to);
}
/** スローモーションの残り時間（実時間の秒） */
let slowLeft = 0;
let slowPrevX = 0;
/** 大ジャンプの踏み切りを越えた瞬間にスローをかけ、花火を上げる */
function checkSlowmo(x: number) {
  for (const lip of game.terrain.course.slowmo) {
    if (slowPrevX < lip && x >= lip && race.state === 'racing' && game.bike.speed > 10) {
      if (T.slowmoOn) slowLeft = T.slowmoTime;
      launchVolley(7, 3);
      cam.addTrauma(0.25);
    }
  }
  slowPrevX = x;
}
/** 今の時間の進み方（1=ふつう）。終わりぎわはなめらかに戻す */
function timeScale() {
  if (slowLeft <= 0) return 1;
  const k = Math.min(1, slowLeft / (T.slowmoTime * 0.35));
  return 1 + (T.slowmoScale - 1) * k;
}

// ── 着地・トリックの文字 ──
/** 連続で成功した回数（着地の乱れ・クラッシュで切れる）。スコアの倍率になる */
let combo = 0;
/** バイクの画面上の位置（加点の数字を飛ばす出発点） */
let bikeScreen = [0, 0];
const RANK_COLOR: Record<TrickRank, string> = {
  nice: '#bfeaff',
  gate: '#9cf2a8',
  count: '#ffffff',
  big: '#ffc21a',
  perfect: '#ffe066',
  flip: '#ff7ad9',
  boost: '#7ff3ff',
  hype: '#ff9a1f',
};
// ── ヒント・ミッション ──
const tipRng = makeRng(Date.now() % 1e9); // TIPS を選ぶだけ（走りには使わない）
/** TIPS をランダムに1つ（ヒントをオフにしていたら出さない） */
const tip = () => (settings.hints ? TIPS[Math.floor(tipRng() * TIPS.length)] : undefined);
/** 今回の走りの記録（リザルトの「次はこれを試そう」とミッションに使う） */
const run = { start: null as StartKind, boosts: 0, streak: 0, rewinds: 0, crashAt: new Map<number, number>(), lean: 0, steps: 0, qs: 0 };
function resetRun() {
  Object.assign(run, { start: null, boosts: 0, streak: 0, rewinds: 0, lean: 0, steps: 0, qs: 0 });
  run.crashAt.clear();
}
/** ミッションの達成（初めてのときだけ MISSION CLEAR! を出す） */
function mission(id: string) {
  if (demo) return;
  const m = clearMission(id);
  if (!m) return;
  tricks.show('MISSION CLEAR!', 'gate', 30 * hudScale(), m.name);
  audio.trick(2);
}
/** 流砂ゾーンを止まらずに抜けたか（0：まだ、1：流砂の中、2：止まった） */
function checkQuicksand(x: number) {
  const q = course.surfaces.find((s) => s.type === 'quicksand');
  if (!q || race.state !== 'racing') return;
  if (x < q.from) run.qs = 0;
  else if (x <= q.to) {
    if (run.qs === 0) run.qs = 1;
    if (game.bike.speed < 2) run.qs = 2;
  } else if (run.qs === 1) {
    run.qs = 2;
    mission('quicksand');
  }
}
/** リザルトで勧めるテクニック（使わなかったものを1つだけ） */
function nextTry(): string | undefined {
  if (!settings.hints) return;
  if (run.start === 'early') return 'アクセルは「2」が出てから。早すぎると空転する';
  if (Math.max(0, ...run.crashAt.values()) >= 3) return `${input.isTouch ? '⚑ CP ボタン' : 'T キー'}で1つ前のチェックポイントに戻れるよ`;
  if (!run.start) return 'ロケットスタートで約0.3秒速くなるよ（「2」が出たらアクセル）';
  const flips = Object.keys(FLIP_RUNS[course.baseId] ?? {});
  const jump = course.obstacles.find((o) => o.id === flips[flips.length - 1]);
  if (jump && !run.boosts) return `「${jump.name}」で回って着地するとブースト！`;
  if (run.steps > 0 && run.lean / run.steps < 0.05) return '登りは前傾、下りは後傾';
}
/** フリップのブーストを教える看板（ブーストを決めるまで、走るたびに出す） */
const FLIP_SIGN = '空中で回って\n着地するとブースト！';
const flipJumps = new Set(Object.keys(FLIP_RUNS[course.baseId] ?? {}));
const flipSignShown = new Set<string>();
/** 障害物の手前の看板の文字：初めての技の看板 → フリップの看板 → なし */
function signOf(o: Obstacle): string | null {
  if (o.sign && !signsSeen.has(o.id)) return o.sign;
  if (settings.hints && !progress.boosted && flipJumps.has(o.id) && !flipSignShown.has(o.id)) return FLIP_SIGN;
  return null;
}
function markSignOf(o: Obstacle) {
  if (o.sign && !signsSeen.has(o.id)) markSign(o.id);
  else flipSignShown.add(o.id);
}

/** 画面の大きさの基準（スマホ横画面の高さ約400pxを1とする） */
const hudScale = () => H / 400;
function trick(word: string, rank: TrickRank, sub = '') {
  tricks.show(word, rank, 40 * hudScale(), sub);
  audio.trick(rankLevel(rank));
}

// ── タイムアタック ──
let split: { index: number; time: number; diff: number | null; age: number } | null = null;
let resultDelay = 0;
/** スコア（ジャンプの質でポイント） */
const scoreHud = new ScoreHud();
if (debug)
  Object.assign(window, {
    __rr: {
      get game() {
        return game; // クレジットで景色を切り替えたら、そのシーンのゲーム
      },
      race,
      tricks,
      scoreHud,
      animals,
      monkey,
      player,
      showResult,
      battle,
      shareCanvas,
      get rivals() {
        return rivals;
      },
      get cpus() {
        return cpus;
      },
    },
  });

function handleRaceEvents() {
  for (const e of race.events) {
    switch (e.type) {
      case 'count':
        tricks.show(String(e.n), 'count', 70 * hudScale(), '', true, 0.9);
        audio.beep(false);
        break;
      case 'go':
        audio.beep(true);
        run.start = e.start;
        if (e.start === 'perfect' || e.start === 'good') {
          progress.rocket = true; // カウントダウンのヒントはもう出さない
          saveProgress();
          mission('start');
          if (e.start === 'perfect') mission('rocket');
        }
        // スタートダッシュが決まったら、真ん中の GO! の代わりにその文字を出す（重ならないように）
        if (e.start === 'perfect') {
          tricks.show('ROCKET START!', 'flip', 54 * hudScale(), '', true, 1.4);
          audio.trick(rankLevel('flip'));
          audio.rocket(true);
        } else if (e.start === 'good') {
          tricks.show('GOOD START', 'nice', 54 * hudScale(), '', true, 1.2);
          audio.trick(rankLevel('nice'));
          audio.rocket(false);
        } else {
          tricks.show('GO!', 'hype', 70 * hudScale(), '', true, 0.9);
          if (e.start === 'early') audio.wheelspin();
        }
        break;
      case 'split':
        split = { ...e, age: 0 };
        break;
      case 'finish': {
        resultDelay = 1.6;
        const r = race.result!;
        lastRecord = { time: r.time, date: new Date().toISOString(), course: course.id, bike: game.bike.id, score: scoreHud.total, crashes: race.crashes };
        lastLocalRank = addRecord(lastRecord);
        finishPose = poseOf(curr);
        if (cpus.length && !rivals.length) {
          const p = cpuPlace();
          tricks.show(`${p}位！`, p === 1 ? 'flip' : 'count', 80 * hudScale(), `${cpus.length + 1}人中`, true, 2.4);
          if (p === 1) audio.trick(3);
        }
        if (rivals.length) {
          // 勝負の結果：全員に勝ったら WIN!
          const win = rivals.every(({ r: rv }) => r.time < rv.time);
          tricks.show(win ? 'WIN!' : 'LOSE...', win ? 'flip' : 'count', 80 * hudScale(), '', true, 2.4);
          audio.trick(win ? 3 : 0);
          if (win) mission('rival');
        } else if (cpus.length && cpuPlace() === 1) mission('cpuwin');
        if (r.medal === 'gold') mission(`gold-${course.theme ?? 'ridge'}`);
        if (race.crashes === 0 && run.rewinds === 0) mission('nocp');
        if (COURSES.every((c) => savedBest(c.id) !== null)) mission('allcourses');
        if (new Set(COURSES.flatMap((c) => Object.keys(loadBikeBest(c.id)))).size >= BIKE_IDS.length) mission('allbikes');
        break;
      }
    }
  }
  race.events.length = 0;
}

let sinkSoundAt = 0;
function handleEvents() {
  // 流砂に沈んでいるあいだ、ズブズブという音（深いほど間隔が短い）
  if (game.sinking && !demo && performance.now() > sinkSoundAt) {
    audio.sink(game.sink);
    sinkSoundAt = performance.now() + 320 - game.sink * 140;
  }
  for (const e of game.events) {
    switch (e.type) {
      case 'land': {
        cam.addTrauma([T.traumaSmall, T.traumaMedium, T.traumaLarge][e.strength]);
        if (e.strength === 2) {
          cam.kickZoom(T.zoomPunch);
          lavish();
        }
        audio.land(Math.min(1, e.impact / (T.landLarge * 1.3)), e.surface);
        break;
      }
      case 'bottom':
        cam.addTrauma(Math.min(0.25, e.v * 0.04));
        audio.bottom(e.v);
        break;
      case 'clean':
        lavish();
        break;
      case 'air': {
        const j = judgeAir(e);
        if (!j) break;
        if (race.state === 'racing' && !j.small) {
          if (Math.round(Math.abs(e.rot) / (Math.PI * 2)) >= 2 && j.rank === 'flip') mission('double');
          run.streak = e.clean ? run.streak + 1 : 0;
          if (run.streak >= 3) mission('perfect3');
        }
        monkey.cheer(); // サルが見ていたら手を叩いて喜ぶ
        if (j.small) {
          // 着地が乱れたフリップ：文字は小さく、得点は半分、コンボは切れたまま
          tricks.show(j.word, j.rank, 40 * hudScale() * 0.6);
          audio.trick(1);
          if (race.state === 'racing') scoreHud.add(scoreAir(e, j.word), bikeScreen[0], bikeScreen[1], dpr, RANK_COLOR[j.rank]);
          break;
        }
        combo++;
        const mult = Math.min(combo, T.comboMax);
        trick(j.word, j.rank, combo >= 2 ? `COMBO x${mult}` : '');
        // ゴールしたあとやカウントダウン中は点にしない
        const big = bigZone() ? T.scoreBigJump : 1;
        if (race.state === 'racing') scoreHud.add(Math.round(scoreAir(e, j.word) * mult * big), bikeScreen[0], bikeScreen[1], dpr, RANK_COLOR[j.rank], mult >= 2 ? ` x${mult}` : '');
        break;
      }
      case 'boost': {
        // フリップを決めて着地：回転数でランクアップする BOOST の文字
        // 少し乱れた着地は半分のブースト：文字も小さめ
        const word = e.half ? 'BOOST' : e.turns >= 3 ? 'SUPER BOOST!' : e.turns === 2 ? 'BOOST x2' : 'BOOST!';
        tricks.show(word, 'boost', 40 * hudScale() * (e.half ? 0.6 : e.turns >= 3 ? 1.1 : 0.95), e.perfect ? 'PERFECT +20%' : e.half ? 'HALF' : '');
        audio.boost(Math.min(3, e.turns));
        cam.kickZoom(0.04);
        if (race.state === 'racing' && !demo) {
          run.boosts++;
          progress.boosted = true; // フリップの看板はもう出さない
          saveProgress();
          mission((game.lastJump?.rot ?? 1) > 0 ? 'backboost' : 'frontboost');
          if (run.boosts >= 3) mission('boost3');
        }
        break;
      }
      case 'gate': {
        const g = game.terrain.course.gates[e.index];
        if (g.kind === 'jump') {
          lastJumpGate = game.time;
          lavishDone = false;
        }
        launchVolley(g.kind === 'finish' ? 6 : g.kind === 'start' ? 2 : 3, g.kind === 'finish' ? 2 : 1);
        if (g.kind === 'jump') trick('GATE CLEAR!', 'gate');
        if (g.kind === 'finish') trick('FINISH!', 'hype');
        break;
      }
      case 'splash':
        cam.addTrauma(e.s * 0.25);
        audio.splash(e.s);
        break;
      case 'animal':
        // 横切る動物にぶつかった：失速してよろける（クラッシュではない）
        cam.addTrauma(0.5);
        rider.stagger();
        audio.bump();
        audio.animal(e.kind);
        tricks.show('OUCH!', 'count', 40 * hudScale() * 0.8);
        combo = 0;
        break;
      case 'stumble':
        // 転ばないが、グラッと揺れてよろける（文字演出は出さない）
        cam.addTrauma(0.45);
        rider.stagger();
        combo = 0; // 着地に失敗したらコンボが切れる
        run.streak = 0;
        audio.bottom(3);
        break;
      case 'crash':
        combo = 0;
        run.streak = 0;
        if (race.state === 'racing') run.crashAt.set(game.checkpointX(), (run.crashAt.get(game.checkpointX()) ?? 0) + 1);
        if (e.swallow) {
          // 流砂に飲み込まれた：転んだのではないので、すぐチェックポイントから再開
          cam.addTrauma(0.3);
          audio.sink(1);
          tricks.show(e.reason, 'count', 46 * hudScale(), 'チェックポイントから再開', true, 1.3);
          break;
        }
        cam.addTrauma(0.8);
        audio.crash();
        showToast(`クラッシュ：${e.reason}`, 2);
        break;
    }
  }
  game.events.length = 0;
}

// fps の計測と、重いときのパーティクル自動削減
let fps = 60;
let slowTime = 0;
let acc = 0;
let last = performance.now();

function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  fps += (1 / Math.max(dt, 1e-4) - fps) * 0.05;
  if (fps < 50) slowTime += dt;
  else slowTime = Math.max(0, slowTime - dt);
  // 重いときは 観客 → 旗 → パーティクル の順に減らす（走りの手応えは最後まで守る）
  if (slowTime > 2) {
    if (T.crowdAmount > 0.3) T.crowdAmount = Math.round(T.crowdAmount * 70) / 100;
    else if (T.flagAmount > 0.3) T.flagAmount = Math.round(T.flagAmount * 70) / 100;
    else if (T.particleMax > 250) T.particleMax = Math.round(T.particleMax * 0.8);
    slowTime = 0;
  }

  document.body.classList.toggle('rr-menuopen', screens.open);
  // タイトルなどの画面を開いている間は止める（リザルトの間はバイクが止まるまで動かす）
  const running = !paused && (screen === null || screen === 'result' || demo !== null);
  if (running) {
    // スローモーション：物理は同じ固定ステップのまま、1フレームで進める量を減らす
    acc += dt * timeScale();
    slowLeft = Math.max(0, slowLeft - dt);
    const inp = input.read();
    while (acc >= STEP) {
      prev.set(curr);
      if (demo) game.step(demo.read(game));
      else {
        if (race.state === 'racing') {
          run.steps++;
          if (inp.lean !== 0) run.lean++;
        }
        race.step(inp);
      }
      snapshot(curr);
      acc -= STEP;
    }
    handleEvents();
    if (demo) {
      // ゴールを過ぎたらスタートから走り直す
      tickCredits(dt);
      if (curr[0] > game.terrain.course.finish + 15) {
        if (credits) nextCreditScene();
        else startDemo();
      }
    } else {
      handleRaceEvents();
      if (resultDelay > 0) {
        resultDelay -= dt;
        if (resultDelay <= 0) showResult();
      }
      if (split) split.age += dt;
      updateSigns(game.bike.chassis.getPosition().x);
      checkQuicksand(game.bike.chassis.getPosition().x);
    }
    fireworks.update(dt * timeScale());
    checkSlowmo(game.bike.chassis.getPosition().x);
  }
  const alpha = running ? acc / STEP : 1;
  const L = (i: number) => prev[i] + (curr[i] - prev[i]) * alpha;
  const bike = game.bike;
  const pose: BikePose = {
    cx: L(0), cy: L(1), ca: L(2),
    rx: L(3), ry: L(4), ra: L(5),
    fx: L(6), fy: L(7), fa: L(8),
    rearSpin: bike.rear.getAngularVelocity(),
    frontSpin: bike.front.getAngularVelocity(),
    lean: bike.lean,
    squat: bike.squat,
  };
  const vel = bike.chassis.getLinearVelocity();
  cam.aspect = W / H;
  cam.wideTarget = (bigZone(pose.cx)?.height ?? 0) * T.wideZoom;
  cam.boostTarget = game.boost > 0 ? 1 : 0; // ブースト中は少し引いてスピード感を出す
  if (running) cam.update(dt, pose.cx, pose.cy, vel.x, vel.y, game.terrain.heightAt(pose.cx + vel.x * 0.4));

  // ── 音 ──
  const engine = audio.engine;
  if (engine) {
    if (screen === 'bikes') {
      // バイクセレクト：選んでいるバイクの音で空ぶかし（押した直後に吹け上がって、ゆっくり戻る）
      const b = BIKES[revBike];
      const k = Math.max(0, 1 - (performance.now() - revAt) / 900);
      const rev = k > 0.75 ? (1 - k) / 0.25 : k / 0.75;
      engine.update(T.idleRpm + (bikeStat(revBike, 'maxRpm') * 0.85 - T.idleRpm) * rev, k > 0.6 ? 1 : 0, false, false, true, bikeStat(revBike, 'maxRpm'), b.voice);
    } else
      // ブースト中はエンジンが一段高く吹け上がる
      engine.update(game.boost > 0 ? Math.min(bike.maxRpm * 1.1, bike.rpm * 1.15) : bike.rpm, game.boost > 0 ? 1 : bike.throttle, bike.shiftCut > 0 || bike.limiterCut, !bike.grounded, running, bike.maxRpm, BIKES[bike.id].voice);
    audio.update(game.rearSurface, running ? bike.speed : 0, bike.rearContacts > 0, game.rearInWater, game.slip);
  }

  const joints = rider.update(running ? dt : 0, bike.lean, bike.squat);
  render(pose, joints, dt);

  if (debug) {
    debug.setStats(
      `fps ${fps.toFixed(0)}  粒 ${game.particles.count}/${T.particleMax}  花火 ${fireworks.count}\n` +
        `観客 ${Math.round(T.crowdAmount * 100)}%  旗 ${Math.round(T.flagAmount * 100)}%  泥 ${(game.dirt * 100).toFixed(0)}%\n` +
        `${(bike.speed * 3.6).toFixed(0)} km/h  ${bike.gear + 1}速  ${bike.rpm.toFixed(0)} rpm\n` +
        `サス 前 ${(bike.frontCompression * 100).toFixed(0)}cm 後 ${(bike.rearCompression * 100).toFixed(0)}cm  揺れ ${cam.trauma.toFixed(2)}`,
    );
  }
}

let lastHudBottom = 0; // 前のフレームのタイム・スコアの表示の下端（画面のピクセル）
function render(pose: BikePose, joints: ReturnType<Rider['update']>, dt: number) {
  const ppm = H / cam.viewHeight;
  if (forest) drawForestBackground(ctx, W, H, cam.viewX, cam.viewY, ppm, game.time);
  else if (game.terrain.course.theme === 'desert') drawDesertBackground(ctx, W, H, cam.viewX, cam.viewY, ppm, game.time);
  else drawBackground(ctx, W, H, cam.viewX, cam.viewY, ppm);

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(cam.angle);
  ctx.scale(ppm, -ppm);
  ctx.translate(-cam.viewX, -cam.viewY);
  const halfW = (W / 2 / ppm) * 1.3;
  const halfH = (H / 2 / ppm) * 1.3;
  const minX = cam.viewX - halfW;
  const maxX = cam.viewX + halfW;
  const t = game.time;

  const bottom = cam.viewY - halfH - 2;
  fireworks.draw(ctx, minX, maxX, t);
  decor.drawBack(ctx, minX, maxX, bottom, cam.viewY + halfH, t, pose.cx);
  if (forest) {
    // 動物とサル：見えている範囲（と少し外）だけ動かす。止めているあいだは動かさない
    const adt = paused ? 0 : dt;
    animals.update(adt, pose.cx, minX, maxX);
    // サルはタイム・スコアの表示（前のフレームの下端）より下、ライダーの頭より上に出す
    const camTop = cam.viewY + H / 2 / ppm;
    const ceilY = camTop - Math.max(lastHudBottom, H * 0.18) / ppm;
    monkey.update(adt, pose.cx, camTop, ceilY, pose.cy + 2.0, cam.viewX - W / 2 / ppm, cam.viewX + W / 2 / ppm);
    for (const k of animals.calls) audio.animal(k);
    animals.calls.length = 0;
    if (monkey.call) audio.animal('monkey');
    monkey.call = false;
    animals.drawBack(ctx, minX, maxX, t, game.crossing);
  }
  drawWater(ctx, game.terrain, minX, maxX, t, false);
  drawProps(ctx, game.terrain, minX, maxX, 'rock');
  drawTerrain(ctx, game.terrain, minX, maxX, bottom, cam.viewY + halfH);
  drawProps(ctx, game.terrain, minX, maxX, 'log');
  decor.drawTrackside(ctx, minX, maxX, t, pose.cx, signOf);
  game.particles.draw(ctx, 0, minX, maxX);
  if (race.best && race.state !== 'countdown' && !demo) ghostView.draw(ctx, race.best.ghost, race.time, paused ? 0 : dt, ppm, race.best.bike, undefined, undefined, player.num);
  else ghostView.visible = false;
  // CPUライダー：うすく、すり抜ける
  for (const c of cpus) {
    if (race.state !== 'countdown' && !demo) c.view.draw(ctx, c.ghost, race.time, paused ? 0 : dt, ppm, c.bike, `${c.color}88`, 0.4, c.num);
    else c.view.visible = false;
  }
  // 勝負の相手：その人の色で、記録したときのバイクの見た目
  for (const { r, view } of rivals) {
    if (race.state !== 'countdown' && !demo) view.draw(ctx, r.ghost, race.time, paused ? 0 : dt, ppm, r.bike, `${r.color}99`, 0.5, r.num);
    else view.visible = false;
  }
  if (game.boost > 0) drawBoostFlame(ctx, pose, game.boost / game.boostTotal, t);
  // デモ走行（タイトル）でも自分の番号で走る
  drawBike(ctx, pose, joints, game.dirt, bikeLook(game.bike.id), player.num);
  // 流砂に沈んでいるときは、まわりから砂が盛り上がってバイクを飲み込んでいく
  if (game.sink > 0.01) drawSinkSand(ctx, game.terrain, (pose.rx + pose.fx) / 2, game.sink, t);
  drawWater(ctx, game.terrain, minX, maxX, t, true);
  game.particles.draw(ctx, 1, minX, maxX);
  decor.drawFront(ctx, minX, maxX, t);
  if (forest) {
    animals.drawFront(ctx, minX, maxX, t, game.crossing);
    monkey.draw(ctx, minX, maxX, t);
  }
  ctx.restore();

  // ワールド座標 → 画面（カメラの傾きは小さいので無視）
  const toScreen = (x: number, y: number) => [W / 2 + (x - cam.viewX) * ppm, H / 2 - (y - cam.viewY) * ppm];
  if (ghostView.visible) {
    const [gx, gy] = toScreen(ghostView.x, ghostView.y + 2.2);
    ctx.font = `700 ${10 * hudScale()}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(225,245,255,0.75)';
    ctx.fillText('BEST', gx, gy);
  }
  cpus.forEach((c, i) => {
    if (!c.view.visible) return;
    const [gx, gy] = toScreen(c.view.x, c.view.y + 2 + i * 0.5); // 3人が重なっても名前は読めるように、高さをずらす
    ctx.font = `700 ${9 * hudScale()}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = c.color;
    ctx.globalAlpha = 0.8;
    ctx.fillText(c.name, gx, gy);
    ctx.globalAlpha = 1;
  });
  for (const { r, view } of rivals) {
    if (!view.visible) continue;
    const [gx, gy] = toScreen(view.x, view.y + 2.2);
    const label = r.num ? `#${r.num} ${r.name}` : r.name;
    ctx.font = `800 ${11 * hudScale()}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 3 * hudScale();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText(label, gx, gy);
    ctx.fillStyle = r.color;
    ctx.fillText(label, gx, gy);
  }
  popSigns(toScreen, pose.cx, ppm);
  const hudBottom = !menuOpen() ? drawHud(dt) : 0;
  lastHudBottom = hudBottom;
  if (!menuOpen()) {
    // ライダーとバイク（少し余裕をもたせる）
    const [ax0, ay0] = toScreen(pose.cx - 2.2, pose.cy + 3.2);
    const [ax1, ay1] = toScreen(pose.cx + 2.2, pose.cy - 0.8);
    const k = Math.max(0.85, Math.min(1.5, Math.min(W, H) / dpr / 400)) * dpr;
    signPopup.draw(ctx, paused ? 0 : dt, k, t, signSlots(hudBottom), { x0: ax0, y0: ay0, x1: ax1, y1: ay1 });
  }
  // バイクの少し上・少し後ろに出して、進む方向の視界をふさがない
  const [tx, ty] = toScreen(pose.cx - 0.8, pose.cy + 2.9);
  bikeScreen = toScreen(pose.cx, pose.cy + 1.2);
  if (!menuOpen()) scoreHud.draw(ctx, paused ? 0 : dt, W, H, dpr, safe);
  if (!demo) tricks.draw(ctx, paused ? 0 : dt, tx, ty, W, H);
}

/** ?debug=1 のとき、画面の左上（スコアの下）に直前のジャンプの記録（回転・着地の判定・乱れた理由・付いたブースト）を出す */
function drawJumpLog(s: number) {
  const j = game.lastJump!;
  const lines = [
    `直前のジャンプ：${j.rot >= 0 ? '+' : ''}${j.rot.toFixed(0)}°`,
    `着地：${j.judge}（ずれ ${j.diff.toFixed(0)}°）`,
    j.note ? `理由：${j.note}` : '理由：なし',
    `ブースト：${j.boost > 0 ? `+${(j.boost * 3.6).toFixed(0)} km/h ぶん` : 'なし'}`,
  ];
  const fs = 11 * s;
  ctx.save();
  ctx.font = `700 ${fs}px sans-serif`;
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width)) + fs;
  const h = lines.length * fs * 1.35 + fs * 0.6;
  const x = safe.l * dpr + 8 * s;
  const y = safe.t * dpr + 46 * s; // 左上のスコアの下（左下はスマホの操作ボタンと重なる）
  ctx.fillStyle = 'rgba(10,16,26,0.7)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = j.boost > 0 ? '#9ff6ff' : '#ffb0a0';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, x + fs * 0.5, y + fs * 0.4 + i * fs * 1.35));
  ctx.restore();
}

function drawHud(dt: number) {
  const s = H / 400; // スマホ横画面（高さ約400px）を基準にした文字の大きさ
  const bike = game.bike;
  if (debug && game.lastJump && !demo) drawJumpLog(s);
  if (game.boost > 0 && !demo) drawSpeedLines(ctx, W, H, performance.now() / 1000, Math.min(1, (game.boost / game.boostTotal) * 1.5));
  const hudBottom = drawRaceHud(ctx, W, H, dpr, safe, input.isTouch, {
    time: race.state === 'countdown' ? 0 : race.result?.time ?? race.time,
    best: race.best?.time ?? null,
    medals: course.medals,
    speedKmh: bike.speed * 3.6,
    gear: bike.gear,
    boost: game.boost > 0 ? game.boost / game.boostTotal : 0,
    split: split && { ...split, total: course.obstacles.length },
  });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let bottom = hudBottom;
  // CPUとのレースの順位
  if (cpus.length && race.state === 'racing') {
    const txt = `${cpuPlace()}位／${cpus.length + 1}人中`;
    ctx.font = `900 ${15 * s}px sans-serif`;
    const w = ctx.measureText(txt).width + 22 * s;
    const y = bottom + 15 * s;
    ctx.fillStyle = 'rgba(15,22,32,0.6)';
    roundRect(W / 2 - w / 2, y - 12 * s, w, 24 * s, 8 * s);
    ctx.fillStyle = '#ffd58a';
    ctx.fillText(txt, W / 2, y);
    bottom = y + 14 * s;
  }
  // 勝負の相手との差（+ は遅れ）
  if (rivals.length && race.state !== 'countdown') {
    for (const { r } of rivals) {
      const g = rivalGap(r);
      const gap = g === null ? '' : `${g > 0 ? '+' : '−'}${Math.abs(g).toFixed(2)}`;
      ctx.font = `800 ${12 * s}px sans-serif`;
      const nameW = ctx.measureText(r.name).width;
      const gapW = ctx.measureText(gap).width;
      const w = 14 * s + nameW + 8 * s + gapW + 20 * s;
      const y = bottom + 14 * s;
      ctx.fillStyle = 'rgba(15,22,32,0.6)';
      roundRect(W / 2 - w / 2, y - 11 * s, w, 22 * s, 8 * s);
      let x = W / 2 - w / 2 + 10 * s;
      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.arc(x + 4 * s, y, 4 * s, 0, Math.PI * 2);
      ctx.fill();
      x += 14 * s;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fff';
      ctx.fillText(r.name, x, y);
      ctx.fillStyle = g !== null && g > 0 ? '#ff8a8a' : '#9fe39f';
      ctx.fillText(gap, x + nameW + 8 * s, y);
      ctx.textAlign = 'center';
      bottom = y + 13 * s;
    }
  }

  drawStartHint(s);
  if (toast.time > 0) {
    toast.time -= dt;
    ctx.globalAlpha = Math.min(1, toast.time * 3);
    ctx.font = `800 ${26 * s}px sans-serif`;
    const tw = ctx.measureText(toast.text).width;
    if (tw > W * 0.9) ctx.font = `800 ${(26 * s * W * 0.9) / tw}px sans-serif`; // 長い文は画面に収める
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillText(toast.text, W / 2 + 2 * s, H * 0.3 + 2 * s);
    ctx.fillStyle = '#fff';
    ctx.fillText(toast.text, W / 2, H * 0.3);
    ctx.globalAlpha = 1;
  }
  const msg = (text: string, y: number, size = 14) => {
    ctx.font = `700 ${size * s}px sans-serif`;
    const fit = ctx.measureText(text).width + 24 * s;
    if (fit > W * 0.94) ctx.font = `700 ${(size * s * W * 0.94) / fit}px sans-serif`; // 狭い画面でもはみ出さない
    ctx.fillStyle = 'rgba(15,22,32,0.55)';
    const w = ctx.measureText(text).width + 24 * s;
    roundRect(W / 2 - w / 2, y - 14 * s, w, 28 * s, 8 * s);
    ctx.fillStyle = '#fff';
    ctx.fillText(text, W / 2, y);
  };
  // タッチ端末の縦画面のときだけ、画面上部に数秒だけ出す（音の案内とは重ねず、こちらを先に）
  const portrait = input.isTouch && H > W * 1.05;
  if (portrait && !wasPortrait) rotateHint = 4;
  wasPortrait = portrait;
  if (!paused && !audio.ctx && !(portrait && rotateHint > 0)) msg('タップかキーを押すと音が出ます', H * 0.22);
  if (portrait && rotateHint > 0) {
    rotateHint -= dt;
    ctx.globalAlpha = Math.min(1, rotateHint * 2);
    msg('横にすると遊びやすいよ', 72 * s);
    ctx.globalAlpha = 1;
  }
  return bottom;
}

let rotateHint = 0;
let wasPortrait = false;

/**
 * カウントダウンの「2」のあいだ、ロケットスタートを教える（決めるまで毎回）。
 * スマホ：アクセルのボタンを光らせて、その上に「今アクセル！」。PC：右下に → のキーと「今アクセル！」
 */
let glowing = false;
function drawStartHint(s: number) {
  const on = settings.hints && !progress.rocket && !demo && !screen && race.state === 'countdown' && Math.ceil(race.countdown) === 2;
  if (on !== glowing) input.glowThrottle((glowing = on));
  if (!on) return;
  const cw = W / dpr,
    ch = H / dpr;
  const pulse = 0.75 + 0.25 * Math.sin(performance.now() / 70);
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${17 * s}px sans-serif`;
  let x: number, y: number;
  if (input.isTouch) {
    // アクセルのボタン（ui/input.ts：右から22px・下から22px・直径112px）の真上。狭い縦画面ではブレーキの上
    x = (cw - 78 - safe.r) * dpr;
    y = (ch - (cw <= 480 ? 250 : 152) - safe.b) * dpr;
    ctx.textAlign = 'center';
  } else {
    // 右下：キーの形の「→」と、その左に文字
    const kx = W - (safe.r * dpr + 22 * s);
    y = H - (safe.b * dpr + 26 * s);
    const kw = 34 * s;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#8592a6';
    roundRect(kx - kw, y - kw / 2 + 3 * s, kw, kw, 7 * s);
    ctx.fillStyle = '#ffe58a';
    roundRect(kx - kw, y - kw / 2, kw, kw, 7 * s);
    ctx.fillStyle = '#1b2433';
    ctx.textAlign = 'center';
    ctx.fillText('→', kx - kw / 2, y);
    x = kx - kw - 8 * s;
    ctx.textAlign = 'right';
  }
  ctx.globalAlpha = pulse;
  ctx.lineWidth = 4 * s;
  ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  ctx.strokeText('今アクセル！', x, y);
  ctx.fillStyle = '#ffe066';
  ctx.fillText('今アクセル！', x, y);
  ctx.restore();
}

function roundRect(x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

screens.sfx = { hover: () => audio.tick(), press: (big) => (big ? audio.rev() : audio.ui()) };
// コースを切り替えて読み込み直したあとは、続きの画面から始める
const after = sessionStorage.getItem(AFTER);
sessionStorage.removeItem(AFTER);
if (openChallenge()) {
  // 挑戦状のURLで開いた
} else if (after === 'start') startRace();
else if (after === 'bikes') {
  startDemo();
  showBikes();
} else showTitle();
requestAnimationFrame(frame);
