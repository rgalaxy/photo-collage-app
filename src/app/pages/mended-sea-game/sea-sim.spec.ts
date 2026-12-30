import {
  COINS_PER_POINT, COLLECTION_BONUS, CRACK_SECONDS, FEED_COST, FULL_PRICE_COUNT, GAME_SECONDS, MAX_DRAGONS, MAX_SEAMS, SHOP_FISH, SPECIES, START_FISH,
  START_MONEY, TANK_LIMIT, TOOLS,
} from './sea-data';
import { Fish, SeaEvent, SeaSim } from './sea-sim';

/** The same "random" numbers every time. */
const dice = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe('SeaSim', () => {
  let sim: SeaSim;
  beforeEach(() => { sim = new SeaSim(undefined, dice(42)); });

  const run = (seconds: number): SeaEvent[] => { for (let t = 0; t < seconds; t += 0.05) sim.update(0.05); return sim.flush(); };
  const types = (events: SeaEvent[]): string[] => events.map(e => e.type);
  /** One fish on its own, cracked this far, with gold right in front of it. */
  const mend = (fish: Fish, crack: number): SeaEvent[] => {
    fish.fed = 0; fish.crack = crack;
    sim.drops = [];
    sim.feed(fish.x, fish.y);
    return run(1);
  };
  const alone = (kind: 'goldfish' | 'koi' | 'puffer' | 'moonfish'): Fish => { sim.fish = []; return sim.place(kind, 0, 0, 2, 0); };

  it('starts with two goldfish and a little money', () => {
    expect(sim.fish.map(f => f.kind)).toEqual(Array(START_FISH).fill('goldfish'));
    expect(sim.money).toBe(START_MONEY);
  });

  it('plays the same game for the same dice', () => {
    const other = new SeaSim(undefined, dice(42));
    for (let i = 0; i < 1200; i++) { sim.update(0.05); other.update(0.05); }
    expect(sim.fish).toEqual(other.fish);
    expect(sim.coins).toEqual(other.coins);
  });

  it('charges for a fish, and refuses when there is no money or no room', () => {
    expect(sim.buyFish('goldfish')).toBeTrue();
    expect(sim.money).toBe(START_MONEY - SPECIES.goldfish.cost);
    expect(sim.buyFish('koi')).toBeFalse();
    expect(sim.money).toBe(START_MONEY - SPECIES.goldfish.cost);
    sim.money = 1e6;
    while (sim.fish.length < TANK_LIMIT) sim.buyFish('goldfish');
    sim.flush();
    expect(sim.buyFish('goldfish')).toBeFalse();
    expect(sim.flush()).toEqual([{ type: 'refuse', why: 'full', what: 'goldfish' }]);
    expect(sim.fish.length).toBe(TANK_LIMIT);
  });

  it('sells every tool until it is fully upgraded', () => {
    sim.money = 1e6;
    for (const cost of TOOLS.brush.costs) { expect(sim.toolCost('brush')).toBe(cost); expect(sim.buyTool('brush')).toBeTrue(); }
    expect(sim.toolCost('brush')).toBeNull();
    expect(sim.buyTool('brush')).toBeFalse();
  });

  it('takes the price of one drop per tap, also with a wider brush', () => {
    sim.tools.brush = 2;
    sim.feed(0, 0);
    expect(sim.drops.length).toBe(3);
    expect(sim.money).toBe(START_MONEY - FEED_COST);
  });

  it('lets a starving fish crack and then shatter', () => {
    const fish = alone('goldfish');
    fish.fed = 0.01;
    expect(types(run(CRACK_SECONDS - 1))).toContain('hungry');
    expect(sim.fish).toContain(fish);
    expect(types(run(2))).toContain('shatter');
    expect(sim.fish.length).toBe(0);
    expect(sim.stats.lost).toBe(1);
  });

  it('gives the drop to the hungry fish nearest to it', () => {
    sim.fish = [];
    const near = sim.place('goldfish', -2, 0, 0, 0), far = sim.place('goldfish', 5, 0, 0, 0);
    near.fed = far.fed = 5;
    sim.feed(-2, 0.4);
    run(1.5);
    expect(near.fed).toBeGreaterThan(20);
    expect(far.fed).toBeLessThan(5);
  });

  it('lets a grown fish ignore stray drops until it starves, while a young one still snacks', () => {
    for (const [size, eats] of [[2, false], [0, true]] as const) {
      sim.fish = [];
      const fish = sim.place('goldfish', 0, 0, size, 0);
      fish.fed = 5;
      sim.drops = [];
      sim.feed(0, 0.4);
      expect(types(run(1)).includes('eat')).toBe(eats);
    }
  });

  it('leaves a grown fish alone when food falls far away before its ring shows, but not after', () => {
    for (const [crack, eats] of [[0.02, false], [0.4, true]] as const) {
      const fish = alone('goldfish');
      fish.fed = 0; fish.crack = crack;
      sim.drops = [];
      sim.feed(4, 0);
      expect(types(run(2.5)).includes('eat')).toBe(eats);
    }
  });

  it('lets a fish with a ring go before a neighbour that is only peckish', () => {
    sim.fish = [];
    const young = sim.place('goldfish', -1, 0, 0, 0), cracked = sim.place('goldfish', 1.4, 0, 2, 0);
    young.fed = 5; cracked.fed = 0; cracked.crack = 0.5;
    sim.feed(0, 0);
    run(1.5);
    expect(cracked.seams).toBe(1);
    expect(young.meals).toBe(0);
  });

  it('says which drop was eaten, so it can be shown going into the mouth', () => {
    const fish = alone('goldfish');
    fish.fed = 0; fish.crack = 0.5;
    sim.feed(fish.x + 1, fish.y);
    const drop = sim.drops[0], eaten = run(1).find(e => e.type === 'eat');
    expect(eaten).toEqual(jasmine.objectContaining({ fish, drop }));
    expect(sim.drops).not.toContain(drop);
  });

  it('tells when a fish ate too early for gold', () => {
    const fish = alone('goldfish'), early = (crack: number): boolean => mend(fish, crack).some(e => e.type === 'eat' && e.early);
    expect(early(0.1)).toBeTrue();
    expect(early(0.5)).toBeFalse();
  });

  it('only leaves a gold seam when the crack was deep enough, and pays for a late rescue', () => {
    const fish = alone('goldfish');
    mend(fish, 0.1);
    expect(fish.seams).toBe(0);
    const early = mend(fish, 0.5).find(e => e.type === 'mend');
    expect(fish.seams).toBe(1);
    expect(early).toEqual(jasmine.objectContaining({ master: false, bonus: 0 }));
    const late = mend(fish, 0.85).find(e => e.type === 'mend');
    expect(late).toEqual(jasmine.objectContaining({ master: true, bonus: SPECIES.goldfish.cost * 0.25 }));
    mend(fish, 0.5); mend(fish, 0.5);
    expect(fish.seams).toBe(MAX_SEAMS);
    expect(sim.stats.mends).toBe(4);
  });

  it('turns a koi into a dragon at the third seam, but never makes more than the limit', () => {
    const koi = alone('koi');
    koi.seams = MAX_SEAMS - 1;
    expect(types(mend(koi, 0.5))).toContain('rise');
    expect(types(run(4))).toContain('dragon');
    expect(sim.fish.map(f => f.kind)).toEqual(['dragon']);

    while (sim.dragons < MAX_DRAGONS) sim.place('dragon', 0, 0, 2, MAX_SEAMS);
    const next = sim.place('koi', 0, 0, 2, MAX_SEAMS - 1);
    expect(types(mend(next, 0.5))).not.toContain('rise');
    expect(next.kind).toBe('koi');
    expect(sim.dragons).toBe(MAX_DRAGONS);
  });

  it('puts coins in the purse when they are picked up, and loses them when they are not', () => {
    alone('goldfish').coinIn = 0.01;
    sim.update(0.05);
    const coin = sim.coins[0];
    expect(sim.collect(coin.x, coin.y, 0.5)).toBe(1);
    expect(sim.money).toBe(START_MONEY + coin.value);
    sim.fish[0].coinIn = 0.01;
    sim.update(0.05);
    sim.fish = [];
    expect(types(run(25))).toContain('lost');
    expect(sim.coins.length).toBe(0);
    expect(sim.money).toBe(START_MONEY + coin.value);
  });

  it('sends iron with a warning, and pays when it is beaten', () => {
    sim.fish = [];
    const events = types(run(50));
    expect(events.indexOf('warn')).toBeGreaterThan(-1);
    expect(events.indexOf('arrive')).toBeGreaterThan(events.indexOf('warn'));
    const iron = sim.iron[0];
    while (sim.iron.includes(iron)) sim.strike(iron, iron.x, iron.y);
    expect(sim.stats.slain).toBe(1);
    expect(sim.coins.length).toBeGreaterThan(0);
  });

  it('pays full price for the best five of a kind and half for the rest', () => {
    sim.money = 0;
    sim.fish = [];
    for (let i = 0; i < FULL_PRICE_COUNT + 2; i++) sim.place('goldfish', 0, 0, 2, 0);
    const one = SeaSim.valueOf(sim.fish[0]);
    expect(sim.appraise().score).toBe(one * FULL_PRICE_COUNT + (one / 2) * 2);
  });

  it('adds the collection bonus for one of every kind, where a dragon counts as the koi', () => {
    sim.money = COINS_PER_POINT * 10;
    sim.fish = [];
    for (const kind of SHOP_FISH) if (kind !== 'koi') sim.place(kind, 0, 0, 2, 1);
    expect(sim.appraise().collection).toBe(0);
    sim.place('dragon', 0, 0, 2, MAX_SEAMS);
    const { score, fish, collection, coins } = sim.appraise(), sum = fish.reduce((n, l) => n + l.value, 0);
    expect(collection).toBe(Math.round(sum * COLLECTION_BONUS));
    expect(coins).toBe(10);
    expect(score).toBe(sum + collection + coins);
  });

  it('ends once, at five minutes, and then nothing changes any more', () => {
    sim.time = GAME_SECONDS - 0.2;
    expect(types(run(1)).filter(t => t === 'end').length).toBe(1);
    expect(sim.over).toBeTrue();
    const before = sim.appraise();
    expect(sim.feed(0, 0)).toBeFalse();
    expect(run(5)).toEqual([]);
    expect(sim.appraise()).toEqual(before);
  });

  it('lets a koi that is changing when time runs out finish as a dragon', () => {
    const koi = alone('koi');
    koi.seams = MAX_SEAMS - 1;
    sim.time = GAME_SECONDS - 1.5;
    mend(koi, 0.5);
    run(1);
    expect(sim.over).toBeTrue();
    expect(sim.appraise().fish[0].kind).toBe('dragon');
  });
});
