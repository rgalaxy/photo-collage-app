import { awardsFor, rivalry } from './awards';
import { Hit, Log, Mate, Result, Room, RoomEvent, Tug, View, bestTarget, huntOrder, isIdle, ranked, safeFrom } from './room';

const mate = (s: number, score = 0, change: Partial<Mate> = {}): Mate => ({ s, name: `P${s}`, c: s - 1, score, k: 0, rod: 'oak', up: [], sh: false, gone: false, w: 0, ch: false, rare: 0, at: 95_000, ...change });
const room = (...players: Mate[]): Room => ({ id: 'r', code: null, open: true, minutes: 5, sabotage: true, host: 1, round: 1, starts: 1000, ends: 301_000, plan: { seconds: 300, hot: [], picks: [], ids: [], hunts: [[60, 90]], storms: [], duels: [[42, 54]], rush: 240, won: {}, fought: {} }, players });
const NOW = 100_000;

describe('the room', () => {
  it('ranks by points, then the rarest fish, then who was there first', () => {
    expect(ranked([mate(1, 10, { sc: 5 }), mate(2, 10, { rare: 40, sc: 9 }), mate(3, 12), mate(4, 10, { sc: 2 })]).map(m => m.s)).toEqual([3, 2, 4, 1]);
  });

  it('fades who does not fish, and wakes them with their next cast', () => {
    expect(isIdle(mate(1, 0, { at: 50_000 }), 1000, NOW)).toBeTrue();
    expect(isIdle(mate(1, 0, { at: 60_000 }), 1000, NOW)).toBeFalse();
    expect(isIdle(mate(1, 0, { at: undefined }), 80_000, NOW)).toBeFalse();
    expect(isIdle(mate(1, 0, { gone: true }), null, NOW)).toBeTrue();
  });

  it('protects the last one of four, the ones with a star and the ones who are away', () => {
    const four = room(mate(1, 50), mate(2, 40, { im: NOW + 1 }), mate(3, 30, { ef: 'ink' }), mate(4, 1));
    expect(four.players.map(m => safeFrom(m, four, NOW))).toEqual([null, 'star', 'star', 'last']);
    const three = room(mate(1, 50), mate(2, 40, { im: NOW - 1 }), mate(3, 1), mate(4, 0, { gone: true }));
    expect(three.players.map(m => safeFrom(m, three, NOW))).toEqual([null, null, null, 'away']);
  });

  it('aims at the leader, or at the next one that can be hit', () => {
    const r = room(mate(1, 50), mate(2, 40, { im: NOW + 1 }), mate(3, 30), mate(4, 1));
    expect(bestTarget(4, r, NOW)!.s).toBe(1);
    expect(bestTarget(1, r, NOW)!.s).toBe(3);
    expect(bestTarget(1, room(mate(1, 50)), NOW)).toBeNull();
  });

  it('follows the events: players, the hunt and the enemies', () => {
    const view: View = { ok: true, now: NOW, n: 7, channel: 'c', room: room(mate(1), mate(2), mate(3)), me: { s: 1, charge: 0, ready: false, need: 4, offers: [] }, hunt: {} }, log = new Log(view);
    const add = (e: object): void => log.add({ n: log.n + 1, at: 70_000, ...e } as RoomEvent);
    add({ event: 'catch', s: 2, f: 'anchovy', pts: 9, p: [mate(2, 9)] });
    add({ event: 'catch', s: 2, f: 'anchovy', pts: 4, p: [mate(2, 13)] });
    add({ event: 'catch', s: 3, f: 'grouper', pts: 30, p: [mate(3, 30)] });
    add({ event: 'catch', at: 95_000, s: 3, f: 'grouper', pts: 30, p: [mate(3, 60)] });
    expect(log.n).toBe(11);
    expect(huntOrder(log.hunt)).toEqual([{ s: 3, p: 30 }, { s: 2, p: 13 }]);
    expect(ranked(log.room.players).map(m => m.score)).toEqual([60, 13, 0]);
    add({ event: 'sab', by: 3, to: 1, card: 'ink', blocked: false, p: [] });
    add({ event: 'sab', by: 1, to: 1, card: 'shield', blocked: false, p: [mate(1, 0, { sh: true })] });
    expect([[...log.foes], log.mine!.sh]).toEqual([[3], true]);
    add({ event: 'hunt', i: 1, won: [{ s: 3, p: 30, prize: 60 }], p: [mate(3, 120)] });
    expect([log.hunt, log.room.plan!.won]).toEqual([{}, { 0: [{ s: 3, p: 30, prize: 60 }] }]);
  });

  it('knows how full the water is after every cast', () => {
    const view: View = { ok: true, now: NOW, n: 7, channel: 'c', room: room(mate(1), mate(2)), me: { s: 1, charge: 0, ready: false, need: 4, offers: [] }, hunt: {} }, log = new Log(view), before = log.room.plan;
    const cast = (z: string, w: number, at: number): void => log.add({ n: log.n + 1, at, event: 'cast', s: 2, z, b: at + 3000, r: 5, w } as RoomEvent);
    cast('reef', 0.6, 70_000); cast('deep', 0.4, 71_000); cast('reef', 0.3, 74_000);
    expect(log.room.plan!.water).toEqual({ reef: [0.3, 74_000], deep: [0.4, 71_000] });
    expect(before!.water).withContext('the old picture stays as it was').toBeUndefined();
  });
});

describe('a duel', () => {
  it('knows who pulls the hardest, also between two reports', () => {
    const tug = new Tug();
    tug.add({ 1: 1, 2: 1, 3: 0.5 }, 1000); tug.add({ 1: 2, 2: 2.5, 3: 0.6 }, 2000);
    expect(tug.of(2, 2000)).toBe(2.5);
    expect(tug.of(2, 2500)).toBeCloseTo(3.25, 5);
    expect(tug.of(2, 9000)).withContext('silence does not count for ever').toBeCloseTo(2.5 + 1.5 * 1.5, 5);
    expect(tug.rival(1, [1, 2, 3], 2000)).toEqual({ s: 2, pulled: 2.5 });
    expect(tug.rival(2, [2, 4], 2000)).withContext('somebody who has not pulled yet').toEqual({ s: 4, pulled: 0 });
    expect(tug.rival(1, [1], 2000)).toBeNull();
  });
  it('is written into the plan when it is over', () => {
    const log = new Log({ ok: true, now: NOW, n: 1, channel: 'c', room: room(mate(1), mate(2)), me: { s: 1, charge: 0, ready: false, need: 4, offers: [] }, hunt: {}, pulls: { 2: 3 } });
    expect(log.tug.of(2, NOW)).toBe(3);
    log.add({ n: 2, at: NOW, event: 'duel', i: 1, won: [{ s: 2, p: 3, prize: 33 }], p: [mate(2, 33)] });
    expect([log.room.plan!.fought, log.tug.of(2, NOW), log.mate(2)!.score]).toEqual([{ 0: [{ s: 2, p: 3, prize: 33 }] }, 0, 33]);
  });
});

describe('the awards', () => {
  const result = (s: number, change: Partial<Result> = {}): Result => ({ ...mate(s, 100 - s), place: s, landed: 5, best: 1, clean: 0.2, lost: 0, deep: 0, koi: 0, giants: 0, log: [], fish: {}, ...change });
  const hit = (by: number, to: number, n = 1): Hit => ({ by, to, n, stolen: 0 });

  it('gives everybody one, and none twice while others are left', () => {
    const ten = Array.from({ length: 10 }, (_, i) => result(i + 1, { landed: 10 - i, best: 3 + (i % 3), clean: 0.5 + i / 30, deep: i, koi: i === 3 ? 1 : 0, rare: 40, fish: i === 9 ? { moonjelly: 1 } : {} }));
    const got = awardsFor(ten, [hit(6, 1, 2), hit(1, 6), hit(7, 1)]);
    expect(got.size).toBe(10);
    expect(new Set(got.values()).size).toBe(10);
    expect(got.get(10)).toBe('rare');
    expect(got.get(4)).toBe('koi');
  });
  it('never praises what did not happen', () => {
    const got = [...awardsFor([result(1, { landed: 0 }), result(2, { landed: 1 })], []).values()];
    expect(got).toEqual(['patient', 'sport']);
  });
  it('finds the biggest rivalry, whoever started it', () => {
    expect(rivalry([hit(1, 2, 2), hit(2, 1, 1), hit(3, 1, 2)])).toEqual({ by: 1, to: 2, n: 2, back: 1 });
    expect(rivalry([hit(1, 2, 1)])).toBeNull();
  });
});
