/**
 * Small instruments made with Web Audio. Nothing is downloaded. Two volumes,
 * one for the effects and one for the music, meet in one main switch.
 */

/** Semitones of a bright five-note scale, and its lowest note. */
const SCALE = [0, 2, 4, 7, 9];
export const ROOT = 261.63;
export type Bus = 'effects' | 'music';
/** Drums belong to the music, but do not go through what evens it out: they would push the melody down. */
type Way = Bus | 'drums';
/** A piece of music goes through its own two doors, so that it can end while the next one begins. */
interface Doors { band: GainNode; drums: GainNode }

export class SoundKit {
  ctx: AudioContext | null = null;
  noise!: AudioBuffer;
  bus!: Record<Bus, GainNode>;
  private out!: GainNode;
  private dip!: GainNode;
  private even!: DynamicsCompressorNode;
  private doors!: Doors;
  volume: Record<Bus, number> = { effects: 0.8, music: 0.6 };
  /** How much louder the music is than usual. */
  private lift = 1;
  /** Runs once, when sound becomes possible. */
  onStart: (c: AudioContext) => void = () => undefined;

  /** `isMuted` is the site-wide sound switch. */
  constructor(private isMuted: () => boolean) {}

  /** Browsers only allow sound after a tap, so call this from one. */
  wake(): void { this.context(); this.level(); }
  /** Follows the switch and both sliders. */
  level(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(this.isMuted() ? 0 : 0.9, t, 0.04);
    this.bus.effects.gain.setTargetAtTime(this.volume.effects ** 1.6, t, 0.04);
    // At the same slider position the music stays just below the effects.
    this.bus.music.gain.setTargetAtTime(0.8 * this.lift * this.volume.music ** 1.6, t, 0.04);
  }
  raise(to: number): void { if (to !== this.lift) { this.lift = to; this.level(); } }
  /** The music steps back for a moment, so that something important is heard. */
  duck(): void { if (!this.ctx) return; const t = this.ctx.currentTime; this.dip.gain.cancelScheduledValues(t); this.dip.gain.setTargetAtTime(0.35, t, 0.02); this.dip.gain.setTargetAtTime(1, t + 0.55, 0.25); }
  /** Silent while the page is out of sight. */
  rest(on: boolean): void { if (this.ctx) (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => undefined); }
  destroy(): void { this.ctx?.close().catch(() => undefined); this.ctx = null; }

  /** Another piece begins. What is left of the old one fades within `fade` seconds, also the notes that are written already. */
  turn(fade: number): void {
    const c = this.ctx, old = this.doors;
    if (!c) return;
    this.doors = this.open(c);
    for (const door of Object.values(old) as GainNode[]) { door.gain.setValueAtTime(1, c.currentTime); door.gain.linearRampToValueAtTime(0, c.currentTime + fade); }
    setTimeout(() => { old.band.disconnect(); old.drums.disconnect(); }, (fade + 0.5) * 1000);
  }
  private open(c: AudioContext): Doors { const band = c.createGain(), drums = c.createGain(); band.connect(this.even); drums.connect(this.bus.music); return { band, drums }; }

  /** The sound of `currentTime` leaves the speaker this many seconds later. A headset without a wire needs a lot. */
  get delay(): number { const c = this.ctx; return c ? (c.baseLatency || 0) + (c.outputLatency || 0) : 0; }

  with(play: (c: AudioContext, now: number) => void): void {
    if (this.isMuted()) return;
    const c = this.context();
    if (c) play(c, c.currentTime + 0.003);
  }

  hz(step: number): number { return ROOT * 2 ** (Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5] / 12); }
  click(at: number, gain: number): void { this.tone(at, 1250 + Math.random() * 180, 0.022, gain, 'square', 720, 0.001); }
  pluck(at: number, step: number, gain: number): void { const hz = this.hz(step); this.tone(at, hz, 0.55, gain, 'triangle'); this.tone(at, hz * 2, 0.24, gain * 0.35, 'sine'); }
  bell(at: number, hz: number, gain: number, long = 0.5): void { [1, 2.01, 3.02].forEach((k, i) => this.tone(at, hz * k, long / (i + 1), gain / (1 + i * 1.6), 'sine')); }

  tone(at: number, hz: number, long: number, gain: number, type: OscillatorType, to?: number, attack = 0.005, bus: Way = 'effects'): void {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(hz, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + long);
    this.shape(g, at, long, gain, attack);
    o.connect(g).connect(this.into(bus));
    o.start(at); o.stop(at + long + 0.02);
  }

  hiss(at: number, long: number, hz: number, gain: number, type: BiquadFilterType, attack = 0.004, to?: number, bus: Way = 'effects'): void {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.setValueAtTime(hz, at);
    if (to) f.frequency.exponentialRampToValueAtTime(to, at + long);
    this.shape(g, at, long, gain, attack);
    s.connect(f).connect(g).connect(this.into(bus));
    s.start(at, Math.random(), long + 0.05);
  }

  /** Noise without an end, that slowly swells. Its loudness is the gain that comes back. */
  loop(hz: number, type: BiquadFilterType, pace: number, deep: number): GainNode {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), slow = c.createOscillator(), by = c.createGain(), level = c.createGain();
    s.buffer = this.noise; s.loop = true;
    f.type = type; f.frequency.value = hz;
    g.gain.value = 1 - deep; by.gain.value = deep; slow.frequency.value = pace;
    level.gain.value = 0;
    slow.connect(by).connect(g.gain);
    s.connect(f).connect(g).connect(level).connect(this.bus.effects);
    s.start(0, Math.random() * 2); slow.start();
    return level;
  }

  private into(bus: Way): AudioNode { return bus === 'effects' ? this.bus.effects : bus === 'drums' ? this.doors.drums : this.doors.band; }

  private shape(g: GainNode, at: number, long: number, gain: number, attack: number): void {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
  }

  private context(): AudioContext | null {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => undefined); return this.ctx; }
    if (typeof AudioContext === 'undefined') return null;
    const c = (this.ctx = new AudioContext()), press = c.createDynamicsCompressor();
    press.threshold.value = -15;
    press.connect(c.destination);
    this.out = c.createGain();
    this.out.connect(press);
    this.bus = { effects: c.createGain(), music: c.createGain() };
    for (const b of Object.values(this.bus)) b.gain.value = 0;
    this.bus.effects.connect(this.out);
    // Quiet notes come forward and loud ones are held back, so the music also carries on a small speaker.
    const even = c.createDynamicsCompressor();
    even.threshold.value = -30; even.ratio.value = 5; even.knee.value = 14; even.attack.value = 0.004; even.release.value = 0.22;
    this.dip = c.createGain();
    even.connect(this.bus.music).connect(this.dip).connect(this.out);
    this.even = even;
    this.doors = this.open(c);
    this.out.gain.value = 0;
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.level();
    this.onStart(c);
    return c;
  }
}
