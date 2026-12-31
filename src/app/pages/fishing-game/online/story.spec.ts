import type { Result, Results } from './room';
import { storyOf } from './story';

const result = (s: number, change: Partial<Result>): Result => ({ s, name: `P${s}`, c: s, score: 0, k: 0, rod: 'oak', up: [], sh: false, gone: false, w: 0, ch: false, rare: 0, place: s, landed: 0, best: 0, clean: 0, lost: 0, deep: 0, koi: 0, giants: 0, fish: {}, log: [], ...change });
const results: Results = {
  me: 1, round: 1, open: false, hits: [], seconds: 180, plan: { hunts: [[95, 125]], duels: [[40, 52], [128, 140]], storms: [[60, 82]], rush: 145 },
  players: [
    result(1, { score: 10 + 40 - 16 + 42 + 60 + 15 + 5, landed: 2, fish: { snapper: 1, anchovy: 1 }, log: [[18, 'anchovy', 10, 0], [90, 'snapper', 40, 16]] }),
    result(2, { score: 24 }),
  ],
  won: { 0: [{ s: 1, p: 40, prize: 60 }] }, fought: { 0: [{ s: 1, p: 12, prize: 42 }, { s: 2, p: 8, prize: 8 }] },
  tricks: [[32, 1, 2, 'seagull', false, false, 5], [70, 2, 1, 'seagull', false, false, 16], [80, 2, 1, 'seagull', false, true, 0], [90, 1, 2, 'ink', true, false, 0], [95, 1, 1, 'shield', false, false, 0], [99, 1, 2, 'ink', true, false, 0]],
};

describe('The story of a match', () => {
  const s = storyOf(results, 1)!;

  it('says where the points came from, and it adds up to the score', () => {
    expect(s.sums).toEqual([{ from: 'fish', n: 50 }, { from: 'giant', n: 42 }, { from: 'koi', n: 60 }, { from: 'chest', n: 15 }, { from: 'loot', n: 5 }, { from: 'robbed', n: -16 }]);
    expect(s.sums.reduce((n, x) => n + x.n, 0)).toBe(results.players[0].score);
    expect(storyOf(results, 2)!.sums).toEqual([{ from: 'fish', n: 0 }, { from: 'giant', n: 8 }, { from: 'loot', n: 16 }]);
  });
  it('puts every fish on the line of time, with the best one marked', () => {
    expect(s.bars.map(b => [b.at, b.high, b.gone, b.best])).toEqual([[0.1, 0.25, 0, false], [0.5, 1, 0.4, true]]);
    expect(s.bands.map(b => b.what)).toEqual(['hunt', 'duel', 'duel', 'storm', 'rush']);
    expect(s.marks.map(m => m.minute)).toEqual([0, 1, 2, 3]);
    expect(storyOf({ ...results, seconds: 600 }, 1)!.marks.map(m => m.minute)).toEqual([0, 2, 4, 6, 8, 10]);
  });
  it('tells every trick from both sides, and the same ones only once', () => {
    expect(s.sent.map(t => [t.card, t.who?.name, t.end, t.points, t.n])).toEqual([['seagull', 'P2', 'points', 5, 1], ['ink', 'P2', 'blocked', 0, 2], ['shield', undefined, '', 0, 1]]);
    expect(s.got.map(t => [t.card, t.who?.name, t.end, t.points])).toEqual([['seagull', 'P2', 'points', -16], ['seagull', 'P2', 'chased', 0]]);
  });
  it('is nothing for somebody who was not there', () => { expect(storyOf(results, 7)).toBeNull(); expect(storyOf(results, 2)!.bars).toEqual([]); });
});
