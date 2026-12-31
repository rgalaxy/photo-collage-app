import { FISH_IDS, ZONES } from '../fishing-data';
import type { Hit, Result } from './room';

export type OnlineAward = 'rare' | 'koi' | 'smooth' | 'explorer' | 'most' | 'streak' | 'sneaky' | 'revenge' | 'patient' | 'sport' | 'company' | 'calm';

const RARE = new Set(Object.values(ZONES).map(z => z.fish[z.fish.length - 1].id));
/** True for everybody who has fished, so nobody goes home without one. */
const FOR_ALL: OnlineAward[] = ['patient', 'sport', 'company', 'calm'];

/**
 * One good thing about every player. The best at something gets it, everyone
 * gets one, and none is given twice while others are left. It only depends on
 * the results, so all players see the same.
 */
export function awardsFor(players: Result[], hits: Hit[]): Map<number, OnlineAward> {
  const sent = (p: Result): number => hits.filter(h => h.by === p.s).reduce((n, h) => n + h.n, 0);
  /** Attacks on people who had attacked this player. */
  const paidBack = (p: Result): number => hits.filter(h => h.by === p.s && hits.some(o => o.by === h.to && o.to === p.s)).reduce((n, h) => n + h.n, 0);
  const rarest = (p: Result): number => (FISH_IDS.some(f => RARE.has(f) && p.fish[f]) ? p.rare : 0);
  /** How good somebody is at it. Zero is not good enough. */
  const tests: [OnlineAward, (p: Result) => number][] = [
    ['rare', rarest], ['koi', p => p.koi], ['smooth', p => (p.landed >= 4 && p.clean >= 0.5 ? p.clean : 0)], ['most', p => (p.landed >= 5 ? p.landed : 0)],
    ['explorer', p => (p.deep >= 2 ? p.deep : 0)], ['sneaky', p => (sent(p) >= 2 ? sent(p) : 0)], ['revenge', paidBack], ['streak', p => (p.best >= 3 ? p.best : 0)],
  ];
  const got = new Map<number, OnlineAward>(), left = (): Result[] => players.filter(p => !got.has(p.s));
  for (const [award, good] of tests) {
    const best = left().filter(p => good(p) > 0).sort((a, b) => good(b) - good(a) || a.place - b.place)[0];
    if (best) got.set(best.s, award);
  }
  left().forEach((p, i) => got.set(p.s, FOR_ALL[i % FOR_ALL.length]));
  return got;
}

/** The two who were after each other the most, or null when there was hardly any trouble. */
export function rivalry(hits: Hit[]): { by: number; to: number; n: number; back: number } | null {
  let best: { by: number; to: number; n: number; back: number } | null = null;
  for (const h of hits) {
    const back = hits.find(o => o.by === h.to && o.to === h.by)?.n ?? 0;
    if (h.n >= back && (!best || h.n + back > best.n + best.back)) best = { by: h.by, to: h.to, n: h.n, back };
  }
  return best && best.n + best.back >= 2 ? best : null;
}
