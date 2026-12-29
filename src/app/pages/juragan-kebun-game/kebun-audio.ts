/**
 * A tiny gamelan, played with Web Audio: no sound files needed.
 *
 * Notes come from a five-tone slendro-like scale. Each struck note is two
 * slightly detuned voices, which gives the shimmer ("ombak") of real bronze.
 * The tempo picks up in the closing rush.
 */
const SCALE = [0, 231, 474, 717, 955]; // cents
const BASE_HZ = 294;

/** Skeleton melody (scale steps), two beats per note; null is a rest. */
const MELODY: (number | null)[][] = [
  [0, 2, 1, 3, 2, 4, 3, null],
  [4, 3, 1, 2, 0, 1, 2, null],
  [5, 4, 2, 3, 1, 3, 2, null],
  [2, 1, 3, 0, 4, 2, 0, null],
];

const noteHz = (step: number): number => {
  const octave = Math.floor(step / 5);
  return BASE_HZ * 2 ** (octave + SCALE[((step % 5) + 5) % 5] / 1200);
};

export class KebunAudio {
  private ctx: AudioContext | null = null;
  private music: GainNode | null = null;
  private timer = 0;
  private nextAt = 0;
  private beat = 0;
  /** Seconds per eighth note. */
  private pace = 0.25;

  /** `isMuted` is the site-wide sound switch in the game's top bar. */
  constructor(private isMuted: () => boolean) {}

  /** Must be called from a tap the first time, or browsers block the sound. */
  startMusic(): void {
    const ctx = this.context();
    if (!ctx || this.timer) return;
    this.music = ctx.createGain();
    this.music.gain.value = 0.5;
    this.music.connect(ctx.destination);
    this.beat = 0;
    this.pace = 0.25;
    this.nextAt = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 90);
  }

  stopMusic(): void {
    clearInterval(this.timer);
    this.timer = 0;
    if (this.ctx && this.music) this.music.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
    this.music = null;
  }

  hurry(): void { this.pace = 0.205; }

  /** One struck note, on the same scale as the music so effects stay in tune. */
  pluck(step: number, delay = 0, gain = 0.07): void {
    const ctx = this.context();
    if (!ctx || this.isMuted()) return;
    this.strike(ctx, ctx.destination, noteHz(step), ctx.currentTime + delay, gain, 0.5);
  }

  run(steps: number[], gap = 0.08, gain = 0.07): void {
    steps.forEach((s, i) => this.pluck(s, i * gap, gain));
  }

  thud(): void {
    const ctx = this.context();
    if (!ctx || this.isMuted()) return;
    this.tone(ctx, ctx.destination, 120, ctx.currentTime, 0.12, 0.18, 'triangle', 60);
  }

  /** The ground growls for this long. */
  rumble(seconds: number): void {
    const ctx = this.context();
    if (!ctx || this.isMuted()) return;
    for (let t = 0; t < seconds; t += 0.11) this.tone(ctx, ctx.destination, 46 + (t * 97) % 14, ctx.currentTime + t, 0.1 + t * 0.05, 0.2, 'triangle', 34);
  }

  boom(): void {
    const ctx = this.context();
    if (!ctx || this.isMuted()) return;
    this.tone(ctx, ctx.destination, 150, ctx.currentTime, 0.3, 0.7, 'triangle', 28);
    this.tone(ctx, ctx.destination, 64, ctx.currentTime + 0.05, 0.24, 1.6, 'sine', 30);
  }

  gong(): void {
    const ctx = this.context();
    if (!ctx || this.isMuted()) return;
    this.strikeGong(ctx, ctx.destination, ctx.currentTime, 0.2);
  }

  destroy(): void {
    this.stopMusic();
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }

  private context(): AudioContext | null {
    try {
      this.ctx ??= new AudioContext();
      // It also fails when the page closes first, and that is fine.
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => undefined);
      return this.ctx;
    } catch {
      return null;
    }
  }

  private schedule(): void {
    const { ctx, music } = this;
    if (!ctx || !music) return;
    // After a pause, start again from now instead of racing to catch up.
    if (this.nextAt < ctx.currentTime) this.nextAt = ctx.currentTime + 0.05;
    while (this.nextAt < ctx.currentTime + 0.3) {
      if (!this.isMuted()) this.playBeat(ctx, music, this.beat, this.nextAt);
      this.beat++;
      this.nextAt += this.pace;
    }
  }

  private playBeat(ctx: AudioContext, out: AudioNode, beat: number, at: number): void {
    const phrase = MELODY[Math.floor(beat / 32) % MELODY.length];
    const i = Math.floor((beat % 32) / 4);
    const note = phrase[i];
    if (beat % 32 === 0) this.strikeGong(ctx, out, at, 0.16);
    if (beat % 4 === 0 && note !== null) this.strike(ctx, out, noteHz(note - 5), at, 0.085, 1.5);
    // Two interlocking parts share the fast line ("kotekan").
    const root = note ?? phrase[0] ?? 0;
    const step = root + [0, 1, 0, 2, 1, 0, 2, 1][beat % 8];
    if (beat % 32 < 28) this.strike(ctx, out, noteHz(step), at, beat % 2 ? 0.02 : 0.03, 0.4);
    if (beat % 8 === 4) this.tone(ctx, out, 170, at, 0.05, 0.09, 'triangle', 90);
  }

  private strike(ctx: AudioContext, out: AudioNode, hz: number, at: number, gain: number, ring: number): void {
    this.tone(ctx, out, hz, at, gain, ring, 'sine');
    this.tone(ctx, out, hz * 1.008, at, gain * 0.7, ring, 'sine');
    this.tone(ctx, out, hz * 2.76, at, gain * 0.28, ring * 0.35, 'sine');
  }

  private strikeGong(ctx: AudioContext, out: AudioNode, at: number, gain: number): void {
    this.tone(ctx, out, 73, at, gain, 3.2, 'sine');
    this.tone(ctx, out, 74.4, at, gain * 0.7, 3.2, 'sine');
    this.tone(ctx, out, 109, at, gain * 0.3, 1.6, 'sine');
  }

  private tone(
    ctx: AudioContext, out: AudioNode, hz: number, at: number, gain: number, ring: number, type: OscillatorType, slideTo = 0,
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + ring);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(gain, at + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, at + ring);
    osc.connect(env).connect(out);
    osc.start(at);
    osc.stop(at + ring + 0.02);
  }
}
