import { Beat, CHORDS, RacePart, Score, readBar } from './race-music';
import { ROOT, SoundKit } from './sound-kit';

export type Mood = 'calm' | 'hunt' | 'storm' | 'rush';

interface Tune {
  /** Beats per minute. */
  pace: number;
  /** One chord for each bar, in semitones from the root. The first note is also the bass. */
  chords: number[][];
  /** Eight steps in a bar: which note of the chord is plucked, or a dot for silence. */
  strum: string;
  bass: string;
  /** 1 is a soft tap, 2 a brush. */
  beat: string;
  /** Two phrases of eight steps, in semitones above the root. */
  songs: (number | null)[][];
  /** How often a bar has a phrase. */
  sings: number;
  loud: number;
}

const _ = null, C = [0, 4, 7, 12], Am = [-3, 0, 4, 9], F = [-7, 0, 5, 9], G = [-5, 2, 7, 11], Dm = [-10, 2, 5, 9], Em = [-8, -1, 4, 7];

/** The same little song in four kinds of weather. */
const TUNES: Record<Mood, Tune> = {
  calm: {
    pace: 84, chords: [C, Am, F, G, C, Em, F, G], strum: '0.21.2.1', bass: '1...1...', beat: '........', sings: 0.5, loud: 1,
    songs: [[12, _, 16, _, 14, _, _, _], [_, _, 19, 16, _, 14, 12, _], [16, _, _, 14, _, 12, _, 9], [_, 12, _, 14, 16, _, _, _]],
  },
  hunt: {
    pace: 116, chords: [C, F, C, G], strum: '02132132', bass: '1.1.1.1.', beat: '1.2.1.22', sings: 0.75, loud: 1.05,
    songs: [[12, 14, 16, _, 19, _, 16, _], [21, _, 19, _, 16, 14, _, _], [24, _, _, 19, _, 21, _, 19], [16, 16, _, 19, _, 14, _, _]],
  },
  storm: {
    pace: 76, chords: [Am, Am, F, Em, Am, Dm, F, Em], strum: '0..1..2.', bass: '1.....1.', beat: '1.......', sings: 0.35, loud: 0.95,
    songs: [[9, _, _, _, 12, _, _, _], [_, _, 16, _, _, _, 14, _], [12, _, 9, _, _, _, 7, _]],
  },
  rush: {
    pace: 138, chords: [C, Am, F, G], strum: '01230123', bass: '1.1.1.1.', beat: '1.2.1.2.', sings: 0.85, loud: 1.05,
    songs: [[12, _, 16, _, 14, _, 19, _], [_, _, 19, 16, _, 14, 12, 14], [24, _, 21, 19, _, 16, _, 14], [16, _, 14, 16, 19, _, _, _]],
  },
};

const hz = (s: number): number => ROOT * 2 ** (s / 12);
/** Every melody is read once. */
const READ = new Map<RacePart, (number | null)[][]>();
const melodyOf = (part: RacePart): (number | null)[][] => READ.get(part) ?? (READ.set(part, part.melody.map(readBar)), READ.get(part)!);

/** A race may be louder than a quiet morning. */
const LIFT = 1.4;

/** Seconds that are written before they sound. */
const AHEAD = 0.3;
/** Seconds in which one piece makes room for the next. */
const FADE = 0.35;
/** The music may be this far beside the clock, in seconds. Then it jumps to the right place. */
const OFF = 0.09;

/**
 * What plays now. Alone, the music makes itself up as it goes. With others it is
 * a score that began at `start`, and `now` is the time on the clock that all of
 * them share, both in seconds. 'hush' is silence.
 */
export type Piece = { score: Score; start: number; now: number } | 'hush' | null;

/** Writes the music a moment before it sounds. Call `play` with every picture, so it stops when the page does. */
export class FishingMusic {
  private playing: Score | 'hush' | null = null;
  private step = 0;
  private next = 0;
  private song: (number | null)[] | null = null;
  /** From the shared clock to the one of the sound card, in seconds. It stays when the piece changes, so it gets better all the time. */
  private shift: number | null = null;
  /** The next beat to write, or null when its place has to be found first. */
  private beat: number | null = null;

  constructor(private kit: SoundKit) {}

  play(mood: Mood, piece: Piece = null): void {
    const c = this.kit.ctx, score = piece && piece !== 'hush' ? piece.score : piece;
    if (!c || c.state !== 'running' || !this.kit.volume.music) { this.shift = null; return; }
    if (score !== this.playing) { this.playing = score as Score | 'hush' | null; this.kit.turn(FADE); this.step = this.next = 0; this.beat = null; }
    this.kit.raise(piece ? LIFT : 1);
    if (piece === 'hush') return;
    if (piece) { this.follow(piece, c); return; }
    if (this.next < c.currentTime) this.next = c.currentTime + 0.06;
    while (this.next < c.currentTime + AHEAD) {
      const tune = TUNES[mood];
      this.write(tune, this.next);
      this.next += 30 / tune.pace;
      this.step++;
    }
  }

  /** Writes the beats of a score where the clock says. Both clocks tremble a little, so the way between them is an average. */
  private follow({ score, start, now }: Exclude<Piece, 'hush' | null>, c: AudioContext): void {
    const shift = c.currentTime - this.kit.delay - now, jump = this.shift === null || Math.abs(shift - this.shift) > OFF;
    this.shift = jump ? shift : this.shift! + (shift - this.shift!) * 0.04;
    if (jump || this.beat === null) {
      // After a jump back, what is written already is not written again.
      const from = score.from(c.currentTime + 0.03 - this.shift - start);
      this.beat = this.beat === null || from < this.beat - 16 ? from : Math.max(from, this.beat);
    }
    for (;;) {
      const b = score.beat(this.beat), at = b ? b.at + start + this.shift : Infinity;
      if (!b || at > c.currentTime + AHEAD) return;
      if (at > c.currentTime) this.playRace(b, at);
      this.beat++;
    }
  }

  private write(tune: Tune, at: number): void {
    const { kit } = this, i = this.step % 8, chord = tune.chords[Math.floor(this.step / 8) % tune.chords.length], v = tune.loud, late = i % 2 ? 0.012 : 0;
    if (i === 0) this.song = Math.random() < tune.sings ? tune.songs[Math.floor(Math.random() * tune.songs.length)] : null;
    const note = (s: number, long: number, gain: number, type: OscillatorType, soft = 0.006): void => kit.tone(at + late, hz(s), long, gain * v, type, undefined, soft, 'music');
    if (tune.bass[i] === '1') { note(chord[0] - 12, 0.7, 0.2, 'triangle', 0.02); note(chord[0], 0.5, 0.05, 'triangle', 0.02); }
    // A soft chord under every bar, like a small squeezebox.
    if (i === 0) for (const s of chord.slice(1)) note(s, (240 / tune.pace) * 1.3, 0.05, 'triangle', 0.28);
    const string = tune.strum[i];
    if (string !== '.') { note(chord[+string], 0.6, 0.12, 'triangle'); note(chord[+string] + 12, 0.35, 0.055, 'sine'); }
    if (tune.beat[i] === '1') kit.tone(at, 130, 0.13, 0.12 * v, 'sine', 58, 0.004, 'music');
    if (tune.beat[i] === '2') kit.hiss(at, 0.06, 5200, 0.05 * v, 'highpass', 0.002, undefined, 'music');
    const top = this.song?.[i];
    if (top != null) { note(top, 0.8, 0.16, 'sine', 0.012); note(top + 12, 0.4, 0.045, 'triangle'); }
  }

  private playRace({ tune, heat, step }: Beat, start: number): void {
    const { kit } = this, i = step % 16, bar = Math.floor(step / 16) % (tune.form.length * 8), b = bar % 8, part = tune.parts[tune.form[bar >> 3]], chord = CHORDS[part.chords[b]], up = tune.up[heat], long = 15 / tune.pace[heat];
    const at = start + (i % 2 ? 0.01 : 0), on = heat > 0, last = heat === 4, tone = (s: number, seconds: number, gain: number, type: OscillatorType, soft = 0.004): void => kit.tone(at, hz(s + up), seconds, gain, type, undefined, soft, 'music');
    const fill = on && b === 7 && i >= 12, roll = last && (b % 2 ? i % 2 === 0 : i % 4 === 0);

    // Drums: a kick that also clicks, so that a phone can play it, a snare, and something that shakes.
    if (tune.kick[i] === 'x' && (on || i % 8 === 0)) { kit.tone(at, 165, 0.16, on ? 0.24 : 0.13, 'sine', 46, 0.002, 'drums'); if (on) kit.tone(at, 900, 0.02, 0.07, 'triangle', 200, 0.001, 'drums'); }
    if (on && (tune.snare[i] === 'x' || fill || roll)) { const hard = tune.snare[i] === 'x' ? 1 : fill ? 0.4 + (i - 12) * 0.16 : 0.5; kit.hiss(at, 0.13, 1900, 0.17 * hard, 'bandpass', 0.001, undefined, 'drums'); kit.tone(at, 230, 0.08, 0.1 * hard, 'triangle', 150, 0.001, 'drums'); }
    if (tune.hat[i] === 'x') kit.hiss(at, i % 4 === 2 && heat > 1 ? 0.11 : 0.045, 7600, on ? 0.075 : 0.05, 'highpass', 0.001, undefined, 'drums');
    else if (heat > 1) kit.hiss(at, 0.03, 6200, 0.03, 'highpass', 0.004, undefined, 'drums');
    if (on && b === 0 && i === 0) kit.hiss(at, 1.1, 5200, 0.09, 'highpass', 0.002, undefined, 'drums');

    const low = tune.bass[i];
    if (low !== '.' && (on || i % 8 === 0 || i === 6)) { const s = chord.bass + (low === 'f' ? 7 : 0); tone(s, long * 2.2, 0.3, 'triangle'); tone(s + 12, long * 1.4, 0.045, 'square'); }
    // The strings answer between the beats.
    if (i % 4 === 2) chord.notes.forEach((s, k) => kit.tone(at + k * 0.007, hz(s + up), 0.13, on ? 0.085 : 0.13, 'triangle', undefined, 0.003, 'music'));
    if (heat > 1) { const s = chord.notes[[0, 1, 2, 1][i % 4]] + 12; tone(s, 0.12, i % 4 ? 0.04 : 0.055, 'sine'); }

    if (!on) return;
    const bars = melodyOf(part), top = bars[b][i];
    if (top === null) return;
    // As long as the silence after it.
    let hold = 1;
    while (i + hold < 16 && bars[b][i + hold] === null) hold++;
    const seconds = Math.min(6, hold) * long + 0.08;
    tone(top, seconds, 0.2, 'triangle'); tone(top + 12, seconds * 0.6, 0.075, 'sine'); tone(top, seconds * 0.5, 0.03, 'square');
    // Later in the race a second voice joins, on the nearest note of the chord below.
    if (heat > 2) { const under = [...chord.notes, ...chord.notes.map(n => n + 12)].filter(n => n < top - 2).pop(); if (under !== undefined) tone(under, seconds * 0.8, 0.08, 'triangle'); }
  }
}
