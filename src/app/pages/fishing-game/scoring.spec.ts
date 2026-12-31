import { ZONES, ZONE_IDS } from './fishing-data';
import { drawFish, isRare, pointsOf, streakBonus } from './scoring';

const plain = { base: 10, quality: 0, streak: 1, upgrades: [], hot: false, rush: false };

describe('Scoring', () => {
  it('gives a plain catch its own points', () => expect(pointsOf(plain)).toBe(10));

  it('adds up to a fifth for a reel in the gold, and never more', () => {
    expect(pointsOf({ ...plain, quality: 1 })).toBe(12);
    expect(pointsOf({ ...plain, quality: 0.5 })).toBe(11);
    expect(pointsOf({ ...plain, quality: 9 })).toBe(12);
    expect(pointsOf({ ...plain, quality: -3 })).toBe(10);
  });

  it('rewards three and five fish in a row', () => {
    expect([1, 2, 3, 4, 5, 12].map(streakBonus)).toEqual([0, 0, 0.1, 0.1, 0.2, 0.2]);
    expect(pointsOf({ ...plain, base: 20, streak: 3 })).toBe(22);
  });

  it('multiplies everything and rounds once, at the end', () => {
    // 14 x 1.2 x 1.1 x 1.1 x 1.25 x 2 = 50.82
    expect(pointsOf({ base: 14, quality: 1, streak: 3, upgrades: ['net'], hot: true, rush: true })).toBe(51);
    // 6 x 1.1 x 1.25 = 8.25, where rounding on the way would give 9.
    expect(pointsOf({ ...plain, base: 6, streak: 3, hot: true })).toBe(8);
    expect(pointsOf({ ...plain, base: 6, upgrades: ['net'], hot: true, rush: true })).toBe(17);
  });

  it('has chances that add up to 100 in every zone', () => {
    for (const z of ZONE_IDS) expect(ZONES[z].fish.reduce((sum, f) => sum + f.chance, 0)).toBe(100);
  });

  it('draws the fish as often as the table says, and rare ones more often with luck', () => {
    const N = 20000;
    for (const zone of ZONE_IDS) for (const luck of [1, 1.5, 3]) {
      const seen: Record<string, number> = {};
      for (let i = 0; i < N; i++) { const { id } = drawFish(zone, luck, (i + 0.5) / N); seen[id] = (seen[id] ?? 0) + 1; }
      const { fish } = ZONES[zone], rare = fish[fish.length - 1];
      expect(isRare(zone, rare.id)).toBeTrue();
      expect(seen[rare.id] / N).toBeCloseTo((rare.chance / 100) * luck, 3);
      for (const f of fish.slice(0, -1)) expect(seen[f.id] / N).toBeCloseTo((f.chance / (100 - rare.chance)) * (1 - (rare.chance / 100) * luck), 3);
    }
  });
});
