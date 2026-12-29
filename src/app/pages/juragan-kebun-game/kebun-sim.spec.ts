import {
  BARN_CAPACITY, BIG_AT_ONCE, BUYERS, cleanCost, CLEANER_SHARE, CROP, CROPS, DAY_SECONDS, DAYS, DISHES, FEASTS,
  GAME_SECONDS, HELPER, HELPERS, LAST_CALL, MISS_FINE, MONKEY_GROUP, MONKEY_TIP, PICKER_FROM, PICKER_SHARE, RANKS,
  RESTART_CASH, rupiah, RUSH_BONUS, RUSH_SECONDS, short, START_CASH, STREAK_STEP, terraceAt, TIP_MAX, TIP_UNTIL,
  VOLCANO_DAY, VOLCANO_WARNING,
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

  /** Run the clock to the end, starting each new day like the player would. */
  const playOut = (): void => {
    for (let i = 0; i < 2 * DAYS && !sim.over; i++) {
      sim.update(DAY_SECONDS);
      if (sim.evening) sim.startDay();
    }
    expect(sim.over).toBeTrue();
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

  it('tips by patience: most at once, less with every second, nothing below half', () => {
    sim.update(0.1);
    const order = sim.orders[0]!;
    order.base = 1000;
    const tipAt = (share: number): number => {
      order.left = order.patience * share;
      return sim.tipFor(order);
    };
    expect(tipAt(1)).toBe(Math.round(sim.orderPrice(order) * TIP_MAX));
    const tips = [1, 0.9, 0.8, 0.7, 0.6, TIP_UNTIL].map(tipAt);
    tips.slice(1).forEach((tip, i) => expect(tip).toBeLessThan(tips[i]));
    expect(tips.at(-1)).toBeGreaterThan(0);
    for (const late of [TIP_UNTIL - 0.01, 0.3, 0.05]) expect(tipAt(late)).toBe(0);
    order.left = order.patience * 0.4;
    for (const n of order.needs) sim.barn[n.crop] = n.qty;
    const before = sim.cash;
    const price = sim.orderPrice(order);
    sim.serve(0);
    expect(sim.cash - before).toBe(price);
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
    sim.plant(COAST, 'padi');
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
    sim.monkeys = [{ plot: COAST, left: 1 }];
    const before = sim.cash;
    expect(sim.shoo(14).ok).toBeFalse();
    sim.shoo(COAST);
    expect(sim.cash).toBe(before + MONKEY_TIP);
    expect(sim.plots[COAST].state).toBe('ripe');
    sim.monkeys = [{ plot: COAST, left: 0.05 }];
    sim.update(0.1);
    expect(sim.plots[COAST].state).toBe('empty');
    expect(sim.stored).toBe(0);
  });

  it('lasts eight minutes, over four days', () => {
    expect(GAME_SECONDS).toBe(480);
    expect(DAYS).toBe(4);
    const evenings: number[] = [];
    for (let i = 0; i < 20 && !sim.over; i++) {
      sim.update(DAY_SECONDS / 2);
      if (sim.evening) { evenings.push(sim.time); sim.startDay(); }
    }
    expect(sim.over).toBeTrue();
    expect(evenings).toEqual([120, 240, 360]);
    expect(sim.time).toBe(GAME_SECONDS);
  });

  it('stops the clock in the evening until the player starts the day', () => {
    expect(sim.startDay()).toEqual({ ok: false, why: 'busy' });
    sim.plant(COAST, 'padi');
    sim.update(DAY_SECONDS - 5);
    sim.plant(14, 'padi');
    sim.update(60);
    expect(sim.evening).toBeTrue();
    const before = JSON.stringify([sim.time, sim.plots, sim.market, sim.cash]);
    sim.update(1000);
    expect(JSON.stringify([sim.time, sim.plots, sim.market, sim.cash])).toBe(before);
    expect(sim.day).toBe(1);
    expect(sim.startDay().ok).toBeTrue();
    expect([sim.day, sim.evening]).toEqual([2, false]);
    sim.update(1);
    expect(sim.time).toBeCloseTo(DAY_SECONDS + 1);
  });

  it('lets buyers go home in the evening without a fine or a broken streak', () => {
    sim.streak = 3;
    sim.update(DAY_SECONDS - 1);
    for (const o of sim.orders) if (o) o.left = 50;
    const missed = sim.stats.setsMissed;
    const { cash, streak } = sim;
    sim.update(2);
    expect(sim.orders).toEqual([null, null, null]);
    expect([sim.stats.setsMissed, sim.cash, sim.streak]).toEqual([missed, cash, streak]);
    sim.startDay();
    sim.update(3);
    expect(sim.orders.some(Boolean)).toBeTrue();
  });

  it('lets the player farm, sell and shop in the evening', () => {
    sim.update(DAY_SECONDS);
    sim.cash = 1000;
    sim.barn.padi = 2;
    expect(sim.sell('padi', 1).ok).toBeTrue();
    expect(sim.plant(COAST, 'padi').ok).toBeTrue();
    expect(sim.buy('gembor').ok).toBeTrue();
    expect(sim.unlock(HIGHLAND).ok).toBeTrue();
    expect(sim.hire('seller').ok).toBeTrue();
    expect(sim.evening).toBeTrue();
  });

  it('sends no new buyers just before nightfall', () => {
    sim.update(DAY_SECONDS - LAST_CALL - 1);
    sim.events = [];
    sim.update(1.2);
    sim.orders = [null, null, null];
    sim.update(LAST_CALL - 1);
    expect(sim.orders).toEqual([null, null, null]);
    expect(sim.events.filter(e => e.type === 'dusk').length).toBe(1);
  });

  it('hires each helper once', () => {
    sim.cash = 10;
    expect(sim.hire('cleaner')).toEqual({ ok: false, why: 'cash' });
    sim.cash = 100;
    expect(sim.hire('cleaner').ok).toBeTrue();
    expect(sim.cash).toBe(100 - HELPER.cleaner.cost);
    expect(sim.hire('cleaner')).toEqual({ ok: false, why: 'maxed' });
  });

  it('lets the cleaner clear bad crops for part of the cost', () => {
    sim.plant(COAST, 'bawang');
    growUntil(COAST, 'rotten');
    sim.cash = 100;
    sim.hire('cleaner');
    sim.orders = [null, null, null];
    const before = sim.cash;
    sim.update(HELPER.cleaner.pause + 0.2);
    expect(sim.plots[COAST].state).toBe('empty');
    expect(before - sim.cash).toBe(Math.ceil(cleanCost(CROP.bawang) * CLEANER_SHARE));
  });

  it('lets the seller serve complete sets, but only the player gets the tip', () => {
    sim.cash = HELPER.seller.cost;
    expect(sim.hire('seller').ok).toBeTrue();
    sim.update(0.1);
    const order = sim.orders[0]!;
    for (const n of order.needs) sim.barn[n.crop] = n.qty;
    sim.update(HELPER.seller.pause - 0.5);
    expect(sim.stats.setsServed).toBe(0);
    const price = sim.orderPrice(order);
    const before = sim.cash;
    sim.update(0.7);
    expect(sim.stats.setsServed).toBe(1);
    expect(sim.cash - before).toBe(price);
    expect(sim.stats.tipIncome).toBe(0);
    expect(sim.streak).toBe(1);
  });

  it('lets the harvester slowly save the crops that are about to go bad', () => {
    sim.cash = 500;
    sim.hire('picker');
    const ripe = (id: number, share: number): void => {
      Object.assign(sim.plots[id], { state: 'ripe', crop: 'kopi', fresh: 80 * share, freshMax: 80, harvestsLeft: 1 });
    };
    ripe(15, 0.95);
    ripe(14, 0.4);
    ripe(13, 0.3);
    sim.update(HELPER.picker.pause - 0.3);
    expect(sim.stored).toBe(0);
    const before = sim.cash;
    const price = sim.marketPrice('kopi');
    sim.update(0.5);
    // The oldest goes first, for a share of its price.
    expect(sim.plots[13].state).toBe('empty');
    expect(sim.barn.kopi).toBe(CROP.kopi.yield);
    expect(Math.abs(before - sim.cash - price * CROP.kopi.yield * PICKER_SHARE)).toBeLessThanOrEqual(1);
    expect(sim.stats.wageSpend).toBe(before - sim.cash);
    sim.update(HELPER.picker.pause);
    expect(sim.plots[14].state).toBe('empty');
    // A crop with plenty of time left is the player's own.
    expect(PICKER_FROM).toBeLessThan(0.8);
    sim.update(HELPER.picker.pause + 1);
    expect(sim.plots[15].state).toBe('ripe');
  });

  it('keeps the harvester waiting while the barn is full', () => {
    sim.cash = 500;
    sim.hire('picker');
    Object.assign(sim.plots[15], { state: 'ripe', crop: 'kopi', fresh: 20, freshMax: 80, harvestsLeft: 1 });
    sim.barn.padi = sim.capacity;
    sim.update(HELPER.picker.pause + 1);
    expect(sim.plots[15].state).toBe('ripe');
    expect(sim.stats.wageSpend).toBe(0);
  });

  it('lets the guard chase every monkey away, without the coins', () => {
    sim.cash = 100;
    sim.hire('guard');
    for (const id of [13, 14, 15]) Object.assign(sim.plots[id], { state: 'ripe', crop: 'padi', fresh: 99, freshMax: 99, harvestsLeft: 1 });
    sim.monkeys = [13, 14, 15].map(plot => ({ plot, left: 8 }));
    const before = sim.cash;
    sim.update(HELPER.guard.pause * 3 + 0.5);
    expect(sim.monkeys).toEqual([]);
    expect([13, 14, 15].map(id => sim.plots[id].state)).toEqual(['ripe', 'ripe', 'ripe']);
    expect(sim.cash).toBe(before);
  });

  /** Start a day with every crop known to the buyers. */
  const goToDay = (day: number): void => {
    while (sim.day < day) { sim.update(DAY_SECONDS); sim.startDay(); }
    sim.earned = 5000;
    sim.events = [];
  };

  it('sends big buyers with four to six kinds of crops on days 3 and 4 only', () => {
    for (let day = 1; day <= DAYS; day++) {
      goToDay(day);
      let big = 0;
      while (sim.day === day && !sim.evening && !sim.over) {
        sim.update(0.5);
        for (const o of sim.orders) if (o?.big) o.left = Math.min(o.left, 20);
        const here = sim.orders.filter(o => o?.big);
        big += sim.events.filter(e => e.type === 'order' && e.big).length;
        sim.events = [];
        expect(here.length).toBeLessThanOrEqual(BIG_AT_ONCE);
        for (const o of here) {
          expect(o!.needs.length).toBeGreaterThanOrEqual(4);
          expect(o!.buyer.fromDay).toBeLessThanOrEqual(day);
        }
        for (const o of sim.orders) if (o && !o.big) expect(o.buyer.fromDay).toBeUndefined();
      }
      if (day < 3) expect(big).toBe(0); else expect(big).toBeGreaterThan(0);
    }
  });

  it('only asks for big sets that fit in the smallest barn', () => {
    for (const f of FEASTS) {
      const parts = Object.values(f.needs);
      expect(parts.length).toBeGreaterThanOrEqual(4);
      expect(parts.length).toBeLessThanOrEqual(6);
      expect(parts.reduce((a, b) => a + b, 0)).toBeLessThan(BARN_CAPACITY[0]);
    }
    expect(BUYERS.filter(b => b.fromDay === 3).length).toBeGreaterThan(0);
  });

  it('sends more monkeys on the last two days, even past a good scarecrow', () => {
    const count = (day: number, scarecrow: number): number => {
      let n = 0;
      for (let seed = 1; seed <= 12; seed++) {
        sim = new KebunSim(seed);
        goToDay(day);
        sim.levels.sawah = scarecrow;
        while (sim.day === day && !sim.evening && !sim.over) {
          for (const p of sim.plots) Object.assign(p, { state: 'ripe', crop: 'padi', fresh: 99, freshMax: 99, harvestsLeft: 1 });
          sim.update(0.5);
          for (const e of sim.events) if (e.type === 'monkeys') { n += e.count; expect(e.count).toBeLessThanOrEqual(MONKEY_GROUP[day]); }
          sim.events = [];
        }
      }
      return n / 12;
    };
    const [two, three, four] = [2, 3, 4].map(d => count(d, 0));
    expect(three).toBeGreaterThan(two * 1.5);
    expect(four).toBeGreaterThan(three);
    expect(count(4, 2)).toBeGreaterThan(two);
    expect(count(4, 2)).toBeLessThan(four);
  });

  /** Seconds into the game when the first event of this type came, or -1. */
  const firstTime = (seed: number, type: string): number => {
    const game = new KebunSim(seed);
    while (!game.over) {
      game.update(0.5);
      if (game.events.some(e => e.type === type)) return game.time;
      game.events = [];
      if (game.evening) game.startDay();
    }
    return -1;
  };

  it('erupts once, on day 2, at another moment in every game', () => {
    const times = Array.from({ length: 12 }, (_, i) => firstTime(i + 1, 'rumble'));
    for (const t of times) {
      expect(Math.ceil(t / DAY_SECONDS)).toBe(VOLCANO_DAY);
      expect(t % DAY_SECONDS).toBeLessThan(DAY_SECONDS - VOLCANO_WARNING);
    }
    expect(new Set(times.map(Math.round)).size).toBeGreaterThan(8);
    let eruptions = 0;
    while (!sim.over) {
      sim.update(1);
      eruptions += sim.events.filter(e => e.type === 'erupt').length;
      sim.events = [];
      if (sim.evening) sim.startDay();
    }
    expect(eruptions).toBe(1);
  });

  it('gives a few seconds to harvest before the ash buries every crop', () => {
    while (sim.day < VOLCANO_DAY) { sim.update(DAY_SECONDS); sim.startDay(); }
    while (!sim.rumble) sim.update(0.05);
    const states = ['ripe', 'ripe', 'growing', 'rotten'];
    [15, 14, 13, 11].forEach((id, i) => Object.assign(sim.plots[id], { state: states[i], crop: 'padi', grown: 1, need: 90, fresh: 50, freshMax: 50, harvestsLeft: 1 }));
    sim.monkeys = [{ plot: 14, left: 6 }];
    sim.events = [];
    sim.update(VOLCANO_WARNING - 0.3);
    expect(sim.harvest(15).ok).toBeTrue();
    expect(sim.plots[14].state).toBe('ripe');
    sim.update(0.5);
    expect(sim.plots.filter(p => p.crop)).toEqual([]);
    expect(sim.monkeys).toEqual([]);
    expect(sim.barn.padi).toBe(CROP.padi.yield);
    expect(sim.stats.buried).toBe(3);
    expect(sim.events).toContain({ type: 'erupt', plots: [11, 13, 14] });
    expect(sim.plots.filter(p => p.state !== 'locked').every(p => p.state === 'empty')).toBeTrue();
    expect(sim.plant(15, 'bawang').ok).toBeTrue();
  });

  it('never leaves a player with nothing at all', () => {
    sim.cash = 0;
    sim.update(0.1);
    expect(sim.cash).toBeGreaterThanOrEqual(RESTART_CASH);
    expect(sim.stats.otherIncome).toBe(sim.cash);
    // Every plot full of something rotten that costs more than the player has.
    for (const p of sim.plots) if (p.state !== 'locked') Object.assign(p, { state: 'rotten', crop: 'durian' });
    sim.cash = 5;
    sim.update(0.1);
    expect(sim.clean(COAST).ok).toBeTrue();
    expect(sim.plant(COAST, 'bawang').ok).toBeTrue();
    // Anything left to sell or to grow: no gift.
    sim.cash = 0;
    sim.update(0.1);
    expect(sim.cash).toBe(0);
  });

  it('makes no two games alike, and never limits a score', () => {
    const plan = (seed: number): string => ['rain', 'news', 'rumble', 'monkeys'].map(e => Math.round(firstTime(seed, e))).join();
    expect(new Set(Array.from({ length: 10 }, (_, i) => plan(i + 1))).size).toBe(10);
    const offers = Array.from({ length: 40 }, (_, i) => {
      const game = new KebunSim(i + 1);
      game.update(0.1);
      const o = game.orders[0]!;
      return Math.round((o.base / o.buyer.pay / o.needs.reduce((n, x) => n + CROP[x.crop].price * x.qty, 0)) * 20);
    });
    expect(new Set(offers).size).toBeGreaterThan(4);
    sim.cash = 5_000_000;
    playOut();
    expect(sim.cash).toBeGreaterThanOrEqual(5_000_000 - sim.stats.fines);
  });

  it('has a title for every score, from the top down', () => {
    expect(RANKS.map(r => r.min)).toEqual([...RANKS.map(r => r.min)].sort((a, b) => b - a));
    expect(RANKS.at(-1)!.min).toBe(0);
    expect(new Set(RANKS.map(r => r.title)).size).toBe(RANKS.length);
  });

  it('does nothing by itself without helpers', () => {
    sim.plant(COAST, 'bawang');
    growUntil(COAST, 'rotten');
    for (const o of sim.orders) for (const n of o?.needs ?? []) sim.barn[n.crop] = 9;
    sim.update(10);
    expect(sim.plots[COAST].state).toBe('rotten');
    expect(sim.stats.setsServed).toBe(0);
  });

  it('ends on time, sells the leftovers and freezes', () => {
    sim.barn.padi = 10;
    playOut();
    expect(sim.stored).toBe(0);
    expect(sim.stats.otherIncome).toBeGreaterThan(0);
    const cash = sim.cash;
    expect(sim.plant(COAST, 'bawang')).toEqual({ ok: false, why: 'over' });
    sim.update(10);
    expect(sim.cash).toBe(cash);
    expect(sim.events.filter(e => e.type === 'end').length).toBe(1);
  });

  it('keeps the books balanced over a busy game', () => {
    for (let i = 0; i < 4600 && !sim.over; i++) {
      sim.update(0.1);
      if (sim.evening) sim.startDay();
      if (i % 200 === 0) { for (const h of HELPERS) sim.hire(h.id); }
      const p = sim.plots[i % 16];
      if (p.state === 'empty') sim.plant(p.id, CROPS[i % 8].id);
      if (p.state === 'ripe' && i % 3 === 0) sim.harvest(p.id);
      if (p.state === 'rotten') sim.clean(p.id);
      if (p.state === 'locked' && i % 50 === 0) sim.unlock(p.id);
      sim.orders.forEach((_, slot) => sim.serve(slot));
      if (sim.stored > 10) sim.sell(CROPS[i % 8].id, 3);
      expect(sim.cash).toBeGreaterThanOrEqual(0);
      expect(sim.stored).toBeLessThanOrEqual(sim.capacity);
    }
    playOut();
    const s = sim.stats;
    const income = s.setIncome + s.tipIncome + s.marketIncome + s.otherIncome;
    const spend = s.seedSpend + s.landSpend + s.upgradeSpend + s.cleanSpend + s.wageSpend + s.fines;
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
