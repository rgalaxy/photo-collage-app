import { SOLO_UPGRADES } from './fishing-data';
import { planMatch } from './match-plan';
import { CHORDS, HEATS, RACE, WAITING, heatAt, moodAt, raceScore, readBar } from './race-music';

describe('The music of a race', () => {
  const tunes = Object.entries(RACE), parts = tunes.flatMap(([name, t]) => t.parts.map(p => ({ name, ...p })));

  it('has eight whole bars in every part, with notes that exist', () => {
    for (const { name, chords, melody } of parts) {
      expect(chords.length).withContext(name).toBe(8);
      expect(melody.length).withContext(name).toBe(8);
      for (const c of chords) expect(CHORDS[c]).withContext(c).toBeDefined();
      for (const bar of melody) { const notes = readBar(bar); expect(notes.length).withContext(bar).toBe(16); expect(notes.every(n => n === null || (Number.isFinite(n) && n >= 7 && n <= 26))).withContext(bar).toBeTrue(); }
    }
    for (const [name, t] of tunes) for (const line of [t.kick, t.snare, t.hat, t.bass]) expect(line.length).withContext(name).toBe(16);
  });

  it('starts and turns every bar on a note of its chord', () => {
    for (const { name, chords, melody } of parts) melody.forEach((bar, b) => {
      const notes = readBar(bar), { bass, notes: chord } = CHORDS[chords[b]], own = [bass, ...chord].map(n => ((n % 12) + 12) % 12);
      for (const i of [0, 8]) if (notes[i] !== null) expect(own).withContext(`${name}, bar ${b + 1}: ${bar}`).toContain(((notes[i]! % 12) + 12) % 12);
    });
  });

  it('is never slow in a match, and never gets slower as it goes on', () => {
    for (const [name, t] of tunes) {
      expect(t.pace.length).withContext(name).toBe(HEATS); expect(t.up.length).withContext(name).toBe(HEATS);
      expect(Math.min(...t.pace.slice(1))).withContext(name).toBeGreaterThanOrEqual(120);
      t.pace.forEach((p, i) => expect(p).withContext(name).toBeGreaterThanOrEqual(t.pace[i - 1] ?? 0));
    }
    expect(Math.min(...RACE.rush.pace)).toBeGreaterThan(Math.max(...RACE.hunt.pace));
  });

  it('is written before it is played, so everybody hears the same', () => {
    const plan = planMatch(3, SOLO_UPGRADES, () => 0.4), one = raceScore(plan), two = raceScore({ ...plan, picks: [] });
    let n = 0, before = -1;
    for (let b = one.beat(0); b; b = one.beat(++n)) {
      expect(b).toEqual(two.beat(n)!);
      expect(b.at).toBeGreaterThan(before); before = b.at;
      if (b.step === 0) expect(b.tune).toBe(RACE[moodAt(plan, b.at)]);
    }
    expect(before).toBeLessThan(180); expect(before).toBeGreaterThan(179.5);
    // A change is never later than half a bar.
    for (let t = 1; t < 179; t += 0.5) { const b = one.beat(one.from(t))!; if (moodAt(plan, t) === moodAt(plan, t - 1)) expect(b.tune).withContext(`${t}`).toBe(RACE[moodAt(plan, t)]); if (heatAt(plan, t) === heatAt(plan, t - 1)) expect(b.heat).withContext(`${t}`).toBe(heatAt(plan, t)); }
    expect(moodAt(plan, 45)).toBe('hunt'); expect(heatAt(plan, 175)).toBe(4);
  });

  it('finds its place at any time, and the waiting tune never ends', () => {
    const score = raceScore(planMatch(5, SOLO_UPGRADES, () => 0.4));
    for (const t of [0, 0.01, 77.7, 299]) { const n = score.from(t); expect(score.beat(n)!.at).toBeGreaterThanOrEqual(t); if (n) expect(score.beat(n - 1)!.at).toBeLessThan(t); }
    expect(score.beat(score.from(300.5))).toBeNull();
    // As late as the clock of a server really is.
    const now = 1_798_600_000.123, n = WAITING.from(now), b = WAITING.beat(n)!;
    expect(b.at - now).toBeGreaterThanOrEqual(-1e-6); expect(b.at - now).toBeLessThan(0.14); expect(b.heat).toBe(0);
    for (let i = 0; i < 700; i++) expect(WAITING.beat(n + i + 1)!.at - WAITING.beat(n + i)!.at).toBeCloseTo(15 / RACE.calm.pace[0], 5);
  });
});
