import { CARDS, CardId, HOT_BONUS, ROD_IDS, RodId, SABOTAGE, SOLO_UPGRADES, UpgradeId, WATER, ZONES, ZONE_IDS, ZoneId } from './fishing-data';
import { FishingSim } from './fishing-sim';
import { MatchPlan, hotAt, planMatch } from './match-plan';
import { drawFish } from './scoring';
import { Waters, levelAt, stockAt, takes } from './water';

/**
 * Plays the game with simulated people to see whether it is fair. The brief
 * asks for 10,000 casts in each zone, with points per second within 15%.
 */
const dice = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const STEP = 1 / 30;

interface Person { /** Seconds behind what is on screen. */ lag: number; /** How well they see it coming, 0 to 1. */ foresee: number; answer: [number, number]; gold: boolean }
const TYPICAL: Person = { lag: 0.32, foresee: 0.25, answer: [0.4, 1], gold: true };
const BEGINNER: Person = { lag: 0.45, foresee: 0, answer: [0.6, 1.6], gold: false };
const GOOD: Person = { lag: 0.2, foresee: 0.5, answer: [0.3, 0.7], gold: true };
/** The share of casts that end without a fish. */
const FAIL: Record<ZoneId, number> = { shallows: 0.05, reef: 0.12, deep: 0.2 };

/** Plays until `done`. */
function play(sim: FishingSim, who: Person, zone: () => ZoneId, fail: (z: ZoneId) => number, random: () => number, done: () => boolean, onCast = (): void => undefined): void {
  const step = hands(sim, who, zone, fail, random, onCast);
  while (sim.phase !== 'over' && !done()) step();
}
/** The hands of one person, one moment at a time. They always answer a bite, unless the dice say it is missed. */
function hands(sim: FishingSim, who: Person, zone: () => ZoneId, fail: (z: ZoneId) => number, random: () => number, onCast = (): void => undefined): () => void {
  let wait = 0.5, answer = 0, miss = false, seen: { tension: number; gold: number; tug: boolean }[] = [];
  const behind = Math.round(who.lag / STEP);
  return () => {
    if (sim.phase === 'ready' && (wait -= STEP) <= 0) {
      const z = zone();
      onCast();
      sim.press(z); sim.release();
      wait = 0.25 + random() * 0.5; answer = who.answer[0] + random() * (who.answer[1] - who.answer[0]); miss = random() < fail(z);
    } else if (sim.phase === 'bite' && !miss && sim.at >= answer) { sim.press(); seen = []; }
    else if (sim.reel) {
      seen.push({ tension: sim.reel.tension, gold: sim.reel.goldAt + 0.065, tug: sim.reel.mood === 'tug' });
      while (seen.length > behind + 3) seen.shift();
      const [then] = seen, speed = seen.length > 2 ? (seen[2].tension - then.tension) / (2 * STEP) : 0;
      sim.holding = !then.tug && then.tension + speed * who.lag * who.foresee < (who.gold ? then.gold : 0.56);
    }
    sim.update(STEP);
    sim.flush();
  };
}

const pace = (who: Person, zone: ZoneId, casts: number, rod?: RodId): number => {
  let points = 0, seconds = 0, n = 0;
  for (let seed = 1; n < casts; seed++) {
    const random = dice(seed * 7919), sim = new FishingSim({ minutes: 10, random, rod });
    // Only the zone itself is measured, without the events and the streaks.
    sim.plan.hot.fill('none' as ZoneId); sim.plan.storms.length = 0; sim.plan.rush = Infinity;
    play(sim, who, () => zone, z => FAIL[z], random, () => n > casts, () => { n++; sim.streak = 0; });
    points += sim.log.reduce((sum, c) => sum + c.points, 0);
    seconds += sim.time;
  }
  return points / seconds;
};

/** Somebody who is attacked as soon as it is allowed again, by the rules of the database. */
class Target extends FishingSim {
  attacks = 0;
  private next = SABOTAGE.from;
  private waiting: CardId | null = null;
  private inkUntil = 0;
  /** `quick` is how often they are fast enough to tap a visitor away. */
  constructor(random: () => number, private cards: CardId[], private quick: number) { super({ random, plan: { ...planMatch(5, SOLO_UPGRADES, random), duels: [] } }); }
  private get part(): number { return this.random() < this.quick ? SABOTAGE.dodge.keep : 1; }
  get blind(): boolean { return this.time < this.inkUntil; }
  override update(dt: number): void {
    if (this.cards.length && !this.waiting && this.time >= this.next && this.phase !== 'over') {
      const card = this.cards[this.attacks++ % this.cards.length];
      if (card === 'ink') { this.inkUntil = this.time + SABOTAGE.ink; this.next = this.inkUntil + SABOTAGE.immune; } else this.waiting = card;
    }
    super.update(dt);
  }
  private spend(): void { this.waiting = null; this.next = this.time + SABOTAGE.immune; }
  protected override cast(zone: ZoneId): void {
    super.cast(zone);
    if (this.waiting === 'tangle') { this.line!.knot = SABOTAGE.tangle * this.part; this.spend(); } else if (this.waiting === 'scare') { this.line!.bite += SABOTAGE.scare * this.part; this.spend(); }
  }
  protected override land(): void {
    super.land();
    if (this.waiting === 'seagull') { if (this.part === 1) this.score -= Math.round(this.prize!.points * SABOTAGE.steal); this.spend(); }
  }
}

/** One of a room full of people in the same bay, by the rules of the database. */
class Neighbour extends FishingSim {
  /** Casts in full, fair and low water. */
  readonly in = { full: 0, fair: 0, low: 0 };
  constructor(random: () => number, plan: MatchPlan, private waters: Waters, private people: number) { super({ random, plan }); }
  protected override cast(zone: ZoneId): void {
    super.cast(zone);
    const now = this.time * 1000, level = levelAt(this.waters[zone], now), stock = stockAt(level), line = this.line!;
    this.in[stock]++;
    this.waters[zone] = [Math.max(0, level - takes(zone, this.people)), now];
    if (stock === 'full') { line.bite *= WATER.soon; line.fish = drawFish(zone, WATER.luck, this.random()); }
    if (stock === 'low') { line.bite *= WATER.late; do line.fish = drawFish(zone, 1, this.random()); while (ZONES[zone].fish.indexOf(line.fish) >= WATER.small); }
  }
}
type Plan = 'hot' | 'smart' | 'home';
/** The average score of everybody with the same plan, and in what water they fished. */
function bay(plans: Plan[], matches: number): Record<Plan, { score: number; low: number; full: number }> {
  const sum = { hot: { score: 0, low: 0, full: 0, n: 0 }, smart: { score: 0, low: 0, full: 0, n: 0 }, home: { score: 0, low: 0, full: 0, n: 0 } };
  for (let seed = 1; seed <= matches; seed++) {
    const random = dice(seed * 7919), waters: Waters = {}, plan = { ...planMatch(5, SOLO_UPGRADES, random), duels: [] }, sims = plans.map(() => new Neighbour(random, plan, waters, plans.length));
    const steps = sims.map((sim, i) => {
      // Those who look at the signs compare the bonus of the hot water with how full each water is.
      const worth = (z: ZoneId): number => (z === hotAt(plan, sim.time) ? 1 + HOT_BONUS : 1) * { full: 1.12, fair: 1, low: 0.65 }[stockAt(levelAt(waters[z], sim.time * 1000))];
      const zone = (): ZoneId => (plans[i] === 'hot' ? sim.hot : plans[i] === 'home' ? ZONE_IDS[i % 3] : [...ZONE_IDS].sort((a, b) => worth(b) - worth(a))[0]);
      return hands(sim, TYPICAL, zone, () => 0.04, random);
    });
    while (sims[0].phase !== 'over') steps.forEach(s => s());
    sims.forEach((sim, i) => { const s = sum[plans[i]], all = sim.in.full + sim.in.fair + sim.in.low; s.score += sim.score; s.low += sim.in.low / all; s.full += sim.in.full / all; s.n++; });
  }
  return Object.fromEntries(Object.entries(sum).map(([k, { score, low, full, n }]) => [k, { score: score / (n || 1), low: low / (n || 1), full: full / (n || 1) }])) as ReturnType<typeof bay>;
}

describe('The balance', () => {
  for (const [name, who] of [['a typical player', TYPICAL], ['a beginner', BEGINNER]] as [string, Person][]) {
    it(`pays about the same in every zone for ${name}`, () => {
      const paces = ZONE_IDS.map(z => pace(who, z, 10000));
      expect(Math.max(...paces) / Math.min(...paces)).withContext(ZONE_IDS.map((z, i) => `${z} ${paces[i].toFixed(3)}`).join(', ')).toBeLessThan(1.15);
    });
  }

  it('makes the longer wait worth it, also for the most common fish', () => {
    const [quick, middle, slow] = ZONE_IDS.map(z => ZONES[z].fish[0].points);
    expect(middle).toBeGreaterThanOrEqual(quick * 1.6);
    expect(slow).toBeGreaterThanOrEqual(quick * 2.5);
  });

  const average = (upgrade: UpgradeId | null, matches: number): number => {
    let sum = 0;
    for (let seed = 1; seed <= matches; seed++) {
      const random = dice(seed * 7919), sim = new FishingSim({ random });
      if (upgrade) sim.upgrades = [upgrade];
      play(sim, TYPICAL, () => sim.hot, () => 0.04, random, () => false);
      sum += sim.score;
    }
    return sum / matches;
  };

  it('has no upgrade that raises a score by more than 12%, even when it is owned from the start', () => {
    const without = average(null, 400);
    for (const u of SOLO_UPGRADES) {
      const more = average(u, 400) / without - 1;
      expect(more).withContext(u).toBeGreaterThan(0);
      expect(more).withContext(u).toBeLessThan(0.12);
    }
  });

  const attacked = (cards: CardId[], matches: number, quick = 0): { score: number; attacks: number } => {
    let score = 0, attacks = 0;
    for (let seed = 1; seed <= matches; seed++) {
      const random = dice(seed * 7919), sim = new Target(random, cards, quick);
      // Ink covers the gauge. They only have the face of the otter and the sound to go by.
      const who: Person = { ...TYPICAL, get gold() { return !sim.blind; }, get lag() { return sim.blind ? 0.6 : 0.32; }, get foresee() { return sim.blind ? 0 : 0.25; } };
      play(sim, who, () => sim.hot, () => 0.04, random, () => false);
      score += sim.score; attacks += sim.attacks;
    }
    return { score: score / matches, attacks: attacks / matches };
  };

  it('has no trick that costs more than 15 points, and even somebody who gets all of them keeps 88% of the score', () => {
    const calm = attacked([], 500).score, bad = CARDS.filter(c => c !== 'shield');
    for (const card of bad) { const { score, attacks } = attacked([card], 500); expect((calm - score) / attacks).withContext(card).toBeLessThan(15); }
    // With fewer matches, luck decides on which side of the line this falls.
    expect(attacked(bad, 2000).score / attacked([], 2000).score).toBeGreaterThan(0.88);
    // Tapping helps, but it never makes an attack a present.
    const quick = attacked(bad, 500, 0.7).score / calm;
    expect(quick).toBeGreaterThan(0.93); expect(quick).toBeLessThan(1.005);
  });

  it('pays to look for quiet water, but it never decides the match alone', () => {
    for (const [people, matches] of [[2, 120], [4, 40], [10, 16]]) {
      const crowd = Array.from({ length: people - 1 }, (): Plan => 'hot'), { hot, smart } = bay([...crowd, 'smart'], matches), gain = smart.score / hot.score - 1;
      expect(gain).withContext(`${people} people, ${Math.round(gain * 100)}%`).toBeGreaterThan(0.02);
      expect(gain).withContext(`${people} people, ${Math.round(gain * 100)}%`).toBeLessThan(0.3);
      expect(hot.low).withContext(`${people} people, low water`).toBeGreaterThan(0.15);
      expect(smart.low).toBeLessThan(0.02);
    }
  });

  it('never runs out of fish because of one person alone', () => {
    const { home } = bay(['home', 'home'], 60);
    expect(home.low).toBe(0); expect(home.full).toBeGreaterThan(0.9);
  });

  it('lets a beginner land the first fish within 20 seconds', () => {
    const times: number[] = [];
    for (let seed = 1; seed <= 200; seed++) {
      const random = dice(seed * 7919), sim = new FishingSim({ random });
      play(sim, BEGINNER, () => sim.hot, () => 0.1, random, () => sim.landed > 0);
      times.push(sim.time);
    }
    expect(times.filter(t => t < 20).length / times.length).toBeGreaterThan(0.9);
    expect(ZONES.shallows.tugs).toEqual([0, 0]);
  });

  // -------------------------------------------------------------------- rods
  /** The average score of a whole match with this rod, always in the hot water. */
  const withRod = (rod: RodId, who: Person, matches: number, upgrades: UpgradeId[] = []): number => {
    let sum = 0;
    for (let seed = 1; seed <= matches; seed++) {
      const random = dice(seed * 7919), sim = new FishingSim({ random, rod, plan: { ...planMatch(5, SOLO_UPGRADES, random), duels: [] } });
      sim.upgrades = [...upgrades];
      play(sim, who, () => sim.hot, () => 0.04, random, () => false);
      sum += sim.score;
    }
    return sum / matches;
  };

  for (const [name, who] of [['a beginner', BEGINNER], ['a typical player', TYPICAL], ['a good player', GOOD]] as [string, Person][]) {
    it(`has three rods that are about as good as each other for ${name}`, () => {
      const scores = ROD_IDS.map(r => withRod(r, who, 300));
      expect(Math.max(...scores) / Math.min(...scores)).withContext(ROD_IDS.map((r, i) => `${r} ${scores[i].toFixed(0)}`).join(', ')).toBeLessThan(1.1);
    });
  }

  it('has a rod for the Shallows and one for the Deep, and none that is the best everywhere', () => {
    for (const [name, who] of [['typical', TYPICAL], ['good', GOOD]] as [string, Person][]) {
      const best = ZONE_IDS.map(z => { const paces = ROD_IDS.map(r => pace(who, z, 1500, r)); return ROD_IDS[paces.indexOf(Math.max(...paces))]; });
      expect(best[0]).withContext(name).toBe('bamboo');
      expect(best[2]).withContext(name).toBe('oak');
    }
  });

  it('has no upgrade that is worth more than 15% with one of the rods', () => {
    for (const rod of ROD_IDS) {
      const without = withRod(rod, TYPICAL, 200);
      for (const u of SOLO_UPGRADES) expect(withRod(rod, TYPICAL, 200, [u]) / without - 1).withContext(`${rod} and ${u}`).toBeLessThan(0.15);
    }
  });
});
