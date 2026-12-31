import { CardId, SABOTAGE, TIMES, UpgradeId, ZONES, ZoneId } from '../fishing-data';
import { Cast, Catch, FishingEvent, FishingSim, Phase } from '../fishing-sim';
import type { FishingNet } from './net';
import type { Offer, Room, View } from './room';

/** The way to the database, or a pretend one in the tests. */
export type Shore = Pick<FishingNet, 'now' | 'cast' | 'land' | 'offers' | 'choose' | 'shoo' | 'pull'>;

/** The least time between an answer that came late and its bite, in seconds. */
const SOON = 0.4;
/** After a break this long, the line is out of the water. */
const BREAK = 1.5;
/** Seconds between two reports from a duel. */
const REPORT = 1;
/** A hand that taps fast does not stop at once. So long after the last tap, a tap does nothing, in seconds. */
const CALM = 0.45;
/** The card stays for this long after the seagull is gone, in seconds. */
const STAY = 0.9;

/** A cast of which the answer may still be on its way. */
interface Line extends Cast { id: string; scare?: number; hit?: { card: 'tangle' | 'scare'; by: number }; told?: boolean }

/**
 * The same match for the hands and the eyes, but the database picks the fish,
 * and counts. Everything starts at once on this side: a slow answer only makes
 * the bobber float a little longer, or the fish splash a little longer.
 */
export class OnlineSim extends FishingSim {
  private starts: number;
  private turn = 0;
  private deals: Offer[];
  private deaf = 0;
  private reportIn = 0;
  private reporting = false;
  /** A duel that is over, and of which nobody knows yet who has won it. */
  open: number | null = null;

  constructor(private shore: Shore, view: Pick<View, 'room' | 'me' | 'hunt'>, relaxed: boolean) {
    const plan = view.room.plan!;
    super({ relaxed, rod: view.room.players.find(m => m.s === view.me.s)?.rod, plan: { ...plan, picks: plan.picks.map(at => ({ at, offer: [] })) } });
    this.starts = view.room.starts!;
    this.deals = view.me.offers;
    this.time = (shore.now() - this.starts) / 1000;
    this.sync(view);
    if (this.time > 1) this.arriveLate(view);
  }

  /** Below zero while everybody waits for the start. */
  override get left(): number { return Math.min(this.plan.seconds, super.left); }
  override get offer(): UpgradeId[] | null { return this.deals?.[0]?.offer ?? null; }
  override get length(): number { return this.phase === 'waiting' && !(this.line as Line | null)?.id ? Infinity : super.length; }
  /** The fish is at the boat, and the database is counting. */
  get asking(): boolean { return this.phase === 'reeling' && this.reel!.progress >= 1; }

  /** The numbers of the database are the right ones. */
  sync({ room, me, hunt }: { room: Room; me: View['me']; hunt?: View['hunt'] }): void {
    const mine = room.players.find(m => m.s === me.s);
    if (!mine) return;
    this.score = mine.score; this.streak = mine.k; this.upgrades = [...mine.up];
    this.deals = me.offers;
    if (this.hunt !== null && hunt) this.hunt = hunt[me.s] ?? 0;
  }

  override press(zone?: ZoneId): void { if (this.time < 0) { this.holding = true; return; } if (this.tap() || this.time < this.deaf) { this.holding = true; return; } super.press(zone); }

  override choose(upgrade: UpgradeId): boolean {
    const deal = this.deals[0];
    if (this.phase === 'over' || !deal?.offer.includes(upgrade)) return false;
    this.deals = this.deals.slice(1);
    this.upgrades.push(upgrade);
    this.events.push({ type: 'picked', upgrade });
    void this.shore.choose(deal.i, upgrade).then(r => {
      if (r.ok) { this.upgrades = r.upgrades; this.deals = r.offers; } else if (r.why === 'value' || r.why === 'early') { this.upgrades = this.upgrades.filter(u => u !== upgrade); void this.askOffers(); }
    });
    return true;
  }

  override update(dt: number): void {
    if (this.phase === 'over') return;
    // The clock of the match is the one of the server. A phone that was asleep jumps to the right moment.
    const time = (this.shore.now() - this.starts) / 1000, away = time - this.time > BREAK;
    this.time = time - dt;
    if (away && (['casting', 'waiting', 'bite', 'reeling'] as Phase[]).includes(this.phase) && !this.asking) { this.turn++; this.streak = 0; this.bother = null; this.go('ready', { type: 'ready' }); }
    // The card waits for the end of the hunt after the seagull.
    if (this.bother && this.phase === 'reveal') this.at = Math.min(this.at, TIMES.reveal - STAY - dt);
    super.update(dt);
    this.watchBother(dt);
    if (this.fighting && (this.reportIn -= dt) <= 0) { this.reportIn = REPORT; void this.report(this.reel!.pulled, false); }
  }

  // --------------------------------------------------------------- a visitor
  private bothered(card: CardId, left: number): void { this.bother = { card, left, taps: 0, need: this.relaxed ? SABOTAGE.dodge.relaxed : SABOTAGE.dodge.taps }; }
  /** One tap against whoever is here. False when nobody is. */
  private tap(): boolean {
    const b = this.bother, line = this.line as Line;
    if (!b) return false;
    b.taps++;
    const part = (1 - SABOTAGE.dodge.keep) / b.need, scare = line.scare ?? 0;
    if (b.card === 'tangle') { this.reel?.loosen((line.knot ?? 0) * part); b.left = this.reel?.knot ?? 0; }
    else if (b.card === 'scare') { line.bite = Math.max(this.at + 0.3, line.bite - scare * part); b.left = Math.max(0, scare * (1 - part * b.taps) - this.at); }
    this.events.push({ type: 'tap', card: b.card });
    if (b.taps < b.need) return true;
    if (b.card === 'seagull') this.gull(true); else { this.bother = null; this.deaf = b.card === 'scare' ? 0 : this.time + CALM; this.events.push({ type: 'chased', card: b.card }); }
    return true;
  }
  private watchBother(dt: number): void {
    const b = this.bother;
    if (!b) return;
    if (b.card === 'seagull') { b.left -= dt; if (b.left <= 0) this.gull(false); }
    else if (b.card === 'tangle' ? this.phase !== 'reeling' || !this.reel?.knot : this.phase !== 'waiting') this.bother = null;
  }
  /** The seagull is gone: hungry, or with its share. The database keeps the points. */
  private gull(away: boolean): void {
    const { prize } = this, { id } = this.line as Line;
    this.bother = null; this.deaf = this.time + CALM;
    if (prize && !away) prize.stolen = prize.wants;
    this.events.push({ type: away ? 'chased' : 'robbed', card: 'seagull' });
    void this.shore.shoo(id, away);
  }

  // ------------------------------------------------------------------ a duel
  protected override get occupied(): boolean { return super.occupied || this.asking; }
  protected override endDuel(): void {
    const i = this.duel?.i ?? null, pulled = this.fighting ? this.reel!.pulled : null;
    super.endDuel();
    if (pulled === null) return;
    this.open = i;
    void this.report(pulled, true);
    // The others may be gone. Then the prize is paid when the time is over, and somebody has to ask for it.
    setTimeout(() => { if (this.open === i && this.phase !== 'over') void this.report(pulled, true); }, 1700);
  }
  private async report(pulled: number, done: boolean): Promise<void> {
    if (this.reporting && !done) return;
    this.reporting = true;
    await this.shore.pull(pulled, done);
    this.reporting = false;
  }

  // ------------------------------------------------------------------ a cast
  protected override cast(zone: ZoneId): void {
    const turn = ++this.turn, line: Line = { id: '', zone, hot: this.hot === zone, bite: 0, nibbles: [], tugs: [], swim: this.random(), gold: this.random(), fish: ZONES[zone].fish[0] };
    this.zone = zone;
    this.line = line;
    this.go('casting', { type: 'cast' });
    void this.shore.cast(zone).then(r => {
      if (turn !== this.turn || this.phase === 'over') return;
      if (!r.ok) { this.go('ready', { type: 'ready' }); return; }
      // Counted from the moment the bobber is in the water. The bite never comes before the answer.
      const inWater = this.phase === 'casting' ? this.at - super.length : this.at, bite = Math.max(inWater + SOON, inWater + (r.bite - this.shore.now()) / 1000);
      Object.assign(line, { id: r.cast, hot: r.hot, tugs: r.tugs, knot: r.knot, scare: r.scare, bite });
      if (r.hit === 'tangle' || r.hit === 'scare') line.hit = { card: r.hit, by: r.by ?? 0 };
      for (let t = Math.max(0, inWater) + 0.5 + this.random() * 0.5; t < bite - 0.45; t += 0.65 + this.random() * 0.6) line.nibbles.push(t);
      if (this.phase === 'waiting') this.showHit('scare');
    });
  }
  private showHit(card: 'tangle' | 'scare'): void { const line = this.line as Line; if (line.hit?.card === card && !line.told) { line.told = true; this.events.push({ type: 'hit', ...line.hit }); this.bothered(card, 0); } }

  protected override go(phase: Phase, event: FishingEvent): void {
    super.go(phase, event);
    // An answer for a line that the giant has taken comes too late.
    if (phase === 'duel') { this.reportIn = REPORT * 0.5; if (!this.held) this.turn++; }
    if (event.type === 'plop') this.showHit('scare');
    if (event.type === 'hooked') this.showHit('tangle');
  }

  /** The fish stays at the boat, splashing, until the answer is there. */
  protected override land(): void {
    const { id } = this.line as Line, { quality } = this.reel!, turn = this.turn;
    const ask = async (): Promise<void> => {
      const r = await this.shore.land(id, quality);
      if (turn !== this.turn || this.phase !== 'reeling') return;
      if (!r.ok && r.why === 'early') { setTimeout(() => void ask(), Math.min(4000, (r.wait ?? 0) + 30)); return; }
      if (!r.ok) { this.lose('wriggled'); return; }
      this.streak = r.streak;
      this.bestStreak = Math.max(this.bestStreak, r.streak);
      this.score = r.score;
      this.landed++;
      this.prize = { fish: r.fish, zone: r.zone, points: r.points, base: r.base, rare: r.rare, quality: r.quality, extras: r.extras, chest: !!r.chest, filled: r.chest === 'charge', by: r.by, wants: r.wants } satisfies Catch;
      this.log.push(this.prize);
      this.go('landing', { type: 'landing', catch: this.prize });
      if (r.by && r.wants) { this.events.push({ type: 'hit', card: 'seagull', by: r.by }); this.bothered('seagull', SABOTAGE.dodge.seconds); }
    };
    void ask();
  }

  // ---------------------------------------------------------------- timeline
  protected override openPick(): void { void this.askOffers(); }
  private async askOffers(tries = 4): Promise<void> {
    const r = await this.shore.offers();
    if (this.phase === 'over') return;
    // A clock that is a little fast asks too soon.
    if (!r.ok || !r.offers.length) { if (tries) setTimeout(() => void this.askOffers(tries - 1), 700); return; }
    this.deals = r.offers;
    this.events.push({ type: 'pick' });
  }
  /** Who has won comes from the database, a second later. */
  protected override endHunt(): void { this.hunt = null; }

  /** In the middle of a match: only what is still going on. */
  private arriveLate({ me, hunt }: Pick<View, 'me' | 'hunt'>): void {
    const deals = this.deals;
    while (this.moments.length && this.moments[0].at <= this.time) { const m = this.moments.shift()!; if (!this.plan.picks.some(p => p.at === m.at)) m.run(); }
    this.deals = deals;
    if (this.hunt !== null) this.hunt = hunt[me.s] ?? 0;
    const last = this.events.filter(e => e.type === 'hot').pop(), now: FishingEvent[] = last ? [last] : [];
    if (this.hunt !== null) now.push({ type: 'huntStart' });
    if (this.storm) now.push({ type: 'stormStart' });
    if (this.rush) now.push({ type: 'rush' });
    if (this.offer) now.push({ type: 'pick' });
    this.events = now;
  }
}
