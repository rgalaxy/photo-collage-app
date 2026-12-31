import { FishDoll } from './bay-fish';
import { Bay, Box, Img, Spot, clamp, lerp, popOut, smooth } from './bay-math';
import { FishId, ZONE_IDS, ZoneId } from './fishing-data';

const { sin, cos, PI, random } = Math;
/** Small fish in a zone that is full. */
const SHOAL = 7;

/** The fish everybody knows from each zone. Used where a rare one would give a secret away. */
export const NEIGHBOURS: Record<ZoneId, FishId> = { shallows: 'anchovy', reef: 'mackerel', deep: 'snapper' };

/** The Golden Koi. It circles while the hunt is on, and then it comes along or says goodbye. */
export class Koi {
  private doll!: FishDoll;
  private glow!: Img;
  private state: 'away' | 'circling' | 'won' | 'lost' = 'away';
  private at = 0;
  private angle = 0;
  private from: Spot = { x: 0, y: 0 };

  constructor(private bay: Bay) {}
  build(): void { this.glow = this.bay.stage.add.image(0, 0, 'glow').setBlendMode('ADD').setVisible(false); this.doll = new FishDoll(this.bay, 'koi'); }

  come(): void { this.state = 'circling'; this.at = 0; this.angle = 0.4; }
  /** Into the boat, or back into the sea. */
  go(won: boolean): void { if (this.state !== 'circling') return; this.state = won ? 'won' : 'lost'; this.at = 0; this.from = { x: this.doll.root.x, y: this.doll.root.y }; }
  leave(): void { this.state = 'away'; this.doll.root.setVisible(false); this.glow.setVisible(false); }

  update(dt: number, t: number): void {
    if (this.state === 'away') return;
    const { bay, doll: { root } } = this, { u, w, h, rows } = bay;
    this.at += dt;
    this.doll.flap(t, 0.8);
    root.setVisible(true);
    if (this.state === 'circling') {
      // A lap in the water, then a leap in the air.
      const lap = this.at % 4.6, up = lap > 3.4 ? (lap - 3.4) / 1.2 : 0, before = up ? this.angle : (this.angle += dt * 1.15);
      const x = (h > w ? 0.6 : 0.62) * w + cos(before) * w * 0.2, y = (rows[2].y + rows[4].y) / 2 + sin(before) * (rows[4].y - rows[2].y) * 0.42, k = bay.perspective(y) * u * 0.82 * popOut(this.at / 0.6);
      const facing = sin(before) > 0 ? -1 : 1, arc = sin(up * PI);
      root.setPosition(x + up * facing * 70 * u - (up ? 35 * u * facing : 0), y - arc * 130 * u).setAlpha(up ? 1 : 0.72).setDepth(up ? 182 : bay.depthAt(y) + 3);
      root.setScale(k * facing * (up ? 1 : clamp(Math.abs(sin(before)) * 2.4, 0.25)), k).setRotation(up ? facing * lerp(-0.95, 0.95, up) : 0);
      if (up && up < dt * 1.3) bay.splash(x, y, 0.7);
      if (up > 1 - dt * 1.2) bay.splash(root.x, y, 0.8);
      if (up && random() < dt * 14) bay.sparkle(root.x, root.y, 1);
      this.glow.setVisible(true).setPosition(root.x, root.y).setDisplaySize(230 * k, 170 * k).setDepth(root.depth - 1).setAlpha(0.55 + sin(t * 4) * 0.12);
    } else if (this.state === 'won') {
      const p = clamp(this.at / 1.25), to = { x: bay.boatAt.x - 20 * u, y: bay.boatAt.y - 80 * u }, q = 1 - p, top = { x: (this.from.x + to.x) / 2, y: Math.min(this.from.y, to.y) - 330 * u };
      root.setPosition(q * q * this.from.x + 2 * q * p * top.x + p * p * to.x, q * q * this.from.y + 2 * q * p * top.y + p * p * to.y).setAlpha(1).setDepth(183);
      root.setScale(-u * lerp(0.8, 1.15, sin(p * PI)), u * lerp(0.8, 1.15, sin(p * PI))).setRotation(lerp(0.9, -PI * 2 - 0.9, smooth(p)));
      this.glow.setPosition(root.x, root.y).setDisplaySize(300 * u, 300 * u).setDepth(182).setAlpha(0.8);
      if (random() < dt * 26) bay.sparkle(root.x, root.y, 1);
      if (p === 1) { bay.sparkle(to.x, to.y - 20 * u, 26); this.leave(); }
    } else {
      // Half out of the water, a wink, and gone.
      const p = this.at / 1.6, up = p < 0.7 ? popOut(p / 0.2) : 1 - smooth((p - 0.7) / 0.2), y = rows[3].y, k = rows[3].k * u;
      root.setPosition(this.from.x, y + lerp(110, -20, up) * k).setRotation(PI / 2 - 0.14 + sin(t * 6) * 0.06).setScale(-k, k).setAlpha(1).setDepth(rows[3].depth - 1);
      this.doll.wave(-0.9 + sin(t * 17) * 0.5); this.doll.wink(p > 0.3 && p < 0.7);
      this.glow.setAlpha((1 - clamp(p)) * 0.5);
      if (p >= 1) this.leave();
    }
  }
}

/** The hot zone: warm sparkles that rise from the water, and fish that jump for joy. */
export class HotZone {
  private zone: ZoneId | null = null;
  private jumpers = new Map<ZoneId, FishDoll[]>();
  private jumps: { doll: FishDoll; age: number; x: number; y: number; way: number }[] = [];
  private embers: { img: Img; age: number; long: number; from: Spot; to: Spot }[] = [];
  private ember = 0;
  private next = 0.6;

  constructor(private bay: Bay) {}
  build(): void {
    this.embers = Array.from({ length: 26 }, () => ({ img: this.bay.stage.add.image(0, 0, 'spark').setVisible(false).setDepth(181), age: 9, long: 1, from: { x: 0, y: 0 }, to: { x: 0, y: 0 } }));
    // Made now, so that nothing has to be made during the match.
    for (const z of ZONE_IDS) this.jumpers.set(z, [0, 1].map(() => new FishDoll(this.bay, NEIGHBOURS[z])));
  }

  private place(zone: ZoneId): Spot { const { x, rows } = this.bay.zones[zone], y = this.bay.rows[rows[Math.floor(random() * rows.length)]].y; return { x: lerp(x[0], x[1], random() * 1.3 - 0.15), y: y + (random() - 0.3) * 26 * this.bay.u }; }
  private light(from: Spot, to: Spot, long: number): void { const e = this.embers.reduce((a, b) => (a.age / a.long > b.age / b.long ? a : b)); Object.assign(e, { from, to, long, age: 0 }); }

  /** The sparkles drift over to the next zone. */
  move(zone: ZoneId | null): void {
    if (zone && this.zone && zone !== this.zone) for (let i = 0; i < this.bay.many(14); i++) this.light(this.place(this.zone), this.place(zone), 0.9 + random() * 0.9);
    this.zone = zone;
    if (!zone) { this.jumps.forEach(j => j.doll.root.setVisible(false)); this.jumps = []; this.embers.forEach(e => (e.age = 9)); }
  }

  update(dt: number, t: number): void {
    const { u, calm } = this.bay;
    if (this.zone) {
      this.ember += dt * (calm ? 2 : 5.5);
      if (this.ember > 1) { this.ember--; const at = this.place(this.zone); this.light(at, { x: at.x + (random() - 0.5) * 26 * u, y: at.y - (46 + random() * 44) * u }, 1.1 + random() * 0.6); }
      if ((this.next -= dt) < 0) {
        this.next = (calm ? 3.4 : 1.3) + random() * 1.1;
        const doll = this.jumpers.get(this.zone)!.find(d => !d.root.visible), at = this.place(this.zone);
        if (doll) { this.jumps.push({ doll, age: 0, ...at, way: random() < 0.5 ? -1 : 1 }); doll.root.setVisible(true); this.bay.splash(at.x, at.y, 0.2); }
      }
    }
    for (const e of this.embers) {
      e.age += dt;
      const p = e.age / e.long;
      e.img.setVisible(p < 1);
      if (p < 1) { const size = sin(p * PI) * 17 * u; e.img.setPosition(lerp(e.from.x, e.to.x, smooth(p)), lerp(e.from.y, e.to.y, p)).setDisplaySize(size, size).setRotation(t * 2).setAlpha(0.95); }
    }
    this.jumps = this.jumps.filter(j => {
      j.age += dt;
      const p = j.age / 0.85, k = this.bay.perspective(j.y) * u * 0.42;
      if (p >= 1) { j.doll.root.setVisible(false); this.bay.splash(j.x + j.way * 26 * u, j.y, 0.2); return false; }
      j.doll.flap(t, 1);
      j.doll.root.setPosition(j.x + j.way * lerp(-26, 26, p) * u, j.y - sin(p * PI) * 44 * u).setScale(k * j.way, k).setRotation(j.way * lerp(-1, 1, p)).setDepth(this.bay.depthAt(j.y) + 4);
      return true;
    });
  }
}

/**
 * Small fish in each zone, so that everybody can see where many are left. When
 * the water gets busy they flee, and later they come back one by one.
 */
export class Shoals {
  private fish: { img: Img; size: Spot; zone: ZoneId; n: number; here: number; phase: number }[] = [];
  private levels: Record<ZoneId, number> | null = null;

  constructor(private bay: Bay) {}
  build(): void {
    this.fish = ZONE_IDS.flatMap((zone, z) => Array.from({ length: SHOAL }, (_, n) => { const img = this.bay.part('shadow').setVisible(false); return { img, size: { x: img.scaleX, y: img.scaleY }, zone, n, here: 0, phase: z * 2.1 }; }));
  }
  /** From 0 to 1, or null where the water does not change. */
  set(levels: Record<ZoneId, number> | null): void { this.levels = levels; }

  update(dt: number, t: number): void {
    const { bay, levels } = this, { u, rows, zones, calm } = bay, pace = calm ? 0.1 : 0.22;
    for (const f of this.fish) {
      const on = !!levels && f.n < Math.max(1, Math.round(levels[f.zone] * SHOAL));
      f.here = clamp(f.here + (on ? dt / 1.2 : -dt / 0.7));
      f.img.setVisible(f.here > 0.02);
      if (!f.img.visible) continue;
      const { x, rows: r } = zones[f.zone], round = t * pace + f.phase, way = cos(round), a = f.n * 2.4, far = Math.sqrt(f.n) * 0.5, flee = (1 - smooth(f.here)) * (on ? -1 : 1);
      const y0 = (rows[r[0]].y + rows[r[r.length - 1]].y) / 2 + sin(round * 1.7) * 6 * u, k = bay.perspective(y0) * u;
      const px = lerp(x[0], x[1], 0.5 + sin(round) * 0.3) + (cos(a) * far * 46 + sin(t * 1.3 + f.n) * 5 + flee * 90 * (way < 0 ? -1 : 1)) * k, y = y0 + (sin(a) * far * 20 + cos(t * 1.1 + f.n * 2) * 2) * k;
      const face = clamp(Math.abs(way) * 4, 0.3) * (way < 0 ? -1 : 1), size = k * (0.26 + (f.n % 3) * 0.03);
      f.img.setPosition(px, y).setDepth(bay.depthAt(y) + 2).setAlpha(f.here * 0.85).setScale(f.size.x * size * face * (1 + sin(t * 9 + f.n * 2) * 0.06), f.size.y * size);
    }
  }
}

/** Up it comes, opens, and goes down again. */
export class Chest {
  private root!: Box;
  private lid!: Img;
  private at = 9;

  constructor(private bay: Bay) {}
  build(): void { this.root = this.bay.stage.add.container(0, 0).setDepth(158).setVisible(false); this.lid = this.bay.part('chest-back', this.root); this.bay.part('chest', this.root); }
  come(): void { this.at = 0; }
  get place(): Spot { const { boatAt, u } = this.bay; return { x: boatAt.x + 176 * u, y: boatAt.y - 6 * u }; }

  update(dt: number, t: number): void {
    const before = this.at, { bay } = this, { u } = bay, { x, y } = this.place;
    this.at += dt;
    this.root.setVisible(this.at < 2.1);
    if (this.at >= 2.1) return;
    if (before === 0) bay.splash(x, y, 0.8);
    if (before < 0.4 && this.at >= 0.4) bay.sparkle(x, y - 40 * u, 14);
    const up = this.at < 1.6 ? popOut(this.at / 0.35) : 1 - smooth((this.at - 1.6) / 0.4), open = popOut((this.at - 0.34) / 0.3);
    this.root.setPosition(Math.min(x, bay.w - 52 * u), y + lerp(80, 0, up) * u + sin(t * 3) * 2 * u).setScale(u * 1.05).setRotation(sin(t * 2.4) * 0.05);
    this.lid.setScale(this.lid.scaleX, Math.abs(this.lid.scaleX) * lerp(0.25, 1.1, clamp(open)));
  }
}
