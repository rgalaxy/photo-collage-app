import { DUEL, LINE, RODS, ROD_IDS, SABOTAGE, TIMELINES, UpgradeId, ZoneId } from '../fishing-data';
import { FishingEvent, Phase } from '../fishing-sim';
import { OnlineSim, Shore } from './online-sim';
import type { CastAnswer, LandAnswer, View } from './room';

const STEP = 1 / 60;

describe('OnlineSim', () => {
  let time: number, shore: jasmine.SpyObj<Shore>, sim: OnlineSim, casts: ((r: CastAnswer) => void)[], lands: ((r: LandAnswer) => void)[];
  const view = (change: Partial<View['me']> = {}, hunt = {}): View => ({
    ok: true, now: time, n: 5, channel: 'c', hunt, me: { s: 1, charge: 0, ready: false, need: 4, offers: [], ...change },
    room: { id: 'r', code: null, open: true, minutes: 5, sabotage: true, host: 1, round: 1, starts: 10_000, ends: 310_000,
      plan: { seconds: 300, hot: ['shallows', 'reef', 'deep', 'reef', 'deep'], picks: TIMELINES[5].picks, ids: ['line', 'quick', 'lucky', 'net', 'trickster', 'tough'], hunts: [[105, 135]], storms: [[180, 225]], duels: [[42, 54], [146, 158]], rush: 240, won: {}, fought: {} },
      players: [{ s: 1, name: 'Me', c: 0, score: 30, k: 2, rod: 'oak', up: ['net'], sh: false, gone: false, w: 0, ch: false, rare: 7 }] },
  });
  const make = (at: number, v = {}, hunt = {}): void => { time = at; sim = new OnlineSim(shore, view(v, hunt), false); };
  const run = async (seconds: number): Promise<FishingEvent[]> => {
    for (let t = 0; t < seconds - 1e-9; t += STEP) { time += STEP * 1000; const r = sim.reel; if (r) sim.holding = r.mood !== 'tug' && r.tension < r.goldAt + LINE.gold / 2; sim.update(STEP); }
    // The answers of the pretend database arrive between two pictures.
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    return sim.flush();
  };
  const until = async (phase: Phase, limit = 20): Promise<FishingEvent[]> => { const seen: FishingEvent[] = []; for (let t = 0; t < limit && sim.phase !== phase; t += 0.05) seen.push(...await run(0.05)); expect(sim.phase).toBe(phase); return seen; };
  const answer = (change: Partial<Extract<CastAnswer, { ok: true }>> = {}): CastAnswer => ({ ok: true, cast: 'c1', zone: 'reef', bite: time + 2000, reel: 5, knot: 0, tugs: [0.4], hot: false, ...change });
  const landed = (change: object = {}): LandAnswer => ({ ok: true, fish: 'octopus', zone: 'reef', points: 22, base: 22, rare: false, quality: 0.5, extras: [], chest: null, score: 52, streak: 3, charge: 1, ready: false, need: 4, ...change });
  const names = (events: FishingEvent[]): string[] => events.map(e => e.type);

  beforeEach(() => {
    casts = []; lands = [];
    shore = jasmine.createSpyObj<Shore>('shore', ['now', 'cast', 'land', 'offers', 'choose', 'shoo', 'pull']);
    shore.shoo.and.resolveTo({ ok: true, stolen: 0 }); shore.pull.and.resolveTo({ ok: true });
    shore.now.and.callFake(() => time);
    shore.cast.and.callFake(() => new Promise(r => casts.push(r)));
    shore.land.and.callFake(() => new Promise(r => lands.push(r)));
    make(10_000);
  });

  it('waits for the start, and follows the clock of the server', async () => {
    make(7_000);
    sim.press('reef');
    expect(sim.phase).toBe('ready');
    expect(sim.left).toBe(300);
    await run(3.1); sim.release();
    sim.press('reef');
    expect(sim.phase).toBe('casting');
    time += 700;
    await run(STEP);
    expect(sim.time).toBeCloseTo((time - 10_000) / 1000, 3);
  });

  it('starts the cast at once, and waits for as long as the answer needs', async () => {
    sim.press('reef'); sim.release();
    expect(names(sim.flush())).toEqual(['cast']);
    await run(9);
    expect(sim.phase).toBe('waiting');
    casts[0](answer({ bite: time - 3000 }));
    await run(0.1);
    expect(sim.phase).withContext('a bite never comes together with the answer').toBe('waiting');
    await until('bite', 0.6);
  });

  it('never tells the fish before the answer to the landing, and takes its numbers', async () => {
    sim.press('reef'); await run(0.1); casts[0](answer());
    await until('bite'); sim.press();
    for (let t = 0; t < 14 && !lands.length; t += 0.05) await run(0.05);
    expect(sim.asking).toBeTrue();
    await run(1);
    expect(sim.phase).toBe('reeling');
    lands[0](landed({ chest: 'charge', by: 4, wants: 7 }));
    const events = await run(STEP);
    expect(names(events)).toEqual(['landing', 'hit']);
    expect([sim.score, sim.streak, sim.landed]).toEqual([52, 3, 1]);
    expect(sim.log[0]).toEqual(jasmine.objectContaining({ fish: 'octopus', chest: true, filled: true, wants: 7, by: 4 }));
    expect(sim.log[0].stolen).withContext('the seagull has only just arrived').toBeUndefined();
  });

  it('asks again when it was too early, and lets the fish go when it was too late', async () => {
    jasmine.clock().install();
    sim.press('reef'); await run(0.1); casts[0](answer());
    await until('bite'); sim.press();
    for (let t = 0; t < 14 && !lands.length; t += 0.05) await run(0.05);
    lands[0]({ ok: false, why: 'early', wait: 200 });
    await run(0.05); jasmine.clock().tick(240);
    expect(lands.length).toBe(2);
    lands[1]({ ok: false, why: 'gone' });
    expect(await run(0.05)).toContain({ type: 'escaping', why: 'wriggled' });
    expect(sim.streak).toBe(0);
    jasmine.clock().uninstall();
  });

  it('shows a tangle at the reel and a scare in the water, once', async () => {
    sim.press('reef'); await run(0.1); casts[0](answer({ knot: 2, hit: 'tangle', by: 3 }));
    expect(names(await until('bite'))).not.toContain('hit');
    sim.press();
    expect(await run(STEP)).toContain({ type: 'hit', card: 'tangle', by: 3 });
    await run(1.8);
    expect(sim.reel!.progress).toBe(0);
    await run(1.2);
    expect(sim.reel!.progress).toBeGreaterThan(0);
    make(10_000); casts = [];
    sim.press('reef'); await run(0.1); casts[0](answer({ hit: 'scare', by: 2 }));
    const all = await until('bite');
    expect(all.filter(e => e.type === 'hit')).toEqual([{ type: 'hit', card: 'scare', by: 2 }]);
  });

  it('is ready again after a cast that failed, and after a phone was asleep', async () => {
    sim.press('reef'); await run(0.1); casts[0]({ ok: false, why: 'offline' }); await run(STEP);
    expect(sim.phase).toBe('ready');
    sim.press('reef'); await run(0.1); casts[1](answer()); await run(1);
    time += 20_000; await run(STEP);
    expect(sim.phase).toBe('ready');
    expect(sim.streak).toBe(0);
    casts[1](answer()); await run(0.1);
    expect(sim.phase).toBe('ready');
  });

  it('comes back in the middle with everything that is going on', async () => {
    const offers = [{ i: 1, offer: ['line', 'quick', 'tough'] as UpgradeId[] }];
    make(10_000 + 120_000, { offers }, { 1: 33, 2: 12 });
    expect(sim.flush()).toEqual([{ type: 'hot', zone: 'deep' as ZoneId }, { type: 'huntStart' }, { type: 'pick' }]);
    expect([sim.hunt, sim.score, sim.offer]).toEqual([33, 30, offers[0].offer]);
    expect(shore.offers).not.toHaveBeenCalled();
    await run(16);
    expect(sim.hunt).toBeNull();
    make(10_000 + 250_000);
    expect(names(sim.flush())).toEqual(['hot', 'rush']);
  });

  it('asks for the cards at their time, and puts one back that was refused', async () => {
    shore.offers.and.resolveTo({ ok: true, offers: [{ i: 1, offer: ['line', 'quick', 'tough'] }] });
    shore.choose.and.resolveTo({ ok: true, upgrades: ['net', 'quick'], offers: [] });
    make(10_000 + 74_900);
    expect(names([...await run(0.3), ...await run(0.1)])).toContain('pick');
    expect(sim.choose('lucky')).toBeFalse();
    expect(sim.choose('quick')).toBeTrue();
    expect(sim.offer).toBeNull();
    await run(0.1);
    expect(sim.upgrades).toEqual(['net', 'quick']);
    expect(shore.choose).toHaveBeenCalledOnceWith(1, 'quick');
  });

  // ------------------------------------------------------------- tapping
  const tap = (n: number): void => { for (let i = 0; i < n; i++) { sim.press(); sim.release(); } };
  /** Up to the moment a fish is in the air, with a seagull behind it. */
  const raided = async (): Promise<void> => {
    sim.press('reef'); await run(0.1); casts[casts.length - 1](answer()); await until('bite'); sim.press();
    for (let t = 0, n = lands.length; t < 14 && lands.length === n; t += 0.05) await run(0.05);
    lands[lands.length - 1](landed({ by: 4, wants: 9 })); await run(STEP);
  };

  it('chases a seagull away with fast taps, and the card stays until it is gone', async () => {
    await raided();
    expect(sim.bother).toEqual(jasmine.objectContaining({ card: 'seagull', taps: 0, need: SABOTAGE.dodge.taps }));
    await run(0.5);
    tap(SABOTAGE.dodge.taps - 1);
    expect([sim.bother!.taps, sim.phase]).withContext('a tap is not for the card while the seagull is there').toEqual([SABOTAGE.dodge.taps - 1, 'landing']);
    expect(shore.shoo).not.toHaveBeenCalled();
    tap(1);
    expect(names(sim.flush())).toEqual([...Array(SABOTAGE.dodge.taps).fill('tap'), 'chased']);
    expect(shore.shoo).toHaveBeenCalledOnceWith('c1', true);
    expect([sim.bother, sim.log[0].stolen]).toEqual([null, undefined]);
    await until('reveal'); tap(1);
    expect(sim.phase).withContext('a hand that still taps does not close the card').toBe('reveal');
  });

  it('loses the share to a seagull that nobody chases', async () => {
    await raided();
    const events = await run(SABOTAGE.dodge.seconds + 0.1);
    expect(events).toContain({ type: 'robbed', card: 'seagull' });
    expect(shore.shoo).toHaveBeenCalledOnceWith('c1', false);
    expect([sim.log[0].stolen, sim.phase]).toEqual([9, 'reveal']);
    await until('ready', 2);
  });

  it('shortens a knot and a duck, but never takes them away completely', async () => {
    sim.press('reef'); await run(0.1); casts[0](answer({ knot: SABOTAGE.tangle, hit: 'tangle', by: 3 })); await until('bite'); sim.press(); await run(0.1);
    const knot = sim.reel!.knot;
    tap(SABOTAGE.dodge.taps);
    expect(sim.reel!.knot).toBeCloseTo(knot - SABOTAGE.tangle * (1 - SABOTAGE.dodge.keep), 5);
    expect(sim.flush().pop()).toEqual({ type: 'chased', card: 'tangle' });
    make(10_000); casts = [];
    sim.press('reef'); await run(1); casts[0](answer({ bite: time + 6000, scare: SABOTAGE.scare, hit: 'scare', by: 2 })); await run(0.1);
    const before = sim.length; tap(SABOTAGE.dodge.taps);
    expect(before - sim.length).toBeCloseTo(SABOTAGE.scare * (1 - SABOTAGE.dodge.keep), 1);
    expect([sim.bother, sim.phase]).toEqual([null, 'waiting']);
  });

  it('needs fewer taps in Relaxed Mode', async () => {
    time = 10_000; sim = new OnlineSim(shore, view(), true);
    sim.press('reef'); await run(0.1); casts[0](answer({ knot: 2, hit: 'tangle', by: 3 })); await until('bite'); sim.press(); await run(STEP);
    expect(sim.bother!.need).toBe(SABOTAGE.dodge.relaxed);
  });

  // ------------------------------------------------------------- the giant
  it('puts everybody on the giant at the same moment, and reports what they pull', async () => {
    make(10_000 + 35_900);
    expect(names(await run(0.2))).toContain('duelSoon');
    await until('duel', 7);
    expect(sim.time).toBeCloseTo(42, 0);
    for (let t = 0; t < 6; t += 0.05) await run(0.05);
    const calls = shore.pull.calls.allArgs();
    expect(calls.length).withContext('about once a second').toBeGreaterThanOrEqual(5); expect(calls.length).toBeLessThanOrEqual(7);
    calls.slice(1).forEach(([p, done], i) => { expect(p).toBeGreaterThanOrEqual(calls[i][0]); expect(done).toBeFalse(); });
    const events = await until('ready', 8), last = shore.pull.calls.mostRecent().args;
    expect(names(events)).toContain('duelEnd');
    expect(last[1]).toBeTrue(); expect(last[0]).toBeGreaterThan(5); expect(sim.open).toBe(0);
  });

  it('keeps a hooked fish until the fight is over, and nothing else', async () => {
    make(10_000 + 38_500);
    sim.press('deep'); await run(0.9); casts[0](answer({ cast: 'mine', bite: time + 500, reel: 8 })); await until('bite', 3); sim.press(); await run(0.6);
    const reel = sim.reel!, caught = reel.progress;
    expect(sim.phase).toBe('reeling');
    await until('duel', 5);
    expect(sim.reel).not.toBe(reel);
    const events = await until('reeling', DUEL.long + 1);
    const ends = names(events), i = ends.indexOf('duelEnd');
    expect(ends.slice(i, i + 2)).toEqual(['duelEnd', 'back']);
    expect(sim.reel).toBe(reel); expect(reel.progress).toBeGreaterThanOrEqual(caught); expect(reel.progress).toBeLessThan(1);
    for (let t = 0; t < 14 && !lands.length; t += 0.05) await run(0.05);
    expect(shore.land.calls.mostRecent().args[0]).toBe('mine');
    // A line that was only waiting is gone, and its answer comes too late.
    make(10_000 + 40_500); casts = [];
    sim.press('reef'); await until('duel', 3); casts[0](answer()); await run(1);
    expect(sim.phase).toBe('duel');
    await until('ready', DUEL.long + 1);
  });

  it('lets somebody finish their catch, or arrive late, and join the fight then', async () => {
    make(10_000 + 47_000);
    await run(STEP);
    expect([sim.phase, Math.round(sim.reel!.elapsed)]).toEqual(['duel', 5]);
    make(10_000 + 53_500);
    await run(STEP);
    expect(sim.phase).withContext('too late for this one').toBe('ready');
    make(10_000 + 40_000); lands = []; casts = [];
    sim.press('shallows'); await run(0.9); casts[0](answer({ bite: time + 100, reel: 0.6, tugs: [] })); await until('bite', 2); sim.press();
    sim.reel!.progress = 0.999; await run(0.3);
    expect(sim.asking).toBeTrue();
    lands[0](landed()); time = 10_000 + 41_900; await run(0.3);
    expect(sim.phase).withContext('the fish in the air is not interrupted').toBe('landing');
    await until('duel', 4);
  });

  it('ends at the bell', async () => {
    make(10_000 + 299_900);
    expect(names(await run(0.3))).toContain('over');
  });

  it('fishes with the rod that the database knows', async () => {
    const mine = view();
    for (const rod of ROD_IDS) {
      mine.room.players[0].rod = rod;
      sim = new OnlineSim(shore, mine, false); casts = [];
      sim.press('reef'); await run(0.9); casts[0](answer({ bite: time + 500 })); await until('bite', 3); sim.press();
      const [from, to] = sim.reel!.green;
      expect(to - from).withContext(rod).toBeCloseTo(LINE.green * RODS[rod].room, 9);
    }
  });
});
