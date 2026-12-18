import { T } from '../config/tuning';
import { makeRng } from '../game/rng';
import { EngineSound } from './engine';
import { settings } from '../game/settings';
import type { Surface } from '../data/courses/test';

/** 音全体：AudioContext、エンジン音、効果音。最初のタップ/キーで有効にする（iPhone対策） */
export class AudioSystem {
  ctx: AudioContext | null = null;
  engine: EngineSound | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private noise!: AudioBuffer;
  private tireBand!: BiquadFilterNode;
  private tireGain!: GainNode;
  private rng = makeRng(21);
  /** 環境音（クレジットで流す）：風・森の鳥。null で止める */
  private amb: 'wind' | 'forest' | null = null;
  private windGain: GainNode | null = null;
  private birdAt = 0;

  constructor() {
    const unlock = () => {
      if (!this.ctx) this.init();
      void this.ctx?.resume();
    };
    for (const ev of ['pointerdown', 'touchend', 'keydown']) window.addEventListener(ev, unlock, { capture: true });
  }

  private init() {
    const c = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = c;
    const comp = new DynamicsCompressorNode(c, { threshold: -14, knee: 12, ratio: 4, attack: 0.004, release: 0.2 });
    this.master = new GainNode(c, { gain: T.masterVolume * settings.volume });
    this.master.connect(comp).connect(c.destination);
    this.sfx = new GainNode(c, { gain: T.sfxVolume });
    this.sfx.connect(this.master);

    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = this.rng() * 2 - 1;

    this.engine = new EngineSound(c, this.master, this.noise);

    // タイヤが路面をこする音（ずっと鳴らして音量と音色だけ変える）
    const src = new AudioBufferSourceNode(c, { buffer: this.noise, loop: true });
    this.tireBand = new BiquadFilterNode(c, { type: 'bandpass', frequency: 500, Q: 0.7 });
    this.tireGain = new GainNode(c, { gain: 0 });
    src.connect(this.tireBand).connect(this.tireGain).connect(this.sfx);
    src.start();
  }

  ambience(kind: 'wind' | 'forest' | null) {
    this.amb = kind;
  }

  /** 環境音を進める（毎フレーム）：風はゆっくり強弱をつけ、森では鳥がときどき鳴く */
  private tickAmbience(now: number) {
    const c = this.ctx!;
    if (this.amb && !this.windGain) {
      const src = new AudioBufferSourceNode(c, { buffer: this.noise, loop: true });
      this.windGain = new GainNode(c, { gain: 0 });
      src.connect(new BiquadFilterNode(c, { type: 'lowpass', frequency: 420, Q: 0.8 })).connect(this.windGain).connect(this.sfx);
      src.start();
    }
    if (!this.windGain) return;
    const gust = this.amb ? (this.amb === 'forest' ? 0.05 : 0.12) * (0.6 + 0.4 * Math.sin(now * 0.37) * Math.sin(now * 0.11 + 1)) : 0;
    this.windGain.gain.setTargetAtTime(gust, now, 0.4);
    if (this.amb === 'forest' && now > this.birdAt) {
      this.chirp(now);
      this.birdAt = now + 0.7 + this.rng() * 2.6;
    }
  }

  /** 小鳥のさえずり：高い音を2〜4回すばやく上げ下げ */
  private chirp(t: number) {
    const c = this.ctx!;
    const base = 2600 + this.rng() * 1600;
    const n = 2 + Math.floor(this.rng() * 3);
    for (let i = 0; i < n; i++) {
      const s = t + i * (0.09 + this.rng() * 0.04);
      const o = new OscillatorNode(c, { type: 'sine', frequency: base });
      o.frequency.exponentialRampToValueAtTime(base * (1.25 + this.rng() * 0.3), s + 0.05);
      o.frequency.exponentialRampToValueAtTime(base * 0.9, s + 0.08);
      const g = new GainNode(c, { gain: 0 });
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(0.035, s + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0005, s + 0.08);
      o.connect(g).connect(this.sfx);
      o.start(s);
      o.stop(s + 0.1);
    }
  }

  /** 観客の歓声：ざわめきが沸き上がって引いていく */
  cheer(power = 1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 6; i++) this.burst(t + this.rng() * 0.5, 1.2 + this.rng() * 0.8, 'bandpass', 700 + this.rng() * 900, 0.9, 0.06 * power);
    for (let i = 0; i < 3; i++) this.tone(t + 0.1 + this.rng() * 0.6, 520 + this.rng() * 300, 0.5, 0.02 * power, 'sawtooth');
  }

  update(surface: Surface, speed: number, grounded: boolean, inWater: boolean, slip: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.tickAmbience(now);
    this.master.gain.setTargetAtTime(T.masterVolume * settings.volume, now, 0.05);
    this.sfx.gain.setTargetAtTime(T.sfxVolume, now, 0.05);
    const s = Math.min(1, Math.abs(speed) / 25);
    const freq = inWater ? 2200 : surface === 'mud' ? 260 + s * 200 : 420 + s * 600 + slip * 40;
    const q = surface === 'mud' && !inWater ? 2.5 : 0.6;
    const vol = grounded ? (0.05 + s * 0.22 + Math.min(0.25, slip * 0.02)) * (inWater ? 1.6 : 1) : 0;
    this.tireBand.frequency.setTargetAtTime(freq, now, 0.08);
    this.tireBand.Q.setTargetAtTime(q, now, 0.08);
    this.tireGain.gain.setTargetAtTime(vol, now, 0.06);
  }

  private burst(t: number, dur: number, type: BiquadFilterType, freq: number, q: number, vol: number, freqEnd?: number) {
    const c = this.ctx!;
    const src = new AudioBufferSourceNode(c, { buffer: this.noise });
    const f = new BiquadFilterNode(c, { type, frequency: freq, Q: q });
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = new GainNode(c, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    src.connect(f).connect(g).connect(this.sfx);
    src.start(t, this.rng() * 1.5, dur + 0.05);
  }

  private thump(t: number, f0: number, f1: number, dur: number, vol: number) {
    const c = this.ctx!;
    const o = new OscillatorNode(c, { type: 'sine', frequency: f0 });
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = new GainNode(c, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** 着地音。s: 0(小)〜1(大) */
  land(s: number, surface: Surface) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.thump(t, 95 + s * 20, 38, 0.12 + s * 0.3, 0.25 + s * 0.75);
    if (surface === 'mud') this.burst(t, 0.2 + s * 0.2, 'bandpass', 300, 3, 0.4 + s * 0.4, 150);
    else this.burst(t, 0.12 + s * 0.25, 'lowpass', 900 + s * 600, 0.7, 0.3 + s * 0.5, 200);
    if (s > 0.8) this.thump(t + 0.01, 55, 28, 0.5, 0.6);
  }

  /** サスの底づき：金属っぽい短い音 */
  bottom(v: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(0.7, 0.15 + v * 0.08);
    this.burst(t, 0.07, 'bandpass', 1300, 6, vol);
    this.thump(t, 170, 90, 0.08, vol * 0.8);
  }

  splash(s: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.3 + s * 0.5, 'bandpass', 1400, 0.6, 0.3 + s * 0.6, 500);
    this.burst(t + 0.05, 0.4 + s * 0.4, 'highpass', 3000, 0.5, 0.15 + s * 0.2);
    this.thump(t, 140, 60, 0.15, 0.2 + s * 0.3);
  }

  /** 花火の打ち上げ：シュッと昇る音 */
  fireworkLaunch() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.5, 'bandpass', 900, 4, 0.08, 3200);
    this.thump(t, 120, 60, 0.08, 0.15);
  }

  /** 花火が開く「ドン」。power が大きいほど重く、パチパチが続く */
  fireworkBoom(power: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const p = Math.min(1, power / 3);
    this.thump(t, 85, 32, 0.5 + p * 0.5, 0.5 + p * 0.4);
    this.burst(t, 0.6 + p * 0.6, 'lowpass', 700, 0.7, 0.35 + p * 0.3, 120);
    // 遅れてパチパチ
    for (let i = 0; i < 4 + power * 3; i++) this.burst(t + 0.35 + this.rng() * (0.6 + p * 0.6), 0.04, 'highpass', 3500, 1, 0.06 + p * 0.04);
  }

  /** 短い音（三角波・矩形波）。 */
  private tone(t: number, f: number, dur: number, vol: number, type: OscillatorType = 'triangle') {
    const c = this.ctx!;
    const o = new OscillatorNode(c, { type, frequency: f });
    const g = new GainNode(c, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** フリップのブースト：シュッと吹き出す音と、回転数に応じて上がっていく音（level 1〜3） */
  boost(level: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.45 + level * 0.15, 'bandpass', 900, 1.2, 0.5, 3200);
    this.thump(t, 90, 40, 0.25, 0.45);
    [523, 784, 1047, 1568].slice(0, level + 1).forEach((f, i) => this.tone(t + 0.05 + i * 0.06, f, 0.25, 0.12, 'sawtooth'));
  }

  /** トリックの文字に合わせた音。level 0〜3：高いほど音が増えて華やかになる */
  trick(level: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [
      [784, 1175],
      [659, 988, 1319],
      [523, 784, 1047, 1568],
      [523, 659, 784, 1047, 1319, 1568],
    ][level];
    const gap = 0.055;
    notes.forEach((f, i) => {
      this.tone(t + i * gap, f, 0.22 + level * 0.06, 0.13, 'triangle');
      if (level >= 1) this.tone(t + i * gap, f * 2, 0.12, 0.035, 'square');
    });
    const end = t + notes.length * gap;
    // 上位は最後に和音を伸ばし、シャラーンと鳴らす
    if (level >= 2) for (const f of [notes[0] * 2, notes[1] * 2, notes[2] * 2]) this.tone(end, f, 0.6 + level * 0.15, 0.06, 'sine');
    if (level >= 1) this.burst(t + 0.02, 0.3 + level * 0.25, 'highpass', 6000, 0.7, 0.05 + level * 0.03);
    if (level >= 3) for (let i = 0; i < 6; i++) this.tone(end + 0.05 + i * 0.05, 2637 + this.rng() * 1500, 0.08, 0.03, 'sine');
  }

  /** スタートダッシュ：ドンと蹴り出してシューッと伸びる。perfect でより強く */
  rocket(perfect: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.thump(t, 110, 40, 0.3, perfect ? 0.8 : 0.5);
    this.burst(t, perfect ? 0.9 : 0.6, 'bandpass', 700, 1.5, perfect ? 0.35 : 0.22, 2600);
    this.burst(t + 0.03, 0.5, 'highpass', 4000, 0.6, 0.08);
  }

  /** 早すぎたスタート：後輪が空転するキュルキュル */
  wheelspin() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 5; i++) this.burst(t + i * 0.12, 0.14, 'bandpass', 2400 + this.rng() * 600, 8, 0.12);
  }

  /** 高さが変わる音（鳴き声用） */
  private sweep(t: number, f0: number, f1: number, dur: number, vol: number, type: OscillatorType) {
    const c = this.ctx!;
    const o = new OscillatorNode(c, { type, frequency: f0 });
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = new GainNode(c, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** 動物の鳴き声（どれも合成音。実在の音源は使わない） */
  animal(kind: 'monkey' | 'deer' | 'boar' | 'rhino' | 'elephant' | 'hippo') {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    switch (kind) {
      case 'monkey': // キッキッキッ
        for (let i = 0; i < 4; i++) this.sweep(t + i * 0.09, 1100 + this.rng() * 300, 1500, 0.07, 0.07, 'square');
        break;
      case 'deer': // ピャッ
        this.sweep(t, 1400, 700, 0.18, 0.08, 'triangle');
        break;
      case 'boar': // ブフッ
        this.burst(t, 0.18, 'bandpass', 380, 3, 0.3);
        this.sweep(t, 140, 90, 0.2, 0.12, 'sawtooth');
        break;
      case 'rhino': // フンッ（鼻息）
        this.burst(t, 0.3, 'lowpass', 700, 0.7, 0.25, 250);
        break;
      case 'elephant': // パオーン
        this.sweep(t, 380, 760, 0.35, 0.09, 'sawtooth');
        this.sweep(t + 0.35, 760, 560, 0.5, 0.08, 'sawtooth');
        this.burst(t + 0.4, 0.8, 'highpass', 2500, 0.5, 0.08);
        break;
      case 'hippo': // ボフォー
        this.sweep(t, 110, 80, 0.5, 0.16, 'sawtooth');
        this.burst(t, 0.4, 'lowpass', 400, 0.8, 0.25);
        break;
    }
  }

  /** 横切る動物にぶつかった：ドスッ */
  bump() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.thump(t, 120, 50, 0.25, 0.6);
    this.burst(t, 0.15, 'bandpass', 800, 1.5, 0.3);
  }

  /** メニューを決めたときのピコッ */
  ui() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, 988, 0.06, 0.1, 'triangle');
    this.tone(t + 0.05, 1480, 0.09, 0.09, 'triangle');
  }

  /** ボタンにカーソルを乗せた・指で触れたときの小さな「カチッ」 */
  tick() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.018, 'highpass', 3800, 0.8, 0.22);
    this.tone(t, 2400, 0.025, 0.035, 'square');
  }

  /** ボタンを押したときの、エンジンを短く吹かす音（回転が上がって戻る） */
  rev() {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const o = new OscillatorNode(c, { type: 'sawtooth', frequency: 70 });
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(230, t + 0.09);
    o.frequency.exponentialRampToValueAtTime(95, t + 0.3);
    const f = new BiquadFilterNode(c, { type: 'lowpass', frequency: 900, Q: 4 });
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(2200, t + 0.09);
    f.frequency.exponentialRampToValueAtTime(500, t + 0.3);
    const g = new GainNode(c, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.34);
    o.connect(f).connect(g).connect(this.sfx);
    o.start(t);
    o.stop(t + 0.4);
    this.burst(t, 0.12, 'bandpass', 1200, 1.5, 0.08);
  }

  /** 流砂に沈むズブズブという低い音（depth 0〜1。深いほど大きく低い） */
  sink(depth: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.22, 'lowpass', 260 - depth * 120, 2.5, 0.25 + depth * 0.3, 90);
    this.thump(t + 0.04, 70 - depth * 20, 35, 0.18, 0.2 + depth * 0.25);
  }

  /** カウントダウンのピッ（go で高い音） */
  beep(go: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(t, go ? 1320 : 660, go ? 0.5 : 0.18, 0.18, 'square');
  }

  crash() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.7, 'lowpass', 1600, 0.8, 0.9, 200);
    this.thump(t, 80, 30, 0.4, 0.9);
    this.burst(t + 0.12, 0.25, 'bandpass', 2200, 4, 0.3);
  }
}
