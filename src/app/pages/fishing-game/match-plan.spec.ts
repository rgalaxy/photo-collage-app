import { DUEL, HOT, Minutes, SOLO_UPGRADES, TIMELINES, UpgradeId } from './fishing-data';
import { duelAt, hotAt, huntAt, offerFor, planMatch, rushAt, stormAt } from './match-plan';

const dice = (seed: number) => (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const LENGTHS = [3, 5, 7, 10] as Minutes[];

describe('The plan of a match', () => {
  it('makes another zone hot every minute, and starts in the Shallows', () => {
    for (const minutes of LENGTHS) for (let seed = 1; seed < 40; seed++) {
      const { hot } = planMatch(minutes, SOLO_UPGRADES, dice(seed * 7919));
      expect(hot.length).toBe(minutes);
      expect(hot[0]).toBe('shallows');
      hot.slice(1).forEach((zone, i) => expect(zone).not.toBe(hot[i]));
    }
  });

  it('brings something new at least every 75 seconds', () => {
    for (const minutes of LENGTHS) {
      const plan = planMatch(minutes, SOLO_UPGRADES, dice(1));
      const news = [0, ...plan.hot.map((_, i) => i * HOT.every), ...plan.picks.map(p => p.at), ...plan.hunts.flat(), ...plan.storms.flat(), ...plan.duels.flat(), plan.rush, plan.seconds].sort((a, b) => a - b);
      // The shortest match is the busy one.
      news.slice(1).forEach((t, i) => expect(t - news[i]).withContext(`${minutes} min, ${news[i]}`).toBeLessThanOrEqual(minutes === 3 ? 30 : 75));
    }
  });

  it('never lets two big events happen together', () => {
    for (const minutes of LENGTHS) {
      const plan = planMatch(minutes, SOLO_UPGRADES, dice(1));
      for (let t = 0; t < plan.seconds; t++) expect([huntAt(plan, t) >= 0, stormAt(plan, t), duelAt(plan, t) >= 0, rushAt(plan, t)].filter(Boolean).length).withContext(`${minutes} min, ${t}`).toBeLessThanOrEqual(1);
      // The cards are never dealt during a fight.
      for (const { at } of plan.picks) expect(duelAt(plan, at)).toBe(-1);
      expect(plan.duels.length).toBeGreaterThanOrEqual(2);
      for (const [from, to] of plan.duels) expect(to - from).toBe(DUEL.long);
    }
  });

  it('follows the times of the brief when somebody plays alone, without a rival to fight', () => {
    const plan = planMatch(3, SOLO_UPGRADES, dice(1), true);
    expect(plan.duels).toEqual([]);
    expect(plan.picks.map(p => p.at)).toEqual([45]);
    expect(plan.hunts).toEqual([[75, 105]]);
    expect(plan.storms).toEqual([[110, 140]]);
    expect(plan.rush).toBe(150);
    expect(TIMELINES[10].picks).toEqual([150, 300, 450]);
    expect(hotAt(plan, 179.99)).toBe(plan.hot[2]);
  });

  it('offers three different cards, and swaps what a player already owns', () => {
    const all: UpgradeId[] = ['line', 'quick', 'lucky', 'net', 'trickster', 'tough'];
    for (let seed = 1; seed < 40; seed++) {
      const plan = planMatch(10, all, dice(seed * 7919)), owned = [plan.picks[0].offer[0], plan.picks[1].offer[1]];
      for (const { offer } of plan.picks) {
        const cards = offerFor(offer, owned, all);
        expect(new Set(cards).size).toBe(3);
        for (const u of owned) expect(cards).not.toContain(u);
        for (const u of offer) if (!owned.includes(u)) expect(cards).toContain(u);
      }
    }
  });
});
