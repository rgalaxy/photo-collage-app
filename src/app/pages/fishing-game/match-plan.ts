import { DUEL, HOT, HUNT, Minutes, OFFER, SOLO, TIMELINES, UpgradeId, ZONE_IDS, ZoneId } from './fishing-data';

type Dice = () => number;

/** What will happen in a match, and when. Everything else follows from the time. */
export interface MatchPlan {
  seconds: number;
  /** The hot zone of each minute. */
  hot: ZoneId[];
  picks: { at: number; offer: UpgradeId[] }[];
  hunts: [number, number][];
  storms: [number, number][];
  /** The fights over a giant. */
  duels: [number, number][];
  rush: number;
}

const shuffle = <T>(list: T[], random: Dice): T[] => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** With `alone`, nothing is in it that needs others. */
export function planMatch(minutes: Minutes, upgrades: UpgradeId[], random: Dice, alone = false): MatchPlan {
  const { picks, hunts, storms, duels, rush } = alone && minutes === 3 ? SOLO : TIMELINES[minutes], seconds = minutes * 60;
  // The Shallows first, because they lead new players to a quick fish. Then every minute another zone than the one before.
  const hot: ZoneId[] = ['shallows'];
  for (let t = HOT.every; t < seconds; t += HOT.every) { const free = ZONE_IDS.filter(z => z !== hot[hot.length - 1]); hot.push(free[Math.floor(random() * free.length)]); }
  return {
    seconds, hot,
    storms: storms.map(([from, to]) => [from, to]),
    picks: picks.map(at => ({ at, offer: shuffle(upgrades, random).slice(0, OFFER) })),
    hunts: hunts.map(at => [at, at + HUNT.long]),
    duels: alone ? [] : duels.map(at => [at, at + DUEL.long]),
    rush: seconds - rush,
  };
}

const during = (spans: [number, number][], t: number): number => spans.findIndex(([from, to]) => t >= from && t < to);
export const hotAt = (plan: MatchPlan, t: number): ZoneId => plan.hot[Math.min(plan.hot.length - 1, Math.floor(t / HOT.every))];
export const stormAt = (plan: MatchPlan, t: number): boolean => during(plan.storms, t) >= 0;
export const huntAt = (plan: MatchPlan, t: number): number => during(plan.hunts, t);
export const duelAt = (plan: MatchPlan, t: number): number => during(plan.duels, t);
export const rushAt = (plan: MatchPlan, t: number): boolean => t >= plan.rush;

/** The offer for one player. What they already own is swapped for something they do not. */
export function offerFor(offer: UpgradeId[], owned: UpgradeId[], all: UpgradeId[]): UpgradeId[] {
  const spare = all.filter(u => !owned.includes(u) && !offer.includes(u));
  return offer.map(u => (owned.includes(u) ? spare.shift() : u)).filter((u): u is UpgradeId => !!u);
}
