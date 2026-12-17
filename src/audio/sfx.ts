import { T } from '../config/tuning';
import { makeRng } from '../game/rng';
import { EngineSound } from './engine';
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
    this.master = new GainNode(c, { gain: T.masterVolume });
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

  update(surface: Surface, speed: number, grounded: boolean, inWater: boolean, slip: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(T.masterVolume, now, 0.05);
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

  crash() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.burst(t, 0.7, 'lowpass', 1600, 0.8, 0.9, 200);
    this.thump(t, 80, 30, 0.4, 0.9);
    this.burst(t + 0.12, 0.25, 'bandpass', 2200, 4, 0.3);
  }
}
