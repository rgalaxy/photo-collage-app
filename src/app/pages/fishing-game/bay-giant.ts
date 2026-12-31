import { Bay, Box, Img, Spot, Spring, clamp, lerp, popOut, smooth } from './bay-math';

const { sin, cos, abs, random } = Math;
/** It waits this long for the name of the winner, in seconds. */
const PATIENCE = 3.5;

/** The giant. A shadow first, then a head between the boats, and in the end it says goodbye to the one who pulled the hardest. */
export class Giant {
  private root!: Box;
  private body!: Img; private tail!: Img; private beard!: Img; private foam!: Img; private shadow!: Img;
  private state: 'away' | 'lurking' | 'fighting' | 'leaving' = 'away';
  private age = 0;
  /** 0 is at the rival, 1 is at this player. */
  private share = 0.5;
  private goal = 0.5;
  private jerk = new Spring(0, 120, 9);
  private place: Spot = { x: 0, y: 0 };
  private from: Spot = { x: 0, y: 0 };
  private to: Spot | null = null;
  private way = 1;
  private spray = 0;

  constructor(private bay: Bay) {}
  build(): void {
    const { bay } = this;
    this.shadow = bay.part('shadow').setVisible(false);
    this.root = bay.stage.add.container(0, 0).setVisible(false);
    this.tail = bay.part('giant-tail', this.root).setPosition(-118, 4);
    this.body = bay.part('giant-body', this.root); this.beard = bay.part('giant-beard', this.root); this.foam = bay.part('giant-foam', this.root);
    for (const i of [this.body, this.foam]) i.setData('w', i.scaleX).setData('h', i.scaleY);
  }

  /** Something big is on its way. */
  lurk(): void { if (this.state === 'away') { this.state = 'lurking'; this.age = 0; } }
  /** Whether everybody has their line on it. */
  get here(): boolean { return this.state === 'fighting'; }
  /** Where the lines end. */
  get mouth(): Spot { const k = abs(this.root.scaleY); return { x: this.place.x + this.way * 132 * k, y: this.place.y - 10 * k }; }
  get at(): Spot { return this.place; }
  pull(share: number): void { this.goal = share; }
  /** A player pulls well, or their line slips. */
  kick(by: number): void { this.jerk.kick(by); }
  /** To the boat of the winner, or nowhere. */
  go(to: Spot | null): void { if (this.state !== 'fighting') { this.leave(); return; } this.state = 'leaving'; this.age = 0; this.from = { ...this.place }; this.to = to; }
  leave(): void { this.state = 'away'; this.root.setVisible(false); this.shadow.setVisible(false); this.share = this.goal = 0.5; }

  /** `on` is true while the fight is on. */
  update(dt: number, t: number, on: boolean, mine: Spot, theirs: Spot): void {
    const { bay } = this, { u, w, h, rows, calm } = bay, tall = h > w * 1.05, size = u * (tall ? 0.62 : 0.72);
    if (on && this.state !== 'fighting') { this.state = 'fighting'; this.age = 0; this.share = 0.5; this.place = this.between(mine, theirs, 0.5, tall); bay.splash(this.place.x, this.place.y, 1.6); this.shadow.setVisible(false); }
    if (this.state === 'away') return;
    this.age += dt;

    if (this.state === 'lurking') {
      // One slow round through the deep water. It comes closer all the time.
      const a = this.age * 0.8 + 0.6, y = lerp(rows[2].y, rows[5].y, 0.5 + sin(a) * 0.4), k = bay.perspective(y) * u * 2.5 * smooth(this.age / 1.6);
      bay.fitPart(this.shadow, 'shadow', k);
      this.shadow.setVisible(true).setPosition(w * 0.55 + cos(a) * w * (tall ? 0.24 : 0.2), y).setAlpha(0.6 * smooth(this.age / 1.5)).setDepth(bay.depthAt(y) + 3);
      this.shadow.scaleX *= sin(a) > 0 ? -1 : 1;
      if (random() < dt * 2.2) bay.ripple(this.shadow.x + (random() - 0.5) * 80 * u, y, 0.9, 1.1);
      if (this.age > 9) this.leave();
      return;
    }

    this.jerk.step(dt);
    let up = popOut(this.age / 0.45), shake = 1;
    if (this.state === 'fighting') {
      this.share = lerp(this.share, this.goal, 1 - Math.exp(-dt * 2.6));
      const at = this.between(mine, theirs, clamp(this.share + this.jerk.x * 0.03), tall), sway = calm ? 0.3 : 1;
      this.place = { x: at.x + sin(t * 2.1) * 9 * u * sway, y: at.y + cos(t * 1.7) * 3 * u * sway };
      this.way = theirs.x < mine.x - 40 * u ? -1 : 1;
      if (!on && this.age > PATIENCE + 12) this.go(null);
      this.spray += dt * (calm ? 3 : 9);
      if (this.spray > 1) { this.spray = 0; bay.ripple(this.place.x + (random() - 0.5) * 150 * size, this.place.y, 0.7, 0.8); if (random() < 0.6) bay.splash(this.place.x - this.way * 118 * size, this.place.y, 0.18); }
    } else {
      // A last dash to the winner, a big splash, and golden scales rain into the boat.
      const p = clamp(this.age / 0.75), sink = smooth((this.age - 0.75) / 0.5), to = this.to;
      if (to) this.place = { x: lerp(this.from.x, lerp(this.from.x, to.x, 0.62), smooth(p)), y: lerp(this.from.y, lerp(this.from.y, to.y, 0.62), smooth(p)) };
      if (to && this.age - dt < 0.75 && this.age >= 0.75) { bay.splash(this.place.x, this.place.y, 1.5); for (const x of [-30, 0, 30]) bay.sparkle(to.x + x * u, to.y - 40 * u, 12); }
      up = 1 - sink; shake = 1.6;
      if (sink >= 1) { bay.splash(this.place.x, this.place.y, 0.8); this.leave(); return; }
    }
    const k = size * bay.perspective(this.place.y), wag = sin(t * (calm ? 3 : 9)) * shake, puff = 1 + sin(t * 5) * 0.018;
    // It rises out of the water: what is still below the surface is squeezed away.
    this.root.setVisible(true).setPosition(this.place.x, this.place.y + (1 - up) * 26 * k).setScale(this.way * k * (1.08 - 0.08 * up), k * Math.max(0.05, up)).setDepth(bay.depthAt(this.place.y) + 4).setRotation(this.way * (sin(t * 3.4) * 0.03 * shake + this.jerk.v * 0.004));
    this.tail.setRotation(wag * 0.3); this.beard.setRotation(sin(t * 4.3) * 0.12);
    this.body.setScale(this.body.getData('w') * puff, this.body.getData('h') * (2 - puff));
    this.foam.setScale(this.foam.getData('w') * (1 + sin(t * 6) * 0.03), this.foam.getData('h'));
  }

  /** On the way between two boats. On a phone it keeps to the water that is free: over the hat of the otter, and right of it. */
  private between(mine: Spot, theirs: Spot, share: number, tall: boolean): Spot {
    const { w, u, rows } = this.bay, p = lerp(0.84, 0.14, share), far = theirs.x < mine.x ? 0.42 : 0.5;
    if (tall) return { x: w * lerp(far, 0.67, share), y: lerp(rows[2].y + 12 * u, rows[5].y - 4 * u, share) };
    return { x: clamp(lerp(mine.x, theirs.x, p), 96 * u, w - 150 * u), y: clamp(lerp(mine.y, theirs.y, p), rows[1].y + 14 * u, rows[6].y - 6 * u) };
  }
}
