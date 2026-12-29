import {
  BARN_CAPACITY, BIG_AT_ONCE, BIG_CHANCE, BIG_LAST_CALL, BONUS_CROP_CHANCE, BULK_BONUS, BULK_CHANCE, Buyer, BUYERS,
  cleanCost, CLEANER_SHARE, CLOSING_SALE, COMPOST_BOOST, CROP, CropId, CROPS, DAY_SECONDS, DAYS, Dish, DISHES,
  FEAST_BONUS, FEASTS, FIRST_BUYERS, FRESH_BONUS, GAME_SECONDS, GRID, GROW_BONUS, HAGGLE, HELPER, HelperId, HELPERS,
  LAST_CALL, MARKET_DRIFT, MARKET_FLOOD, MARKET_FLOOR, MARKET_RECOVERY, MISS_FINE, MONKEY_EVERY, MONKEY_FROM,
  MONKEY_GROUP, MONKEY_LATE, MONKEY_PATIENCE, MONKEY_TIP, MORNING_BUYERS, NEWS_A_DAY, NEWS_SECONDS, NEXT_BUYER,
  ORDER_SLOTS, PATIENCE_BASE, PATIENCE_BULK, PATIENCE_FEAST, PATIENCE_PER_GROW, PICKER_FROM, PICKER_SHARE, PLOT_PRICES,
  PRICE_BONUS, QUIET_START, RAIN_BOOST, RAIN_SECONDS, RAINS_A_DAY, RESTART_CASH, RUSH_BONUS, RUSH_SECONDS,
  SCARECROW_DELAY, SET_PREMIUM, START_CASH, STARTING_PLOTS, STREAK_MAX, STREAK_STEP, Terrace, TERRACE_BOOST,
  terraceAt, TIP_MAX, TIP_MIN, TIP_UNTIL, UPGRADE, UpgradeId, VOLCANO_DAY, VOLCANO_MARGIN, VOLCANO_WARNING,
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
  /** A big buyer's order: many kinds of crops. */
  big: boolean;
}

export interface Monkey { plot: number; left: number }

export type KebunEvent =
  | { type: 'clean'; plot: number; amount: number; helper: boolean }
  | { type: 'plant' | 'rot' | 'ripe' | 'unlock' | 'stolen'; plot: number; amount: number }
  | { type: 'monkeys'; count: number }
  | { type: 'shoo'; plot: number; amount: number; helper: boolean }
  /** `fee` is what the harvester took for it. */
  | { type: 'harvest'; plot: number; crop: CropId; amount: number; bonus: boolean; lost: number; helper: boolean; fee: number }
  | { type: 'sell'; crop: CropId; qty: number; amount: number }
  | { type: 'serve'; slot: number; order: Order; amount: number; tip: number; streak: number; helper: boolean }
  | { type: 'order'; slot: number; big: boolean }
  | { type: 'expired'; slot: number; order: Order; fine: number }
  | { type: 'upgrade'; id: UpgradeId; level: number }
  | { type: 'news'; crop: CropId; mult: number }
  | { type: 'hire'; id: HelperId }
  | { type: 'dusk' | 'evening' | 'morning'; day: number }
  /** The volcano: a warning first, then the ash falls on these plots. */
  | { type: 'rumble' }
  | { type: 'erupt'; plots: number[] }
  | { type: 'gift'; amount: number }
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

/** The day so far, for the evening's summary. */
export interface DayStats { earned: number; served: number; missed: number }

export interface RunStats {
  setIncome: number;
  tipIncome: number;
  marketIncome: number;
  otherIncome: number;
  seedSpend: number;
  landSpend: number;
  upgradeSpend: number;
  cleanSpend: number;
  /** The harvester's share of what they picked. */
  wageSpend: number;
  fines: number;
  setsServed: number;
  setsMissed: number;
  harvested: number;
  /** Crops handed to buyers, and crops sold straight from the barn. */
  soldInSets: number;
  soldFromBarn: number;
  rotted: number;
  /** Crops the volcano destroyed. */
  buried: number;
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
  /** Seconds of daylight played. Evenings do not count. */
  time = 0;
  day = 1;
  /** Between two days: the clock stands still until `startDay()`. */
  evening = false;
  over = false;
  cash = START_CASH;
  /** Everything ever earned this run; decides which crops buyers ask for. */
  earned = 0;
  streak = 0;
  plots: Plot[] = [];
  barn = Object.fromEntries(CROPS.map(c => [c.id, 0])) as Record<CropId, number>;
  /** Crops sold this run, both ways, per kind. */
  sold = Object.fromEntries(CROPS.map(c => [c.id, 0])) as Record<CropId, number>;
  levels: Record<UpgradeId, number> = { gembor: 0, bibit: 0, arit: 0, lumbung: 0, sawah: 0, kompos: 0 };
  helpers = Object.fromEntries(HELPERS.map(h => [h.id, false])) as Record<HelperId, boolean>;
  today: DayStats = { earned: 0, served: 0, missed: 0 };
  orders: (Order | null)[] = Array.from({ length: ORDER_SLOTS }, () => null);
  /** Market price multiplier per crop, and where it is drifting to. */
  market = Object.fromEntries(CROPS.map(c => [c.id, { mult: 1, target: 1 }])) as Record<
    CropId, { mult: number; target: number }
  >;
  news: { crop: CropId; mult: number; left: number } | null = null;
  rainLeft = 0;
  monkeys: Monkey[] = [];
  /** Seconds until the ash falls, while the volcano rumbles. 0 when it is quiet. */
  rumble = 0;
  events: KebunEvent[] = [];
  stats: RunStats = {
    setIncome: 0, tipIncome: 0, marketIncome: 0, otherIncome: 0, seedSpend: 0, landSpend: 0, upgradeSpend: 0, cleanSpend: 0,
    wageSpend: 0, fines: 0,
    setsServed: 0, setsMissed: 0, harvested: 0, soldInSets: 0, soldFromBarn: 0, rotted: 0, buried: 0, bestStreak: 0,
  };

  private rand: () => number;
  private orderTimers = [...FIRST_BUYERS];
  private nextOrderId = 1;
  private driftIn = 0;
  private monkeyIn: number;
  private rainAt: number[];
  private newsAt: number[];
  private eruptAt: number;
  private rushSeen = false;
  private duskSeen = 0;
  /** How long each helper has had a job waiting. */
  private jobFor = Object.fromEntries(HELPERS.map(h => [h.id, 0])) as Record<HelperId, number>;
  private bigToday = 0;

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
    this.monkeyIn = MONKEY_FROM + this.between(0, MONKEY_LATE);
    this.rainAt = this.anyTimes(RAINS_A_DAY, RAIN_SECONDS);
    this.newsAt = this.anyTimes(NEWS_A_DAY, NEWS_SECONDS);
    this.eruptAt = (VOLCANO_DAY - 1) * DAY_SECONDS + this.between(VOLCANO_MARGIN, DAY_SECONDS - VOLCANO_MARGIN);
    this.openMarket();
  }

  // ---------------------------------------------------------------- readouts
  get timeLeft(): number { return Math.max(0, GAME_SECONDS - this.time); }
  get dayLeft(): number { return Math.max(0, this.day * DAY_SECONDS - this.time); }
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

  /** The tip for serving right now: it shrinks as patience runs out, and stops at half. */
  tipFor(order: Order): number {
    const patience = order.left / order.patience;
    if (patience < TIP_UNTIL) return 0;
    const eager = (patience - TIP_UNTIL) / (1 - TIP_UNTIL);
    return Math.max(1, Math.round(this.orderPrice(order) * (TIP_MIN + (TIP_MAX - TIP_MIN) * eager)));
  }

  /** What it costs to let this buyer leave with nothing. */
  fineFor(order: Order): number {
    return Math.max(1, Math.round(order.base * this.priceBonus * MISS_FINE));
  }

  canServe(order: Order): boolean {
    return order.needs.every(n => this.barn[n.crop] >= n.qty);
  }

  /** The bad crop the cleaner is on the way to. */
  get cleanerJob(): Plot | null {
    if (!this.helpers.cleaner || this.over) return null;
    return this.plots.find(p => p.state === 'rotten' && this.cash >= this.cleanPrice(p, true)) ?? null;
  }

  /** The crop the harvester goes for: the ripe one that goes bad first. */
  get pickerJob(): Plot | null {
    if (!this.helpers.picker || this.over || this.stored >= this.capacity) return null;
    return this.plots
      .filter(p => p.state === 'ripe' && p.fresh < p.freshMax * PICKER_FROM && !this.monkeys.some(m => m.plot === p.id))
      .reduce<Plot | null>((first, p) => (first && first.fresh <= p.fresh ? first : p), null);
  }

  /** The monkey the guard goes for: the one that is about to steal. */
  get guardJob(): Monkey | null {
    if (!this.helpers.guard || this.over) return null;
    return this.monkeys.reduce<Monkey | null>((first, m) => (first && first.left <= m.left ? first : m), null);
  }

  plotPrice(plot: Plot): number {
    const sold = this.plots.filter(p => p.terrace === plot.terrace && p.state !== 'locked').length
      - STARTING_PLOTS.filter(([c, r]) => terraceAt(c, r) === plot.terrace).length;
    const prices = PLOT_PRICES[plot.terrace];
    return prices[Math.min(sold, prices.length - 1)];
  }

  cleanPrice(plot: Plot, helper = false): number {
    if (this.levels.kompos || !plot.crop) return 0;
    return Math.ceil(cleanCost(CROP[plot.crop]) * (helper ? CLEANER_SHARE : 1));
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

  /** A helper who does it takes a share of what the crop would sell for. */
  harvest(plotId: number, helper = false): Result {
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
    const fee = helper ? Math.min(this.cash, Math.max(1, Math.round(this.marketPrice(p.crop) * amount * PICKER_SHARE))) : 0;
    this.cash -= fee;
    this.stats.wageSpend += fee;
    this.events.push({
      type: 'harvest', plot: p.id, crop: p.crop, amount, bonus: bonus && amount > def.yield, lost: picked - amount, helper, fee,
    });
    this.dropMonkey(p.id);
    this.takeCrop(p);
    return OK;
  }

  clean(plotId: number, helper = false): Result {
    const p = this.plots[plotId];
    if (this.over) return no('over');
    if (p.state !== 'rotten') return no('busy');
    const cost = this.cleanPrice(p, helper);
    if (this.cash < cost) return no('cash');
    this.cash -= cost;
    this.stats.cleanSpend += cost;
    this.clearPlot(p);
    p.composted = this.levels.kompos > 0;
    this.events.push({ type: 'clean', plot: p.id, amount: cost, helper });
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

  /** Chase a monkey away; it drops a few coins as it runs, which a helper keeps. */
  shoo(plotId: number, helper = false): Result {
    if (this.over) return no('over');
    if (!this.monkeys.some(m => m.plot === plotId)) return no('busy');
    this.dropMonkey(plotId);
    const amount = helper ? 0 : MONKEY_TIP;
    if (amount) this.earn(amount, 'otherIncome');
    this.events.push({ type: 'shoo', plot: plotId, amount, helper });
    return OK;
  }

  sell(crop: CropId, qty: number): Result {
    if (this.over) return no('over');
    const n = Math.min(qty, this.barn[crop]);
    if (n <= 0) return no('missing');
    const amount = this.quote(crop, n);
    this.barn[crop] -= n;
    this.sold[crop] += n;
    this.stats.soldFromBarn += n;
    this.market[crop].mult = flooded(this.market[crop].mult, n);
    this.earn(amount, 'marketIncome');
    this.events.push({ type: 'sell', crop, qty: n, amount });
    return OK;
  }

  /** Hand over a complete set. A helper who does it keeps the tip. */
  serve(slot: number, helper = false): Result {
    const o = this.orders[slot];
    if (this.over) return no('over');
    if (!o) return no('busy');
    if (!this.canServe(o)) return no('missing');
    const amount = this.orderPrice(o);
    const tip = helper ? 0 : this.tipFor(o);
    for (const n of o.needs) {
      this.barn[n.crop] -= n.qty;
      this.sold[n.crop] += n.qty;
      this.stats.soldInSets += n.qty;
    }
    this.earn(amount, 'setIncome');
    this.earn(tip, 'tipIncome');
    this.streak++;
    this.stats.setsServed++;
    this.today.served++;
    this.stats.bestStreak = Math.max(this.stats.bestStreak, this.streak);
    this.orders[slot] = null;
    this.orderTimers[slot] = this.between(...NEXT_BUYER);
    this.events.push({ type: 'serve', slot, order: o, amount, tip, streak: this.streak, helper });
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

  hire(id: HelperId): Result {
    if (this.over) return no('over');
    if (this.helpers[id]) return no('maxed');
    const { cost } = HELPER[id];
    if (this.cash < cost) return no('cash');
    this.cash -= cost;
    this.stats.upgradeSpend += cost;
    this.helpers[id] = true;
    this.events.push({ type: 'hire', id });
    return OK;
  }

  /** The player's own decision: ends the evening and opens the market again. */
  startDay(): Result {
    if (this.over) return no('over');
    if (!this.evening) return no('busy');
    this.evening = false;
    this.day++;
    this.today = { earned: 0, served: 0, missed: 0 };
    this.orderTimers = [...MORNING_BUYERS];
    this.bigToday = 0;
    // A new market morning: yesterday's news is old and flooded prices are back.
    this.news = null;
    this.openMarket();
    this.events.push({ type: 'morning', day: this.day });
    return OK;
  }

  // ------------------------------------------------------------------- clock
  update(dt: number): void {
    if (this.over || this.evening || dt <= 0) return;
    // Small steps keep long frames (a background tab waking up) fair.
    while (dt > 0 && !this.over && !this.evening) {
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
    if (this.dayLeft <= LAST_CALL && this.duskSeen < this.day && this.day < DAYS) {
      this.duskSeen = this.day;
      this.events.push({ type: 'dusk', day: this.day });
    }
    this.stepGift();
    this.stepWeather(dt);
    this.stepPlots(dt);
    this.stepMarket(dt);
    this.stepOrders(dt);
    this.stepMonkeys(dt);
    this.stepHelpers(dt);
    this.stepVolcano(dt);
    // A hair of tolerance, because many small steps do not add up exactly.
    if (this.dayLeft > 1e-6) return;
    this.time = this.day * DAY_SECONDS;
    if (this.day === DAYS) this.finish();
    else this.nightfall();
  }

  /** Buyers go home without hard feelings, and nothing grows or rots till morning. */
  private nightfall(): void {
    this.evening = true;
    this.orders = this.orders.map(() => null);
    this.monkeys = [];
    this.rainLeft = 0;
    this.events.push({ type: 'evening', day: this.day });
  }

  private stepHelpers(dt: number): void {
    const rotten = this.cleanerJob;
    if (this.atWork('cleaner', !!rotten, dt)) this.clean(rotten!.id, true);
    const monkey = this.guardJob;
    if (this.atWork('guard', !!monkey, dt)) this.shoo(monkey!.plot, true);
    const old = this.pickerJob;
    if (this.atWork('picker', !!old, dt)) this.harvest(old!.id, true);
    // The best-paying complete order goes first.
    const ready = this.helpers.seller
      ? this.orders.filter(o => o && this.canServe(o)).sort((a, b) => this.orderPrice(b!) - this.orderPrice(a!))[0]
      : undefined;
    if (this.atWork('seller', !!ready, dt)) this.serve(this.orders.indexOf(ready!), true);
  }

  /** Counts how long a helper's job has waited; true when it is time to do it. */
  private atWork(id: HelperId, hasJob: boolean, dt: number): boolean {
    this.jobFor[id] = hasJob ? this.jobFor[id] + dt : 0;
    if (this.jobFor[id] < HELPER[id].pause) return false;
    this.jobFor[id] = 0;
    return true;
  }

  private stepWeather(dt: number): void {
    if (this.rainLeft > 0) this.rainLeft = Math.max(0, this.rainLeft - dt);
    if (this.rainAt.length && this.time >= this.rainAt[0]) {
      this.rainAt.shift();
      this.rainLeft = RAIN_SECONDS;
      this.events.push({ type: 'rain' });
    }
  }

  /** Nobody gets stuck: with nothing left to plant, grow or sell, the neighbours chip in. */
  private stepGift(): void {
    const seed = Math.min(...CROPS.map(c => c.seed));
    if (this.cash >= seed && this.plots.some(p => p.state === 'empty')) return;
    if (this.stored || this.plots.some(p => p.state === 'growing' || p.state === 'ripe')) return;
    const clean = Math.min(...this.plots.filter(p => p.state !== 'locked').map(p => this.cleanPrice(p)));
    if (this.cash >= seed + clean) return;
    const amount = seed + clean - this.cash + RESTART_CASH;
    this.earn(amount, 'otherIncome');
    this.events.push({ type: 'gift', amount });
  }

  /** A short warning, then ash buries every crop. The land and the barn are safe. */
  private stepVolcano(dt: number): void {
    if (this.time >= this.eruptAt) {
      this.eruptAt = Infinity;
      this.rumble = VOLCANO_WARNING;
      this.events.push({ type: 'rumble' });
      return;
    }
    if (!this.rumble) return;
    this.rumble = Math.max(0, this.rumble - dt);
    if (this.rumble > 1e-6) return;
    this.rumble = 0;
    const hit = this.plots.filter(p => p.crop);
    for (const p of hit) this.clearPlot(p);
    this.monkeys = [];
    this.stats.buried += hit.length;
    this.events.push({ type: 'erupt', plots: hit.map(p => p.id) });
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
          this.dropMonkey(p.id);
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
          this.today.missed++;
          const fine = Math.min(this.cash, this.fineFor(o));
          this.cash -= fine;
          this.stats.fines += fine;
          this.events.push({ type: 'expired', slot, order: o, fine });
        }
        return;
      }
      this.orderTimers[slot] -= dt;
      if (this.orderTimers[slot] <= 0 && this.dayLeft > LAST_CALL) {
        const big = this.bigBuyerNext();
        const order = (this.orders[slot] = this.makeOrder(big));
        if (order.big) this.bigToday++;
        this.events.push({ type: 'order', slot, big: order.big });
      }
    });
  }

  /** From day 3 some buyers want a big set; the day's second buyer always does. */
  private bigBuyerNext(): boolean {
    const chance = BIG_CHANCE[this.day] ?? 0;
    const here = this.orders.filter(o => o?.big).length;
    if (!chance || here >= BIG_AT_ONCE || this.dayLeft < BIG_LAST_CALL) return false;
    if (!this.bigToday) return this.orders.some(Boolean);
    return this.rand() < chance;
  }

  private stepMonkeys(dt: number): void {
    for (const m of [...this.monkeys]) {
      m.left -= dt;
      if (m.left > 0) continue;
      this.dropMonkey(m.plot);
      this.events.push({ type: 'stolen', plot: m.plot, amount: 0 });
      this.takeCrop(this.plots[m.plot]);
    }
    if (this.monkeys.length) return;
    this.monkeyIn -= dt / (1 + SCARECROW_DELAY * this.levels.sawah);
    if (this.monkeyIn > 0) return;
    const ripe = this.plots.filter(p => p.state === 'ripe' && p.fresh > MONKEY_PATIENCE);
    if (!ripe.length) return;
    this.monkeyIn = this.between(...MONKEY_EVERY[this.day]);
    const count = Math.min(ripe.length, 1 + Math.floor(this.rand() * MONKEY_GROUP[this.day]));
    for (let i = 0; i < count; i++) {
      const [plot] = ripe.splice(Math.floor(this.rand() * ripe.length), 1);
      this.monkeys.push({ plot: plot.id, left: MONKEY_PATIENCE + i * 0.6 });
    }
    this.events.push({ type: 'monkeys', count });
  }

  private dropMonkey(plotId: number): void {
    this.monkeys = this.monkeys.filter(m => m.plot !== plotId);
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
    this.monkeys = [];
    this.rainLeft = 0;
    this.over = true;
    this.events.push({ type: 'end' });
  }

  // ----------------------------------------------------------------- helpers
  private makeOrder(wantBig: boolean): Order {
    const shown = new Set(this.orders.map(o => o?.dish.id));
    const known = (list: Dish[]): Dish[] => list.filter(d => this.cropsOf(d).every(c => CROP[c].unlockAt <= this.earned));
    const feasts = wantBig ? known(FEASTS) : [];
    const big = feasts.length > 0;
    const open = big ? feasts : known(DISHES);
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

    const free = BUYERS.filter(b => !this.orders.some(o => o?.buyer.id === b.id));
    const buyer = this.pick(free.filter(b => (big ? (b.fromDay ?? Infinity) <= this.day : !b.fromDay)));
    const bulk = !big && this.time > GAME_SECONDS / 3 && this.rand() < BULK_CHANCE;
    const times = bulk ? 2 : 1;
    const needs = this.cropsOf(dish).map(crop => ({ crop, qty: dish.needs[crop]! * times }));
    const slowest = Math.max(...needs.map(n => CROP[n.crop].grow));
    const patience = (PATIENCE_BASE + slowest * PATIENCE_PER_GROW + (bulk ? PATIENCE_BULK : 0) + (big ? PATIENCE_FEAST : 0)) * buyer.patience;
    return {
      id: this.nextOrderId++, buyer, name: this.pick(buyer.names), dish, needs, bulk, big, patience, left: patience,
      base: Math.round(
        this.valueOf(dish) * times * SET_PREMIUM * buyer.pay * this.between(1 - HAGGLE, 1 + HAGGLE) * (bulk ? BULK_BONUS : 1) * (big ? FEAST_BONUS : 1),
      ),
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

  /** A new market morning: every price starts somewhere else. */
  private openMarket(): void {
    this.driftMarket();
    for (const c of CROPS) this.market[c.id].mult = this.between(0.85, 1.15);
  }

  /** Random moments for something that takes `length` seconds, over all days. */
  private anyTimes([least, most]: [number, number], length: number): number[] {
    const times: number[] = [];
    for (let day = 0; day < DAYS; day++) {
      const count = least + Math.floor(this.rand() * (most - least + 1));
      for (let i = 0; i < count; i++) {
        times.push(day * DAY_SECONDS + this.between(day ? 5 : QUIET_START, DAY_SECONDS - length));
      }
    }
    return times.sort((a, b) => a - b);
  }

  private driftMarket(): void {
    this.driftIn = this.between(...MARKET_DRIFT);
    for (const c of CROPS) {
      this.market[c.id].target = this.between(0.7, 1.25);
    }
  }

  private earn(amount: number, bucket: 'setIncome' | 'tipIncome' | 'marketIncome' | 'otherIncome'): void {
    this.cash += amount;
    this.earned += amount;
    this.today.earned += amount;
    this.stats[bucket] += amount;
  }

  private between(min: number, max: number): number { return min + this.rand() * (max - min); }
  private pick<T>(list: T[]): T { return list[Math.floor(this.rand() * list.length)]; }
}
