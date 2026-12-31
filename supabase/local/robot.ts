import type { SupabaseClient } from '@supabase/supabase-js';
import { CARDS, HOT_BONUS, ROD_IDS, SABOTAGE, ZONE_IDS, ZoneId } from '../../src/app/pages/fishing-game/fishing-data';
import { FishingNet } from '../../src/app/pages/fishing-game/online/net';
import { OnlineSim } from '../../src/app/pages/fishing-game/online/online-sim';
import { bestTarget, Mate, ranked, RoomEvent, safeFrom } from '../../src/app/pages/fishing-game/online/room';
import { levelAt, stockAt } from '../../src/app/pages/fishing-game/water';

/**
 * A robot that plays Tiny Tides on the local database. See bot.mjs. It uses the
 * rules, the reel and the network code of the game, so it can do nothing that a
 * player cannot do, and it knows nothing that a browser does not know.
 */
/** Everybody can see that they are robots. */
export const NAMES = ['Robot Otter', 'Robot Seal', 'Robot Crab', 'Robot Walrus', 'Robot Puffin', 'Robot Turtle', 'Robot Pelican', 'Robot Dolphin', 'Robot Squid'];
const isPerson = (p: Mate): boolean => !NAMES.includes(p.name);

const STEP = 1 / 30;
/** Without a person for so long, it goes and looks for another room, in seconds. */
const ALONE = 8;
/** So long it waits after a match for somebody who wants another one, in seconds. */
const STAY = 120;

const between = (a: number, b: number): number => a + Math.random() * (b - a);
const mix = (a: number, b: number, part: number): number => a + (b - a) * part;
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** `skill` goes from 0, a beginner, over 0.5, a typical player, to 1, a good one. They are the people of fishing-balance.spec.ts. */
const person = (skill: number) => {
  const low = Math.min(1, skill * 2), high = Math.max(0, skill * 2 - 1), through = (a: number, b: number, c: number): number => (skill < 0.5 ? mix(a, b, low) : mix(b, c, high));
  return {
    /** Seconds behind what is on screen, and how well they see it coming. */
    lag: through(0.45, 0.32, 0.2), foresee: through(0, 0.25, 0.5),
    /** A beginner stays in the middle of the green and does not follow the gold. */
    gold: skill > 0.2,
    /** Seconds until they answer a bite, and how often they miss it. */
    answer: [mix(0.55, 0.3, skill), mix(1.4, 0.7, skill)] as [number, number], miss: mix(0.14, 0.03, skill),
    /** How often they are fast enough to tap a visitor away. */
    quick: mix(0.35, 0.9, skill),
  };
};

/** The hands and the eyes during one match. */
class Hands {
  private who: ReturnType<typeof person>;
  private seen: { tension: number; gold: number; tug: boolean }[] = [];
  private wait = 0.8;
  private answer = 0;
  private miss = false;
  private blind = 0;
  private visitor = '';
  private slow = false;
  private tapIn = 0;
  private cardIn = 0;
  private trickIn = 0;

  constructor(private sim: OnlineSim, private net: FishingNet, skill: number) { this.who = person(skill); }

  /** Ink on the screen: the gold cannot be seen. */
  ink(seconds: number): void { this.blind = seconds; }

  step(dt: number): void {
    const { sim, who } = this;
    this.blind = Math.max(0, this.blind - dt);
    this.upgrade(dt);
    this.trick(dt);
    if (sim.bother) this.chase(dt);
    else if (sim.phase === 'ready' && (this.wait -= dt) <= 0) {
      sim.press(this.zone()); sim.release();
      this.wait = between(0.3, 0.9); this.answer = between(...who.answer); this.miss = Math.random() < who.miss;
    } else if (sim.phase === 'bite') { if (!this.miss && sim.at >= this.answer) { sim.press(); this.seen = []; } }
    else if (sim.reel) this.reel();
    else sim.release();
  }

  private reel(): void {
    const { sim, seen, who } = this, reel = sim.reel!;
    seen.push({ tension: reel.tension, gold: reel.goldAt + 0.065, tug: reel.mood === 'tug' });
    while (seen.length > Math.round(who.lag / STEP) + 3) seen.shift();
    const [then] = seen, speed = seen.length > 2 ? (seen[2].tension - then.tension) / (2 * STEP) : 0;
    sim.holding = !then.tug && then.tension + speed * who.lag * who.foresee < (who.gold && !this.blind ? then.gold : 0.56);
  }

  /** Hot water and full water are worth more. Now and then it just feels like something else. */
  private zone(): ZoneId {
    if (Math.random() < 0.25) return pick(ZONE_IDS);
    const water = this.net.log?.room.plan?.water ?? {}, now = this.net.now();
    const worth = ZONE_IDS.map(zone => ({ zone, worth: (zone === this.sim.hot ? 1 + HOT_BONUS : 1) * { full: 1.12, fair: 1, low: 0.65 }[stockAt(levelAt(water[zone], now))] * between(0.85, 1.15) }));
    return worth.sort((a, b) => b.worth - a.worth)[0].zone;
  }

  /** A visitor: a moment to notice it, then fast taps. Sometimes too slow ones. */
  private chase(dt: number): void {
    const { sim } = this, visitor = `${sim.bother!.card} ${sim.landed}`;
    if (this.visitor !== visitor) { this.visitor = visitor; this.tapIn = between(0.35, 0.7); this.slow = Math.random() > this.who.quick; }
    if ((this.tapIn -= dt) > 0) return;
    sim.press(); sim.release();
    this.tapIn = this.slow ? between(0.3, 0.45) : between(0.12, 0.18);
  }

  private upgrade(dt: number): void {
    const { offer } = this.sim;
    if (!offer) this.cardIn = between(1.2, 3);
    else if ((this.cardIn -= dt) <= 0) { this.sim.choose(pick(offer)); this.cardIn = 3; }
  }

  private trick(dt: number): void {
    const { log } = this.net;
    if (!log?.room.sabotage || !log.me.ready || this.sim.time < SABOTAGE.from) { this.trickIn = between(2, 9); return; }
    if ((this.trickIn -= dt) > 0) return;
    this.trickIn = 2;
    // Not always the best one. With many robots, that would be the same person all the time.
    const now = this.net.now(), others = log.room.players.filter(p => p.s !== log.me.s && !safeFrom(p, log.room, now));
    const target = Math.random() < 0.5 ? bestTarget(log.me.s, log.room, now) : others.length ? pick(others) : null;
    if (!log.mine?.sh && Math.random() < 0.2) void this.net.attack('shield', null);
    else if (target) void this.net.attack(pick(CARDS.filter(c => c !== 'shield')), target.s);
  }
}

export class Robot {
  private net: FishingNet;
  private sim: OnlineSim | null = null;
  private hands: Hands | null = null;
  /** The match that it plays, or has played. */
  private match = '';
  private rodFor = 0;
  private last = 0;
  private aloneFrom = 0;
  private busy = false;

  /** With `adapt`, it gets a little easier after a clear win against the people, and a little better after a clear loss. */
  constructor(db: SupabaseClient, private name: string, private skill: number, private adapt: boolean, private say: (text: string) => void) {
    this.net = new FishingNet(db, {
      view: view => this.sim?.sync(view),
      event: e => this.heard(e),
      link: state => { if (state === 'off') say('The line is lost for a moment.'); },
      gone: () => { this.sim = null; },
    });
    setInterval(() => this.tick(), STEP * 1000);
  }

  /** Not in a room, and not on the way into one. */
  get free(): boolean { return !this.net.log && !this.busy; }

  /** Without a code, it takes part in Quick Play. */
  async join(code: string | null): Promise<void> {
    this.busy = true;
    try {
      const hello = await this.net.hello(this.name);
      if (!hello.ok) { this.say(`The database does not answer: ${hello.why}.`); return; }
      await this.net.rod(pick(ROD_IDS));
      const view = await (code ? this.net.join(code) : this.net.quick());
      if (!view.ok) { this.say(`Could not join: ${view.why}.`); return; }
      this.rodFor = view.room.round; this.aloneFrom = 0;
      this.say(`Joined ${view.room.players.filter(isPerson).map(p => p.name).join(', ') || 'an empty room'}.`);
    } finally { this.busy = false; }
  }

  async leave(why?: string): Promise<void> {
    if (this.busy || !this.net.log) return;
    this.busy = true; this.sim = null; this.aloneFrom = 0;
    try { await this.net.leave(); } finally { this.busy = false; }
    if (why) this.say(`${why} Waiting for a new room.`);
  }

  private heard(e: RoomEvent): void {
    const { sim } = this, log = this.net.log!;
    if (e.event === 'room' || !sim || sim.phase === 'over') return;
    if (log.mine) sim.score = log.mine.score;
    if (sim.hunt !== null) sim.hunt = log.hunt[log.me.s] ?? 0;
    if (e.event === 'duel') sim.open = null;
    if (e.event === 'sab' && e.card === 'ink' && e.to === log.me.s && !e.blocked) this.hands?.ink(e.long ?? SABOTAGE.ink);
  }

  private key(): string { const room = this.net.log?.room; return room ? `${room.id} ${room.round}` : ''; }

  private tick(): void {
    const now = performance.now() / 1000, dt = Math.min(0.1, now - this.last), { log } = this.net;
    this.last = now;
    if (!log || this.busy) return;
    const { room, me, mine, hunt } = log;
    if (room.players.some(p => isPerson(p) && !p.gone)) this.aloneFrom = 0; else this.aloneFrom ||= now;
    if (this.aloneFrom && now - this.aloneFrom > ALONE) { void this.leave('The other player has left.'); return; }

    if (!room.starts) {
      this.sim = null;
      // Another rod for every match, so that all of them can be seen.
      if (this.rodFor !== room.round) { this.rodFor = room.round; void this.net.rod(pick(ROD_IDS)); }
      return;
    }
    if (this.match !== this.key()) {
      this.match = this.key();
      this.sim = new OnlineSim(this.net, { room, me, hunt }, false);
      this.hands = new Hands(this.sim, this.net, this.skill);
      this.say(`The match begins: ${room.minutes} minutes, ${mine?.rod} rod, level ${Math.round(this.skill * 100)} of 100.`);
    }
    const { sim } = this;
    if (!sim || sim.phase === 'over') return;
    if (sim.time >= 0) this.hands!.step(dt);
    sim.update(dt);
    if (sim.flush().some(e => e.type === 'over')) void this.finish();
  }

  private async finish(): Promise<void> {
    await sleep(2.5);
    const results = await this.net.results();
    if (results.ok) {
      const mine = results.players.find(p => p.s === results.me)!.score, best = Math.max(0, ...results.players.filter(isPerson).map(p => p.score));
      this.say(`Finished: ${ranked(results.players).map(p => `${p.name} ${p.score}`).join(', ')}.`);
      if (this.adapt && Math.abs(mine - best) > 0.12 * Math.max(mine, best)) this.skill = Math.min(1, Math.max(0, this.skill + (mine > best ? -0.15 : 0.15)));
    }
    // A private room can play again. After a quick match, everybody looks for a new one.
    const match = this.match;
    for (let i = 0; i < STAY && !this.net.log?.room.open && this.key() === match; i++) await sleep(1);
    if (this.key() === match) await this.leave('Nobody wants another match right now.');
  }
}

const sleep = (seconds: number): Promise<void> => new Promise(done => setTimeout(done, seconds * 1000));
