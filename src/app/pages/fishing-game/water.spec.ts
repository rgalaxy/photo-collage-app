import { WATER, ZONE_IDS } from './fishing-data';
import { levelAt, stockAt, takes } from './water';

describe('busy water', () => {
  it('is full where nobody has been, and fills up again by itself', () => {
    expect(levelAt(undefined, 5000)).toBe(1);
    expect(levelAt([0.2, 1000], 1000)).toBe(0.2);
    expect(levelAt([0.2, 1000], 1000 + WATER.refill * 500)).toBeCloseTo(0.7, 5);
    expect(levelAt([0.2, 1000], 1000 + WATER.refill * 5000)).toBe(1);
    expect(levelAt([0.2, 1000], 400)).withContext('a clock that is a little behind').toBe(0.2);
  });

  it('has three states', () => {
    expect([1, WATER.full, WATER.full - 0.01, WATER.low, WATER.low - 0.01, 0].map(stockAt)).toEqual(['full', 'full', 'fair', 'fair', 'low', 'low']);
  });

  it('loses less with each line when the room is bigger, so that it takes more people to empty it', () => {
    for (const z of ZONE_IDS) {
      expect(takes(z, 2)).toBeGreaterThan(takes(z, 6));
      expect(takes(z, 6)).toBeGreaterThan(takes(z, 10));
      expect(takes(z, 1)).withContext('two people are the least').toBe(takes(z, 2));
    }
    expect(takes('deep', 4)).withContext('a longer catch takes more').toBeGreaterThan(takes('shallows', 4));
  });
});
