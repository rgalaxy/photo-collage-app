import {
  BARN_CAPACITY, CROP, CROPS, DAY_NIGHT_SECONDS, DISHES, GAME_SECONDS, MISS_FINE, RUSH_BONUS, RUSH_SECONDS, START_CASH,
  STREAK_STEP, TIP_MAX, cleanCost, rupiah, short, terraceAt,
} from './kebun-data';
import { KebunSim } from './kebun-sim';

/** Plots are numbered row * 4 + column; 15 is the front corner (owned at the start). */
const COAST = 15;
const HIGHLAND = 0;

describe('KebunSim', () => {
  let sim: KebunSim;
  beforeEach(() => { sim = new KebunSim(42); });

  const growUntil = (plot: number, state: string): void => {
    for (let i = 0; i < 2000 && sim.plots[plot].state !== state; i++) sim.update(0.1);
    expect(sim.plots[plot].state).toBe(state as never);
  };

  it('plays the same game for the same seed', () => {
    const other = new KebunSim(42);
    for (let i = 0; i < 300; i++) { sim.update(0.1); other.update(0.1); }
    expect(sim.orders).toEqual(other.orders);
    expect(sim.market).toEqual(other.market);
  });

  it('charges for seed, then grows, then puts the harvest in the barn', () => {
    expect(sim.plant(COAST, 'bawang').ok).toBeTrue();
    expect(sim.cash).toBe(START_CASH - CROP.bawang.seed);
    expect(sim.harvest(COAST).ok).toBeFalse();
    growUntil(COAST, 'ripe');
    expect(sim.harvest(COAST).ok).toBeTrue();
    expect(sim.barn.bawang).toBe(CROP.bawang.yield);
    expect(sim.plots[COAST].state).toBe('empty');
  });

  it('refuses a seed the player cannot afford and takes no money', () => {
    expect(sim.plant(COAST, 'durian')).toEqual({ ok: false, why: 'cash' });
    expect(sim.cash).toBe(START_CASH);
  });

  it('keeps multi-harvest crops in the ground until the last harvest', () => {
    sim.cash = 500;
    sim.plant(COAST, 'kelapa');
    for (let i = 1; i <= CROP.kelapa.harvests; i++) {
      growUntil(COAST, 'ripe');
      sim.harvest(COAST);
      expect(sim.plots[COAST].state).toBe(i < CROP.kelapa.harvests ? 'growing' : 'empty');
    }
  });

  it('rots a crop that waits too long, and cleaning it costs money', () => {
    sim.plant(COAST, 'bawang');
    growUntil(COAST, 'rotten');
    expect(sim.harvest(COAST).ok).toBeFalse();
    const before = sim.cash;
    expect(sim.clean(COAST).ok).toBeTrue();
    expect(sim.cash).toBe(before - cleanCost(CROP.bawang));
    expect(sim.plots[COAST].state).toBe('empty');
  });

  it('makes cleaning free once compost is bought', () => {
    sim.cash = 100;
    sim.plant(COAST, 'bawang');
    growUntil(COAST, 'rotten');
    sim.buy('kompos');
    const before = sim.cash;
    sim.clean(COAST);
    expect(sim.cash).toBe(before);
  });

  it('grows faster on the terrace a crop likes', () => {
    expect(terraceAt(3, 3)).toBe(0);
    expect(terraceAt(0, 0)).toBe(2);
    expect(sim.growSpeed('teh', sim.plots[HIGHLAND])).toBeGreaterThan(sim.growSpeed('teh', sim.plots[COAST]));
  });

  it('sells land one price step at a time and only once', () => {
    sim.cash = 1000;
    const first = sim.plotPrice(sim.plots[HIGHLAND]);
    expect(sim.unlock(HIGHLAND).ok).toBeTrue();
    expect(sim.cash).toBe(1000 - first);
    expect(sim.unlock(HIGHLAND).ok).toBeFalse();
    expect(sim.plotPrice(sim.plots[1])).toBeGreaterThan(first);
  });

  it('refuses a harvest when the barn is full', () => {
    sim.plant(COAST, 'bawang');
    growUntil(COAST, 'ripe');
    sim.barn.padi = BARN_CAPACITY[0];
    expect(sim.harvest(COAST)).toEqual({ ok: false, why: 'full' });
    expect(sim.plots[COAST].state).toBe('ripe');
  });

  it('lowers the market price as more is sold, and quotes exactly what it pays', () => {
    sim.barn.durian = 5;
    const price = sim.marketPrice('durian');
    const quote = sim.quote('durian', 5);
    const before = sim.cash;
    sim.sell('durian', 5);
    expect(sim.cash - before).toBe(quote);
    expect(quote).toBeLessThan(price * 5);
    expect(sim.marketPrice('durian')).toBeLessThan(price);
    expect(sim.sell('durian', 1).ok).toBeFalse();
  });

  it('only serves complete sets, takes the crops and builds a streak', () => {
    sim.update(2);
    const order = sim.orders[0]!;
    expect(sim.serve(0)).toEqual({ ok: false, why: 'missing' });
    for (const n of order.needs) sim.barn[n.crop] = n.qty;
    const price = sim.orderPrice(order);
    const tip = sim.tipFor(order);
    const before = sim.cash;
    expect(sim.serve(0).ok).toBeTrue();
    expect(sim.cash - before).toBe(price + tip);
    expect(sim.stats.setIncome).toBe(price);
    expect(sim.stats.tipIncome).toBe(tip);
    expect(sim.stored).toBe(0);
    expect(sim.streak).toBe(1);
    expect(sim.streakBonus).toBeCloseTo(1 + STREAK_STEP);
  });

  it('tips quick service more than slow service, but always a little', () => {
    sim.update(0.1);
    const order = sim.orders[0]!;
    const quick = sim.tipFor(order);
    order.left = 0;
    const slow = sim.tipFor(order);
    expect(quick).toBeLessThanOrEqual(Math.ceil(sim.orderPrice(order) * TIP_MAX));
    expect(quick).toBeGreaterThan(slow);
    expect(slow).toBeGreaterThan(0);
  });

  it('always pays more for a set than the barn does at normal prices', () => {
    sim.update(0.1);
    const order = sim.orders[0]!;
    const loose = order.needs.reduce((sum, n) => sum + CROP[n.crop].price * n.qty, 0);
    expect(sim.orderPrice(order) + sim.tipFor(order)).toBeGreaterThan(loose);
  });

  it('gives every buyer a name of their own kind', () => {
    for (let i = 0; i < 900; i++) {
      sim.update(0.1);
      for (const o of sim.orders) if (o) expect(o.buyer.names).toContain(o.name);
    }
  });

  it('breaks the streak and charges a fine when a buyer leaves unserved', () => {
    sim.streak = 4;
    sim.update(2);
    const order = sim.orders[0]!;
    const fine = Math.round(order.base * MISS_FINE);
    expect(sim.fineFor(order)).toBe(Math.max(1, fine));
    order.left = 0.05;
    sim.update(0.1);
    expect(sim.streak).toBe(0);
    expect(sim.stats.setsMissed).toBe(1);
    expect(sim.cash).toBe(START_CASH - sim.fineFor(order));
    expect(sim.stats.fines).toBe(sim.fineFor(order));
  });

  it('never fines a player below zero', () => {
    sim.update(2);
    sim.cash = 1;
    sim.orders[0]!.base = 500;
    sim.orders[0]!.left = 0.05;
    sim.update(0.1);
    expect(sim.cash).toBe(0);
    expect(sim.stats.fines).toBe(1);
  });

  it('reports the part of a harvest that did not fit in the barn', () => {
    sim.plant(COAST, 'bawang');
    growUntil(COAST, 'ripe');
    sim.barn.padi = BARN_CAPACITY[0] - 1;
    sim.events = [];
    expect(sim.harvest(COAST).ok).toBeTrue();
    expect(sim.stored).toBe(sim.capacity);
    expect(sim.events[0]).toEqual(jasmine.objectContaining({ type: 'harvest', amount: 1, lost: CROP.bawang.yield - 1 }));
  });

  it('only asks for crops the player has worked up to', () => {
    for (let i = 0; i < 1200; i++) {
      sim.update(0.1);
      for (const o of sim.orders) for (const n of o?.needs ?? []) expect(CROP[n.crop].unlockAt).toBe(0);
    }
    expect(DISHES.some(d => d.needs.durian)).toBeTrue();
  });

  it('pays more in the closing rush', () => {
    sim.update(2);
    const order = sim.orders[0]!;
    const usual = sim.orderPrice(order);
    sim.time = GAME_SECONDS - RUSH_SECONDS - 1;
    expect(sim.orderPrice(order)).toBe(usual);
    sim.time = GAME_SECONDS - RUSH_SECONDS + 1;
    expect(Math.abs(sim.orderPrice(order) - usual * RUSH_BONUS)).toBeLessThanOrEqual(1);
  });

  it('lets a monkey steal a ripe crop unless it is chased off', () => {
    sim.plant(COAST, 'bawang');
    growUntil(COAST, 'ripe');
    sim.monkey = { plot: COAST, left: 1 };
    const before = sim.cash;
    sim.shoo();
    expect(sim.cash).toBeGreaterThan(before);
    expect(sim.plots[COAST].state).toBe('ripe');
    sim.monkey = { plot: COAST, left: 0.05 };
    sim.update(0.1);
    expect(sim.plots[COAST].state).toBe('empty');
    expect(sim.stored).toBe(0);
  });

  it('lasts six minutes and ends at sunset', () => {
    expect(GAME_SECONDS).toBe(360);
    expect((GAME_SECONDS / DAY_NIGHT_SECONDS) % 1).toBeCloseTo(0.5);
  });

  it('ends on time, sells the leftovers and freezes', () => {
    sim.barn.padi = 10;
    sim.update(GAME_SECONDS + 5);
    expect(sim.over).toBeTrue();
    expect(sim.stored).toBe(0);
    expect(sim.stats.otherIncome).toBeGreaterThan(0);
    const cash = sim.cash;
    expect(sim.plant(COAST, 'bawang')).toEqual({ ok: false, why: 'over' });
    sim.update(10);
    expect(sim.cash).toBe(cash);
    expect(sim.events.filter(e => e.type === 'end').length).toBe(1);
  });

  it('keeps the books balanced over a busy game', () => {
    for (let i = 0; i < 3400 && !sim.over; i++) {
      sim.update(0.1);
      const p = sim.plots[i % 16];
      if (p.state === 'empty') sim.plant(p.id, CROPS[i % 8].id);
      if (p.state === 'ripe' && i % 3) sim.harvest(p.id);
      if (p.state === 'rotten') sim.clean(p.id);
      if (p.state === 'locked' && i % 50 === 0) sim.unlock(p.id);
      sim.orders.forEach((_, slot) => sim.serve(slot));
      if (sim.stored > 10) sim.sell(CROPS[i % 8].id, 3);
      expect(sim.cash).toBeGreaterThanOrEqual(0);
      expect(sim.stored).toBeLessThanOrEqual(sim.capacity);
    }
    sim.update(GAME_SECONDS);
    const s = sim.stats;
    const income = s.setIncome + s.tipIncome + s.marketIncome + s.otherIncome;
    const spend = s.seedSpend + s.landSpend + s.upgradeSpend + s.cleanSpend + s.fines;
    expect(sim.cash).toBe(START_CASH + income - spend);
  });
});

describe('money formatting', () => {
  it('writes rupiah the Indonesian way', () => {
    expect(rupiah(0)).toBe('Rp 0');
    expect(rupiah(50)).toBe('Rp 50.000');
    expect(rupiah(1245)).toBe('Rp 1.245.000');
    expect(short(1245)).toBe('1.245k');
  });
});
