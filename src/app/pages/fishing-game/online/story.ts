import { CHEST, CardId, FISH_IDS, FishId } from '../fishing-data';
import type { Results } from './room';

/** Where points came from. Together they are the score. */
export type Source = 'fish' | 'giant' | 'koi' | 'chest' | 'loot' | 'robbed';
export interface TrickLine { card: CardId; /** The other one. Nobody for a bubble. */ who: { name: string; c: number } | null; end: 'blocked' | 'chased' | 'points' | ''; points: number; /** How often. */ n: number }
export interface Story {
  sums: { from: Source; n: number }[];
  /** Every fish as a bar: when, as a part of the match, and how high, as a part of the best one. */
  bars: { fish: FishId; second: number; at: number; points: number; high: number; /** The part of it that a seagull took. */ gone: number; best: boolean }[];
  bands: { what: 'hunt' | 'duel' | 'storm' | 'rush'; from: number; long: number }[];
  /** Whole minutes for the line under the bars. */
  marks: { at: number; minute: number }[];
  fish: { fish: FishId; n: number }[];
  sent: TrickLine[];
  got: TrickLine[];
}

/** The match of one player, from what the database keeps of it. */
export function storyOf(results: Results, seat: number): Story | null {
  const { players, tricks, seconds, plan, won, fought } = results, p = players.find(q => q.s === seat);
  if (!p) return null;
  const sum = (list: number[]): number => list.reduce((a, b) => a + b, 0), who = (s: number): TrickLine['who'] => { const m = players.find(q => q.s === s); return m ? { name: m.name, c: m.c } : null; };
  const prizes = (of: Results['won']): number => sum(Object.values(of ?? {}).flat().filter(w => w.s === seat).map(w => w.prize));
  const fish = sum(p.log.map(l => l[2])), giant = prizes(fought), koi = prizes(won), robbed = -sum(p.log.map(l => l[3])), loot = sum(tricks.filter(t => t[1] === seat && t[2] !== seat).map(t => t[6]));
  // What is left over can only have come out of a chest.
  const chest = Math.max(0, Math.round((p.score - fish - giant - koi - loot - robbed) / CHEST.points)) * CHEST.points;
  const top = Math.max(1, ...p.log.map(l => l[2])), best = p.log.findIndex(l => l[2] === top), part = (t: number): number => Math.max(0, Math.min(1, t / seconds));
  const line = ([, by, to, card, blocked, chased, stolen]: Results['tricks'][number], mine: boolean): TrickLine => ({ card, who: by === to ? null : who(mine ? to : by), end: blocked ? 'blocked' : chased ? 'chased' : stolen ? 'points' : '', points: mine ? stolen : 0 - stolen, n: 1 });
  /** The same trick with the same end is one line. */
  const group = (list: TrickLine[]): TrickLine[] => list.reduce<TrickLine[]>((all, l) => { const same = all.find(a => a.card === l.card && a.end === l.end && a.who?.name === l.who?.name && a.who?.c === l.who?.c); if (same) { same.n++; same.points += l.points; } else all.push(l); return all; }, []);
  const every = seconds > 420 ? 2 : 1;
  return {
    sums: ([['fish', fish], ['giant', giant], ['koi', koi], ['chest', chest], ['loot', loot], ['robbed', robbed]] as [Source, number][]).filter(([from, n]) => n || from === 'fish').map(([from, n]) => ({ from, n })),
    bars: p.log.map(([second, id, points, gone], i) => ({ fish: id, second, at: part(second), points, high: points / top, gone: points ? gone / points : 0, best: i === best })),
    bands: [
      ...plan.hunts.map(([a, b]) => ({ what: 'hunt' as const, from: part(a), long: part(b - a) })), ...plan.duels.map(([a, b]) => ({ what: 'duel' as const, from: part(a), long: part(b - a) })),
      ...plan.storms.map(([a, b]) => ({ what: 'storm' as const, from: part(a), long: part(b - a) })), { what: 'rush' as const, from: part(plan.rush), long: 1 - part(plan.rush) },
    ],
    marks: Array.from({ length: Math.floor(seconds / 60 / every) + 1 }, (_, i) => ({ minute: i * every, at: part(i * every * 60) })),
    fish: FISH_IDS.map(id => ({ fish: id, n: p.fish[id] ?? 0 })).filter(f => f.n),
    sent: group(tricks.filter(t => t[1] === seat).map(t => line(t, true))),
    got: group(tricks.filter(t => t[2] === seat && t[1] !== seat).map(t => line(t, false))),
  };
}
