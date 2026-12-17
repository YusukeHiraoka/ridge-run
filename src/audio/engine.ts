import { T } from '../config/tuning';
import { makeRng } from '../game/rng';
import type { EngineVoice } from '../data/bikes';

const PLAIN: EngineVoice = { brightness: 1, thump: 1, sub: 1, drive: 1, roughness: 1 };

// 音の変化はすべて setTargetAtTime でなめらかにつなぐ（急に変えるとプチプチ鳴る）
const SMOOTH = 0.03;

/** 単気筒エンジン音を Web Audio API で合成する */
export class EngineSound {
  private osc: OscillatorNode; // 燃焼のパルス列（倍音たっぷり）
  private sub: OscillatorNode; // 半分の周波数の唸り（4ストのバラつき）
  private lfo: OscillatorNode; // 回転に同期した音量の揺れ
  private lfoDepth: GainNode;
  private am: GainNode;
  private subGain: GainNode;
  private noiseBand: BiquadFilterNode;
  private noiseGain: GainNode;
  private shaper: WaveShaperNode;
  private lowpass: BiquadFilterNode;
  private level: GainNode;
  private cut: GainNode; // シフト・リミッターで途切れさせる専用
  private shaperDrive = -1;
  private prevThrottle = 0;
  private rng = makeRng(9);
  private jitter = 0;

  constructor(private ctx: AudioContext, out: AudioNode, private noiseBuf: AudioBuffer) {
    const c = ctx;
    // 倍音の強さを 1/n^0.75 にしたパルス波。偶数次を少し弱めて単気筒の太さを出す
    const N = 48;
    const real = new Float32Array(N);
    const imag = new Float32Array(N);
    const r = makeRng(3);
    for (let n = 1; n < N; n++) {
      const a = (1 / Math.pow(n, 0.75)) * (n % 2 === 0 ? 0.65 : 1);
      const ph = r() * Math.PI * 2;
      real[n] = a * Math.cos(ph);
      imag[n] = a * Math.sin(ph);
    }
    this.osc = new OscillatorNode(c, { frequency: 12 });
    this.osc.setPeriodicWave(c.createPeriodicWave(real, imag));
    this.sub = new OscillatorNode(c, { type: 'triangle', frequency: 6 });
    this.subGain = new GainNode(c, { gain: 0 });
    this.lfo = new OscillatorNode(c, { type: 'sine', frequency: 6 });
    this.lfoDepth = new GainNode(c, { gain: 0 });
    this.am = new GainNode(c, { gain: 1 });

    const noise = new AudioBufferSourceNode(c, { buffer: noiseBuf, loop: true });
    this.noiseBand = new BiquadFilterNode(c, { type: 'bandpass', frequency: 800, Q: 0.8 });
    this.noiseGain = new GainNode(c, { gain: 0 });

    this.shaper = new WaveShaperNode(c, { oversample: '2x' });
    this.lowpass = new BiquadFilterNode(c, { type: 'lowpass', frequency: 600, Q: 2 });
    this.level = new GainNode(c, { gain: 0 });
    this.cut = new GainNode(c, { gain: 1 });

    const pre = new GainNode(c, { gain: 0.5 });
    this.osc.connect(pre);
    this.sub.connect(this.subGain).connect(pre);
    noise.connect(this.noiseBand).connect(this.noiseGain).connect(pre);
    pre.connect(this.am);
    this.lfo.connect(this.lfoDepth).connect(this.am.gain);
    this.am.connect(this.shaper).connect(this.lowpass).connect(this.level).connect(this.cut).connect(out);

    this.osc.start();
    this.sub.start();
    this.lfo.start();
    noise.start(0, this.rng() * 2);
  }

  private updateShaper(drive: number) {
    if (this.shaperDrive === drive) return;
    this.shaperDrive = drive;
    const k = 0.5 + drive;
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(k * x) / Math.tanh(k);
    }
    this.shaper.curve = curve;
  }

  /** 毎フレーム呼ぶ。rpm と開度から音を決める。maxRpm と voice はバイクごと（甲高い・粘る・トコトコ） */
  update(rpm: number, throttle: number, cut: boolean, airborne: boolean, running: boolean, maxRpm = T.maxRpm, voice = PLAIN) {
    const now = this.ctx.currentTime;
    this.updateShaper(T.engineDrive * voice.drive);
    const rn = Math.min(1, Math.max(0, (rpm - T.idleRpm) / (maxRpm - T.idleRpm)));
    // 燃焼のばらつきで回転がわずかに揺れる
    this.jitter += ((this.rng() - 0.5) * 0.04 - this.jitter) * 0.2;
    const f = (rpm / 120) * (1 + this.jitter * (1 - rn)); // 4スト単気筒の爆発周波数
    this.osc.frequency.setTargetAtTime(f, now, SMOOTH);
    this.sub.frequency.setTargetAtTime(f * 0.5, now, SMOOTH);
    this.lfo.frequency.setTargetAtTime(f * 0.5, now, SMOOTH);
    const depth = Math.min(0.9, T.engineThump * voice.thump * (0.55 - 0.35 * rn));
    this.lfoDepth.gain.setTargetAtTime(depth, now, SMOOTH);
    this.am.gain.setTargetAtTime(1 - depth, now, SMOOTH);
    this.subGain.gain.setTargetAtTime(T.engineSub * voice.sub * (0.9 - 0.5 * rn), now, SMOOTH);

    this.noiseBand.frequency.setTargetAtTime(500 + rn * 2600, now, SMOOTH);
    this.noiseGain.gain.setTargetAtTime(T.engineRoughness * voice.roughness * (0.15 + throttle * 0.5), now, SMOOTH);

    // 開けると明るく荒い音、閉じるとこもった音。空中では負荷が抜けて少し軽い音
    const cutoff = T.engineBrightness * voice.brightness * (260 + throttle * 1700 + rn * 2400 + (airborne ? 500 : 0));
    this.lowpass.frequency.setTargetAtTime(Math.min(16000, cutoff), now, 0.05);
    this.lowpass.Q.setTargetAtTime(T.engineResonance * (0.5 + throttle * 0.5), now, 0.05);

    const vol = running ? T.engineVolume * (0.32 + 0.38 * throttle + 0.3 * rn) : 0;
    this.level.gain.setTargetAtTime(vol, now, 0.06);
    this.cut.gain.setTargetAtTime(cut ? 0.12 : 1, now, 0.008);

    // アクセルを急に閉じたらたまにアフターファイア
    if (this.prevThrottle > 0.6 && throttle < 0.25 && rn > 0.45 && this.rng() < T.afterfireChance) {
      this.afterfire(now + 0.03 + this.rng() * 0.08);
      if (this.rng() < 0.4) this.afterfire(now + 0.16 + this.rng() * 0.1);
    }
    this.prevThrottle = throttle;
  }

  private afterfire(t: number) {
    const c = this.ctx;
    const src = new AudioBufferSourceNode(c, { buffer: this.noiseBuf });
    const bp = new BiquadFilterNode(c, { type: 'bandpass', frequency: 900 + this.rng() * 900, Q: 1.2 });
    const g = new GainNode(c, { gain: 0 });
    const v = 0.9 * T.engineVolume;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(bp).connect(g).connect(this.cut);
    src.start(t, this.rng() * 1.5, 0.12);
  }
}
