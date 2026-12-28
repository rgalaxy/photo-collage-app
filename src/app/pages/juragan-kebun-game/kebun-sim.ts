import {
  BARN_CAPACITY, BONUS_CROP_CHANCE, BULK_BONUS, BULK_CHANCE, BUYERS, Buyer, CLOSING_SALE, COMPOST_BOOST, CROP, CROPS,
  CropId, DISHES, Dish, FIRST_BUYERS, FRESH_BONUS, GAME_SECONDS, GRID, GROW_BONUS, MARKET_DRIFT, MARKET_FLOOD,
  MARKET_FLOOR, MARKET_RECOVERY, MISS_FINE, MONKEY_EVERY, MONKEY_FROM, MONKEY_PATIENCE, MONKEY_TIP, NEWS_SECONDS,
  NEWS_TIMES, NEXT_BUYER, ORDER_SLOTS, PATIENCE_BASE, PATIENCE_BULK, PATIENCE_PER_GROW, PLOT_PRICES, PRICE_BONUS,
  RAIN_BOOST, RAIN_SECONDS, RAIN_TIMES, RUSH_BONUS, RUSH_SECONDS, SET_PREMIUM, STARTING_PLOTS, START_CASH, STREAK_MAX,
  STREAK_STEP, TERRACE_BOOST, TIP_MAX, TIP_MIN, Terrace, UPGRADE, UpgradeId, cleanCost, terraceAt,
} from './kebun-data';

/**
 * The rules of Juragan Kebun, with no drawing, DOM or Angular in them.
 * The component calls `update(dt)` every frame and the action methods on taps,
 * then drains `events` to play sounds and effects.
 */

export type PlotState = 'locked' | 'empty' | 'growing' | 'ripe' | 'rotten';

export interface Plot {
  id: number;
  c: number;
  r: number;
  terrace: Terrace;
  state: PlotState;
  crop: CropId | null;
  /** Seconds of growth done, and needed. */
  grown: number;
  need: number;
  /** Seconds left (and the full window) before a ripe crop rots. */
  fresh: number;
  freshMax: number;
  harvestsLeft: number;
  composted: boolean;
}

export interface Order {
  id: number;
  buyer: Buyer;
  name: string;
  dish: Dish;
  needs: { crop: CropId; qty: number }[];
  /** Price before the streak and closing-rush bonuses. */
  base: number;
  left: number;
  patience: number;
  bulk: boolean;
}

export type KebunEvent =
  | { type: 'plant' | 'clean' | 'rot' | 'ripe' | 'unlock' | 'stolen' | 'monkey' | 'shoo'; plot: number; amount: number }
  | { type: 'harvest'; plot: number; crop: CropId; amount: number; bonus: boolean; lost: number }
  | { type: 'sell'; crop: CropId; qty: number; amount: number }
  | { type: 'serve'; slot: number; order: Order; amount: number; tip: number; streak: number }
  | { type: 'order'; slot: number }
  | { type: 'expired'; slot: number; order: Order; fine: number }
  | { type: 'upgrade'; id: UpgradeId; level: number }
  | { type: 'news'; crop: CropId; mult: number }
  | { type: 'rain' | 'rush' | 'end' };

/** Market multiplier after `units` more have been sold into it. */
function flooded(mult: number, units: number): number {
  return Math.max(Math.min(mult, MARKET_FLOOR), mult * (1 - MARKET_FLOOD) ** units);
}

/** Why an action did nothing — the UI turns this into a hint. */
export type Refusal = 'cash' | 'full' | 'busy' | 'missing' | 'maxed' | 'over';
export type Result = { ok: true } | { ok: false; why: Refusal };
const OK: Result = { ok: true };
const no = (why: Refusal): Result => ({ ok: false, why });

export interface RunStats {
  setIncome: number;
  tipIncome: number;
  marketIncome: number;
  otherIncome: number;
  seedSpend: number;
  landSpend: number;
  upgradeSpend: number;
  cleanSpend: number;
  fines: number;
  setsServed: number;
  setsMissed: number;
  harvested: number;
  rotted: number;
  bestStreak: number;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class KebunSim {
  time = 0;
  over = false;
  cash = START_CASH;
  /** Everything ever earned this run; decides which crops buyers ask for. */
  earned = 0;
  streak = 0;
  plots: Plot[] = [];
  barn = Object.fromEntries(CROPS.map(c => [c.id, 0])) as Record<CropId, number>;
  levels: Record<UpgradeId, number> = { gembor: 0, bibit: 0, arit: 0, lumbung: 0, sawah: 0, kompos: 0 };
  orders: (Order | null)[] = Array.from({ length: ORDER_SLOTS }, () => null);
  /** Market price multiplier per crop, and where it is drifting to. */
  market = Object.fromEntries(CROPS.map(c => [c.id, { mult: 1, target: 1 }])) as Record<
    CropId, { mult: number; target: number }
  >;
  news: { crop: CropId; mult: number; left: number } | null = null;
  rainLeft = 0;
  monkey: { plot: number; left: number } | null = null;
  events: KebunEvent[] = [];
  stats: RunStats = {
    setIncome: 0, tipIncome: 0, marketIncome: 0, otherIncome: 0, seedSpend: 0, landSpend: 0, upgradeSpend: 0, cleanSpend: 0, fines: 0,
    setsServed: 0, setsMissed: 0, harvested: 0, rotted: 0, bestStreak: 0,
  };

  private rand: () => number;
  private orderTimers = [...FIRST_BUYERS];
  private nextOrderId = 1;
  private driftIn = 0;
  private monkeyIn: number;
  private rainAt: number[];
  private newsAt: number[];
  private rushSeen = false;

  constructor(seed = (Math.random() * 2 ** 32) >>> 0) {
    this.rand = mulberry32(seed);
    for (let r = 0; r < GRID; r++) {
      for (let c = 0; c < GRID; c++) {
        this.plots.push({
          id: r * GRID + c, c, r, terrace: terraceAt(c, r),
          state: STARTING_PLOTS.some(([pc, pr]) => pc === c && pr === r) ? 'empty' : 'locked',
          crop: null, grown: 0, need: 0, fresh: 0, freshMax: 0, harvestsLeft: 0, composted: false,
        });
      }
    }
    this.monkeyIn = MONKEY_FROM + this.between(0, 15);
    this.rainAt = RAIN_TIMES.map(t => t + this.between(-10, 10));
    this.newsAt = NEWS_TIMES.map(t => t + this.between(-6, 6));
    this.driftMarket();
  }

  // ---------------------------------------------------------------- readouts
  get timeLeft(): number { return Math.max(0, GAME_SECONDS - this.time); }
  get rush(): boolean { return this.timeLeft <= RUSH_SECONDS; }
  get capacity(): number { return BARN_CAPACITY[this.levels.lumbung]; }
  get stored(): number { return CROPS.reduce((n, c) => n + this.barn[c.id], 0); }
  get priceBonus(): number { return 1 + PRICE_BONUS * this.levels.bibit; }
  get streakBonus(): number { return 1 + STREAK_STEP * Math.min(this.streak, STREAK_MAX); }

  growSpeed(crop: CropId, plot: Plot): number {
    return (1 + GROW_BONUS * this.levels.gembor)
      * (CROP[crop].terrace === plot.terrace ? TERRACE_BOOST : 1)
      * (this.rainLeft > 0 ? RAIN_BOOST : 1)
      * (plot.composted ? COMPOST_BOOST : 1);
  }

  /** What one unit sells for on the market right now. */
  marketPrice(crop: CropId): number {
    return this.priceAt(crop, this.market[crop].mult);
  }

  /** What selling `qty` units at once brings in: each one lowers the next price. */
  quote(crop: CropId, qty: number): number {
    let total = 0;
    for (let i = 0; i < qty; i++) total += this.priceAt(crop, flooded(this.market[crop].mult, i));
    return total;
  }

  /** What a buyer pays right now, streak and closing rush included. */
  orderPrice(order: Order): number {
    return Math.round(order.base * this.priceBonus * this.streakBonus * (this.rush ? RUSH_BONUS : 1));
  }

  /** The tip for serving right now: it shrinks as the buyer waits. */
  tipFor(order: Order): number {
    const eager = Math.max(0, order.left / order.patience);
    return Math.max(1, Math.round(this.orderPrice(order) * (TIP_MIN + (TIP_MAX - TIP_MIN) * eager)));
  }

  /** What it costs to let this buyer leave with nothing. */
  fineFor(order: Order): number {
    return Math.max(1, Math.round(order.base * this.priceBonus * MISS_FINE));
  }

  canServe(order: Order): boolean {
    return order.needs.every(n => this.barn[n.crop] >= n.qty);
  }

  plotPrice(plot: Plot): number {
    const sold = this.plots.filter(p => p.terrace === plot.terrace && p.state !== 'locked').length
      - STARTING_PLOTS.filter(([c, r]) => terraceAt(c, r) === plot.terrace).length;
    const prices = PLOT_PRICES[plot.terrace];
    return prices[Math.min(sold, prices.length - 1)];
  }

  cleanPrice(plot: Plot): number {
    return this.levels.kompos || !plot.crop ? 0 : cleanCost(CROP[plot.crop]);
  }

  upgradePrice(id: UpgradeId): number | null {
    return UPGRADE[id].costs[this.levels[id]] ?? null;
  }

  // ----------------------------------------------------------------- actions
  plant(plotId: number, crop: CropId): Result {
    const p = this.plots[plotId];
    if (this.over) return no('over');
    if (p.state !== 'empty') return no('busy');
    const def = CROP[crop];
    if (this.cash < def.seed) return no('cash');
    this.cash -= def.seed;
    this.stats.seedSpend += def.seed;
    Object.assign(p, { state: 'growing', crop, grown: 0, need: def.grow, harvestsLeft: def.harvests });
    this.events.push({ type: 'plant', plot: p.id, amount: def.seed });
    return OK;
  }

  harvest(plotId: number): Result {
    const p = this.plots[plotId];
    if (this.over) return no('over');
    if (p.state !== 'ripe' || !p.crop) return no('busy');
    const def = CROP[p.crop];
    const room = this.capacity - this.stored;
    if (room <= 0) return no('full');
    const bonus = this.rand() < BONUS_CROP_CHANCE * this.levels.arit;
    const picked = def.yield + (bonus ? 1 : 0);
    const amount = Math.min(room, picked);
    this.barn[p.crop] += amount;
    this.stats.harvested += amount;
    this.events.push({ type: 'harvest', plot: p.id, crop: p.crop, amount, bonus: bonus && amount > def.yield, lost: picked - amount });
    if (this.monkey?.plot === p.id) this.monkey = null;
    this.takeCrop(p);
    return OK;
  }

  clean(plotId: number): Result {
    const p = this.plots[plotId];
    if (this.over) return no('over');
    if (p.state !== 'rotten') return no('busy');
    const cost = this.cleanPrice(p);
    if (this.cash < cost) return no('cash');
    this.cash -= cost;
    this.stats.cleanSpend += cost;
    this.clearPlot(p);
    p.composted = this.levels.kompos > 0;
    this.events.push({ type: 'clean', plot: p.id, amount: cost });
    return OK;
  }

  unlock(plotId: number): Result {
    const p = this.plots[plotId];
    if (this.over) return no('over');
    if (p.state !== 'locked') return no('busy');
    const cost = this.plotPrice(p);
    if (this.cash < cost) return no('cash');
    this.cash -= cost;
    this.stats.landSpend += cost;
    p.state = 'empty';
    this.events.push({ type: 'unlock', plot: p.id, amount: cost });
    return OK;
  }

  /** Chase the monkey away; it drops a few coins as it runs. */
  shoo(): Result {
    if (this.over) return no('over');
    if (!this.monkey) return no('busy');
    const plot = this.monkey.plot;
    this.monkey = null;
    this.earn(MONKEY_TIP, 'otherIncome');
    this.events.push({ type: 'shoo', plot, amount: MONKEY_TIP });
    return OK;
  }

  sell(crop: CropId, qty: number): Result {
    if (this.over) return no('over');
    const n = Math.min(qty, this.barn[crop]);
    if (n <= 0) return no('missing');
    const amount = this.quote(crop, n);
    this.barn[crop] -= n;
    this.market[crop].mult = flooded(this.market[crop].mult, n);
    this.earn(amount, 'marketIncome');
    this.events.push({ type: 'sell', crop, qty: n, amount });
    return OK;
  }

  serve(slot: number): Result {
    const o = this.orders[slot];
    if (this.over) return no('over');
    if (!o) return no('busy');
    if (!this.canServe(o)) return no('missing');
    const amount = this.orderPrice(o);
    const tip = this.tipFor(o);
    for (const n of o.needs) this.barn[n.crop] -= n.qty;
    this.earn(amount, 'setIncome');
    this.earn(tip, 'tipIncome');
    this.streak++;
    this.stats.setsServed++;
    this.stats.bestStreak = Math.max(this.stats.bestStreak, this.streak);
    this.orders[slot] = null;
    this.orderTimers[slot] = this.between(...NEXT_BUYER);
    this.events.push({ type: 'serve', slot, order: o, amount, tip, streak: this.streak });
    return OK;
  }

  buy(id: UpgradeId): Result {
    if (this.over) return no('over');
    const cost = this.upgradePrice(id);
    if (cost === null) return no('maxed');
    if (this.cash < cost) return no('cash');
    this.cash -= cost;
    this.stats.upgradeSpend += cost;
    const oldFresh = this.freshBonus();
    this.levels[id]++;
    if (id === 'sawah') {
      // Crops that are already ripe get the longer window too.
      const ratio = this.freshBonus() / oldFresh;
      for (const p of this.plots) if (p.state === 'ripe') { p.fresh *= ratio; p.freshMax *= ratio; }
    }
    this.events.push({ type: 'upgrade', id, level: this.levels[id] });
    return OK;
  }

  // ------------------------------------------------------------------- clock
  update(dt: number): void {
    if (this.over || dt <= 0) return;
    // Small steps keep long frames (a background tab waking up) fair.
    while (dt > 0 && !this.over) {
      const step = Math.min(dt, 0.1);
      this.step(step);
      dt -= step;
    }
  }

  private step(dt: number): void {
    this.time += dt;
    if (this.rush && !this.rushSeen) {
      this.rushSeen = true;
      this.events.push({ type: 'rush' });
    }
    this.stepWeather(dt);
    this.stepPlots(dt);
    this.stepMarket(dt);
    this.stepOrders(dt);
    this.stepMonkey(dt);
    if (this.time >= GAME_SECONDS) this.finish();
  }

  private stepWeather(dt: number): void {
    if (this.rainLeft > 0) this.rainLeft = Math.max(0, this.rainLeft - dt);
    if (this.rainAt.length && this.time >= this.rainAt[0]) {
      this.rainAt.shift();
      this.rainLeft = RAIN_SECONDS;
      this.events.push({ type: 'rain' });
    }
  }

  private stepPlots(dt: number): void {
    for (const p of this.plots) {
      if (p.state === 'growing' && p.crop) {
        p.grown += dt * this.growSpeed(p.crop, p);
        if (p.grown >= p.need) {
          p.state = 'ripe';
          p.fresh = p.freshMax = CROP[p.crop].fresh * this.freshBonus();
          this.events.push({ type: 'ripe', plot: p.id, amount: 0 });
        }
      } else if (p.state === 'ripe') {
        p.fresh -= dt;
        if (p.fresh <= 0) {
          p.state = 'rotten';
          this.stats.rotted++;
          if (this.monkey?.plot === p.id) this.monkey = null;
          this.events.push({ type: 'rot', plot: p.id, amount: 0 });
        }
      }
    }
  }

  private stepMarket(dt: number): void {
    this.driftIn -= dt;
    if (this.driftIn <= 0) this.driftMarket();
    for (const c of CROPS) {
      const m = this.market[c.id];
      m.mult += (m.target - m.mult) * Math.min(1, dt * MARKET_RECOVERY);
    }
    if (this.news) {
      this.news.left -= dt;
      if (this.news.left <= 0) this.news = null;
    }
    if (this.newsAt.length && this.time >= this.newsAt[0]) {
      this.newsAt.shift();
      const pool = CROPS.filter(c => c.unlockAt <= this.earned);
      // Chili is famously jumpy, so it makes the news more often.
      const crop = this.pick([...pool, CROP.cabai]).id;
      const mult = Math.round(this.between(1.9, 2.5) * 10) / 10;
      this.news = { crop, mult, left: NEWS_SECONDS };
      this.events.push({ type: 'news', crop, mult });
    }
  }

  private stepOrders(dt: number): void {
    this.orders.forEach((o, slot) => {
      if (o) {
        o.left -= dt;
        if (o.left <= 0) {
          this.orders[slot] = null;
          this.orderTimers[slot] = this.between(...NEXT_BUYER);
          this.streak = 0;
          this.stats.setsMissed++;
          const fine = Math.min(this.cash, this.fineFor(o));
          this.cash -= fine;
          this.stats.fines += fine;
          this.events.push({ type: 'expired', slot, order: o, fine });
        }
        return;
      }
      this.orderTimers[slot] -= dt;
      if (this.orderTimers[slot] <= 0) {
        this.orders[slot] = this.makeOrder();
        this.events.push({ type: 'order', slot });
      }
    });
  }

  private stepMonkey(dt: number): void {
    if (this.monkey) {
      this.monkey.left -= dt;
      if (this.monkey.left <= 0) {
        const p = this.plots[this.monkey.plot];
        this.monkey = null;
        this.events.push({ type: 'stolen', plot: p.id, amount: 0 });
        this.takeCrop(p);
      }
      return;
    }
    if (this.levels.sawah >= 2) return;
    this.monkeyIn -= dt / (this.levels.sawah ? 2 : 1);
    if (this.monkeyIn > 0) return;
    const ripe = this.plots.filter(p => p.state === 'ripe' && p.fresh > MONKEY_PATIENCE);
    if (!ripe.length) return;
    this.monkeyIn = this.between(...MONKEY_EVERY);
    this.monkey = { plot: this.pick(ripe).id, left: MONKEY_PATIENCE };
    this.events.push({ type: 'monkey', plot: this.monkey.plot, amount: 0 });
  }

  private finish(): void {
    // Leftovers go to the middleman at closing-sale prices.
    let leftovers = 0;
    for (const c of CROPS) {
      leftovers += this.barn[c.id] * CROP[c.id].price * CLOSING_SALE;
      this.barn[c.id] = 0;
    }
    leftovers = Math.round(leftovers * this.priceBonus);
    if (leftovers) this.earn(leftovers, 'otherIncome');
    this.monkey = null;
    this.rainLeft = 0;
    this.over = true;
    this.events.push({ type: 'end' });
  }

  // ----------------------------------------------------------------- helpers
  private makeOrder(): Order {
    const shown = new Set(this.orders.map(o => o?.dish.id));
    const open = DISHES.filter(d => this.cropsOf(d).every(c => CROP[c].unlockAt <= this.earned));
    const fresh = open.filter(d => !shown.has(d.id));
    const pool = fresh.length ? fresh : open;
    // Lean towards pricier sets and towards what is already growing, so
    // requests stay random but rarely feel impossible.
    const inPlay = new Set<CropId>(this.plots.flatMap(p => (p.crop ? [p.crop] : [])));
    for (const c of CROPS) if (this.barn[c.id]) inPlay.add(c.id);
    const weights = pool.map(d => {
      const crops = this.cropsOf(d);
      const ready = crops.filter(c => inPlay.has(c)).length / crops.length;
      return (1 + 2 * ready) * Math.sqrt(this.valueOf(d));
    });
    let roll = this.rand() * weights.reduce((a, b) => a + b, 0);
    const dish = pool[Math.max(0, weights.findIndex(w => (roll -= w) <= 0))];

    const buyer = this.pick(BUYERS.filter(b => !this.orders.some(o => o?.buyer.id === b.id)));
    const bulk = this.time > GAME_SECONDS / 3 && this.rand() < BULK_CHANCE;
    const times = bulk ? 2 : 1;
    const needs = this.cropsOf(dish).map(crop => ({ crop, qty: dish.needs[crop]! * times }));
    const slowest = Math.max(...needs.map(n => CROP[n.crop].grow));
    const patience = (PATIENCE_BASE + slowest * PATIENCE_PER_GROW + (bulk ? PATIENCE_BULK : 0)) * buyer.patience;
    return {
      id: this.nextOrderId++, buyer, name: this.pick(buyer.names), dish, needs, bulk, patience, left: patience,
      base: Math.round(this.valueOf(dish) * times * SET_PREMIUM * buyer.pay * (bulk ? BULK_BONUS : 1)),
    };
  }

  private cropsOf(d: Dish): CropId[] { return Object.keys(d.needs) as CropId[]; }
  private valueOf(d: Dish): number {
    return this.cropsOf(d).reduce((sum, c) => sum + CROP[c].price * d.needs[c]!, 0);
  }

  private takeCrop(p: Plot): void {
    p.harvestsLeft--;
    p.composted = false;
    if (p.harvestsLeft > 0 && p.crop) {
      Object.assign(p, { state: 'growing', grown: 0, need: CROP[p.crop].regrow });
    } else {
      this.clearPlot(p);
    }
  }

  private clearPlot(p: Plot): void {
    Object.assign(p, { state: 'empty', crop: null, grown: 0, need: 0, fresh: 0, freshMax: 0, harvestsLeft: 0, composted: false });
  }

  private priceAt(crop: CropId, mult: number): number {
    const news = this.news?.crop === crop ? this.news.mult : 1;
    return Math.max(1, Math.round(CROP[crop].price * mult * news * this.priceBonus));
  }

  private freshBonus(): number { return 1 + FRESH_BONUS * this.levels.sawah; }

  private driftMarket(): void {
    this.driftIn = this.between(...MARKET_DRIFT);
    for (const c of CROPS) {
      this.market[c.id].target = this.between(0.7, 1.25);
    }
  }

  private earn(amount: number, bucket: 'setIncome' | 'tipIncome' | 'marketIncome' | 'otherIncome'): void {
    this.cash += amount;
    this.earned += amount;
    this.stats[bucket] += amount;
  }

  private between(min: number, max: number): number { return min + this.rand() * (max - min); }
  private pick<T>(list: T[]): T { return list[Math.floor(this.rand() * list.length)]; }
}
