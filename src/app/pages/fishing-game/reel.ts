import { DUEL, LINE, PLAIN_ROD, RodRules, TIMES, TUG, TugRules } from './fishing-data';

export type ReelEvent = 'warn' | 'tug' | 'tugEnd' | 'slip' | 'caught' | 'escaped';

export interface ReelRules {
  /** Seconds a good reel takes. */
  ideal: number;
  /** The moments the fish tugs, as parts of the catch from 0 to 1, in order. */
  tugs: number[];
  /** Where in their paths the fish and the gold band start, from 0 to 1. */
  swimFrom?: number;
  goldFrom?: number;
  /** How many times wider than normal the green area is. */
  room?: number;
  tug?: TugRules;
  rod?: RodRules;
  /** Seconds in which the line is tangled and nothing comes in. They do not count against the player. */
  knot?: number;
  /** The fight ends with the clock, after so many seconds. Nothing is caught or lost, and only `pulled` counts. */
  long?: number;
}

/** Seconds of calm between two tugs, however fast the fish comes in. */
const REST = 0.35;

const towards = (from: number, to: number, step: number): number => (from < to ? Math.min(to, from + step) : Math.max(to, from - step));

/**
 * The tug-of-war with one fish. Holding tightens the line, letting go relaxes
 * it, and the catch fills while the tension is in the green. Nothing here can
 * fail at once: a line that is too tight slips and costs a part of the catch.
 */
export class Reel {
  tension = LINE.start;
  /** How much of the fish is caught, 0 to 1. */
  progress = 0;
  elapsed = 0;
  /** What the fish is doing. 'warn' is the shake before a tug. */
  mood: 'calm' | 'warn' | 'tug' = 'calm';
  /** Seconds spent at full tension. */
  strain = 0;
  slips = 0;
  /** Everything that was pulled in: the seconds in the green, and more for those in the gold. */
  pulled = 0;
  /** Seconds until the knot is out of the line. */
  knot: number;

  private knotted = 0;
  private golden = 0;
  private speed = 0;
  private moodLeft = 0;
  private rested = REST;
  private done = false;

  readonly ideal: number;
  private long: number;
  /** The edges of the green area. */
  readonly green: [number, number];
  private tugs: number[];
  private rules: TugRules;
  private rod: RodRules;
  /** How far the gold band goes from the middle. It never leaves the green, and a wider green does not send it further. */
  private reach: number;
  private swimFrom: number;
  private goldFrom: number;

  constructor({ ideal, tugs, swimFrom = 0, goldFrom = 0, room = 1, tug = TUG, rod = PLAIN_ROD, knot = 0, long = 0 }: ReelRules) {
    this.ideal = ideal;
    this.long = long;
    this.tugs = tugs;
    this.swimFrom = swimFrom;
    this.goldFrom = goldFrom;
    this.rules = { ...tug, pull: 1 + (tug.pull - 1) * rod.pull, long: tug.long * rod.tug };
    this.rod = rod;
    this.knot = knot;
    const half = (LINE.green * room * rod.room) / 2;
    this.reach = Math.min((LINE.green - LINE.gold) * LINE.goldReach, half - LINE.gold / 2);
    this.green = [LINE.middle - half, LINE.middle + half];
  }

  /** Where the fish is heading: 1 is straight away from the boat, -1 is towards it. */
  get swim(): number { return Math.sin((this.elapsed / LINE.swimEvery + this.swimFrom) * 2 * Math.PI); }

  get inGreen(): boolean { return this.tension >= this.green[0] && this.tension <= this.green[1]; }
  /**
   * The lower edge of the gold band. It rests low, glides up, rests high and
   * glides down, always inside the green.
   */
  get goldAt(): number {
    const wave = Math.tanh(2.2 * Math.sin((this.elapsed / LINE.goldEvery + this.goldFrom) * 2 * Math.PI)) / Math.tanh(2.2);
    return LINE.middle - LINE.gold / 2 + wave * this.reach;
  }
  get inGold(): boolean { return this.tension >= this.goldAt && this.tension <= this.goldAt + LINE.gold; }
  get tooTight(): boolean { return this.tension > this.green[1]; }
  /** How much of the bonus this reel earns, 0 to 1. It depends on the time spent in the gold. */
  get quality(): number {
    const fished = this.elapsed - this.knotted;
    if (!fished) return 1;
    return Math.max(0, Math.min(1, (this.golden / fished - LINE.cleanFrom) / (LINE.cleanAt - LINE.cleanFrom) - this.slips * 0.2));
  }

  update(dt: number, holding: boolean): ReelEvent[] {
    const events: ReelEvent[] = [];
    if (this.done) return events;
    this.elapsed += dt;
    if (this.knot > 0) { this.knot = Math.max(0, this.knot - dt); this.knotted += dt; this.pull(dt, holding); return events; }
    this.changeMood(dt, events);
    this.pull(dt, holding);

    if (this.inGreen) {
      const by = dt * (this.inGold ? this.rod.gold : this.rod.green);
      this.pulled += by;
      if (!this.long) this.progress = Math.min(1, this.progress + by / this.ideal);
    }
    if (this.long) this.progress = Math.min(1, this.elapsed / this.long);
    if (this.inGold) this.golden += dt;
    this.strain = this.tension >= 0.999 ? this.strain + dt : 0;
    if (this.strain >= this.rod.slip) {
      this.slips++;
      this.strain = 0;
      this.speed = 0;
      this.tension = LINE.slipTo;
      if (this.long) this.pulled = Math.max(0, this.pulled - DUEL.slip); else this.progress = Math.max(0, this.progress - LINE.slipCost);
      events.push('slip');
    }

    if (this.long) return events;
    if (this.progress >= 1) { this.done = true; events.push('caught'); }
    else if (this.elapsed - this.knotted >= this.ideal * TIMES.reelLimit) { this.done = true; events.push('escaped'); }
    return events;
  }

  /** A knot comes loose sooner. */
  loosen(by: number): void { this.knot = Math.max(0, this.knot - by); }

  private pull(dt: number, holding: boolean): void {
    const tug = this.mood === 'tug';
    // A fish that tugs on a loose line only takes the slack, so letting go is always right.
    if (tug && !holding) { this.speed = 0; this.tension = towards(this.tension, this.rules.rest, LINE.fall * 1.2 * dt); return; }
    const want = holding ? LINE.rise * (tug ? this.rules.pull : 1) : -LINE.fall;
    this.speed += (want - this.speed) * Math.min(1, dt / LINE.ease);
    this.tension = Math.max(0, Math.min(1, this.tension + (this.speed + this.swim * LINE.swim) * dt));
    if ((this.tension === 0 && this.speed < 0) || (this.tension === 1 && this.speed > 0)) this.speed = 0;
  }

  private changeMood(dt: number, events: ReelEvent[]): void {
    if (this.mood === 'calm') {
      this.rested += dt;
      if (this.rested >= REST && this.tugs.length && this.progress >= this.tugs[0]) { this.tugs = this.tugs.slice(1); this.mood = 'warn'; this.moodLeft = this.rules.warning; events.push('warn'); }
      return;
    }
    this.moodLeft -= dt;
    if (this.moodLeft > 0) return;
    if (this.mood === 'warn') { this.mood = 'tug'; this.moodLeft = this.rules.long; events.push('tug'); }
    else { this.mood = 'calm'; this.rested = 0; events.push('tugEnd'); }
  }
}
