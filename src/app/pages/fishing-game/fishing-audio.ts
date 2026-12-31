import type { CardId } from './fishing-data';
import { FishingMusic, Mood, Piece } from './fishing-music';
import { Bus, SoundKit } from './sound-kit';

/**
 * Every sound of the bay: soft waves and rain in the background, a wooden reel
 * that clicks, and small plucked notes for everything that happens. Each of
 * them stands for something that is also visible.
 */
export class FishingAudio {
  private kit: SoundKit;
  private music: FishingMusic;
  private strain: { tone: OscillatorNode; level: GainNode } | null = null;
  private rain: GainNode | null = null;
  private raining = false;
  private clickIn = 0;
  private noteIn = 0;
  private climb = 0;

  constructor(isMuted: () => boolean) {
    this.kit = new SoundKit(isMuted);
    this.music = new FishingMusic(this.kit);
    this.kit.onStart = () => {
      // Two slow swells that never line up.
      this.kit.loop(420, 'lowpass', 0.11, 0.4).gain.value = 0.05;
      this.kit.loop(900, 'lowpass', 0.073, 0.4).gain.value = 0.05;
      this.rain = this.kit.loop(2400, 'bandpass', 0.31, 0.15);
      this.pour(this.raining);
    };
  }

  wake(): void { this.kit.wake(); }
  mute(): void { this.kit.level(); }
  rest(on: boolean): void { this.kit.rest(on); }
  destroy(): void { this.kit.destroy(); this.strain = this.rain = null; }
  volume(bus: Bus, to: number): void { this.kit.volume[bus] = to; this.kit.level(); }
  /** With every picture. `piece` is what everybody in the room hears. */
  play(mood: Mood, piece: Piece = null): void { if ((mood === 'storm') !== this.raining) this.pour(mood === 'storm'); this.music.play(mood, piece); }
  private pour(on: boolean): void { this.raining = on; if (this.kit.ctx) this.rain?.gain.setTargetAtTime(on ? 0.075 : 0, this.kit.ctx.currentTime, on ? 1.2 : 0.7); }

  // ------------------------------------------------------------------ a cast
  cast(): void { this.make((k, t) => { k.hiss(t + 0.26, 0.3, 700, 0.2, 'bandpass', 0.1, 2600); k.tone(t + 0.27, 210, 0.22, 0.07, 'triangle', 560); for (let i = 0; i < 6; i++) k.click(t + 0.34 + i * 0.055, 0.05 - i * 0.006); }); }
  plop(): void { this.make((k, t) => { k.tone(t, 300, 0.13, 0.26, 'sine', 780, 0.006); k.hiss(t, 0.16, 1500, 0.09, 'lowpass'); }); }
  nibble(): void { this.make((k, t) => { k.tone(t, 520 + Math.random() * 90, 0.07, 0.13, 'sine', 840); k.tone(t + 0.08, 620, 0.06, 0.08, 'sine', 900); }); }
  /** The one sound that must never be missed: a deep gulp and two bright bells. */
  bite(): void { this.make((k, t) => { k.duck(); k.tone(t, 420, 0.2, 0.4, 'sine', 110); k.hiss(t, 0.38, 1900, 0.28, 'lowpass', 0.004, 500); [7, 9].forEach((s, i) => k.bell(t + 0.03 + i * 0.13, k.hz(s), 0.2)); }); }
  hook(): void { this.make((k, t) => { k.tone(t, 170, 0.18, 0.24, 'triangle', 440); k.pluck(t + 0.05, 5, 0.18); k.hiss(t, 0.2, 1400, 0.12, 'lowpass'); }); }
  warn(): void { this.make((k, t) => [0, 0.11, 0.22].forEach(d => k.tone(t + d, 330, 0.09, 0.15, 'triangle', 392))); }
  tug(): void { this.make((k, t) => { k.hiss(t, 0.7, 1500, 0.26, 'lowpass', 0.02, 500); k.tone(t, 150, 0.4, 0.2, 'sine', 84); }); }
  slip(): void { this.make((k, t) => { k.tone(t, 880, 0.34, 0.15, 'triangle', 150); k.hiss(t, 0.12, 2600, 0.12, 'bandpass'); }); }
  leap(rare: boolean): void {
    this.make((k, t) => {
      k.hiss(t, 0.5, 2300, 0.28, 'lowpass', 0.004, 600); k.tone(t, 240, 0.55, 0.13, 'sine', 900);
      if (!rare) { [0, 2, 4, 5].forEach((s, i) => k.pluck(t + 0.1 + i * 0.12, s, 0.1)); return; }
      // Slow, high and glittering: something special is in the air.
      [5, 7, 9, 10, 12, 14].forEach((s, i) => k.bell(t + 0.1 + i * 0.2, k.hz(s), 0.11, 1.1));
      k.hiss(t + 0.1, 1.4, 6200, 0.03, 'highpass', 0.6);
    });
  }
  /** `size` is 1 for a normal fish. A big one lands with a thud. */
  land(size: number, rare: boolean): void {
    this.make((k, t) => {
      k.tone(t, 170 / size, 0.12 + size * 0.06, 0.24 + size * 0.1, 'sine', 78 / size); k.hiss(t, 0.2, 900, 0.16, 'lowpass');
      (rare ? [5, 7, 9, 10, 12, 14] : [5, 7, 9, 10]).forEach((s, i) => k.pluck(t + 0.06 + i * 0.085, s, 0.2));
      k.bell(t + 0.4, k.hz(rare ? 15 : 12), rare ? 0.18 : 0.1, rare ? 1.2 : 0.5);
    });
  }
  streak(n: number): void { this.make((k, t) => { k.hiss(t, 0.32, 500, 0.12, 'bandpass', 0.12, 1800); [0, 1, 2].forEach(i => k.pluck(t + 0.55 + i * 0.07, 6 + Math.min(n, 6) + i * 2, 0.11)); }); }
  count(): void { this.make((k, t) => k.pluck(t, 10, 0.07)); }
  chest(): void { this.make((k, t) => { k.tone(t + 0.3, 150, 0.22, 0.09, 'sawtooth', 260, 0.05); [0, 1, 2, 3, 4, 5].forEach(i => k.bell(t + 0.52 + i * 0.075, 1480 + (i * 397) % 900, 0.07, 0.28)); }); }
  /** A little giggle, downwards. */
  escape(): void { this.make((k, t) => [620, 540, 600, 430].forEach((hz, i) => k.tone(t + 0.12 + i * 0.12, hz, 0.1, 0.12, 'sine', hz * 1.28, 0.012))); }

  // -------------------------------------------------------- what the day brings
  /** Three cards wash up on the shore. */
  offer(): void { this.make((k, t) => { k.hiss(t, 0.6, 600, 0.16, 'lowpass', 0.25, 1500); [0, 1, 2].forEach(i => { k.click(t + 0.25 + i * 0.1, 0.06); k.pluck(t + 0.27 + i * 0.1, 5 + i * 2, 0.12); }); }); }
  pick(): void { this.make((k, t) => { k.tone(t, 190, 0.09, 0.2, 'triangle', 120); [5, 8, 10].forEach((s, i) => k.pluck(t + 0.04 + i * 0.06, s, 0.17)); }); }
  hot(): void { this.make((k, t) => [2, 4, 7].forEach((s, i) => k.bell(t + i * 0.1, k.hz(s), 0.08, 0.7))); }
  hunt(): void { this.make((k, t) => { k.hiss(t, 1.3, 500, 0.14, 'lowpass', 0.6, 2200); [5, 5, 7, 9, 12].forEach((s, i) => { const at = t + [0, 0.14, 0.28, 0.42, 0.62][i]; k.pluck(at, s, 0.2); k.pluck(at, s - 3, 0.1); }); }); }
  koi(): void { this.make((k, t) => { [5, 7, 9, 10, 12, 14, 15].forEach((s, i) => { k.pluck(t + i * 0.09, s, 0.18); k.bell(t + i * 0.09, k.hz(s), 0.05); }); [10, 12, 14].forEach(s => k.bell(t + 0.75, k.hz(s), 0.11, 1.4)); }); }
  thunder(): void { this.make((k, t) => { k.hiss(t, 2.4, 240, 0.5, 'lowpass', 0.12, 70); k.hiss(t + 0.5, 1.6, 150, 0.32, 'lowpass', 0.3, 60); k.tone(t, 62, 1.2, 0.16, 'sine', 38, 0.1); }); }
  clearing(): void { this.make((k, t) => [0, 2, 4, 5, 7, 9].forEach((s, i) => k.bell(t + i * 0.13, k.hz(s), 0.07, 0.8))); }
  /** The bell of the harbour, twice. */
  rush(): void { this.make((k, t) => [0, 0.34, 0.9, 1.24].forEach(d => k.bell(t + d, 784, 0.17, 0.9))); }
  // ------------------------------------------------------------- with others
  join(): void { this.make((k, t) => { k.tone(t, 220, 0.14, 0.12, 'triangle', 330); [4, 7].forEach((s, i) => k.pluck(t + 0.05 + i * 0.09, s, 0.13)); }); }
  /** Three, two, one, `wait` seconds from now. The last one is higher, and falls on the first beat of the race. */
  tick(last: boolean, wait = 0): void { this.make((k, now) => { const t = now + Math.max(0, wait - k.delay); k.bell(t, k.hz(last ? 12 : 5), last ? 0.22 : 0.14, last ? 1 : 0.35); k.click(t, 0.07); }); }
  /** The meter is full. */
  charged(): void { this.make((k, t) => [3, 6, 8, 11].forEach((s, i) => k.pluck(t + i * 0.06, s, 0.15))); }
  crown(): void { this.make((k, t) => [7, 9, 12].forEach((s, i) => k.bell(t + i * 0.11, k.hz(s), 0.11, 0.7))); }
  /** One sound for each trick, so that it can be heard who has arrived. */
  prank(card: CardId): void {
    this.make((k, t) => {
      if (card === 'seagull') [0, 0.17, 0.32, 0.45].forEach((d, i) => k.tone(t + d, 1250 - i * 60, 0.13, 0.12, 'sawtooth', 820, 0.02));
      else if (card === 'scare') { k.tone(t + 0.4, 620, 0.11, 0.2, 'square', 880, 0.01); k.tone(t + 0.56, 660, 0.16, 0.2, 'square', 820, 0.01); k.hiss(t + 0.38, 0.3, 1500, 0.2, 'lowpass'); }
      else if (card === 'tangle') [0, 1, 2, 3, 4].forEach(i => k.tone(t + i * 0.1, 240 + (i % 2) * 130, 0.1, 0.16, 'triangle', 190));
      else if (card === 'ink') { k.tone(t, 130, 0.4, 0.2, 'sine', 260, 0.1); k.hiss(t + 0.5, 0.5, 900, 0.34, 'lowpass', 0.01, 240); k.tone(t + 0.5, 300, 0.22, 0.2, 'sine', 90); }
      else [5, 8, 12].forEach((s, i) => k.tone(t + i * 0.07, k.hz(s), 0.24, 0.12, 'sine', k.hz(s) * 1.06));
    });
  }
  /** One tap against a visitor. It climbs, so that the end can be heard coming. */
  tap(share: number): void { this.make((k, t) => { k.tone(t, 260 + share * 340, 0.07, 0.2, 'triangle', 420 + share * 460, 0.003); k.hiss(t, 0.05, 2400, 0.1, 'bandpass'); }); }
  /** It is gone, and not amused. */
  chased(): void { this.make((k, t) => { [0, 0.1, 0.2].forEach((d, i) => k.tone(t + d, 1500 - i * 220, 0.1, 0.1, 'sawtooth', 700, 0.01)); [7, 10, 12].forEach((s, i) => k.pluck(t + 0.16 + i * 0.07, s, 0.18)); }); }
  /** Something very big, far below. */
  giant(): void { this.make((k, t) => { k.tone(t, 58, 1.5, 0.34, 'sine', 88, 0.35); k.tone(t, 116, 1.5, 0.12, 'triangle', 176, 0.35); k.hiss(t + 0.3, 1.2, 320, 0.2, 'lowpass', 0.5, 700); }); }
  duel(): void { this.make((k, t) => { k.duck(); k.hiss(t, 0.9, 2000, 0.36, 'lowpass', 0.004, 380); k.tone(t, 98, 0.7, 0.34, 'sine', 48); [0, 0.13, 0.26].forEach((d, i) => { k.pluck(t + 0.12 + d, 5 + i * 2, 0.2); k.pluck(t + 0.12 + d, i * 2, 0.12); }); }); }
  /** A bubble that has done its work. */
  burst(): void { this.make((k, t) => { k.tone(t, 520, 0.08, 0.26, 'sine', 1500, 0.003); k.hiss(t, 0.14, 3400, 0.14, 'highpass'); }); }
  /** The one who did it. */
  laugh(): void { this.make((k, t) => [0, 1, 2, 3, 4].forEach(i => k.tone(t + 0.3 + i * 0.11, 520 - i * 26, 0.08, 0.12, 'triangle', 640 - i * 26, 0.01))); }

  finish(): void { this.make((k, t) => [0, 2, 4, 7, 5, 10].forEach((s, i) => k.pluck(t + i * 0.13, s, 0.18))); }

  /** Runs with every picture: the reel clicks while it turns, small notes climb in the gold, and a line that is too tight sings. */
  reel(dt: number, turning: boolean, tension: number, tight: boolean, gold: boolean): void {
    if (!gold) { this.climb = 0; this.noteIn = 0.06; }
    else if ((this.noteIn -= dt) <= 0) { this.noteIn = 0.19; this.make((k, t) => k.pluck(t, 5 + Math.min(this.climb++, 8), 0.085)); }
    if (turning && (this.clickIn -= dt) <= 0) { this.clickIn = (0.075 + tension * 0.07) * (gold ? 0.6 : 1); this.make((k, t) => k.click(t, 0.075)); }
    const c = this.kit.ctx;
    if (!c) return;
    if (!this.strain) {
      const tone = c.createOscillator(), level = c.createGain(), soft = c.createBiquadFilter();
      tone.type = 'triangle'; soft.type = 'lowpass'; soft.frequency.value = 1300; level.gain.value = 0;
      tone.connect(soft).connect(level).connect(this.kit.bus.effects);
      tone.start();
      this.strain = { tone, level };
    }
    this.strain.tone.frequency.setTargetAtTime(300 + tension * 420, c.currentTime, 0.03);
    this.strain.level.gain.setTargetAtTime(tight ? 0.05 : 0, c.currentTime, 0.05);
  }
  quiet(): void { if (this.kit.ctx) this.strain?.level.gain.setTargetAtTime(0, this.kit.ctx.currentTime, 0.03); }

  private make(play: (kit: SoundKit, now: number) => void): void { this.kit.with((_, t) => play(this.kit, t)); }
}
