import { CHOMPS, CoinKind, FishKind, GULP } from './sea-data';

/**
 * All sound is made on the spot with Web Audio: a soft harp that improvises
 * slowly and changes scale with the hour, and pots, coins, iron and bells that
 * are struck rather than sampled. Everything shares one watery reverb.
 *
 * The effects are meant to be heard hundreds of times in five minutes, so they
 * stay below the music: low notes, soft starts, and a filter that keeps
 * everything sharp out, as if heard through water.
 */

/** Semitones. A bright scale for the day, a darker one for dusk and night. */
const DAY = [0, 2, 5, 7, 9];
const DARK = [0, 1, 5, 7, 8];
const ROOT = 220;

/** Overtones of a string: how many times the note, how loud, how many seconds. The near-doubles make it float a little. */
const STRING = [[1, 1, 2.1], [1.0013, 0.35, 2.1], [2, 0.4, 1.3], [2.0026, 0.12, 1.3], [3, 0.16, 0.7], [4, 0.07, 0.42], [5, 0.03, 0.28]];

/** Phrases as scale steps; null is a breath. */
const PHRASES: (number | null)[][] = [
  [0, null, 2, null, 3, 4, null, null],
  [5, 4, null, 2, null, 3, null, null],
  [7, null, 5, 4, null, null, 2, null],
  [2, 3, 5, null, 4, null, 0, null],
  [4, null, null, 7, 5, null, 3, null],
  [0, 5, null, 4, 3, null, null, 2],
];

export class SeaAudio {
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private hall!: GainNode;
  /** The same two roads for effects, through the filter. */
  private near!: AudioNode;
  private far!: AudioNode;
  private music: GainNode | null = null;
  private strings = new Map<number, AudioBuffer>();
  private noise!: AudioBuffer;
  private timer = 0;
  private nextAt = 0;
  private beat = 0;
  private phrase = PHRASES[0];
  private chapter = 0;
  private danger = false;
  private chain = 0;
  private chainAt = -1;
  private chewUntil = 0;

  /** `isMuted` is the site-wide sound switch. */
  constructor(private isMuted: () => boolean) {}

  /** Browsers only allow sound after a tap, so call this from one. */
  wake(): void { this.context(); }

  startMusic(): void {
    const ctx = this.context();
    if (!ctx || this.timer) return;
    this.music = ctx.createGain();
    this.music.gain.value = 0.55;
    this.music.connect(this.out);
    this.music.connect(this.hall);
    this.nextAt = ctx.currentTime + 0.2;
    this.beat = 0;
    this.timer = window.setInterval(() => this.compose(), 120);
  }

  stopMusic(): void {
    clearInterval(this.timer);
    this.timer = 0;
    if (this.ctx && this.music) this.music.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
    this.music = null;
  }

  setChapter(i: number): void { this.chapter = i; }
  setDanger(on: boolean): void { this.danger = on; }

  destroy(): void { this.stopMusic(); this.ctx?.close().catch(() => undefined); this.ctx = null; }

  // ----------------------------------------------------------------- effects
  drip(): void { this.with((c, t) => { this.tone(c, t, 330, 0.16, 0.07, 'sine', 520); this.tone(c, t + 0.06, 520, 0.12, 0.022, 'sine', 700); }); }
  /** A round "gloop" as the mouth shuts, then three soft munches. Big fish sound deeper. */
  eat(kind: FishKind): void {
    this.with((c, t) => {
      const voice = { goldfish: 1.2, moonfish: 1.05, koi: 0.92, puffer: 0.76, dragon: 0.7 }[kind] * (0.95 + Math.random() * 0.1);
      this.tone(c, t + GULP - 0.05, 430 * voice, 0.1, 0.12, 'sine', 190 * voice, this.near, 0.012);
      this.tone(c, t + GULP + 0.045, 210 * voice, 0.12, 0.14, 'sine', 400 * voice, this.near, 0.02);
      // With many fish eating at once, only the first is heard chewing.
      if (t < this.chewUntil) return;
      this.chewUntil = t + CHOMPS[2];
      CHOMPS.forEach((at, i) => {
        const k = 1 - i * 0.2;
        this.tone(c, t + at - 0.03, 250 * voice, 0.09, 0.14 * k, 'sine', 150 * voice, this.near, 0.014);
        this.hiss(c, t + at - 0.02, 0.07, 850, 0.08 * k, 'lowpass', 0.012);
      });
    });
  }
  grow(): void { this.with((c, t) => [0, 2, 4].forEach((s, i) => this.pluck(c, this.far, t + i * 0.1, s, 0.09))); }
  /** A fish is hungry: three soft taps on a cup. */
  tick(): void { this.with((c, t) => { for (let i = 0; i < 3; i++) this.china(c, t + i * 0.1 + Math.random() * 0.03, 620 + Math.random() * 160, 0.036, 0.14); }); }
  refuse(): void { this.with((c, t) => { this.tone(c, t, 196, 0.1, 0.12, 'sine', 160); this.tone(c, t + 0.11, 165, 0.12, 0.1, 'sine', 130); }); }

  buy(): void { this.with((c, t) => { this.hiss(c, t, 0.45, 500, 0.06, 'lowpass', 0.05); this.china(c, t + 0.05, 440, 0.07, 0.7); this.china(c, t + 0.15, 587, 0.05, 0.7); }); }
  tool(): void { this.with((c, t) => [0, 2, 3, 5].forEach((s, i) => this.pluck(c, this.far, t + i * 0.09, s, 0.1))); }

  /** Quick pickups climb the scale a little. Many at once share one sound. */
  coin(kind: CoinKind): void {
    this.with((c, t) => {
      const since = t - this.chainAt;
      if (since < 0.06) return;
      this.chain = since < 0.9 ? this.chain + 1 : 0;
      this.chainAt = t;
      // Up five steps and down again, so a long chain never turns shrill.
      const climb = 5 - Math.abs((this.chain % 10) - 5), hz = this.hz(climb + { copper: 0, silver: 0, gold: 2, pearl: 3 }[kind]);
      const soft = 1 / (1 + Math.min(this.chain, 8) * 0.09);
      this.tone(c, t, hz, 0.4, 0.06 * soft, 'sine', undefined, this.near, 0.008);
      this.tone(c, t, hz, 0.5, 0.05 * soft, 'sine', undefined, this.far, 0.008);
      this.tone(c, t, hz * 3, 0.07, 0.01 * soft, 'sine', undefined, this.near, 0.004);
      if (kind === 'gold' || kind === 'pearl') this.tone(c, t + 0.09, hz * 1.5, 0.6, 0.035 * soft, 'sine', undefined, this.far, 0.012);
    });
  }

  mend(master: boolean): void {
    this.with((c, t) => {
      (master ? [0, 2, 4, 5, 7, 9] : [0, 2, 4, 5]).forEach((s, i) => this.pluck(c, this.far, t + i * 0.085, s, 0.12));
      this.china(c, t, 587, 0.05, 1.4);
      if (master) this.bell(c, t + 0.15, 294, 0.05, 2.8);
    });
  }

  /** Sad rather than loud: a dull knock, then pieces settling on sand. */
  shatter(): void {
    this.with((c, t) => {
      this.hiss(c, t, 0.3, 900, 0.09, 'lowpass', 0.01);
      this.tone(c, t, 150, 0.22, 0.16, 'sine', 62);
      for (let i = 0; i < 7; i++) this.china(c, t + 0.03 + Math.random() ** 1.4 * 0.7, 430 + Math.random() * 520, 0.05 * (1 - i / 10), 0.2);
    });
  }

  /** Iron struck under water. */
  clang(big: boolean): void {
    this.with((c, t) => {
      const hz = (big ? 165 : 220) * (0.95 + Math.random() * 0.1);
      [1, 1.47, 2.09, 2.56].forEach((k, i) => this.tone(c, t, hz * k, (big ? 0.9 : 0.4) / (1 + i * 0.6), 0.13 / (1 + i * 0.8), 'sine', undefined, this.far, 0.006));
      this.tone(c, t, hz * 0.5, 0.12, 0.12, 'sine', hz * 0.35, this.near, 0.005);
    });
  }

  bite(): void { this.with((c, t) => { this.hiss(c, t, 0.12, 600, 0.12, 'lowpass', 0.008); this.tone(c, t, 120, 0.24, 0.2, 'sine', 52); this.china(c, t + 0.03, 520, 0.1, 0.24); }); }
  slain(): void { this.with((c, t) => { this.bell(c, t, 147, 0.1, 2.8); [0, 2, 4, 5, 7].forEach((s, i) => this.pluck(c, this.far, t + 0.2 + i * 0.1, s, 0.1)); }); }
  temple(): void { this.with((c, t) => this.bell(c, t, 98, 0.2, 6)); }
  warn(): void { this.with((c, t) => { this.drum(c, t, 0.32); this.drum(c, t + 0.42, 0.24); this.bell(c, t, 73, 0.12, 4); }); }

  rise(): void {
    this.with((c, t) => {
      for (let i = 0; i < 20; i++) this.pluck(c, this.far, t + i * 0.14, i * 0.38 + (i % 3), 0.04 + i * 0.002);
      this.tone(c, t, 110, 3, 0.07, 'sine', 330, this.far, 0.4);
    });
  }

  dragon(): void { this.with((c, t) => { this.bell(c, t, 82, 0.22, 6); this.drum(c, t, 0.4); this.hiss(c, t, 1.6, 420, 0.08, 'lowpass', 0.2); [0, 2, 4, 5, 7, 9].forEach((s, i) => this.pluck(c, this.far, t + 0.15 + i * 0.12, s, 0.12)); }); }
  count(i: number): void { this.with((c, t) => { this.pluck(c, this.far, t, i, 0.13); this.china(c, t, 440 + i * 40, 0.035, 0.5); }); }
  stamp(): void { this.with((c, t) => { this.drum(c, t, 0.42); this.hiss(c, t, 0.08, 500, 0.14, 'lowpass', 0.006); }); }

  // ------------------------------------------------------------------- music
  private compose(): void {
    const ctx = this.ctx, music = this.music;
    if (!ctx || !music) return;
    music.gain.setTargetAtTime(this.isMuted() ? 0 : 0.55, ctx.currentTime, 0.08);
    const pace = this.danger ? 0.21 : [0.34, 0.3, 0.27, 0.31, 0.36][this.chapter];
    if (this.nextAt < ctx.currentTime) this.nextAt = ctx.currentTime + 0.05;
    while (this.nextAt < ctx.currentTime + 0.35) {
      const at = this.nextAt, step = this.beat % 8;
      if (step === 0) this.phrase = PHRASES[Math.floor(Math.random() * PHRASES.length)];
      const note = this.phrase[step];
      if (note !== null) {
        this.pluck(ctx, music, at + Math.random() * 0.014, note, 0.32 + (step === 0 ? 0.08 : 0));
        if (Math.random() < 0.13) this.pluck(ctx, music, at + pace / 2, note + 1, 0.14);
      }
      if (step === 0) this.pluck(ctx, music, at, -5, 0.38);
      if (step === 4 && this.beat % 16 > 8) this.pluck(ctx, music, at, -3, 0.28);
      if (this.beat % 64 === 0) this.bell(ctx, at, this.hz(-5), 0.035, 5, music);
      if (this.danger) { if (step % 4 === 0 || step === 3) this.drum(ctx, at, step === 0 ? 0.3 : 0.18, music, this.out); }
      this.beat++;
      this.nextAt += pace;
    }
  }

  // ------------------------------------------------------------- instruments
  private hz(step: number): number {
    const scale = this.chapter >= 3 || this.danger ? DARK : DAY, s = Math.round(step);
    return ROOT * 2 ** (Math.floor(s / 5) + scale[((s % 5) + 5) % 5] / 12);
  }

  /**
   * A string stroked with a fingertip, rendered once per pitch. It is built from
   * a few pure overtones that swell in over 14 ms: no pick, no twang, and next to
   * nothing above 2 kHz, where ears are most easily hurt.
   */
  private pluck(c: AudioContext, to: AudioNode, at: number, step: number, gain: number): void {
    const hz = this.hz(step), id = Math.round(hz * 10);
    let buffer = this.strings.get(id);
    if (!buffer) {
      const rate = c.sampleRate, n = Math.floor(rate * 2.6), rise = rate * 0.014, end = rate * 0.5;
      buffer = c.createBuffer(1, n, rate);
      const d = buffer.getChannelData(0);
      for (const [times, loud, long] of STRING) {
        const f = hz * times, w = (2 * Math.PI * f) / rate, fade = Math.exp(-4.6 / (long * Math.sqrt(ROOT / hz) * rate));
        // Each sample of a fading sine follows from the two before it.
        const k = 2 * fade * Math.cos(w), q = fade * fade;
        let y2 = 0, y1 = (Math.sin(w) * fade * loud * 0.22) / (1 + (f / 1300) ** 2);
        for (let i = 1; i < n; i++) { d[i] += y1; const y = k * y1 - q * y2; y2 = y1; y1 = y; }
      }
      for (let i = 0; i < rise; i++) d[i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / rise);
      for (let i = 0; i < end; i++) d[n - 1 - i] *= i / end;
      this.strings.set(id, buffer);
    }
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = buffer;
    g.gain.value = gain;
    s.connect(g).connect(to);
    if (to === this.far) g.connect(this.near);
    s.start(at);
  }

  private china(c: AudioContext, at: number, hz: number, gain: number, long: number): void {
    [1, 2.32].forEach((k, i) => this.tone(c, at, hz * k, long / (1 + i * 1.5), gain / (1 + i * 3), 'sine', undefined, this.far, 0.006));
  }

  private bell(c: AudioContext, at: number, hz: number, gain: number, long: number, to: AudioNode = this.far): void {
    [0.5, 1, 1.19, 1.5, 2, 2.67, 3.76].forEach((k, i) => { this.tone(c, at, hz * k, long / (1 + i * 0.45), gain / (1 + i * 0.6), 'sine', undefined, to); if (i < 3) this.tone(c, at, hz * k * 1.006, long / (1 + i * 0.45), (gain * 0.6) / (1 + i * 0.6), 'sine', undefined, to); });
    if (to === this.far) this.tone(c, at, hz, long * 0.7, gain * 0.5, 'sine');
  }

  private drum(c: AudioContext, at: number, gain: number, to: AudioNode = this.near, brush = to): void {
    this.tone(c, at, 118, 0.42, gain, 'sine', 46, to);
    this.hiss(c, at, 0.05, 420, gain * 0.5, 'lowpass', 0, brush);
  }

  private tone(c: AudioContext, at: number, hz: number, long: number, gain: number, type: OscillatorType, to?: number, dest: AudioNode = this.near, attack = 0.004): void {
    // The upper partials of a high note can pass what can be heard, or played.
    if (hz > 18000) return;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + long);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(g).connect(dest);
    o.start(at);
    o.stop(at + long + 0.02);
  }

  private hiss(c: AudioContext, at: number, long: number, hz: number, gain: number, type: BiquadFilterType, attack = 0, dest: AudioNode = this.near): void {
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = hz;
    g.gain.setValueAtTime(attack ? 0 : gain, at);
    if (attack) g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    s.connect(f).connect(g).connect(dest);
    s.start(at, Math.random() * 0.4, long + 0.05);
  }

  private with(play: (c: AudioContext, now: number) => void): void {
    if (this.isMuted()) return;
    const c = this.context();
    if (c) play(c, c.currentTime + 0.005);
  }

  private context(): AudioContext | null {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => undefined); return this.ctx; }
    if (typeof AudioContext === 'undefined') return null;
    const c = (this.ctx = new AudioContext());
    const press = c.createDynamicsCompressor();
    press.threshold.value = -16;
    press.connect(c.destination);
    this.out = c.createGain();
    this.out.gain.value = 0.85;
    this.out.connect(press);
    const long = Math.floor(c.sampleRate * 2.6), ir = c.createBuffer(2, long, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let low = 0; for (let i = 0; i < long; i++) { low += ((Math.random() * 2 - 1) - low) * (0.5 - 0.42 * (i / long)); d[i] = low * (1 - i / long) ** 2.8; } }
    const wash = c.createConvolver();
    wash.buffer = ir;
    this.hall = c.createGain();
    this.hall.gain.value = 0.9;
    this.hall.connect(wash).connect(press);
    const veil = (to: AudioNode, level: number): AudioNode => {
      const f = c.createBiquadFilter(), g = c.createGain();
      f.type = 'lowpass'; f.frequency.value = 1500; f.Q.value = 0.4;
      g.gain.value = level;
      f.connect(g).connect(to);
      return f;
    };
    this.near = veil(this.out, 0.8);
    this.far = veil(this.hall, 1);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const n = this.noise.getChannelData(0);
    for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
    return c;
  }
}
