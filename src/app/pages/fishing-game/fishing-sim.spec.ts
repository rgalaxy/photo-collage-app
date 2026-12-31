import { CLEAN_BONUS, HUNT, LINE, RELAXED, RODS, ROD_IDS, RodId, SOLO_UPGRADES, TIMES, UpgradeId, ZONES, ZONE_IDS, ZoneId } from './fishing-data';
import { Catch, FishingEvent, FishingSim, Phase, awardFor, countFish } from './fishing-sim';
import { planMatch } from './match-plan';

/** The same "random" numbers every time. */
const dice = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const STEP = 1 / 60;

describe('FishingSim', () => {
  let sim: FishingSim;
  beforeEach(() => { sim = calm(42); });

  /** A match without extras: no hot zone, storm, chest or rush, so a fish is worth exactly its points. */
  const calm = (seed: number): FishingSim => {
    const roll = dice(seed), s = new FishingSim({ random: roll });
    s.plan.hot.fill('none' as ZoneId); s.plan.storms.length = 0; s.plan.rush = Infinity;
    return s;
  };
  const run = (seconds: number): FishingEvent[] => { for (let t = 0; t < seconds - 1e-9; t += STEP) sim.update(STEP); return sim.flush(); };
  const types = (events: FishingEvent[]): string[] => events.map(e => e.type);
  const tap = (): void => { sim.press(); sim.release(); };
  /** Follows the gold, and lets go while the fish tugs. */
  const steady = (): void => { const r = sim.reel; if (r) sim.holding = r.mood !== 'tug' && r.tension < r.goldAt + LINE.gold / 2; };
  const until = (phase: Phase, limit = 30): FishingEvent[] => {
    const seen: FishingEvent[] = [];
    for (let t = 0; t < limit && sim.phase !== phase; t += STEP) { steady(); sim.update(STEP); seen.push(...sim.flush()); }
    expect(sim.phase).toBe(phase);
    return seen;
  };
  const cast = (zone: ZoneId): void => { sim.press(zone); sim.release(); };
  const land = (): void => { tap(); until('bite'); sim.press(); until('reveal'); until('ready'); };
  const miss = (): void => { tap(); until('bite'); until('escaping'); until('ready'); };

  it('waits for the player, and casts on the first press', () => {
    run(5);
    expect(sim.phase).toBe('ready');
    tap();
    expect(types(sim.flush())).toEqual(['cast']);
    expect(types(run(TIMES.cast + STEP))).toEqual(['plop']);
    expect(sim.phase).toBe('waiting');
  });

  it('always bites within the time of the zone, and never right after a nibble', () => {
    for (const zone of ZONE_IDS) {
      const [soon, late] = ZONES[zone].bite;
      for (let seed = 1; seed <= 100; seed++) {
        sim = calm(seed * 7919);
        cast(zone); until('waiting');
        let at = 0, nibble = -1;
        while (sim.phase === 'waiting') { sim.update(STEP); at += STEP; if (types(sim.flush()).includes('nibble')) nibble = at; }
        expect(at).toBeGreaterThanOrEqual(soon - STEP);
        expect(at).toBeLessThanOrEqual(late + 2 * STEP);
        expect(at - nibble).toBeGreaterThan(0.4);
      }
    }
  });

  it('does not punish tapping during the nibbles', () => {
    tap(); until('waiting');
    while (sim.phase === 'waiting') { tap(); sim.update(STEP); }
    expect(sim.phase).toBe('bite');
  });

  it('gives two seconds to answer a bite', () => {
    tap(); until('bite');
    run(TIMES.hook - 0.1);
    expect(sim.phase).toBe('bite');
    sim.press();
    expect(types(sim.flush())).toEqual(['hooked']);
    expect(sim.reel).not.toBeNull();
  });

  it('lets a missed fish swim away and is then ready again', () => {
    tap(); until('bite'); sim.flush();
    expect(run(TIMES.hook + STEP)).toEqual([{ type: 'escaping', why: 'missed' }]);
    until('ready');
    expect(sim.score).toBe(0);
  });

  it('gives the points of the fish, and a fifth more for a reel in the gold', () => {
    tap(); until('bite'); sim.press();
    const [event] = until('reveal').slice(-1) as { type: string; catch: Catch }[], got = event.catch;
    expect(event.type).toBe('reveal');
    expect(ZONES.reef.fish.map(f => f.id)).toContain(got.fish);
    expect(got.base).toBe(ZONES.reef.fish.find(f => f.id === got.fish)!.points);
    expect(got.points).toBe(Math.round(got.base * (1 + CLEAN_BONUS * got.quality)));
    expect(got.quality).toBeGreaterThan(0.8);
    expect([sim.score, sim.landed]).toEqual([got.points + (got.chest ? 15 : 0), 1]);
  });

  it('gives the plain points for a messy reel', () => {
    tap(); until('bite'); sim.press();
    // Holds far too long, over and over, and only just gets there.
    for (let t = 0; sim.phase === 'reeling'; t += STEP) { sim.holding = t % 3 < 1.9; if (sim.reel!.elapsed > 9) sim.holding = sim.reel!.mood !== 'tug' && sim.reel!.tension < 0.38; sim.update(STEP); }
    until('reveal');
    expect(sim.log[0].points).toBe(sim.log[0].base);
  });

  it('skips the card with a tap, but not with the press that landed the fish', () => {
    tap(); until('bite'); sim.press(); until('reveal');
    sim.press();
    expect(sim.phase).toBe('reveal');
    run(0.3);
    tap();
    expect(sim.phase).toBe('ready');
  });

  it('counts a streak, keeps the best one, and starts over after a miss', () => {
    land(); land(); land();
    expect([sim.streak, sim.bestStreak]).toEqual([3, 3]);
    miss();
    expect([sim.streak, sim.bestStreak]).toEqual([0, 3]);
    land();
    expect([sim.streak, sim.bestStreak, sim.landed]).toEqual([1, 3, 4]);
  });

  const tugsIn = (zone: ZoneId): number => {
    cast(zone); until('bite'); sim.press();
    let tugs = 0;
    while (sim.phase === 'reeling') { steady(); sim.update(STEP); tugs += types(sim.flush()).filter(t => t === 'tug').length; }
    return tugs;
  };

  it('never tugs in the Shallows, once in the Reef and two or three times in the Deep', () => {
    const seen: Record<ZoneId, Set<number>> = { shallows: new Set(), reef: new Set(), deep: new Set() };
    for (const zone of ZONE_IDS) for (let seed = 1; seed <= 25; seed++) { sim = calm(seed * 7919); seen[zone].add(tugsIn(zone)); }
    expect([...seen.shallows]).toEqual([0]);
    expect([...seen.reef]).toEqual([1]);
    expect([...seen.deep].sort()).toEqual([2, 3]);
  });

  it('adds one tug in a storm, also in the Shallows', () => {
    for (let seed = 1; seed <= 10; seed++) {
      sim = calm(seed * 7919); sim.plan.storms.push([0, 999]);
      expect(tugsIn('shallows')).toBe(1);
    }
  });

  it('stops at the end of the three minutes, whatever is happening', () => {
    run(sim.plan.seconds - 6);
    tap(); until('bite'); sim.press();
    const events = types(run(6));
    expect(events[events.length - 1]).toBe('over');
    expect(sim.left).toBe(0);
    expect(sim.reel).toBeNull();
    const { score } = sim;
    sim.press();
    expect(run(5)).toEqual([]);
    expect([sim.phase, sim.score]).toEqual(['over', score]);
  });

  it('still counts a fish that is in the air at the final bell', () => {
    tap(); until('bite'); sim.press(); until('landing');
    sim.time = sim.plan.seconds - 0.1;
    run(0.2);
    expect(sim.phase).toBe('over');
    expect(sim.score).toBeGreaterThan(0);
    expect(sim.log.length).toBe(1);
  });

  it('plays the same match for the same dice', () => {
    const play = (): unknown[] => { sim = new FishingSim({ random: dice(9) }); for (let i = 0; i < 5; i++) { cast(ZONE_IDS[i % 3]); until('bite'); sim.press(); until('reveal'); until('ready'); } return [sim.log, sim.score, sim.time]; };
    expect(play()).toEqual(play());
  });

  // ------------------------------------------------------------- the timeline
  it('tells the whole story of three minutes in order', () => {
    sim = new FishingSim({ random: dice(5) });
    const seen: [string, number][] = [];
    while (sim.phase !== 'over') { sim.update(STEP); for (const e of sim.flush()) seen.push([e.type, Math.round(sim.time)]); }
    expect(seen).toEqual([['hot', 0], ['pick', 45], ['hotSoon', 50], ['hot', 60], ['huntStart', 75], ['huntLost', 105], ['hotSoon', 110], ['stormStart', 110], ['hot', 120], ['stormEnd', 140], ['rush', 150], ['over', 180]]);
  });

  it('decides about the hot zone when the line is cast', () => {
    sim.plan.hot[0] = 'reef';
    tap(); sim.plan.hot[0] = 'deep';
    until('bite'); sim.press(); until('reveal');
    expect(sim.log[0].extras).toContain('hot');
    until('ready'); land();
    expect(sim.log[1].extras).not.toContain('hot');
  });

  it('decides about the Final Rush when the fish is landed', () => {
    tap(); until('bite'); sim.press();
    sim.plan.rush = sim.time + 0.5;
    until('reveal');
    expect(sim.log[0].extras).toContain('rush');
    expect(sim.log[0].points).toBeGreaterThanOrEqual(sim.log[0].base * 2);
  });

  it('gives the Golden Koi once, as soon as the goal is reached', () => {
    const won: string[] = [];
    sim.time = 75; run(STEP);
    expect(sim.hunt).toBe(0);
    sim.hunt = HUNT.goal - 1;
    const before = sim.score;
    tap(); won.push(...types(until('bite'))); sim.press(); won.push(...types(until('reveal'))); won.push(...types(until('ready')));
    expect(won.filter(t => t === 'huntWon').length).toBe(1);
    expect(sim.score - before).toBe(sim.log[0].points + HUNT.prize + (sim.log[0].chest ? 15 : 0));
    tap(); won.push(...types(until('bite'))); sim.press(); won.push(...types(until('ready', 40)));
    expect(won.filter(t => t === 'huntWon').length).toBe(1);
    expect(types(run(40))).not.toContain('huntLost');
    expect(sim.koi).toBe(1);
    expect(sim.hunt).toBeNull();
  });

  it('gives nothing for a hunt that falls short', () => {
    sim.time = 75; run(STEP);
    expect(types(run(31))).toContain('huntLost');
    expect([sim.koi, sim.score]).toEqual([0, 0]);
    expect(sim.hunt).toBeNull();
  });

  // ------------------------------------------------------------- the upgrades
  it('keeps the cards on the table until one of them is taken', () => {
    expect(sim.offer).toBeNull();
    sim.time = 44.9; run(0.2);
    const offer = sim.offer!;
    expect(new Set(offer).size).toBe(3);
    run(30);
    expect(sim.offer).toEqual(offer);
    const other = (['line', 'quick', 'lucky', 'net', 'tough'] as UpgradeId[]).find(u => !offer.includes(u))!;
    expect(sim.choose(other)).toBeFalse();
    expect(sim.choose(offer[1])).toBeTrue();
    expect(sim.flush().slice(-1)).toEqual([{ type: 'picked', upgrade: offer[1] }]);
    expect(sim.choose(offer[0])).toBeFalse();
    expect(sim.offer).toBeNull();
    expect(sim.upgrades).toEqual([offer[1]]);
  });

  it('bites a fifth sooner with Quick Bait', () => {
    const wait = (upgrades: UpgradeId[]): number => { sim = calm(77); sim.upgrades = upgrades; tap(); until('waiting'); return sim.length; };
    expect(wait(['quick'])).toBeCloseTo(wait([]) * 0.8, 6);
  });

  it('widens the green with Strong Line', () => {
    const wide = (upgrades: UpgradeId[]): number => { sim = calm(77); sim.upgrades = upgrades; tap(); until('bite'); sim.press(); const [a, b] = sim.reel!.green; return b - a; };
    expect(wide(['line'])).toBeCloseTo(wide([]) * 1.15, 6);
  });

  // ---------------------------------------------------------- Relaxed Mode
  it('waits 3.5 seconds for an answer in Relaxed Mode, and pays the same', () => {
    sim = new FishingSim({ relaxed: true, random: dice(3) });
    tap(); until('bite');
    run(RELAXED.hook - 0.1);
    expect(sim.phase).toBe('bite');
    sim.press(); until('reveal');
    expect(sim.log[0].points).toBeGreaterThanOrEqual(sim.log[0].base);
  });

  // ------------------------------------------------------------- the results
  it('has a good word for everybody', () => {
    const fish = (more: Partial<Catch>): Catch => ({ fish: 'mackerel', zone: 'reef', points: 10, base: 10, rare: false, quality: 0, extras: [], chest: false, ...more });
    expect(awardFor({ koi: 0, log: [], bestStreak: 0 })).toBe('patient');
    expect(awardFor({ koi: 1, log: [fish({})], bestStreak: 1 })).toBe('koi');
    expect(awardFor({ koi: 1, log: [fish({ rare: true })], bestStreak: 1 })).toBe('rare');
    expect(awardFor({ koi: 0, log: Array(4).fill(fish({ quality: 0.7 })), bestStreak: 4 })).toBe('smooth');
    expect(awardFor({ koi: 0, log: Array(4).fill(fish({ zone: 'deep' })), bestStreak: 4 })).toBe('explorer');
    expect(countFish([fish({}), fish({}), fish({ fish: 'anchovy' })])).toEqual([{ fish: 'anchovy', n: 1 }, { fish: 'mackerel', n: 2 }]);
  });

  it('gets a bite sooner with the Bamboo Rod, but never at once', () => {
    const waits = (rod: RodId | undefined, upgrades: UpgradeId[] = []): number[] => Array.from({ length: 200 }, (_, i) => { sim = new FishingSim({ random: dice((i + 1) * 7919), rod }); sim.upgrades = upgrades; cast('shallows'); until('waiting'); return sim.length; });
    const plain = waits(undefined), bamboo = waits('bamboo'), both = waits('bamboo', ['quick']);
    plain.forEach((w, i) => expect(bamboo[i]).toBeCloseTo(Math.max(TIMES.soonest, w - RODS.bamboo.sooner), 9));
    expect(Math.min(...bamboo, ...both)).toBeGreaterThanOrEqual(TIMES.soonest);
    expect(waits('oak')).toEqual(plain);
  });

  it('bends every rod the same in the fight over a giant', () => {
    const fight = (rod?: RodId): [number, number, number] => {
      const random = dice(7919);
      sim = new FishingSim({ random, rod, plan: planMatch(5, SOLO_UPGRADES, random) });
      until('duel', 60);
      const { green: [a, b] } = sim.reel!;
      let pulled = 0;
      while (sim.phase === 'duel') { steady(); pulled = sim.reel!.pulled; sim.update(STEP); }
      return [a, b, pulled];
    };
    const plain = fight();
    for (const rod of ROD_IDS) expect(fight(rod)).withContext(rod).toEqual(plain);
  });
});
