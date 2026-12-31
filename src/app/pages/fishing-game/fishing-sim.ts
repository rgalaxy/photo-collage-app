import { CHEST, CardId, DUEL, FISH_IDS, FishId, FishRules, HOT, HUNT, Minutes, PLAIN_ROD, RELAXED, RODS, RodId, RodRules, SOLO_UPGRADES, STORM, TIMES, TUG, UPGRADES, UpgradeId, ZONES, ZoneId } from './fishing-data';
import { MatchPlan, hotAt, huntAt, offerFor, planMatch, rushAt, stormAt } from './match-plan';
import { Reel } from './reel';
import { drawFish, isRare, pointsOf, streakBonus } from './scoring';

export type Phase = 'ready' | 'casting' | 'waiting' | 'bite' | 'reeling' | 'landing' | 'reveal' | 'escaping' | 'duel' | 'over';

/** Why a catch is worth more than the fish alone. */
export type Extra = 'gold' | 'streak' | 'net' | 'hot' | 'rush';
export interface Catch { fish: FishId; zone: ZoneId; points: number; base: number; rare: boolean; quality: number; extras: Extra[]; chest: boolean;
  /** Online: the chest filled the meter instead of giving points. */
  filled?: boolean;
  /** Online: who has sent a seagull, how much it wants, and what it took. */
  by?: number; wants?: number; stolen?: number }

export type FishingEvent =
  | { type: 'cast' | 'plop' | 'nibble' | 'bite' | 'hooked' | 'warn' | 'tug' | 'tugEnd' | 'slip' | 'ready' | 'over' }
  | { type: 'landing' | 'reveal'; catch: Catch }
  | { type: 'escaping'; why: 'missed' | 'wriggled' }
  | { type: 'hot' | 'hotSoon'; zone: ZoneId }
  | { type: 'pick' } | { type: 'picked'; upgrade: UpgradeId }
  /** Online: somebody's sabotage begins to work, on this player. */
  | { type: 'hit'; card: CardId; by: number; long?: number }
  /** Online: a tap against a visitor, and how it ended. */
  | { type: 'tap' | 'chased' | 'robbed'; card: CardId }
  | { type: 'duelSoon' | 'duelStart' | 'duelEnd' | 'back' }
  | { type: 'huntStart' | 'huntWon' | 'huntLost' | 'stormStart' | 'stormEnd' | 'rush' };

/** The fish and its moments, picked when the line is cast. The screen must not look at `fish` before it is landed. */
export interface Cast { zone: ZoneId; hot: boolean; bite: number; nibbles: number[]; tugs: number[]; swim: number; gold: number; fish: FishRules; /** Seconds of tangled line. */ knot?: number }

/** Somebody's visitor that can be driven away by tapping: how many taps it needs, how many it got, and the seconds that are left. */
export interface Bother { card: CardId; need: number; taps: number; left: number }
/** What waits while a giant is on the line. */
interface Held { reel: Reel; line: Cast; at: number }

export interface MatchRules { minutes?: Minutes; relaxed?: boolean; /** Without one, the line is neither good nor bad at anything. */ rod?: RodId; random?: () => number; plan?: MatchPlan }

/**
 * A match for one player, without a picture: one line and a clock. The controls
 * are press and release, a zone, and an upgrade. In OnlineSim the database does
 * the choosing and the counting, and this keeps the timing on screen.
 */
export class FishingSim {
  readonly plan: MatchPlan;
  readonly relaxed: boolean;
  /** It does not change any more once the match has begun. */
  rod: RodId | null;
  phase: Phase = 'ready';
  /** Seconds since this phase began. */
  at = 0;
  /** Seconds since the match began. */
  time = 0;
  zone: ZoneId = 'reef';
  score = 0;
  landed = 0;
  streak = 0;
  bestStreak = 0;
  holding = false;
  reel: Reel | null = null;
  upgrades: UpgradeId[] = [];
  /** Every fish of this match, for the results. */
  log: Catch[] = [];
  /** Points landed in this hunt, or null outside one. */
  hunt: number | null = null;
  koi = 0;
  bother: Bother | null = null;
  /** The fight that is on: its number, and when it ends. */
  duel: { i: number; until: number } | null = null;
  chests = 0;

  protected random: () => number;
  protected line: Cast | null = null;
  protected prize: Catch | null = null;
  protected events: FishingEvent[] = [];
  protected moments: { at: number; run: () => void }[];
  protected offers: UpgradeId[][] = [];
  protected held: Held | null = null;

  constructor({ minutes = 3, relaxed = false, rod, random = Math.random, plan }: MatchRules = {}) {
    this.random = random;
    this.rod = rod ?? null;
    this.relaxed = relaxed;
    this.plan = plan ?? planMatch(minutes, SOLO_UPGRADES, random, true);
    this.moments = this.listMoments();
  }

  get left(): number { return Math.max(0, this.plan.seconds - this.time); }
  get hot(): ZoneId { return hotAt(this.plan, this.time); }
  get storm(): boolean { return stormAt(this.plan, this.time); }
  get rush(): boolean { return rushAt(this.plan, this.time); }
  protected get gear(): RodRules { return this.rod ? RODS[this.rod] : PLAIN_ROD; }
  get hooking(): number { return this.relaxed ? RELAXED.hook : TIMES.hook; }
  /** The cards on the table, or null. They wait until one is taken. */
  get offer(): UpgradeId[] | null { return this.offers.length ? offerFor(this.offers[0], this.upgrades, SOLO_UPGRADES) : null; }
  /** Seconds this phase lasts, where the clock decides it. */
  get length(): number {
    switch (this.phase) {
      case 'casting': return TIMES.cast;
      case 'waiting': return this.line?.bite ?? 0;
      case 'bite': return this.hooking;
      case 'landing': return this.prize?.rare ? TIMES.rareLeap : TIMES.leap;
      case 'reveal': return TIMES.reveal;
      case 'escaping': return TIMES.escape;
      default: return Infinity;
    }
  }

  // ---------------------------------------------------------------- controls
  press(zone: ZoneId = this.zone): void {
    this.holding = true;
    if (this.phase === 'ready' && this.left > 0) this.cast(zone);
    else if (this.phase === 'bite') this.hook();
    else if (this.phase === 'reveal' && this.at > 0.15) this.go('ready', { type: 'ready' });
  }
  release(): void { this.holding = false; }

  choose(upgrade: UpgradeId): boolean {
    if (this.phase === 'over' || !this.offer?.includes(upgrade)) return false;
    this.offers.shift();
    this.upgrades.push(upgrade);
    this.events.push({ type: 'picked', upgrade });
    return true;
  }

  /** Something that comes from outside. */
  tell(event: FishingEvent): void { this.events.push(event); }
  flush(): FishingEvent[] { const events = this.events; this.events = []; return events; }

  // -------------------------------------------------------------------- time
  update(dt: number): void {
    if (this.phase === 'over') return;
    this.time += dt;
    while (this.moments.length && this.time >= this.moments[0].at) this.moments.shift()!.run();
    if (this.left === 0) { this.finish(); return; }

    const before = this.at;
    this.at += dt;
    if (this.phase === 'waiting') for (const n of this.line!.nibbles) if (before < n && this.at >= n) this.events.push({ type: 'nibble' });
    if (this.duel && !this.fighting) this.joinDuel();
    if (this.phase === 'reeling' || this.phase === 'duel') { this.pull(dt); return; }
    if (this.at < this.length) return;

    switch (this.phase) {
      case 'casting': this.go('waiting', { type: 'plop' }); break;
      case 'waiting': this.go('bite', { type: 'bite' }); break;
      case 'bite': this.lose('missed'); break;
      case 'landing': this.go('reveal', { type: 'reveal', catch: this.prize! }); break;
      case 'reveal': case 'escaping': this.go('ready', { type: 'ready' }); break;
    }
  }

  /** Everything the clock brings, in order. */
  protected listMoments(): { at: number; run: () => void }[] {
    const { plan } = this, list: { at: number; run: () => void }[] = [], say = (at: number, event: FishingEvent): void => { list.push({ at, run: () => this.events.push(event) }); };
    plan.hot.forEach((zone, i) => {
      say(i * HOT.every, { type: 'hot', zone });
      if (i) say(i * HOT.every - HOT.notice, { type: 'hotSoon', zone });
    });
    for (const { at, offer } of plan.picks) list.push({ at, run: () => this.openPick(offer) });
    for (const [from, to] of plan.hunts) {
      list.push({ at: from, run: () => { this.hunt = 0; this.events.push({ type: 'huntStart' }); } });
      list.push({ at: to, run: () => this.endHunt() });
    }
    plan.duels.forEach(([from, to], i) => {
      say(from - DUEL.notice, { type: 'duelSoon' });
      list.push({ at: from, run: () => { this.duel = { i, until: to }; } });
      list.push({ at: to, run: () => this.endDuel() });
    });
    for (const [from, to] of plan.storms) { say(from, { type: 'stormStart' }); say(to, { type: 'stormEnd' }); }
    say(plan.rush, { type: 'rush' });
    return list.sort((a, b) => a.at - b.at);
  }

  protected openPick(offer: UpgradeId[]): void { this.offers.push(offer); this.events.push({ type: 'pick' }); }
  protected endHunt(): void { if (this.hunt !== null && this.hunt < HUNT.goal) this.events.push({ type: 'huntLost' }); this.hunt = null; }

  // ------------------------------------------------------------------ a duel
  get fighting(): boolean { return this.phase === 'duel'; }
  /** Whether nothing may be interrupted: a fish that is in the air, or one that is being counted. */
  protected get occupied(): boolean { return this.phase === 'landing' || this.phase === 'reveal' || this.phase === 'escaping' || this.bother?.card === 'seagull'; }
  /** The giant takes every line in the water. A fish that is on the hook already stays there, and goes on afterwards. */
  private joinDuel(): void {
    const { until, i } = this.duel!, past = this.time - until + DUEL.long;
    if (this.occupied || until - this.time < 1) return;
    this.bother = null;
    this.held = this.phase === 'reeling' && this.line && this.reel ? { reel: this.reel, line: this.line, at: this.at } : null;
    // Everybody has the same giant, so it swims the same way for all of them, and it bends every rod the same. Otherwise the rod would decide who wins.
    this.reel = new Reel({ ideal: 1, long: DUEL.long, tugs: DUEL.tugs.filter(t => t * DUEL.long > past), swimFrom: i * 0.31, goldFrom: i * 0.47, room: (this.relaxed ? RELAXED.green : 1) * (this.upgrades.includes('line') ? UPGRADES.line : 1), tug: this.relaxed ? RELAXED.tug : TUG });
    this.reel.elapsed = past;
    this.go('duel', { type: 'duelStart' });
  }
  protected endDuel(): void {
    const { held } = this, on = this.fighting;
    this.duel = null; this.held = null;
    if (!on) return;
    this.events.push({ type: 'duelEnd' });
    if (!held) { this.go('ready', { type: 'ready' }); return; }
    this.line = held.line;
    this.phase = 'reeling'; this.at = held.at; this.reel = held.reel;
    this.events.push({ type: 'back' });
  }

  protected finish(): void {
    this.reel = null; this.bother = this.duel = null;
    this.go('over', { type: 'over' });
  }

  // ------------------------------------------------------------------ a cast
  protected cast(zone: ZoneId): void {
    const { bite: [soon, late], tugs: [few, many] } = ZONES[zone], r = this.random, has = (u: UpgradeId): boolean => this.upgrades.includes(u);
    const bite = Math.max(TIMES.soonest, (soon + r() * (late - soon)) * (has('quick') ? UPGRADES.quick : 1) - this.gear.sooner), nibbles: number[] = [];
    // Nibbles are only for suspense. The last one leaves a moment of silence before the bite.
    for (let t = 0.5 + r() * 0.5; t < bite - 0.45; t += 0.65 + r() * 0.6) nibbles.push(t);
    // Tugs are spread over the catch, each somewhere in its own part of it.
    const count = few + Math.floor(r() * (many - few + 1)) + (this.storm ? STORM.tugs : 0);
    const tugs = Array.from({ length: count }, (_, i) => 0.1 + ((i + 0.25 + r() * 0.5) / count) * 0.65);
    const luck = (has('lucky') ? UPGRADES.lucky : 1) * (this.storm ? STORM.luck : 1);
    this.zone = zone;
    this.line = { zone, hot: this.hot === zone, bite, nibbles, tugs, swim: r(), gold: r(), fish: drawFish(zone, luck, r()) };
    this.go('casting', { type: 'cast' });
  }

  protected hook(): void {
    const { zone, tugs, swim, gold, knot } = this.line!;
    this.reel = new Reel({
      ideal: ZONES[zone].reel, tugs, swimFrom: swim, goldFrom: gold,
      room: (this.relaxed ? RELAXED.green : 1) * (this.upgrades.includes('line') ? UPGRADES.line : 1),
      tug: this.relaxed ? RELAXED.tug : TUG, rod: this.gear, knot,
    });
    this.go('reeling', { type: 'hooked' });
  }

  private pull(dt: number): void {
    for (const e of this.reel!.update(dt, this.holding)) {
      if (e === 'escaped') this.lose('wriggled');
      else if (e === 'caught') this.land();
      else this.events.push({ type: e });
    }
  }

  /** Counts from this moment, so a fish that is in the air at the final bell is still ours. */
  protected land(): void {
    const { fish, zone, hot } = this.line!, { quality } = this.reel!, { rush } = this;
    this.bestStreak = Math.max(this.bestStreak, ++this.streak);
    const points = pointsOf({ base: fish.points, quality, streak: this.streak, upgrades: this.upgrades, hot, rush }), extras: Extra[] = [];
    if (quality >= 0.25) extras.push('gold');
    if (streakBonus(this.streak)) extras.push('streak');
    if (this.upgrades.includes('net')) extras.push('net');
    if (hot) extras.push('hot');
    if (rush) extras.push('rush');
    this.prize = { fish: fish.id, zone, points, base: fish.points, rare: isRare(zone, fish.id), quality, extras, chest: this.random() < CHEST.chance };
    this.log.push(this.prize);
    this.landed++;
    this.score += points;
    if (this.prize.chest) { this.chests++; this.score += CHEST.points; }
    this.go('landing', { type: 'landing', catch: this.prize });
    if (huntAt(this.plan, this.time) < 0 || this.hunt === null) return;
    const before = this.hunt;
    this.hunt += points;
    if (before < HUNT.goal && this.hunt >= HUNT.goal) { this.koi++; this.score += HUNT.prize; this.events.push({ type: 'huntWon' }); }
  }

  protected lose(why: 'missed' | 'wriggled'): void {
    this.streak = 0;
    this.go('escaping', { type: 'escaping', why });
  }

  protected go(phase: Phase, event: FishingEvent): void {
    this.phase = phase;
    this.at = 0;
    if (phase !== 'reeling' && phase !== 'landing' && phase !== 'duel') this.reel = null;
    this.events.push(event);
  }
}

/** One good thing about this match. Everybody gets one. */
export type Award = 'koi' | 'rare' | 'smooth' | 'explorer' | 'streak' | 'patient';
export function awardFor(sim: Pick<FishingSim, 'koi' | 'log' | 'bestStreak'>): Award {
  const { log } = sim, clean = log.reduce((sum, c) => sum + c.quality, 0) / (log.length || 1);
  if (log.some(c => c.rare)) return 'rare';
  if (sim.koi) return 'koi';
  if (log.length >= 4 && clean >= 0.6) return 'smooth';
  if (log.length >= 3 && log.filter(c => c.zone === 'deep').length > log.length / 2) return 'explorer';
  if (sim.bestStreak >= 5) return 'streak';
  return 'patient';
}

/** How many of each species, in the order of the bay. */
export const countFish = (log: Catch[]): { fish: FishId; n: number }[] => FISH_IDS.map(fish => ({ fish, n: log.filter(c => c.fish === fish).length })).filter(c => c.n);
