import type { Mood } from './fishing-music';
import { MatchPlan, duelAt, huntAt, rushAt, stormAt } from './match-plan';

/**
 * The music of a match against others. It is written out, unlike the calm
 * tunes, because a melody that comes back is what drives a race. A bar has
 * sixteen steps, a part has eight bars.
 */
export interface RacePart { chords: string[]; melody: string[] }
export interface RaceTune {
  /** Beats per minute, for each heat. */
  pace: number[];
  parts: RacePart[];
  /** The order of the parts, until it starts again. */
  form: number[];
  /** Semitones higher than written, for each heat. */
  up: number[];
  kick: string; snare: string; hat: string; bass: string;
}

/** Heat 0 is the lobby and the podium, 1 to 3 are the match as it goes on, and 4 is its last ten seconds. */
export const HEATS = 5;

/** The bass note, and three notes for the strings, in semitones from the middle C. */
export const CHORDS: Record<string, { bass: number; notes: [number, number, number] }> = {
  C: { bass: -12, notes: [4, 7, 12] }, Dm: { bass: -10, notes: [2, 5, 9] }, Em: { bass: -8, notes: [4, 7, 11] }, E: { bass: -8, notes: [4, 8, 11] },
  F: { bass: -7, notes: [5, 9, 12] }, G: { bass: -17, notes: [2, 7, 11] }, Am: { bass: -15, notes: [4, 9, 12] },
};

const HALF: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, 'G#': 8, A: 9, B: 11 };
/** 'E5 . . G5' as semitones from the middle C. A dot is silence. */
export const readBar = (bar: string): (number | null)[] => bar.split(' ').map(n => (n === '.' ? null : HALF[n.slice(0, -1)] + (Number(n.slice(-1)) - 4) * 12));

/** The tune of the race: three, three, two, like a steel band on the pier. */
const CHASE: RacePart = {
  chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G'],
  melody: [
    'E5 . . G5 . . E5 . C5 . . D5 . . E5 .',
    'D5 . . B4 . . D5 . G5 . . . . . . .',
    'C5 . . E5 . . C5 . A4 . . B4 . . C5 .',
    'A4 . . C5 . . F5 . A5 . . F5 . . C5 .',
    'E5 . . G5 . . E5 . C5 . . D5 . . E5 .',
    'D5 . . G5 . . A5 . B5 . . . . . A5 .',
    'A5 . . G5 . . F5 . C5 . . F5 . . A5 .',
    'G5 . . . . . D5 . D5 . E5 . F5 . G5 .',
  ],
};
/** Long notes above the same drive. */
const SAIL: RacePart = {
  chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'Dm', 'G'],
  melody: [
    'A5 . . . . . G5 . E5 . . . . . . .',
    'F5 . . . . . E5 . C5 . . . . . D5 .',
    'E5 . . . . . G5 . C6 . . . . . B5 .',
    'B5 . . A5 . . G5 . D5 . . . . . . .',
    'A5 . . . . . B5 . C6 . . . B5 . A5 .',
    'A5 . . G5 . . F5 . C5 . . . . . . .',
    'F5 . . A5 . . F5 . D5 . . E5 . . F5 .',
    'G5 . G5 . A5 . A5 . B5 . B5 . D6 . . .',
  ],
};
/** Something golden is in the bay. */
const GOLD: RacePart = {
  chords: ['F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'],
  melody: [
    'C5 . C5 C5 F5 . . A5 C5 . F5 . A5 . . .',
    'D5 . D5 D5 G5 . . B5 D5 . G5 . B5 . . .',
    'E5 . E5 E5 G5 . . B5 E5 . G5 . E5 . . .',
    'A5 . . G5 . . E5 . C5 . . . . . . .',
    'C5 . C5 C5 F5 . . A5 C5 . F5 . A5 . . .',
    'D5 . D5 D5 G5 . . B5 D6 . . . B5 . . .',
    'C6 . . G5 . . E5 . G5 . . C6 . . . .',
    'G5 . . . E5 . G5 . C6 . . . . . . .',
  ],
};
/** Dark water, and it does not let go. */
const GALE: RacePart = {
  chords: ['Am', 'Am', 'F', 'E', 'Am', 'Am', 'Dm', 'E'],
  melody: [
    'A4 . . A4 . . C5 . E5 . . D5 . . C5 .',
    'A4 . . A4 . . C5 . A5 . . G5 . . E5 .',
    'A4 . . A4 . . C5 . F5 . . E5 . . C5 .',
    'B4 . . B4 . . E5 . G#5 . . . . . . .',
    'E5 . . E5 . . A5 . E5 . . D5 . . C5 .',
    'A4 . . C5 . . E5 . A5 . . . . . . .',
    'F5 . . F5 . . A5 . F5 . . D5 . . F5 .',
    'E5 . . B4 . . G#4 . B4 . . E5 . . . .',
  ],
};

const STRAIGHT = 'x...x...x...x...', BACK = '....x.......x...';
export const RACE: Record<Mood, RaceTune> = {
  calm: { pace: [112, 124, 128, 132, 132], parts: [CHASE, SAIL], form: [0, 0, 1, 0], up: [0, 0, 0, 0, 0], kick: STRAIGHT, snare: BACK, hat: '..x...x...x...x.', bass: 'r..r..r.r..r..f.' },
  hunt: { pace: [138, 138, 138, 140, 140], parts: [GOLD], form: [0], up: [0, 0, 0, 0, 0], kick: STRAIGHT, snare: '....x.......x.xx', hat: 'x.x.x.x.x.x.x.x.', bass: 'r.r.f.r.r.r.f.r.' },
  storm: { pace: [130, 130, 130, 132, 132], parts: [GALE], form: [0], up: [0, 0, 0, 0, 0], kick: 'x..x..x.....x.x.', snare: '........x.......', hat: '....x.......x...', bass: 'rrr.rrr.rrr.rrf.' },
  // One tone higher and much faster, and two more at the very end.
  rush: { pace: [150, 150, 150, 150, 160], parts: [CHASE, SAIL], form: [0, 1], up: [2, 2, 2, 2, 4], kick: STRAIGHT, snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.', bass: 'r.rrf.rrr.rrf.rr' },
};

/** What kind of moment this is. A giant in the bay sounds like the hunt. */
export const moodAt = (plan: MatchPlan, t: number): Mood => (rushAt(plan, t) ? 'rush' : huntAt(plan, t) >= 0 || duelAt(plan, t) >= 0 ? 'hunt' : stormAt(plan, t) ? 'storm' : 'calm');
export const heatAt = (plan: MatchPlan, t: number): number => { const part = t / plan.seconds; return plan.seconds - t <= 10 ? 4 : part < 0.3 ? 1 : part < 0.6 ? 2 : 3; };

/** One sixteenth: when it sounds, in seconds, and what. */
export interface Beat { at: number; tune: RaceTune; heat: number; step: number }

/**
 * Every beat of a piece, written before it is played. It only depends on the
 * plan of the match, so all players have the same one. Two phones on the same
 * table play it at the same moment, and somebody who comes back finds their place.
 */
export class Score {
  /** `loop` is the length in seconds of a piece that starts again. */
  constructor(private beats: Beat[], private loop = 0) {}

  /** The beat with this number, or null after the end. */
  beat(n: number): Beat | null {
    const { beats, loop } = this, round = Math.floor(n / beats.length), b = beats[n - round * beats.length];
    return n < 0 || (round && !loop) ? null : { ...b, at: b.at + round * loop };
  }
  /** The number of the first beat that is not over at this time. */
  from(t: number): number {
    const { beats, loop } = this, round = loop ? Math.max(0, Math.floor(t / loop)) : 0, rest = t - round * loop;
    let low = 0, high = beats.length;
    while (low < high) { const mid = (low + high) >> 1; if (beats[mid].at < rest) low = mid + 1; else high = mid; }
    return round * beats.length + low;
  }
}

export function raceScore(plan: MatchPlan): Score {
  const beats: Beat[] = [];
  let tune = RACE[moodAt(plan, 0)], heat = 1, step = 0;
  for (let at = 0; at < plan.seconds; at += 15 / tune.pace[heat]) {
    // A change waits for the next half bar, and another tune begins with its first bar.
    if (step % 8 === 0) { const next = RACE[moodAt(plan, at)]; if (next !== tune) { tune = next; step = 0; } heat = heatAt(plan, at); }
    beats.push({ at, tune, heat, step: step++ });
  }
  return new Score(beats);
}

/** Heat 0, without an end: for the lobby and the podium. */
export const WAITING: Score = (() => {
  const tune = RACE.calm, long = 15 / tune.pace[0], n = tune.form.length * 8 * 16;
  return new Score(Array.from({ length: n }, (_, step) => ({ at: step * long, tune, heat: 0, step })), n * long);
})();
