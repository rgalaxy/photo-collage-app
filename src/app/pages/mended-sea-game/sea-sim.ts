import type { IronKind } from './art/iron';
import type { PotKind } from './art/fish-models';
import {
  CHAPTER_SECONDS, COINS_PER_POINT, COIN_REST, COLLECTION_BONUS, CRACK_SECONDS, CoinKind, FEED_COST, FULL_PRICE_COUNT, FishKind, GAME_SECONDS, GROW_AT, IRON,
  MASTER_FROM, MAX_DRAGONS, MAX_DROPS, MAX_SEAMS, MEND_FROM, NIBBLE_REACH, PECKISH, SEAM_BONUS, SHOP_FISH, SIZE_VALUE, SPECIES, START_FISH, START_MONEY, TANK_LIMIT,
  TOOLS, ToolId, WARN_SECONDS, WAVES, coinKind,
} from './sea-data';

/** The rules of the sea. No drawing in here, so it can be tested and balanced on its own. */

export interface Bounds { half: number; floor: number; surface: number }

export interface Fish {
  id: number; kind: FishKind;
  x: number; y: number; z: number; vx: number; vy: number;
  goalX: number; goalY: number; think: number;
  size: 0 | 1 | 2; meals: number;
  /** Seconds of food left. */
  fed: number;
  /** 0 is whole, 1 is in pieces. */
  crack: number; seams: number;
  coinIn: number; safe: number;
  /** Puffer: how blown up it is. */
  puff: number;
  /** Koi: seconds until it is a dragon, 0 when it is not changing. */
  rising: number;
  strikeIn: number; age: number;
}

export interface Drop { id: number; x: number; y: number; z: number; vy: number; rest: number }
export interface Coin { id: number; kind: CoinKind; value: number; x: number; y: number; z: number; vx: number; vy: number; rest: number; age: number }

export interface Iron {
  id: number; kind: IronKind; x: number; y: number; vx: number; vy: number; face: 1 | -1;
  hp: number; maxHp: number; time: number; bounty: number;
  mode: 'arrive' | 'hunt' | 'aim' | 'strike' | 'reel' | 'leave';
  modeTime: number; goalX: number; goalY: number; target: number; loot: number;
}

export interface Hermit { id: number; x: number; face: 1 | -1; moving: boolean }

export type SeaEvent =
  | { type: 'drop'; x: number; y: number }
  /** `early`: it was cracked, but not far enough yet to leave gold. */
  | { type: 'eat'; fish: Fish; early: boolean; drop: Drop }
  | { type: 'grow'; fish: Fish }
  | { type: 'mend'; fish: Fish; master: boolean; bonus: number }
  | { type: 'hungry'; fish: Fish }
  | { type: 'shatter'; fish: Fish; by: 'hunger' | 'iron' }
  | { type: 'coin'; coin: Coin }
  | { type: 'collect'; coin: Coin; by: 'hand' | 'hermit' }
  | { type: 'lost'; coin: Coin; by: 'time' | 'kettle' }
  | { type: 'buy'; fish: Fish }
  | { type: 'tool'; tool: ToolId; level: number }
  | { type: 'refuse'; why: 'money' | 'full' | 'drops' | 'max'; what?: FishKind | ToolId }
  | { type: 'warn'; who: IronKind[] }
  | { type: 'arrive'; iron: Iron }
  | { type: 'aim'; iron: Iron }
  | { type: 'hit'; iron: Iron; x: number; y: number; by: 'hand' | 'dragon' | 'spines' }
  | { type: 'bite'; iron: Iron; fish: Fish }
  | { type: 'slain'; iron: Iron }
  | { type: 'left'; iron: Iron }
  | { type: 'rise'; fish: Fish }
  | { type: 'dragon'; fish: Fish }
  | { type: 'chapter'; index: number }
  | { type: 'end' };

export interface Appraisal {
  score: number;
  fish: { kind: FishKind; count: number; seams: number; value: number }[];
  collection: number;
  coins: number;
}

export interface SeaStats { mends: number; masters: number; lost: number; dragons: number; slain: number; earned: number; bestFish: number }

const RISE_SECONDS = 3;
const dist = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(ax - bx, ay - by);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export class SeaSim {
  time = 0;
  money = START_MONEY;
  fish: Fish[] = [];
  drops: Drop[] = [];
  coins: Coin[] = [];
  iron: Iron[] = [];
  hermits: Hermit[] = [];
  tools: Record<ToolId, number> = { brush: 0, mallet: 0, hermit: 0 };
  stats: SeaStats = { mends: 0, masters: 0, lost: 0, dragons: 0, slain: 0, earned: 0, bestFish: 0 };
  over = false;
  events: SeaEvent[] = [];
  private nextId = 1;
  private wave = 0;
  private warned = false;

  constructor(public bounds: Bounds = { half: 9.5, floor: -4.2, surface: 4.8 }, private rand: () => number = Math.random) {
    for (let i = 0; i < START_FISH; i++) {
      const f = this.addFish('goldfish', (i ? 1 : -1) * bounds.half * 0.25, 0.5 - i);
      f.fed = SPECIES.goldfish.fed * (0.62 + 0.1 * i);
    }
  }

  get left(): number { return Math.max(0, GAME_SECONDS - this.time); }
  /** Dragons in the sea, counting the ones still changing. */
  get dragons(): number { return this.fish.filter(f => f.kind === 'dragon' || f.rising > 0).length; }
  get chapter(): number { return Math.min(4, Math.floor(this.time / CHAPTER_SECONDS)); }

  /** Take everything that happened since the last call. */
  flush(): SeaEvent[] { const e = this.events; this.events = []; return e; }

  // ------------------------------------------------------------------ player
  buyFish(kind: PotKind): boolean {
    const cost = SPECIES[kind].cost;
    if (this.money < cost) return this.refuse('money', kind);
    if (this.fish.length >= TANK_LIMIT) return this.refuse('full', kind);
    this.money -= cost;
    const f = this.addFish(kind, (this.rand() - 0.5) * this.bounds.half * 1.3, this.bounds.surface + 1.2);
    f.goalY = this.bounds.surface - 2 - this.rand() * 3;
    f.vy = -4;
    this.events.push({ type: 'buy', fish: f });
    return true;
  }

  toolCost(id: ToolId): number | null { return TOOLS[id].costs[this.tools[id]] ?? null; }

  buyTool(id: ToolId): boolean {
    const cost = this.toolCost(id);
    if (cost === null) return this.refuse('max', id);
    if (this.money < cost) return this.refuse('money', id);
    this.money -= cost;
    this.tools[id]++;
    if (id === 'hermit') this.hermits.push({ id: this.nextId++, x: (this.rand() - 0.5) * this.bounds.half, face: 1, moving: false });
    this.events.push({ type: 'tool', tool: id, level: this.tools[id] });
    return true;
  }

  /** Let gold drip into the water. A wider brush gives more drops for the same price. */
  feed(x: number, y: number): boolean {
    if (this.over) return false;
    if (this.money < FEED_COST) return this.refuse('money');
    if (this.drops.length >= MAX_DROPS) return this.refuse('drops');
    this.money -= FEED_COST;
    const n = 1 + this.tools.brush;
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : (i - (n - 1) / 2) * 0.75;
      this.drops.push({
        id: this.nextId++, x: clamp(x + off, -this.bounds.half + 0.3, this.bounds.half - 0.3), y: Math.min(y, this.bounds.surface), z: 0.4, vy: -0.3 - Math.abs(off) * 0.25, rest: 0,
      });
    }
    this.events.push({ type: 'drop', x, y });
    return true;
  }

  /** The iron creature under a point, if any. */
  ironAt(x: number, y: number, slack = 0.35): Iron | null {
    let best: Iron | null = null, near = Infinity;
    for (const e of this.iron) {
      const d = dist(x, (y - e.y) * (e.kind === 'bell' ? 1 : 1.25) + e.y, e.x, e.y);
      if (d < IRON[e.kind].reach + slack && d < near) { near = d; best = e; }
    }
    return best;
  }

  strike(e: Iron, x: number, y: number): void {
    const power = 1 + this.tools.mallet;
    if (e.kind !== 'kettle') {
      const push = e.kind === 'bell' ? 0.35 : 1.5;
      const d = Math.max(0.3, dist(e.x, e.y, x, y));
      e.vx += ((e.x - x) / d) * push;
      e.vy += ((e.y - y) / d) * push * 0.6;
    }
    this.hurt(e, power, x, y, 'hand');
  }

  /** Pick up every coin near a point. Returns how many. */
  collect(x: number, y: number, radius: number): number {
    let n = 0;
    for (const c of this.coins.filter(q => dist(x, y, q.x, q.y) < radius)) { this.take(c, 'hand'); n++; }
    return n;
  }

  // ------------------------------------------------------------------- clock
  update(dt: number): void {
    if (this.over) return;
    // Small steps keep the rules the same at any frame rate.
    for (let left = Math.min(dt, 0.5); left > 0 && !this.over; left -= 0.05) this.step(Math.min(left, 0.05));
  }

  private step(dt: number): void {
    const before = this.chapter;
    this.time += dt;
    if (this.chapter !== before) this.events.push({ type: 'chapter', index: this.chapter });
    this.moveWaves();
    this.moveDrops(dt);
    for (const f of [...this.fish]) this.moveFish(f, dt);
    this.moveCoins(dt);
    this.moveHermits(dt);
    for (const e of [...this.iron]) this.moveIron(e, dt);
    if (this.time >= GAME_SECONDS) this.finish();
  }

  private finish(): void {
    this.over = true;
    this.time = GAME_SECONDS;
    for (const c of [...this.coins]) this.take(c, 'hand');
    // A koi caught in the middle of the change gets to finish it.
    for (const f of [...this.fish]) if (f.rising > 0) this.becomeDragon(f);
    this.events.push({ type: 'end' });
  }

  /** Fish swim about and nothing else happens: for the title screen and the finale. */
  drift(dt: number, left = -this.bounds.half): void {
    this.time += dt;
    for (const f of this.fish) {
      f.fed = SPECIES[f.kind].fed; f.crack = 0; f.coinIn = 9;
      if (f.goalX < left) f.goalX = left + this.rand() * (this.bounds.half * 0.85 - left);
      this.moveFish(f, dt);
    }
  }

  /** Put a finished fish straight into the water. */
  place(kind: FishKind, x: number, y: number, size: 0 | 1 | 2, seams: number): Fish {
    const f = this.addFish(kind, x, y);
    f.size = size; f.seams = seams; f.age = 9;
    return f;
  }

  // -------------------------------------------------------------------- fish
  private addFish(kind: FishKind, x: number, y: number): Fish {
    const s = SPECIES[kind];
    const f: Fish = {
      id: this.nextId++, kind, x, y, z: (this.rand() - 0.5) * 3, vx: this.rand() > 0.5 ? 1 : -1, vy: 0, goalX: x, goalY: y, think: 0.8 + this.rand(),
      size: kind === 'dragon' ? 2 : 0, meals: 0, fed: s.fed * (PECKISH + 0.03), crack: 0, seams: 0, coinIn: s.every * (0.5 + this.rand() * 0.5), safe: 1, puff: 0, rising: 0, strikeIn: 1, age: 0,
    };
    this.fish.push(f);
    return f;
  }

  private moveFish(f: Fish, dt: number): void {
    const s = SPECIES[f.kind];
    f.age += dt;
    f.safe = Math.max(0, f.safe - dt);
    if (f.rising > 0) {
      f.rising -= dt;
      f.vx *= 1 - dt * 2;
      f.vy += (0.8 - f.vy) * dt * 2;
      f.x += f.vx * dt; f.y = Math.min(f.y + f.vy * dt, this.bounds.surface - 1.5);
      if (f.rising <= 0) this.becomeDragon(f);
      return;
    }

    // Hunger, then cracks, then pieces.
    if (f.kind !== 'dragon') {
      const wasFed = f.fed > 0;
      f.fed -= dt;
      if (f.fed <= 0) {
        f.fed = 0;
        if (wasFed) this.events.push({ type: 'hungry', fish: f });
        f.crack += dt / CRACK_SECONDS;
        if (f.crack >= 1) return this.shatter(f, 'hunger');
      }
    }

    // Coins only come from whole, contented pots.
    if (f.crack === 0 || f.kind === 'dragon') {
      f.coinIn -= dt;
      if (f.coinIn <= 0) {
        f.coinIn = s.every * (0.85 + this.rand() * 0.3);
        this.addCoin(s.coins[f.size], f.x, f.y);
      }
    }

    // Where to swim.
    let speed = s.speed, urgency = 1.6;
    const food = this.wants(f) ? this.nearestDrop(f) : null;
    if (food) {
      f.goalX = food.x; f.goalY = food.y;
      speed *= 1.7 + f.crack * 0.9; urgency = 4.5;
      if (dist(f.x, f.y, food.x, food.y) < 0.55 + 0.17 * f.size) this.eat(f, food);
    } else if (f.kind === 'dragon' && this.iron.length) {
      const e = this.iron.reduce((a, b) => (dist(f.x, f.y, a.x, a.y) < dist(f.x, f.y, b.x, b.y) ? a : b));
      f.goalX = e.x; f.goalY = e.y; speed *= 1.7; urgency = 3;
      f.strikeIn -= dt;
      if (f.strikeIn <= 0 && dist(f.x, f.y, e.x, e.y) < IRON[e.kind].reach + 0.8) { f.strikeIn = 1.1; this.hurt(e, 4, e.x, e.y, 'dragon'); f.think = 0; }
    } else {
      f.think -= dt;
      const lure = this.iron.find(e => e.kind === 'bell' && e.mode !== 'leave' && e.mode !== 'arrive');
      if (lure && f.kind !== 'dragon' && dist(f.x, f.y, lure.x + lure.face * 2.9, lure.y + 0.8) < 6.5) {
        // Nobody can resist a lantern.
        f.goalX = lure.x + lure.face * 2.9; f.goalY = lure.y + 0.8; speed *= 0.62;
      } else if (f.think <= 0 || dist(f.x, f.y, f.goalX, f.goalY) < 0.5) this.wander(f);
    }
    const dx = f.goalX - f.x, dy = f.goalY - f.y, d = Math.hypot(dx, dy) || 1;
    const slow = Math.min(1, d / 1.2);
    f.vx += ((dx / d) * speed * slow - f.vx) * Math.min(1, dt * urgency);
    f.vy += ((dy / d) * speed * slow * 0.8 - f.vy) * Math.min(1, dt * urgency);
    // Porcelain keeps a polite distance.
    if (!food) for (const o of this.fish) {
      if (o === f || o.kind === 'dragon') continue;
      const gap = dist(f.x, f.y, o.x, o.y), room = 1.5 + 0.35 * f.size;
      if (gap < room) { const k = ((room - gap) / room) * 5 * dt / Math.max(gap, 0.1); f.vx += (f.x - o.x) * k; f.vy += (f.y - o.y) * k; }
    }
    const { half, floor, surface } = this.bounds;
    f.x = clamp(f.x + f.vx * dt, -half + 0.6, half - 0.6);
    f.y += f.vy * dt;
    if (f.age > 1.5) f.y = clamp(f.y, floor + 0.5, surface - 0.4);
    f.puff = Math.max(0, f.puff - dt * 0.7);
  }

  private wander(f: Fish): void {
    const { half, floor, surface } = this.bounds;
    f.think = 3 + this.rand() * 4;
    f.goalX = (this.rand() * 2 - 1) * (half - 1.1);
    f.goalY = floor + 1.3 + this.rand() * (surface - floor - 2.4);
  }

  /** Is it looking for food? */
  wants(f: Fish): boolean {
    if (f.kind === 'dragon' || f.rising > 0) return false;
    // Young fish snack to grow. A grown one waits until it is starving, so a stray drop never costs it its crack.
    return f.crack > 0 || f.fed <= (f.size < 2 ? SPECIES[f.kind].fed * PECKISH : 0);
  }

  /** How far a drop is for a fish. A cracked one reaches twice as far, and before its ring shows a grown one only takes what falls right by it. */
  private pull(f: Fish, d: Drop): number {
    const q = dist(f.x, f.y, d.x, d.y);
    if (f.crack >= MEND_FROM) return q / 2;
    return f.size === 2 && q > NIBBLE_REACH ? Infinity : q;
  }

  /** Each drop belongs to the hungry fish closest to it, so you choose who eats by where you tap. */
  private nearestDrop(f: Fish): Drop | null {
    let best: Drop | null = null, near = Infinity;
    for (const d of this.drops) {
      const q = this.pull(f, d);
      if (q >= near || this.fish.some(o => o !== f && this.wants(o) && this.pull(o, d) < q)) continue;
      near = q; best = d;
    }
    return best;
  }

  private eat(f: Fish, drop: Drop): void {
    this.drops.splice(this.drops.indexOf(drop), 1);
    f.fed = SPECIES[f.kind].fed;
    f.think = 0;
    const crack = f.crack;
    f.crack = 0;
    f.meals++;
    this.events.push({ type: 'eat', fish: f, early: crack > 0 && crack < MEND_FROM, drop });
    if (f.size < 2 && f.meals >= GROW_AT[f.size]) { f.size++; this.events.push({ type: 'grow', fish: f }); }
    if (crack < MEND_FROM) return;
    const master = crack >= MASTER_FROM;
    this.stats.mends++;
    if (f.seams < MAX_SEAMS) f.seams++;
    const bonus = master ? Math.round(SPECIES[f.kind].cost * 0.25) : 0;
    if (master) { this.stats.masters++; this.money += bonus; this.stats.earned += bonus; }
    f.safe = 2;
    this.events.push({ type: 'mend', fish: f, master, bonus });
    if (f.kind === 'koi' && f.seams === MAX_SEAMS && this.dragons < MAX_DRAGONS) { f.rising = RISE_SECONDS; this.events.push({ type: 'rise', fish: f }); }
  }

  private becomeDragon(koi: Fish): void {
    this.fish.splice(this.fish.indexOf(koi), 1);
    const d = this.addFish('dragon', koi.x, koi.y);
    d.vx = koi.vx >= 0 ? 2 : -2; d.vy = 1.5; d.seams = MAX_SEAMS; d.crack = 0;
    this.stats.dragons++;
    this.events.push({ type: 'dragon', fish: d });
  }

  private shatter(f: Fish, by: 'hunger' | 'iron'): void {
    this.fish.splice(this.fish.indexOf(f), 1);
    this.stats.lost++;
    this.events.push({ type: 'shatter', fish: f, by });
  }

  // --------------------------------------------------------- drops and coins
  private moveDrops(dt: number): void {
    for (const d of [...this.drops]) {
      if (d.y > this.bounds.floor + 0.12) { d.vy += (-1.15 - d.vy) * dt * 2; d.y += d.vy * dt; d.x += Math.sin(this.time * 2 + d.id) * dt * 0.12; }
      else { d.rest += dt; if (d.rest > 2.5) this.drops.splice(this.drops.indexOf(d), 1); }
    }
  }

  private addCoin(value: number, x: number, y: number, vx = 0, vy = 0): void {
    const coin: Coin = { id: this.nextId++, kind: coinKind(value), value, x, y, z: 0.6 + this.rand() * 0.9, vx, vy, rest: 0, age: 0 };
    this.coins.push(coin);
    this.events.push({ type: 'coin', coin });
  }

  private moveCoins(dt: number): void {
    const { floor, half } = this.bounds;
    for (const c of [...this.coins]) {
      c.age += dt;
      if (c.y > floor) {
        c.vx *= 1 - dt * 1.4; c.vy += (-1.25 - c.vy) * dt * 1.8;
        c.x = clamp(c.x + c.vx * dt, -half + 0.3, half - 0.3); c.y = Math.max(floor, c.y + c.vy * dt);
      } else {
        c.rest += dt;
        if (c.rest > COIN_REST) { this.coins.splice(this.coins.indexOf(c), 1); this.events.push({ type: 'lost', coin: c, by: 'time' }); }
      }
    }
  }

  private take(c: Coin, by: 'hand' | 'hermit'): void {
    this.coins.splice(this.coins.indexOf(c), 1);
    this.money += c.value;
    this.stats.earned += c.value;
    this.events.push({ type: 'collect', coin: c, by });
  }

  private moveHermits(dt: number): void {
    const { floor } = this.bounds;
    const taken = new Set<number>();
    for (const h of this.hermits) {
      const low = this.coins.filter(c => c.y < floor + 2.2 && !taken.has(c.id));
      h.moving = false;
      if (!low.length) continue;
      const c = low.reduce((a, b) => (Math.abs(a.x - h.x) < Math.abs(b.x - h.x) ? a : b));
      taken.add(c.id);
      const dx = c.x - h.x;
      if (Math.abs(dx) > 0.12) { h.face = dx > 0 ? 1 : -1; h.x += Math.sign(dx) * Math.min(Math.abs(dx), 2.3 * dt); h.moving = true; }
      if (Math.abs(c.x - h.x) < 0.45 && c.y < floor + 0.55) this.take(c, 'hermit');
    }
  }

  // -------------------------------------------------------------------- iron
  private moveWaves(): void {
    const w = WAVES[this.wave];
    if (!w) return;
    if (!this.warned && this.time >= w.at - WARN_SECONDS) { this.warned = true; this.events.push({ type: 'warn', who: w.who }); }
    if (this.time < w.at) return;
    w.who.forEach((kind, i) => this.addIron(kind, w.tough, i));
    this.wave++;
    this.warned = false;
  }

  private addIron(kind: IronKind, tough: number, i: number): void {
    const spec = IRON[kind], { half, floor, surface } = this.bounds;
    const side = (i % 2 ? -1 : 1) * (this.rand() > 0.5 ? 1 : -1);
    const y = kind === 'kettle' ? floor : floor + (surface - floor) * (kind === 'bell' ? 0.5 : 0.35 + this.rand() * 0.4);
    const hp = Math.round(spec.hp * tough);
    const e: Iron = {
      id: this.nextId++, kind, x: side * (half + 3.4), y, vx: 0, vy: 0, face: side > 0 ? -1 : 1, hp, maxHp: hp, time: 0, bounty: Math.round(spec.bounty * tough),
      mode: 'arrive', modeTime: 0, goalX: side * half * (kind === 'bell' ? 0.62 : 0.55), goalY: y, target: 0, loot: 0,
    };
    this.iron.push(e);
    this.events.push({ type: 'arrive', iron: e });
  }

  private setMode(e: Iron, mode: Iron['mode']): void { e.mode = mode; e.modeTime = 0; }

  private moveIron(e: Iron, dt: number): void {
    const spec = IRON[e.kind], { half, floor, surface } = this.bounds;
    e.time += dt; e.modeTime += dt;
    if (e.time > spec.stay && e.mode !== 'leave' && e.mode !== 'strike') this.setMode(e, 'leave');
    if (e.mode === 'leave' && Math.abs(e.x) > half + 3.2 && e.modeTime > 0.5) {
      this.iron.splice(this.iron.indexOf(e), 1);
      this.events.push({ type: 'left', iron: e });
      return;
    }
    if (e.kind === 'kettle') return this.moveKettle(e, dt);

    let speed = e.kind === 'bell' ? 0.9 : 2.0, grip = 1.8;
    if (e.mode === 'arrive') {
      speed = e.kind === 'bell' ? 2 : 3;
      if (Math.abs(e.x - e.goalX) < 0.6 || e.modeTime > 6) this.setMode(e, 'hunt');
    } else if (e.mode === 'leave') {
      speed = 3.4; e.goalX = (e.x >= 0 ? 1 : -1) * (half + 5); e.goalY = e.y;
    } else if (e.kind === 'bell') this.moveBell(e);
    else {
      const prey = this.fish.find(f => f.id === e.target && f.rising <= 0) ?? this.pickPrey(e);
      if (e.mode === 'reel') { grip = 0.6; speed = 0.4; if (e.modeTime > 1.1) this.setMode(e, 'hunt'); }
      else if (e.mode === 'hunt') {
        if (prey) { e.goalX = prey.x - Math.sign(prey.x - e.x || 1) * 2.7; e.goalY = prey.y; if (Math.abs(prey.x - e.x) < 4.2 && Math.abs(prey.y - e.y) < 0.8 && e.modeTime > 1.6) { this.setMode(e, 'aim'); this.events.push({ type: 'aim', iron: e }); } }
        else if (e.modeTime > 3) { this.setMode(e, 'hunt'); e.goalX = (this.rand() - 0.5) * half * 1.4; e.goalY = floor + 1.5 + this.rand() * (surface - floor - 3); }
      } else if (e.mode === 'aim') {
        speed = 0.15; grip = 5;
        if (prey) { e.face = prey.x > e.x ? 1 : -1; e.goalX = prey.x; e.goalY = prey.y; }
        if (e.modeTime > 0.85) { this.setMode(e, 'strike'); const d = Math.max(0.5, dist(e.x, e.y, e.goalX, e.goalY)); e.vx = ((e.goalX - e.x) / d) * 11; e.vy = ((e.goalY - e.y) / d) * 11; }
      } else if (e.mode === 'strike') {
        speed = 0; grip = 1.5;
        const nose = e.x + e.face * 1.4;
        const victim = this.fish.find(f => f.kind !== 'dragon' && f.rising <= 0 && f.safe <= 0 && dist(f.x, f.y, nose, e.y) < 1.05);
        if (victim) this.bite(e, victim);
        else if (e.modeTime > 0.7) this.setMode(e, 'hunt');
      }
    }
    const dx = e.goalX - e.x, dy = e.goalY - e.y, d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 1.5);
    e.vx += ((dx / d) * speed * k - e.vx) * Math.min(1, dt * grip);
    e.vy += ((dy / d) * speed * k - e.vy) * Math.min(1, dt * grip);
    e.x += e.vx * dt;
    e.y = clamp(e.y + e.vy * dt, floor + (e.kind === 'bell' ? 2 : 0.8), surface - (e.kind === 'bell' ? 2.4 : 0.6));
    if (e.mode === 'hunt' || e.mode === 'leave' || e.mode === 'arrive') {
      const look = e.mode === 'hunt' && e.kind === 'hammerhead' ? this.fish.find(f => f.id === e.target)?.x ?? e.goalX : e.goalX;
      if (e.kind === 'bell' && e.mode === 'hunt') e.face = e.x > 0 ? -1 : 1;
      else if (Math.abs(look - e.x) > 0.4) e.face = look > e.x ? 1 : -1;
    }
  }

  private pickPrey(e: Iron): Fish | undefined {
    const all = this.fish.filter(f => f.kind !== 'dragon' && f.rising <= 0);
    if (!all.length) return undefined;
    const f = all.reduce((a, b) => (dist(a.x, a.y, e.x, e.y) < dist(b.x, b.y, e.x, e.y) ? a : b));
    e.target = f.id;
    return f;
  }

  private bite(e: Iron, f: Fish): void {
    const spines = f.kind === 'puffer';
    f.crack += IRON[e.kind].bite * (spines ? 0.35 : 1);
    f.fed = Math.min(f.fed, SPECIES[f.kind].fed * PECKISH - 0.1);
    f.safe = 1.6;
    f.vx = e.face * 5; f.vy = 1.5;
    e.target = 0;
    e.vx = -e.face * 3; e.vy = 0.8;
    this.setMode(e, 'reel');
    this.events.push({ type: 'bite', iron: e, fish: f });
    if (f.crack >= 1) this.shatter(f, 'iron');
    if (spines) { f.puff = 1; this.hurt(e, 5, f.x, f.y, 'spines'); }
  }

  private moveBell(e: Iron): void {
    const { half } = this.bounds;
    e.goalX = Math.sign(e.x || 1) * half * 0.55 + Math.sin(e.time * 0.35) * 1.2;
    e.goalY = (this.bounds.floor + this.bounds.surface) / 2 + Math.sin(e.time * 0.5) * 1.1;
    const mouthX = e.x + e.face * 1.9;
    if (e.mode === 'hunt' && e.modeTime > 2.4 && this.fish.some(f => f.kind !== 'dragon' && dist(f.x, f.y, mouthX + e.face, e.y + 0.4) < 2)) { this.setMode(e, 'aim'); this.events.push({ type: 'aim', iron: e }); }
    else if (e.mode === 'aim' && e.modeTime > 1.05) { this.setMode(e, 'strike'); e.vx = e.face * 5.5; }
    else if (e.mode === 'strike') {
      for (const f of [...this.fish]) {
        if (f.kind === 'dragon' || f.rising > 0 || f.safe > 0 || dist(f.x, f.y, mouthX, e.y) > 1.7) continue;
        f.crack += IRON.bell.bite * (f.kind === 'puffer' ? 0.5 : 1);
        f.fed = Math.min(f.fed, SPECIES[f.kind].fed * PECKISH - 0.1);
        f.safe = 2; f.vx = e.face * 6; f.vy = 2;
        this.events.push({ type: 'bite', iron: e, fish: f });
        if (f.crack >= 1) this.shatter(f, 'iron');
      }
      if (e.modeTime > 0.5) this.setMode(e, 'hunt');
    }
  }

  private moveKettle(e: Iron, dt: number): void {
    const { floor, half } = this.bounds;
    e.y = floor;
    let speed = 1.5;
    if (e.mode === 'arrive' && e.modeTime > 1.2) this.setMode(e, 'hunt');
    if (e.mode === 'leave') { speed = 2.8; e.goalX = (e.x >= 0 ? 1 : -1) * (half + 5); }
    else if (e.mode === 'reel') { speed = 0; if (e.modeTime > 0.45) this.setMode(e, 'hunt'); }
    else {
      const low = this.coins.filter(c => c.y < floor + 1.6);
      if (low.length) {
        const c = low.reduce((a, b) => (Math.abs(a.x - e.x) < Math.abs(b.x - e.x) ? a : b));
        e.goalX = c.x;
        if (Math.abs(c.x - e.x) < 0.7 && c.y < floor + 0.9) {
          this.coins.splice(this.coins.indexOf(c), 1);
          e.loot += c.value;
          this.events.push({ type: 'lost', coin: c, by: 'kettle' });
        }
      } else if (Math.abs(e.goalX - e.x) < 0.3) e.goalX = (this.rand() - 0.5) * half * 1.5;
    }
    const dx = e.goalX - e.x;
    e.vx = Math.abs(dx) > 0.1 ? Math.sign(dx) * speed : 0;
    if (Math.abs(dx) > 0.4) e.face = dx > 0 ? 1 : -1;
    e.x += e.vx * dt;
  }

  private hurt(e: Iron, power: number, x: number, y: number, by: 'hand' | 'dragon' | 'spines'): void {
    e.hp -= power;
    this.events.push({ type: 'hit', iron: e, x, y, by });
    if (e.kind === 'kettle' && e.mode !== 'leave') this.setMode(e, 'reel');
    // A good knock breaks its aim.
    if (e.kind === 'hammerhead' && e.mode === 'aim' && by === 'hand' && this.rand() < 0.3) this.setMode(e, 'reel');
    if (e.hp > 0) return;
    this.iron.splice(this.iron.indexOf(e), 1);
    this.stats.slain++;
    this.events.push({ type: 'slain', iron: e });
    const total = e.bounty + e.loot, n = e.kind === 'bell' ? 8 : 4;
    for (let i = 0; i < n; i++) this.addCoin(Math.round(total / n), e.x, e.y + 0.3, (this.rand() - 0.5) * 6, 1 + this.rand() * 4);
  }

  // --------------------------------------------------------------- appraisal
  static valueOf(f: Pick<Fish, 'kind' | 'size' | 'seams'>): number {
    if (f.kind === 'dragon') return SPECIES.dragon.value;
    return Math.round(SPECIES[f.kind].value * SIZE_VALUE[f.size] * (1 + SEAM_BONUS * f.seams));
  }

  /** The best ones go for full price, the rest of the same kind for half. */
  private static priceOf(all: Fish[]): number {
    return all.map(SeaSim.valueOf).sort((a, b) => b - a).reduce((n, v, i) => n + (i < FULL_PRICE_COUNT ? v : Math.round(v / 2)), 0);
  }

  appraise(): Appraisal {
    const kinds: FishKind[] = ['dragon', 'koi', 'moonfish', 'puffer', 'goldfish'];
    const fish = kinds.map(kind => {
      const all = this.fish.filter(f => f.kind === kind);
      return { kind, count: all.length, seams: kind === 'dragon' ? 0 : all.reduce((n, f) => n + f.seams, 0), value: SeaSim.priceOf(all) };
    }).filter(l => l.count > 0);
    const sum = fish.reduce((n, l) => n + l.value, 0);
    // One of every kind. A koi that became a dragon still counts as the koi.
    const has = (k: FishKind): boolean => fish.some(l => l.kind === k);
    const full = SHOP_FISH.every(k => has(k) || (k === 'koi' && has('dragon')));
    const collection = full ? Math.round(sum * COLLECTION_BONUS) : 0;
    const coins = Math.floor(this.money / COINS_PER_POINT);
    this.stats.bestFish = Math.max(0, ...this.fish.map(SeaSim.valueOf));
    return { score: sum + collection + coins, fish, collection, coins };
  }

  private refuse(why: 'money' | 'full' | 'drops' | 'max', what?: FishKind | ToolId): boolean {
    this.events.push({ type: 'refuse', why, what });
    return false;
  }
}
