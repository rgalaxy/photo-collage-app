import { LINE, PLAIN_ROD, RELAXED, RODS, ROD_IDS, TIMES, TUG, UPGRADES } from './fishing-data';
import { Reel, ReelEvent } from './reel';

const STEP = 1 / 60;
const GREEN = [LINE.middle - LINE.green / 2, LINE.middle + LINE.green / 2];

describe('Reel', () => {
  /** Plays until the time is up or the reel ends. `hold` decides, every frame, whether the player holds. */
  const play = (reel: Reel, seconds: number, hold: (r: Reel) => boolean): ReelEvent[] => {
    const all: ReelEvent[] = [];
    for (let t = 0; t < seconds && !all.some(e => e === 'caught' || e === 'escaped'); t += STEP) all.push(...reel.update(STEP, hold(reel)));
    return all;
  };
  /** Keeps the line in the middle of the green and lets go while the fish tugs. */
  const steady = (r: Reel): boolean => r.mood !== 'tug' && r.tension < 0.56;
  /** Keeps the line in the gold instead. */
  const follow = (r: Reel): boolean => r.mood !== 'tug' && r.tension < r.goldAt + LINE.gold / 2;

  it('starts inside the green, so the first moment already counts', () => {
    const reel = new Reel({ ideal: 5, tugs: [] });
    expect(reel.inGreen).toBeTrue();
    reel.update(STEP, true);
    expect(reel.progress).toBeGreaterThan(0);
  });

  it('tightens while holding and relaxes while letting go', () => {
    const reel = new Reel({ ideal: 5, tugs: [] });
    play(reel, 0.5, () => true);
    const tight = reel.tension;
    expect(tight).toBeGreaterThan(LINE.start);
    play(reel, 0.5, () => false);
    expect(reel.tension).toBeLessThan(tight);
  });

  it('always obeys the player, wherever the fish swims', () => {
    for (let from = 0; from < 1; from += 0.05) {
      for (const hold of [true, false]) {
        const reel = new Reel({ ideal: 5, tugs: [], swimFrom: from });
        play(reel, 0.4, () => hold);
        expect(Math.sign(reel.tension - LINE.start)).toBe(hold ? 1 : -1);
      }
    }
  });

  it('is messy for a player who taps in an even rhythm without looking', () => {
    let clean = 0;
    for (let from = 0; from < 1; from += 0.05) {
      const reel = new Reel({ ideal: 5, tugs: [0.5], swimFrom: from, goldFrom: from * 3 });
      play(reel, 20, r => r.elapsed % 0.3 < 0.15);
      clean += reel.quality / 20;
    }
    expect(clean).toBeLessThan(0.45);
  });

  it('lands the fish well before it can escape when the line stays in the green', () => {
    for (let from = 0; from < 1; from += 0.05) {
      const reel = new Reel({ ideal: 5, tugs: [0.5], swimFrom: from, goldFrom: from });
      expect(play(reel, 20, steady)).toContain('caught');
      expect(reel.elapsed).toBeLessThan(5 * 1.7);
    }
  });

  it('keeps the gold inside the green, resting low and high', () => {
    const reel = new Reel({ ideal: 100, tugs: [] });
    let low = 1, high = 0;
    play(reel, LINE.goldEvery, r => { low = Math.min(low, r.goldAt); high = Math.max(high, r.goldAt + LINE.gold); return steady(r); });
    expect(low).toBeGreaterThan(GREEN[0]);
    expect(high).toBeLessThan(GREEN[1]);
    // Resting apart, so one place in the middle does not catch both.
    expect(low + LINE.gold).toBeLessThan(high - LINE.gold);
  });

  it('pulls the fish in three times as fast in the gold', () => {
    const gain = (tension: number): number => { const reel = new Reel({ ideal: 5, tugs: [] }); reel.tension = tension; reel.update(1e-6, true); return reel.progress / 1e-6; };
    const { goldAt } = new Reel({ ideal: 5, tugs: [] });
    expect(gain(goldAt + LINE.gold / 2) / gain(GREEN[0] + 0.02)).toBeCloseTo(3, 3);
    expect(gain(GREEN[1] + 0.05)).toBe(0);
  });

  it('is faster and earns more for a player who follows the gold than for one who stays in the middle', () => {
    const sum = { fast: 0, slow: 0, rich: 0, plain: 0 };
    for (let from = 0; from < 1; from += 0.05) {
      const gold = new Reel({ ideal: 5, tugs: [0.5], swimFrom: from, goldFrom: from * 3 }), middle = new Reel({ ideal: 5, tugs: [0.5], swimFrom: from, goldFrom: from * 3 });
      play(gold, 20, follow); play(middle, 20, steady);
      sum.fast += gold.elapsed; sum.slow += middle.elapsed; sum.rich += gold.quality; sum.plain += middle.quality;
    }
    expect(sum.fast).toBeLessThan(sum.slow * 0.85);
    expect(sum.rich / 20).toBeGreaterThan(0.85);
    expect(sum.plain / 20).toBeLessThan(0.5);
  });

  it('warns for half a second before every tug', () => {
    const reel = new Reel({ ideal: 5, tugs: [0.3, 0.7] }), seen: [ReelEvent, number][] = [];
    for (let t = 0; t < 20 && reel.progress < 1; t += STEP) for (const e of reel.update(STEP, steady(reel))) seen.push([e, reel.elapsed]);
    expect(seen.map(s => s[0])).toEqual(['warn', 'tug', 'tugEnd', 'warn', 'tug', 'tugEnd', 'caught']);
    expect(seen[1][1] - seen[0][1]).toBeCloseTo(TUG.warning, 1);
    expect(seen[4][1] - seen[3][1]).toBeCloseTo(TUG.warning, 1);
  });

  it('keeps the line in the green for a player who lets go during a tug', () => {
    const reel = new Reel({ ideal: 5, tugs: [0.2] });
    let inside = true;
    play(reel, 20, r => { inside &&= r.inGreen; return steady(r); });
    expect(inside).toBeTrue();
    expect(reel.slips).toBe(0);
  });

  it('pulls the line too tight for a player who holds through a tug', () => {
    const reel = new Reel({ ideal: 5, tugs: [0.2] });
    let highest = 0;
    play(reel, 20, r => { highest = Math.max(highest, r.tension); return r.mood === 'tug' || steady(r); });
    expect(highest).toBe(1);
  });

  it('slips after one second at full tension and costs a quarter of the catch, never the fish', () => {
    const reel = new Reel({ ideal: 5, tugs: [] });
    reel.progress = 0.6;
    reel.tension = 1;
    const events = play(reel, LINE.slipAfter - 0.1, () => true);
    expect(events).toEqual([]);
    expect(play(reel, 0.2, () => true)).toEqual(['slip']);
    expect(reel.progress).toBeCloseTo(0.6 - LINE.slipCost, 1);
    expect(reel.inGreen).toBeTrue();
  });

  it('never drops the catch below zero', () => {
    const reel = new Reel({ ideal: 5, tugs: [] });
    play(reel, 10, () => true);
    expect(reel.slips).toBeGreaterThan(1);
    expect(reel.progress).toBeGreaterThanOrEqual(0);
  });

  it('lets the fish go only after three times the ideal time', () => {
    for (const hold of [true, false]) {
      const reel = new Reel({ ideal: 5, tugs: [0.5] });
      expect(play(reel, 5 * TIMES.reelLimit - 0.1, () => hold)).not.toContain('escaped');
      expect(play(reel, 0.3, () => hold)).toContain('escaped');
    }
  });

  it('leaves a moment of calm between two tugs, however fast the fish comes in', () => {
    const reel = new Reel({ ideal: 12, tugs: [0.2, 0.21, 0.22] }), at: [ReelEvent, number][] = [];
    for (let t = 0; t < 20 && reel.progress < 1; t += STEP) for (const e of reel.update(STEP, follow(reel))) at.push([e, reel.elapsed]);
    const ends = at.filter(a => a[0] === 'tugEnd').map(a => a[1]), warns = at.filter(a => a[0] === 'warn').map(a => a[1]);
    expect(warns.length).toBeGreaterThan(1);
    warns.slice(1).forEach((w, i) => expect(w - ends[i]).toBeGreaterThan(0.3));
  });

  it('has a 40% wider green area and slower tugs in Relaxed Mode, but gold that is just as fast', () => {
    const normal = new Reel({ ideal: 5, tugs: [0.2] }), relaxed = new Reel({ ideal: 5, tugs: [0.2], room: RELAXED.green, tug: RELAXED.tug });
    expect(relaxed.green[1] - relaxed.green[0]).toBeCloseTo((normal.green[1] - normal.green[0]) * 1.4, 6);
    expect(relaxed.goldAt).toBeCloseTo(normal.goldAt, 6);
    const best = (r: Reel): number => { for (let t = 0; t < 30 && r.progress < 1; t += STEP) { r.tension = r.goldAt + LINE.gold / 2; r.update(STEP, true); } return r.elapsed; };
    expect(best(relaxed)).toBeGreaterThanOrEqual(best(normal) - STEP);
  });

  it('keeps red above the green, also with every bonus at once', () => {
    expect(new Reel({ ideal: 5, tugs: [], room: RELAXED.green * 1.15 }).green[1]).toBeLessThan(0.93);
    expect(new Reel({ ideal: 5, tugs: [], room: RELAXED.green * 1.15 }).green[0]).toBeGreaterThan(0.1);
  });

  it('fights a giant against the clock: it is never caught, and only the pulling counts', () => {
    const fight = (hold: (r: Reel) => boolean): Reel => { const reel = new Reel({ ideal: 1, long: 12, tugs: [0.24, 0.52, 0.8] }); expect(play(reel, 12, () => hold(reel))).not.toContain('caught'); return reel; };
    const good = fight(r => follow(r)), lazy = fight(() => false), wild = fight(() => true);
    expect(good.progress).toBeCloseTo(1, 2);
    expect(good.pulled).toBeGreaterThan(10);
    expect(lazy.pulled).toBeLessThan(good.pulled / 2);
    expect(wild.slips).toBeGreaterThan(0); expect(wild.pulled).toBeLessThan(good.pulled / 2); expect(wild.pulled).toBeGreaterThanOrEqual(0);
  });

  it('says nothing more once it is over', () => {
    const reel = new Reel({ ideal: 1, tugs: [] });
    play(reel, 20, steady);
    const { tension, elapsed } = reel;
    expect(reel.update(1, true)).toEqual([]);
    expect([reel.tension, reel.elapsed]).toEqual([tension, elapsed]);
  });

  it('keeps the gold inside the green of every rod, also of the narrow one', () => {
    for (const id of ROD_IDS) for (const room of [1, UPGRADES.line, RELAXED.green]) {
      const reel = new Reel({ ideal: 100, tugs: [], room, rod: RODS[id] });
      let low = 1, high = 0;
      play(reel, LINE.goldEvery, r => { low = Math.min(low, r.goldAt); high = Math.max(high, r.goldAt + LINE.gold); return steady(r); });
      expect(low).withContext(id).toBeGreaterThanOrEqual(reel.green[0] - 1e-9);
      expect(high).withContext(id).toBeLessThanOrEqual(reel.green[1] + 1e-9);
      expect(reel.green[1]).withContext(`${id}: there is always something that is too tight`).toBeLessThan(0.99);
    }
  });

  it('gives each rod its strong and its weak side', () => {
    const green = (id: keyof typeof RODS): number => { const { green: [a, b] } = new Reel({ ideal: 5, tugs: [], rod: RODS[id] }); return b - a; };
    expect(green('needle')).toBeLessThan(LINE.green * 0.8);
    expect(green('oak')).toBeGreaterThan(LINE.green * 1.2);
    // How long a tug lasts, and how much it tightens the line of somebody who does not let go.
    const tug = (rod: typeof PLAIN_ROD): { long: number; pull: number } => {
      const again = new Reel({ ideal: 5, tugs: [0], rod });
      let long = 0;
      play(again, 6, r => { if (r.mood === 'tug') long += STEP; return steady(r); });
      const held = new Reel({ ideal: 5, tugs: [0], rod });
      while (held.mood !== 'tug') held.update(STEP, steady(held));
      const from = held.tension; held.update(STEP * 6, true);
      return { long, pull: held.tension - from };
    };
    const plain = tug(PLAIN_ROD), wild = tug(RODS.bamboo), soft = tug(RODS.oak);
    expect(wild.long).toBeGreaterThan(plain.long * 1.6); expect(soft.long).toBeLessThan(plain.long * 0.6);
    expect(wild.pull).toBeGreaterThan(plain.pull * 1.2); expect(soft.pull).toBeLessThan(plain.pull * 0.8);
    const until = (rod: typeof PLAIN_ROD): number => { const reel = new Reel({ ideal: 50, tugs: [], rod }); while (!reel.slips) reel.update(STEP, true); return reel.elapsed; };
    expect(until(RODS.needle)).toBeLessThan(until(PLAIN_ROD) - 0.3);
  });
});
