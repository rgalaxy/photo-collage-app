import { CardId, FishId, LOBBY, Minutes, RodId, SABOTAGE, UpgradeId, ZoneId } from '../fishing-data';
import type { Extra } from '../fishing-sim';
import type { MatchPlan } from '../match-plan';
import type { Waters } from '../water';

/** What the database says, as it says it. The short names are in every event, so they stay short. */
export interface Mate {
  /** Their seat. Nobody gets to know more about who somebody is. */
  s: number;
  name: string;
  /** The color of their boat. */
  c: number;
  score: number;
  /** Fish in a row. */
  k: number;
  rod: RodId;
  up: UpgradeId[];
  sh: boolean;
  /** A sabotage that waits for its moment. */
  ef?: CardId;
  /** Until when nobody can attack them, in server time. */
  im?: number;
  gone: boolean;
  w: number;
  /** Won the match before this one. */
  ch: boolean;
  /** When they cast last. */
  at?: number;
  rare: number;
  /** When they got to this score. */
  sc?: number;
}
export interface HuntPrize { s: number; p: number; prize: number }
/** How much somebody pulled in a duel, and what it was worth, with the prize for the best one. */
export interface DuelPrize { s: number; p: number; prize: number }
export interface OnlinePlan extends Omit<MatchPlan, 'picks'> { picks: number[]; ids: UpgradeId[]; won: Record<string, HuntPrize[]>; fought: Record<string, DuelPrize[]>; /** How many fish are left where. */ water?: Waters }
export interface Room {
  id: string; code: string | null; open: boolean; minutes: Minutes; sabotage: boolean; host: number; round: number;
  starts: number | null; ends: number | null; plan: OnlinePlan | null; players: Mate[];
}
export interface Offer { i: number; offer: UpgradeId[] }
export interface Mine { s: number; charge: number; ready: boolean; need: number; offers: Offer[] }
export interface View { ok: true; now: number; n: number; channel: string; room: Room; me: Mine; hunt: Record<string, number>; /** How much everybody has pulled in the duel that is on. */ pulls?: Record<string, number> }

export interface No { ok: false; why: string; wait?: number; ends?: number; now?: number }
export type Answer<T> = ({ ok: true; n?: number } & T) | No;
export type Hello = Answer<{ name: string; state?: View; back?: boolean }>;
export type CastAnswer = Answer<{ cast: string; zone: ZoneId; bite: number; reel: number; knot: number; tugs: number[]; hot: boolean; hit?: CardId; by?: number; scare?: number }>;
export type LandAnswer = Answer<{ fish: FishId; zone: ZoneId; points: number; base: number; rare: boolean; quality: number; extras: Extra[]; chest: 'charge' | 'points' | null; score: number; streak: number; charge: number; ready: boolean; need: number; by?: number; wants?: number }>;
/** What the seagull took, or 0. */
export type ShooAnswer = Answer<{ stolen: number }>;
export type AttackAnswer = Answer<{ blocked: boolean; ready: boolean; charge: number; need: number }>;
export type ChooseAnswer = Answer<{ upgrades: UpgradeId[]; offers: Offer[] }>;

export interface Result extends Mate { place: number; landed: number; best: number; clean: number; lost: number; deep: number; koi: number; fish: Partial<Record<FishId, number>>; giants: number;
  /** Every fish: the second it was landed, which, its points, and what a seagull took of it. */
  log: [number, FishId, number, number][] }
export interface Hit { by: number; to: number; n: number; stolen: number }
/** One trick: when, by whom, on whom, which, whether a bubble stopped it, whether the seagull was driven away, and what it took. */
export type Trick = [at: number, by: number, to: number, card: CardId, blocked: boolean, chased: boolean, stolen: number];
export interface Results { me: number; round: number; open: boolean; players: Result[]; hits: Hit[]; tricks: Trick[]; seconds: number; won: Record<string, HuntPrize[]>; fought: Record<string, DuelPrize[]>; plan: Pick<MatchPlan, 'hunts' | 'duels' | 'storms' | 'rush'> }

interface Happened { n: number; at: number; p?: Mate[] }
export type RoomEvent = Happened & (
  | { event: 'room'; room: Room; again?: number }
  /** `w` is how full the water is now, after this line. */
  | { event: 'cast'; s: number; z: ZoneId; b: number; r: number; w?: number; hit?: CardId; by?: number }
  | { event: 'catch'; s: number; f: FishId; pts: number; q: number; chest: 'charge' | 'points' | null; by?: number; wants?: number }
  /** The seagull of `by` has left the boat of `s`, with something or without. */
  | { event: 'gull'; s: number; by: number; stolen: number }
  | { event: 'pull'; pulls: Record<string, number> }
  | { event: 'duel'; i: number; won: DuelPrize[] }
  | { event: 'sab'; by: number; to: number; card: CardId; blocked: boolean; long?: number }
  | { event: 'pick'; s: number; u: UpgradeId }
  | { event: 'hunt'; i: number; won: HuntPrize[] }
  | { event: 'left' });

/** Best first. The database decides ties in the same way. */
export const ranked = <M extends Mate>(mates: M[]): M[] => [...mates].sort((a, b) => b.score - a.score || b.rare - a.rare || (a.sc ?? Infinity) - (b.sc ?? Infinity) || a.s - b.s);

/** Not fishing for a while, or away. Their boat fades. */
export const isIdle = (m: Mate, starts: number | null, now: number): boolean => m.gone || (starts !== null && now > starts && now - (m.at ?? starts) > LOBBY.idle * 1000);

/** Why somebody cannot be attacked now, or null. The database has the last word, and refuses without taking the charge. */
export type Safe = 'away' | 'star' | 'last';
export function safeFrom(target: Mate, room: Pick<Room, 'players' | 'starts'>, now: number): Safe | null {
  if (isIdle(target, room.starts, now)) return 'away';
  const here = ranked(room.players.filter(m => !m.gone));
  if (here.length >= SABOTAGE.mercy && here[here.length - 1].s === target.s) return 'last';
  return target.ef || (target.im ?? 0) > now ? 'star' : null;
}
/** The best one that can be hit, so the leader most of the time. */
export const bestTarget = (me: number, room: Pick<Room, 'players' | 'starts'>, now: number): Mate | null => ranked(room.players).find(m => m.s !== me && !safeFrom(m, room, now)) ?? null;

/** The hunt so far, best first. */
export const huntOrder = (hunt: Record<string, number>): { s: number; p: number }[] => Object.entries(hunt).map(([s, p]) => ({ s: Number(s), p })).sort((a, b) => b.p - a.p);

/** Who pulls how hard in a duel. News comes once a second, and in between everybody goes on as before. */
export class Tug {
  private known = new Map<number, { at: number; pulled: number; pace: number }>();
  clear(): void { this.known.clear(); }
  add(pulls: Record<string, number>, at: number): void {
    for (const [seat, pulled] of Object.entries(pulls)) {
      const s = Number(seat), was = this.known.get(s), pace = was && at > was.at ? Math.max(0, Math.min(2, ((pulled - was.pulled) * 1000) / (at - was.at))) : 0;
      this.known.set(s, { at, pulled, pace });
    }
  }
  of(seat: number, now: number): number { const k = this.known.get(seat); return k ? k.pulled + k.pace * Math.max(0, Math.min(1.5, (now - k.at) / 1000)) : 0; }
  /** The best one apart from this player. */
  rival(me: number, others: number[], now: number): { s: number; pulled: number } | null {
    return others.filter(s => s !== me).map(s => ({ s, pulled: this.of(s, now) })).sort((a, b) => b.pulled - a.pulled || a.s - b.s)[0] ?? null;
  }
}

/** The room as this browser knows it: a view, and the events after it. */
export class Log {
  room: Room;
  me: Mine;
  n: number;
  hunt: Record<string, number>;
  readonly tug = new Tug();
  /** Who has attacked this player, for a revenge. */
  readonly foes = new Set<number>();

  constructor(view: View) { ({ room: this.room, me: this.me, n: this.n, hunt: this.hunt } = view); if (view.pulls) this.tug.add(view.pulls, view.now); }

  get mine(): Mate | undefined { return this.mate(this.me.s); }
  mate(seat: number): Mate | undefined { return this.room.players.find(m => m.s === seat); }

  load(view: View): void {
    if (view.room.round !== this.room.round) this.foes.clear();
    ({ room: this.room, me: this.me, n: this.n, hunt: this.hunt } = view);
    if (view.pulls) this.tug.add(view.pulls, view.now);
  }

  /** The next event. Only the numbers change here, the picture follows from the event itself. */
  add(e: RoomEvent): void {
    this.n = e.n;
    if (e.event === 'room') { if (e.room.round !== this.room.round) { this.foes.clear(); this.hunt = {}; } this.room = e.room; }
    if (e.p) this.room = { ...this.room, players: this.room.players.map(m => e.p!.find(p => p.s === m.s) ?? m) };
    if (e.event === 'cast' && e.w !== undefined && this.room.plan) this.room = { ...this.room, plan: { ...this.room.plan, water: { ...this.room.plan.water, [e.z]: [e.w, e.at] } } };
    if (e.event === 'catch') {
      const { starts, plan } = this.room, at = (e.at - (starts ?? 0)) / 1000, on = plan?.hunts.some(([from, to]) => at >= from && at < to);
      if (on) this.hunt = { ...this.hunt, [e.s]: (this.hunt[e.s] ?? 0) + e.pts };
    } else if (e.event === 'hunt') {
      this.hunt = {};
      if (this.room.plan) this.room = { ...this.room, plan: { ...this.room.plan, won: { ...this.room.plan.won, [e.i - 1]: e.won } } };
    } else if (e.event === 'pull') this.tug.add(e.pulls, e.at);
    else if (e.event === 'duel') {
      this.tug.clear();
      if (this.room.plan) this.room = { ...this.room, plan: { ...this.room.plan, fought: { ...this.room.plan.fought, [e.i - 1]: e.won } } };
    } else if (e.event === 'sab' && e.to === this.me.s && e.by !== e.to) this.foes.add(e.by);
  }
}
