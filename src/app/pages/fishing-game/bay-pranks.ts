import { FishDoll } from './bay-fish';
import { Bay, Img, Spot, Spring, clamp, lerp, popOut, smooth } from './bay-math';
import { CardId, SABOTAGE } from './fishing-data';
import type { Mate } from './online/room';

const { sin, cos, PI, random } = Math;

/** Ink spots: their place in the water between the horizon and the boat, and their size. */
const BLOTS: [number, number, number][] = [[0.5, 0.42, 1.25], [0.3, 0.3, 0.8], [0.72, 0.3, 0.95], [0.66, 0.62, 0.9], [0.4, 0.66, 0.7]];
/** The warning before the ink, in seconds. */
const WARN = 0.5;
/** The seagull comes down, and flies away again, in seconds. */
const DIVE = 0.45, AWAY = 1.1;

/** What happens to the player's own boat: the visitors that were sent by somebody else, the bubble and the star. */
export class Pranks {
  private gull!: Img; private wing!: Img; private duck!: Img; private bow!: Img; private bubble!: Img; private star!: Img; private cup!: Img;
  private squid!: FishDoll;
  private blots: Img[] = [];
  private mate: Mate | null = null;
  private inkAt = 99; private inkLong = 4;
  private duckAt = 99; private duckLong = 2.5; private duckFrom: Spot = { x: 0, y: 0 };
  private bowAt = 99; private bowLong = 2;
  /** The seagull that is after a fish: it comes, pulls, and leaves with or without it. */
  private raid: { state: 'dive' | 'pull' | 'home' | 'flee'; age: number; from: Spot; to: Spot | null } | null = null;
  private flinch = new Spring(0, 260, 12);
  private hurt = new Spring(0, 300, 11);
  private pop = 99; private wasShielded = false;
  private gullAt: Spot = { x: 0, y: 0 };

  constructor(private bay: Bay, private now: () => number) {}

  build(): void {
    const { bay } = this, add = (key: string, depth: number): Img => bay.part(key).setDepth(depth).setVisible(false);
    this.duck = add('duck', 151); this.bow = add('bow', 184);
    this.gull = add('thief', 185); this.wing = add('thief-wing', 186);
    this.cup = add('cup', 159); this.star = add('star', 183);
    this.bubble = bay.stage.add.image(0, 0, 'bubble').setDepth(183).setVisible(false);
    this.squid = new FishDoll(bay, 'octopus');
    // Below the "!", so nobody misses a bite. The gauge is a part of the page, and gets its own spots there: see `ink`.
    this.blots = BLOTS.map(() => add('blot', 187));
  }

  /** How the player is: what waits for them, and what protects them. */
  own(mate: Mate | null): void { if (this.wasShielded && mate && !mate.sh) this.pop = 0; this.wasShielded = !!mate?.sh; this.mate = mate; }
  leave(): void { this.mate = null; this.wasShielded = false; this.clear(); }
  /** Nothing of the last match is still in the air. */
  clear(): void { this.inkAt = this.duckAt = this.bowAt = this.pop = 99; this.raid = null; }

  /** `home` is the boat of the one who sent it. */
  hit(card: CardId, at: { float: Spot; fish: Spot }, long?: number, home: Spot | null = null): void {
    const { bay } = this;
    if (card === 'ink') { this.inkAt = 0; this.inkLong = long ?? SABOTAGE.ink; }
    if (card === 'scare') { this.duckAt = 0; this.duckLong = SABOTAGE.scare; this.duckFrom = { x: at.float.x + 34 * bay.u, y: at.float.y + 4 * bay.u }; }
    if (card === 'tangle') { this.bowAt = 0; this.bowLong = long ?? SABOTAGE.tangle; }
    if (card === 'seagull') this.raid = { state: 'dive', age: 0, from: { ...this.gullAt }, to: home };
  }
  /** Somebody taps to drive it away. `left` is how long it still wants to stay. */
  tap(card: CardId, left: number): void {
    const { bay } = this;
    if (card === 'seagull') { this.flinch.kick(15); bay.sparkle(this.gullAt.x, this.gullAt.y, 2); }
    if (card === 'scare') { this.hurt.kick(9); this.duckLong = Math.max(this.duckAt + 0.5, this.duckAt + left); bay.splash(this.duckFrom.x, this.duckFrom.y, 0.3); }
    if (card === 'tangle') { this.hurt.kick(9); this.bowLong = this.bowAt + left; }
  }
  /** It gives up, or it has what it wanted. */
  over(card: CardId, chased: boolean): void {
    if (card === 'seagull' && this.raid) { this.raid = { ...this.raid, state: chased ? 'flee' : 'home', age: 0, from: { ...this.gullAt } }; this.bay.sparkle(this.gullAt.x, this.gullAt.y, chased ? 14 : 6); }
    if (card === 'scare') this.duckLong = Math.min(this.duckLong, this.duckAt + 0.5);
  }
  /** While the duck is in the water, no fish shows itself. */
  get scared(): boolean { return this.duckAt < this.duckLong * 0.8; }
  /** The ink on the screen: how far it has spread, and how much of it is left. */
  get ink(): { spread: number; left: number } {
    const age = this.inkAt - WARN, left = age > 0 ? clamp(this.inkLong - age) : 0;
    return { spread: left ? popOut(age / 0.22) : 0, left };
  }
  get knotted(): boolean { return this.bowAt < this.bowLong; }

  update(dt: number, t: number, line: { tip: Spot; float: Spot; catch: Spot }): void {
    const { bay, mate } = this, { u, calm, boatAt, w } = bay, now = this.now();
    for (const k of ['inkAt', 'duckAt', 'bowAt', 'pop'] as const) this[k] += dt;
    this.flinch.step(dt); this.hurt.step(dt);

    // The gull waits above the boat for the next fish, then dives, and is off with its share.
    const { raid } = this, waits = mate?.ef === 'seagull' && !raid;
    this.gull.setVisible(waits || !!raid); this.wing.setVisible(waits || !!raid);
    if (waits || raid) {
      const circle = { x: boatAt.x + cos(t * 1.1) * 118 * u, y: boatAt.y - (300 + sin(t * 2.3) * 14) * u };
      let at = circle, way = sin(t * 1.1) > 0 ? -1 : 1, size = 0.72 * u, lean = way * -0.08;
      if (raid) {
        raid.age += dt;
        const { state, age, from, to } = raid, prey = { x: line.catch.x - 8 * u, y: line.catch.y - 34 * u };
        if (state === 'dive' || state === 'pull') {
          const p = smooth(age / DIVE), start = from.x ? from : circle;
          if (state === 'dive' && age >= DIVE) raid.state = 'pull';
          // It pulls at the fish. Every tap throws it back a little.
          at = { x: lerp(start.x, prey.x, p) - this.flinch.x * 30 * u + (state === 'pull' ? sin(t * 19) * 3 * u : 0), y: lerp(start.y, prey.y, p) - Math.abs(this.flinch.x) * 22 * u - (state === 'pull' ? Math.abs(sin(t * 8)) * 8 * u : 0) };
          way = prey.x < start.x && state === 'dive' ? -1 : 1; size = 0.9 * u; lean = this.flinch.x * -0.5 + 0.12;
        } else {
          const p = smooth(age / AWAY), home = state === 'home' && to ? to : { x: w + 130 * u, y: bay.horizon * 0.25 };
          at = { x: lerp(from.x, home.x, p), y: lerp(from.y, home.y, p) - (state === 'flee' ? sin(p * PI) * 60 * u : 0) };
          way = home.x < from.x ? -1 : 1; size = lerp(0.9, state === 'home' && to ? 0.5 : 0.8, p) * u; lean = state === 'flee' ? sin(t * 26) * 0.24 : way * -0.08;
          if (age >= AWAY) this.raid = null;
        }
      }
      this.gullAt = at;
      bay.fitPart(this.gull, 'thief', size); bay.fitPart(this.wing, 'thief-wing', size);
      this.gull.setPosition(at.x, at.y).setRotation(lean); this.gull.scaleX *= way;
      const flap = sin(t * (raid ? 24 : 9)); this.wing.setPosition(at.x - way * 2 * u, at.y - 4 * u); this.wing.scaleX *= way; this.wing.scaleY *= lerp(-0.55, 1, flap * 0.5 + 0.5);
    }

    // A rubber duck drops beside the float. Quack.
    const duck = this.duckAt, there = duck < this.duckLong, waitsToo = mate?.ef === 'scare' && !there;
    this.duck.setVisible(there || waitsToo);
    if (there) {
      const drop = clamp(duck / 0.42), y = this.duckFrom.y, away = smooth((duck - this.duckLong + 0.5) / 0.5);
      if (duck >= 0.42 && duck - dt < 0.42) bay.splash(this.duckFrom.x, y, 0.9);
      this.duck.setPosition(this.duckFrom.x + away * 46 * u, lerp(y - 190 * u, y, drop * drop) + (drop === 1 ? sin(t * 4) * 2.4 * u - Math.abs(this.hurt.x) * 26 * u : 0)).setRotation(drop < 1 ? 0.3 : sin(t * 5) * 0.1).setDepth(bay.depthAt(y) + 5).setAlpha(1 - away);
      bay.fitPart(this.duck, 'duck', 0.62 * u * bay.perspective(y) * 1.2);
    } else if (waitsToo) { this.duck.setPosition(boatAt.x + 150 * u, boatAt.y - (6 - sin(t * 3) * 3) * u).setRotation(sin(t * 2.4) * 0.1).setDepth(158).setAlpha(1); bay.fitPart(this.duck, 'duck', 0.6 * u); }

    // The bow sits in the line and shakes until it comes loose.
    const knot = this.bowAt < this.bowLong + 0.3, hangs = mate?.ef === 'tangle' && !knot;
    this.bow.setVisible(knot || hangs);
    if (knot || hangs) {
      const loose = clamp((this.bowAt - this.bowLong) / 0.3), p = hangs ? 0.12 : 0.4, grow = hangs ? 0.55 : popOut(this.bowAt / 0.3) * (1 - loose);
      this.bow.setPosition(lerp(line.tip.x, line.float.x, p), lerp(line.tip.y, line.float.y, p) + (hangs ? 6 * u : 0)).setRotation((hangs ? sin(t * 2) * 0.12 : sin(t * (calm ? 6 : 26)) * 0.2) + loose * 3);
      bay.fitPart(this.bow, 'bow', 0.72 * u * grow * (1 + Math.abs(this.hurt.x) * 0.5));
      if (loose > 0 && this.bowAt - dt < this.bowLong) bay.sparkle(this.bow.x, this.bow.y, 8);
    }

    this.spill(dt, t);

    const safe = !!mate?.sh, burst = clamp(this.pop / 0.28);
    this.bubble.setVisible(safe || burst < 1);
    if (this.bubble.visible) this.bubble.setPosition(boatAt.x + 4 * u, boatAt.y - 96 * u + sin(t * 1.35) * 3 * u).setDisplaySize((372 + sin(t * 2.6) * 8) * u * (safe ? 1 : 1 + burst * 0.3), (372 - sin(t * 2.6) * 8) * u * (safe ? 1 : 1 + burst * 0.3)).setAlpha(safe ? 0.85 : 0.85 * (1 - burst));
    if (this.pop === dt) bay.sparkle(boatAt.x, boatAt.y - 120 * u, 20);
    this.star.setVisible(!safe && (mate?.im ?? 0) > now);
    if (this.star.visible) { this.star.setPosition(boatAt.x - 104 * u, boatAt.y - 150 * u + sin(t * 2.2) * 4 * u).setRotation(sin(t * 1.7) * 0.16); bay.fitPart(this.star, 'star', 0.74 * u * (1 + sin(t * 5) * 0.05)); }
    this.cup.setVisible(!!mate?.ch);
    if (mate?.ch) { this.cup.setPosition(boatAt.x + 104 * u, boatAt.y - 80 * u + sin(t * 1.35) * 3 * u); bay.fitPart(this.cup, 'cup', 0.8 * u); }
  }

  /** Up comes an octopus, it takes a breath, and then there is ink. It drips away by itself. */
  private spill(dt: number, t: number): void {
    const { bay, inkAt: at } = this, { u, w, horizon, boatAt, calm } = bay, end = WARN + this.inkLong, on = at < end + 0.4, { root } = this.squid;
    root.setVisible(at < WARN + 0.9);
    if (root.visible) {
      const x = w * 0.56, y = bay.rows[4].y, up = at < WARN + 0.5 ? popOut(at / 0.25) : 1 - smooth((at - WARN - 0.5) / 0.35), squeeze = clamp(at / WARN);
      if (at === dt) bay.splash(x, y, 0.8);
      this.squid.flap(t, 0.6);
      root.setPosition(x, y + lerp(80, -22, up) * u).setScale(1.25 * u * (at < WARN ? 1 + squeeze * 0.22 : 0.92), 1.25 * u * (at < WARN ? 1 - squeeze * 0.16 : 1.1)).setRotation(0).setDepth(bay.rows[4].depth - 1);
    }
    this.blots.forEach((b, i) => {
      const [bx, by, size] = BLOTS[i], age = at - WARN - i * 0.05, live = on && age > 0;
      b.setVisible(live);
      if (!live) return;
      const out = clamp((end - at) / 1), drip = calm ? 0 : (1 - out) * 60 * u + age * 3 * u;
      b.setPosition(lerp(w * 0.12, w * 0.92, bx), lerp(horizon, boatAt.y, by) + drip).setAlpha(calm ? clamp(age * 3) * out * 0.92 : 0.94 * smooth(out * 1.4)).setRotation(i * 1.7);
      bay.fitPart(b, 'blot', size * 1.15 * u * (calm ? 1 : popOut(age / 0.22)));
      if (!calm) b.scaleY *= 1 + (1 - out) * 0.35;
    });
    if (random() < dt * 5 && on && at > WARN && !calm) bay.ripple(lerp(w * 0.3, w * 0.8, random()), lerp(horizon, boatAt.y, 0.3 + random() * 0.4), 0.3, 0.7);
  }

  /** For the picture of the rod: how much the knot shakes it. */
  shake(t: number): number { return this.knotted ? sin(t * PI * 7) * (this.bay.calm ? 0.02 : 0.06) : 0; }
}
