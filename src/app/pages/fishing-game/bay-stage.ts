import Phaser from 'phaser';
import { DOLLS, Swimmer } from './art/fish';
import { hatOf, hullOf } from './art/crew';
import { ALL_PARTS, WAVE, mix, paintBits, paintParts, paintSky, paintWave } from './art/paint';
import { INK, PAINT } from './art/parts';
import { ROD_LOOKS } from './art/rods';
import { CrewBoats, FLIGHT } from './bay-crew';
import { FishDoll } from './bay-fish';
import { Giant } from './bay-giant';
import { Chest, HotZone, Koi, NEIGHBOURS, Shoals } from './bay-guests';
import { Area, Bay, Box, Img, Row, Spot, Spring, clamp, hex, lerp, popOut, smooth } from './bay-math';
import { BayMood } from './bay-mood';
import { Pranks } from './bay-pranks';
import { FIRST_ROD, RodId, STREAKS, TIMES, UpgradeId, ZONE_IDS, ZoneId } from './fishing-data';
import { FishingEvent, FishingSim, Phase } from './fishing-sim';
import type { Mate, RoomEvent } from './online/room';

type Pen = Phaser.GameObjects.Graphics;

const { sin, cos, min, max, abs, PI } = Math;

const ROWS = 8;
/** The row whose crest crosses the hull. */
const BOAT_ROW = 6;
/** The sheets of water of each zone: from the beach of the island to the dark water before the boat. */
const ZONE_ROWS: Record<ZoneId, number[]> = { shallows: [1], reef: [2, 3], deep: [4, 5] };
/** What lies on the ground: the picture, its zone, its sheet, its place from left to right, and its size. */
const GROUND: [string, ZoneId, number, number, number][] = [['shoal', 'shallows', 1, 0.5, 1.5], ['reef', 'reef', 2, 0.4, 1], ['reef', 'reef', 3, 0.66, 1], ['trench', 'deep', 4, 0.5, 1.7]];
const SHADOW: Record<ZoneId, number> = { shallows: 0.72, reef: 1, deep: 1.32 };
/** The otter turns around its seat and its neck. Boat coordinates, as in parts.ts. */
const SEAT = { x: -20, y: -48 }, NECK = { x: -12, y: -126 };
const ROD = 156;

export interface StageHooks {
  /** Runs before each picture. */
  tick(dt: number): void;
  ready(): void;
  /** The time of the server, in milliseconds. */
  now(): number;
}

class BayScene extends Phaser.Scene implements Bay {
  sim: FishingSim | null = null;
  readonly stage = this;
  w = 1; h = 1; u = 1;
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  private hooks!: StageHooks;
  private dpr = 1;
  private built = false;
  private t = 0;
  rows: Row[] = [];
  horizon = 0;
  boatAt: Spot = { x: 0, y: 0 };
  zones: Record<ZoneId, Area> = { shallows: { x: [0, 1], rows: ZONE_ROWS.shallows }, reef: { x: [0, 1], rows: ZONE_ROWS.reef }, deep: { x: [0, 1], rows: ZONE_ROWS.deep } };

  private mood = new BayMood(this);
  private koi = new Koi(this);
  private hotZone = new HotZone(this);
  private shoals = new Shoals(this);
  private chest = new Chest(this);
  private crew = new CrewBoats(this, () => this.hooks.now());
  private pranks = new Pranks(this, () => this.hooks.now());
  private giant = new Giant(this);
  /** Who pulls the hardest at the other end. */
  private rival = 0;

  private sky!: Img; private sun!: Img; private island!: Img; private rocks!: Img;
  private clouds: { img: Img; x: number; y: number; speed: number; size: number }[] = [];
  private gulls: Img[] = [];
  private glints: { img: Img; x: number; y: number; phase: number; warm: boolean }[] = [];
  private ground: Img[] = [];
  private rays!: Img;
  private rings: { img: Img; age: number; long: number; size: number }[] = [];

  private hull!: Img; private color = 0;
  private boat!: Box; private angler!: Box; private head!: Box;
  private tail!: Img; private scarfTail!: Img; private hat!: Img; private eyes!: Img; private mouth!: Img;
  private gear: RodId = FIRST_ROD;
  private armBack!: Pen; private armFront!: Pen; private rod!: Pen; private line!: Pen;
  private bobber!: Img; private collar!: Img; private shadow!: Img; private bang!: Img; private jolt!: Img;
  private bucket!: Img; private flame!: Img; private lantern!: Img; private lampLight!: Img;
  private gifts!: Partial<Record<UpgradeId, Img>>;
  /** One doll of each fish for the air, and one for the bucket. Made when it is first needed. */
  private flyers = new Map<Swimmer, FishDoll>(); private catches = new Map<Swimmer, FishDoll>();
  private leaper: FishDoll | null = null; private prize: FishDoll | null = null;
  private drops!: Phaser.GameObjects.Particles.ParticleEmitter; private bigDrops!: Phaser.GameObjects.Particles.ParticleEmitter;
  private foam!: Phaser.GameObjects.Particles.ParticleEmitter; private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;

  private s = {
    lean: new Spring(0, 130, 13), nod: new Spring(0, 150, 13), hop: new Spring(0, 260, 15), squash: new Spring(0, 300, 14),
    hat: new Spring(0, 210, 13), hatTurn: new Spring(0, 170, 9), rod: new Spring(54, 210, 17), bend: new Spring(0.04, 220, 13),
    cheer: new Spring(0, 150, 13), shrug: new Spring(0, 150, 15), roll: new Spring(0, 60, 6), dip: new Spring(0, 90, 8),
    sag: new Spring(1, 90, 7), sink: new Spring(0, 230, 11), lunge: new Spring(0, 160, 15), dart: new Spring(0, 90, 11),
    bang: new Spring(0, 330, 14), jolt: new Spring(0, 330, 15), zoom: new Spring(0, 50, 11), stow: new Spring(1, 120, 14),
    flame: new Spring(0, 190, 12), lantern: new Spring(0, 170, 10), gift: new Spring(1, 200, 9),
  };
  private aimed: { x: number; row: number } | null = null;
  private float: Spot = { x: 0, y: 0 };
  private floatWas: Spot = { x: 0, y: 0 };
  private thrownFrom: Spot | null = null;
  private fish: Spot = { x: 0, y: 0 };
  private hookedAt: Spot = { x: 0, y: 0 };
  private breach: Spot = { x: 0, y: 0 };
  private escapeAt = { x: 0, row: 3 };
  private pulled = 0;
  private crank = 0;
  private blinkIn = 2;
  private face = '';
  private wake = 0; private glint = 0;
  private stowed = true;
  /** 1 is every effect. It falls when the pictures come too slowly. */
  private plenty = 1;
  private slow = 0;

  constructor() { super('bay'); }

  start(hooks: StageHooks, w: number, h: number, dpr: number): void { this.hooks = hooks; this.w = w; this.h = h; this.dpr = dpr; }

  create(): void {
    this.measure();
    this.cameras.main.setOrigin(0, 0);
    void this.build();
  }

  private async build(): Promise<void> {
    await paintParts(this.textures, clamp(this.dpr * max(1, this.u), 1, 2.6));
    // The page may have been left while the pictures were painted.
    if (!this.sys?.isActive()) return;
    paintSky(this.textures);
    paintBits(this.textures);
    const colors = [[0, '#a9e2d5'], [0.3, PAINT.shallow], [0.55, '#4bb0b5'], [0.8, '#2a879d'], [1, PAINT.deep]] as [number, string][];
    for (let i = 0; i < ROWS; i++) {
      const at = i / (ROWS - 1), n = colors.findIndex(c => c[0] >= at) || 1, [a, b] = [colors[n - 1], colors[n]];
      const color = mix(a[1], b[1], (at - a[0]) / (b[0] - a[0]));
      paintWave(this.textures, `wave${i}`, color, at, i * 1.9 + 0.7);
      const depth = 100 + i * 10;
      this.rows.push({
        y: 0, k: 1, depth, color,
        body: this.add.rectangle(0, 0, 10, 10, hex(color)).setOrigin(0, 0).setDepth(depth),
        strip: this.add.tileSprite(0, 0, 10, 10, `wave${i}`).setOrigin(0, 0).setDepth(depth),
        over: this.add.tileSprite(0, 0, 10, 10, `wave${i}`).setOrigin(0, 0).setDepth(depth).setVisible(false),
      });
    }
    this.buildScenery();
    this.buildBoat();
    this.buildTackle();
    this.mood.build();
    this.koi.build();
    this.hotZone.build();
    this.shoals.build();
    this.chest.build();
    this.crew.build(this.dpr);
    this.pranks.build();
    this.giant.build();
    this.built = true;
    this.arrange();
    this.resetFloat();
    this.hooks.ready();
  }

  /** Puts a part at its pivot, seen from the middle of its container. */
  part(key: string, into?: Box, from: Spot = { x: 0, y: 0 }): Img {
    const { box: [x, y, w, h], pivot: [px, py] } = ALL_PARTS[key];
    const img = this.add.image(px - from.x, py - from.y, key).setOrigin((px - x) / w, (py - y) / h).setDisplaySize(w, h);
    into?.add(img);
    return img;
  }

  private buildScenery(): void {
    this.sky = this.add.image(0, 0, 'sky').setOrigin(0, 0).setDepth(0);
    this.sun = this.add.image(0, 0, 'sun').setDepth(1);
    this.clouds = [['cloud1', 0.12, 0.42, 1], ['cloud2', 0.52, 0.2, 0.8], ['cloud1', 0.86, 0.58, 0.62], ['cloud2', 0.3, 0.72, 0.5]].map(([key, x, y, size], i) => ({ img: this.part(key as string).setDepth(2), x: x as number, y: y as number, size: size as number, speed: 0.004 + i * 0.0012 }));
    this.gulls = [0, 1, 2].map(() => this.part('gull').setDepth(3));
    this.island = this.part('island').setDepth(5);
    this.rocks = this.part('rocks').setDepth(104);
    this.ground = GROUND.map(([key, , row]) => this.part(key).setDepth(this.rows[row].depth + 1).setAlpha(key === 'reef' ? 0.5 : 0.8));
    this.rays = this.add.image(0, 0, 'rays').setBlendMode('ADD').setVisible(false);
    this.glints = Array.from({ length: 30 }, (_, i) => ({ img: this.add.image(0, 0, 'glint').setDepth(178), x: Math.random(), y: Math.random(), phase: Math.random() * 9, warm: i % 2 === 0 }));
    this.rings = Array.from({ length: 22 }, () => ({ img: this.add.image(0, 0, 'ring').setVisible(false), age: 9, long: 1, size: 1 }));
  }

  private buildBoat(): void {
    this.boat = this.add.container(0, 0).setDepth(this.rows[BOAT_ROW].depth - 1);
    this.part('boat-back', this.boat);
    this.lampLight = this.add.image(128, -120, 'glow').setBlendMode('ADD').setDisplaySize(190, 190);
    this.boat.add(this.lampLight);
    this.lantern = this.part('lantern', this.boat);
    this.flame = this.part('flame', this.boat).setPosition(-108, -58);
    const net = this.part('boat-net', this.boat), bait = this.part('boat-bait', this.boat);
    this.part('bucket-back', this.boat);
    this.bucket = this.part('bucket-front', this.boat);
    this.tail = this.part('tail', this.boat);

    this.angler = this.add.container(SEAT.x, SEAT.y);
    this.boat.add(this.angler);
    this.armBack = this.add.graphics({ lineJoin: 'round' });
    this.rod = this.add.graphics({ lineJoin: 'round' });
    this.armFront = this.add.graphics({ lineJoin: 'round' });
    this.angler.add(this.armBack);
    this.scarfTail = this.part('scarf-tail', this.angler, SEAT);
    this.part('body', this.angler, SEAT);
    this.part('scarf', this.angler, SEAT);
    this.angler.add([this.rod, this.armFront]);
    this.head = this.add.container(NECK.x - SEAT.x, NECK.y - SEAT.y);
    this.angler.add(this.head);
    this.part('head', this.head, NECK);
    this.eyes = this.part('eyes-open', this.head, NECK);
    this.mouth = this.part('mouth-smile', this.head, NECK);
    this.hat = this.part('hat', this.head, NECK);
    this.gifts = { net, quick: bait, lucky: this.part('hat-clover', this.head, NECK), trickster: this.part('hat-mask', this.head, NECK) };
    for (const i of [this.flame, this.lantern]) i.setData('size', i.scaleX);
    this.hull = this.part('boat-front', this.boat);
    this.gifts.tough = this.part('boat-ring', this.boat);
    Object.values(this.gifts).forEach(g => g.setVisible(false).setData('size', g.scaleX));
  }

  private doll(id: Swimmer, home: Map<Swimmer, FishDoll>, into?: Box): FishDoll {
    let doll = home.get(id);
    if (!doll) { doll = new FishDoll(this, id); home.set(id, doll); into?.add(doll.root); }
    return doll;
  }

  private buildTackle(): void {
    this.shadow = this.part('shadow').setVisible(false);
    this.bobber = this.part('bobber');
    this.collar = this.part('collar').setVisible(false);
    this.line = this.add.graphics().setDepth(182);
    this.jolt = this.part('jolt').setDepth(185).setVisible(false);
    this.bang = this.part('bang').setDepth(190).setVisible(false);
    const bits = (key: string, config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig): Phaser.GameObjects.Particles.ParticleEmitter =>
      this.add.particles(0, 0, key, { emitting: false, ...config }).setDepth(184);
    this.drops = bits('drop', { speed: { min: 70, max: 210 }, angle: { min: 235, max: 305 }, gravityY: 620, lifespan: { min: 380, max: 640 }, scale: { start: 0.3, end: 0.1 }, maxAliveParticles: 70 });
    this.bigDrops = bits('drop', { speed: { min: 150, max: 430 }, angle: { min: 238, max: 302 }, gravityY: 900, lifespan: { min: 520, max: 980 }, scale: { start: 0.52, end: 0.14 }, maxAliveParticles: 90 });
    this.foam = bits('puff', { speed: { min: 10, max: 60 }, angle: { min: 180, max: 360 }, lifespan: { min: 360, max: 720 }, scale: { start: 0.3, end: 0.05 }, alpha: { start: 0.9, end: 0 }, maxAliveParticles: 60 });
    this.sparks = bits('spark', { speed: { min: 90, max: 330 }, angle: { min: 0, max: 360 }, gravityY: 190, lifespan: { min: 520, max: 1000 }, scale: { start: 0.55, end: 0 }, rotate: { start: 0, end: 220 }, maxAliveParticles: 50 });
  }

  // ----------------------------------------------------------------- layout
  resize(w: number, h: number): void {
    this.w = w; this.h = h;
    this.measure();
    if (this.built) { this.arrange(); if (this.phase === 'ready') this.resetFloat(); }
  }

  private measure(): void {
    const { w, h } = this, tall = h > w * 1.05;
    this.u = tall ? clamp(min(w / 372, h / 700), 0.6, 1.5) : clamp(min(h / 700, w / 900), 0.5, 1.45);
    this.horizon = h * (tall ? 0.29 : 0.34);
    this.boatAt = { x: tall ? w * 0.36 : w * 0.34, y: h - 88 * this.u };
    const x: Record<ZoneId, [number, number]> = tall ? { shallows: [0.36, 0.72], reef: [0.38, 0.72], deep: [0.66, 0.84] } : { shallows: [0.46, 0.76], reef: [0.45, 0.77], deep: [0.55, 0.8] };
    for (const z of ZONE_IDS) this.zones[z].x = [x[z][0] * w, x[z][1] * w];
  }

  private arrange(): void {
    const { w, h, u, horizon } = this, deep = this.boatAt.y - 3 * u - horizon;
    this.rows.forEach((r, i) => {
      r.y = i <= BOAT_ROW ? horizon + deep * (i / BOAT_ROW) ** 1.22 : this.boatAt.y + 40 * u;
      r.k = this.perspective(r.y);
    });
    this.rows.forEach((r, i) => {
      const scale = 0.5 * r.k * u, next = this.rows[i + 1]?.y ?? h, high = WAVE.high * scale;
      r.strip.setSize(w + 4, high).setTileScale(scale);
      r.strip.x = r.body.x = -2;
      r.body.setSize(w + 4, max(4, next - r.y + 50 * u));
    });
    this.sky.setDisplaySize(w, horizon + 30);
    this.sun.setPosition(w * 0.8, horizon * 0.52).setDisplaySize(230 * u, 230 * u);
    // Never taller than the sky: a phone on its side has little of it.
    const land = min(1.15, max(0.56, w / 760) * (h > w ? 0.92 : 1), (horizon * 0.86) / 186);
    this.island.setPosition(h > w ? w * 0.36 : w * 0.3, horizon + 5 * u);
    this.fitPart(this.island, 'island', land);
    this.fitPart(this.rocks, 'rocks', 0.62 * u);
    this.rocks.setPosition(w * 0.93, this.rows[1].y + 6 * u);
    this.ground.forEach((g, i) => {
      const [key, zone, row, x, wide] = GROUND[i], r = this.rows[row], next = this.rows[row + 1];
      // Each piece fills the gap between two crests, and the next wave hides its foot.
      const size = (next.y - r.y + 6 * u) / 74;
      this.fitPart(g, key, size);
      g.setPosition(lerp(...this.zones[zone].x, x), next.y + 12 * u - 52 * size);
      if (key === 'reef') { g.scaleX *= i === 1 ? -1 : 1; return; }
      // The sand and the dark hole are as wide as their zone.
      const [a, b] = this.zones[zone].x, boxH = ALL_PARTS[key].box[3];
      const tall = key === 'trench' ? (this.rows[6].y - r.y) * 1.25 : (next.y - r.y) * 1.5;
      g.setDisplaySize(max((b - a) * wide, 200 * u), tall * (boxH / 110)).setY(key === 'trench' ? lerp(r.y, this.rows[6].y, 0.42) : lerp(r.y, next.y, 0.42));
    });
    this.mood.arrange();
    this.crew.arrange();
    [this.shadow, this.bobber, this.collar].forEach(o => o.setDepth(150));
    for (const e of [this.drops, this.bigDrops, this.foam, this.sparks]) e.setScale(u);
  }

  fitPart(img: Img, key: string, scale: number): void { const [, , w, h] = ALL_PARTS[key].box; img.setDisplaySize(w * scale, h * scale); }
  perspective(y: number): number { return lerp(0.58, 1, clamp((y - this.horizon) / (this.boatAt.y - this.horizon), 0, 1.15)); }
  /** Something lying on the water at this height is above this sheet and below the next. */
  depthAt(y: number): number { let d = this.rows[0].depth; for (const r of this.rows) if (r.y <= y) d = r.depth; return d; }

  // ------------------------------------------------------------- from outside
  get phase(): Phase { return this.sim?.phase ?? 'ready'; }
  /** The ink that also covers the gauge of the page. */
  get ink(): Pranks['ink'] { return this.pranks.ink; }

  /** Another match, or none. */
  begin(sim: FishingSim | null): void {
    this.sim = sim;
    if (!this.built) return;
    this.mood.clear(); this.pranks.clear(); this.giant.leave(); this.koi.leave(); this.hotZone.move(null);
    this.stowed = true; this.prize?.root.setVisible(false); this.leaper?.root.setVisible(false); this.aimed = null;
    this.resetFloat();
  }

  /** The rod in the hands of the otter. */
  hold(rod: RodId | null): void { this.gear = rod ?? FIRST_ROD; }

  /** How many fish are left in each zone, from 0 to 1. Null for a match alone, where that does not change. */
  water(levels: Record<ZoneId, number> | null): void { this.shoals.set(levels); }

  /** The room, or null for a match alone. */
  room(mates: Mate[] | null, me = 0, starts: number | null = null): void {
    const mine = mates?.find(m => m.s === me) ?? null;
    if (!this.built) return;
    if (mates) void this.crew.show(mates, me, starts); else { this.crew.leave(); this.pranks.leave(); }
    this.pranks.own(mine);
    void this.wearColor(mine?.c ?? 0);
  }
  happened(e: RoomEvent, mine: Mate | null): void {
    this.crew.handle(e);
    this.pranks.own(mine);
    if (e.event === 'duel') { const [best] = e.won, own = !!best && best.s === mine?.s; this.giant.go(best ? (own ? { x: this.boatAt.x + 20 * this.u, y: this.boatAt.y - 60 * this.u } : this.crew.spot(best.s)) : null); if (own) { this.s.hop.kick(-420); this.s.hat.kick(-420); } }
    // The seagull is back with its loot.
    if (e.event === 'gull' && e.stolen && e.by === mine?.s) this.time.delayedCall(FLIGHT * 1000, () => { this.s.hop.kick(-260); this.s.squash.kick(2); });
  }

  /** How a duel stands: 1 is a clear lead of this player, 0 of the rival. */
  tug(share: number, rival: number): void { this.giant.pull(share); this.rival = rival; }

  /** The hull and the ribbon of the hat. The first color is in the drawings already. */
  private async wearColor(color: number): Promise<void> {
    if (color === this.color) return;
    this.color = color;
    const [hull, hat] = color ? [`boat-front${color}`, `hat${color}`] : ['boat-front', 'hat'];
    if (color) await paintParts(this.textures, clamp(this.dpr * max(1, this.u), 1, 2.6), { [hull]: hullOf(color), [hat]: hatOf(color) });
    if (color !== this.color || !this.sys?.isActive()) return;
    const { box: [, , w, h] } = ALL_PARTS['boat-front'], { box: [, , a, b] } = ALL_PARTS['hat'];
    this.hull.setTexture(hull).setDisplaySize(w, h);
    this.hat.setTexture(hat).setDisplaySize(a, b);
  }

  /** Where the next cast goes. The nearest crest of the zone is used, so the bobber always sits behind a wave. Returns the zone. */
  aim(x: number, y: number): ZoneId {
    const zone = ZONE_IDS.find((_, i) => { const next = ZONE_ROWS[ZONE_IDS[i + 1]]?.[0], last = ZONE_ROWS[ZONE_IDS[i]].slice(-1)[0]; return next === undefined || y < (this.rows[last].y + this.rows[next].y) / 2; })!;
    const row = ZONE_ROWS[zone].reduce((best, r) => (abs(this.rows[r].y - y) < abs(this.rows[best].y - y) ? r : best));
    this.aimed = { x: clamp(x, ...this.zones[zone].x), row };
    return zone;
  }
  /** Somewhere in a zone, for the keys and the signs. */
  aimAt(zone: ZoneId): void { const rows = ZONE_ROWS[zone]; this.aimed = { x: lerp(...this.zones[zone].x, 0.25 + Math.random() * 0.5), row: rows[Math.floor(Math.random() * rows.length)] }; }

  handle(events: FishingEvent[]): void {
    const { s, u } = this;
    for (const e of events) {
      switch (e.type) {
        case 'cast':
          if (!this.aimed) this.aimAt(this.sim!.zone);
          this.thrownFrom = null;
          s.squash.kick(-1.6);
          break;
        case 'plop': this.splash(this.float.x, this.waterAt(), 0.45); s.sag.x = 0.2; s.sink.kick(120); this.fish = { x: this.float.x + 90 * u, y: this.waterAt() + 20 * u }; break;
        case 'nibble': s.lunge.kick(9); s.sink.kick(130); this.ripple(this.float.x, this.waterAt(), 0.5, 0.8); this.drops.explode(this.many(3), this.float.x / u, this.waterAt() / u); s.nod.kick(0.8); break;
        case 'bite':
          this.splash(this.float.x, this.waterAt(), 1);
          s.bang.x = 0; s.bang.kick(9); s.hop.kick(-230); s.hat.kick(-330); s.hatTurn.kick(3.4); s.squash.kick(3); s.bend.kick(7); s.roll.kick(0.5); s.dip.kick(60);
          if (!this.calm) s.zoom.kick(0.4);
          this.hookedAt = { x: this.float.x, y: this.waterAt() };
          break;
        case 'hooked':
          this.fish = { ...this.hookedAt }; this.pulled = 0; s.dart.x = 0;
          s.lean.kick(-2.6); s.squash.kick(-2); s.roll.kick(0.7); this.splash(this.fish.x, this.fish.y, 0.7);
          break;
        case 'warn': s.jolt.x = 0; s.jolt.kick(7); break;
        case 'tug': this.splash(this.fish.x, this.fish.y, 0.9); s.roll.kick(1.1); s.hop.kick(-70); s.hat.kick(-120); break;
        case 'slip': if (this.phase === 'duel') this.giant.kick(-6); s.bend.kick(-12); s.lean.kick(-3.4); s.roll.kick(-0.9); s.hatTurn.kick(-2.4); this.drops.explode(this.many(10), this.fish.x / u, this.fish.y / u); break;
        case 'landing':
          this.leaper?.root.setVisible(false);
          this.leaper = this.doll(e.catch.fish, this.flyers);
          this.breach = { ...this.fish }; this.splash(this.fish.x, this.fish.y, 1.25); s.lean.kick(-2.2); s.roll.kick(-0.8); s.hop.kick(-90); break;
        case 'reveal': {
          this.stowed = false; s.stow.x = 0; s.stow.v = 0;
          this.prize?.root.setVisible(false);
          this.prize = this.doll(e.catch.fish, this.catches, this.boat);
          this.shelve(!!DOLLS[e.catch.fish].over);
          if (e.catch.chest) this.chest.come();
          s.dip.kick(e.catch.fish === 'grouper' ? 300 : 130); s.roll.kick(0.5); s.hop.kick(-300); s.hat.kick(-260); s.squash.kick(3.4);
          const at = this.inBoat(74, -104);
          this.bigDrops.explode(this.many(12), at.x / u, at.y / u);
          this.sparks.explode(this.many(e.catch.rare ? 40 : 16), at.x / u, (at.y - 46 * u) / u);
          this.resetFloat();
          break;
        }
        case 'escaping': {
          const y = e.why === 'missed' ? this.hookedAt.y : this.fish.y, x = e.why === 'missed' ? this.hookedAt.x : this.fish.x;
          const row = clamp(this.rows.findIndex(r => r.y >= y - 4), 1, BOAT_ROW - 1);
          this.leaper?.root.setVisible(false);
          this.leaper = this.doll(NEIGHBOURS[this.sim!.zone], this.flyers);
          this.escapeAt = { x: clamp(x + (e.why === 'missed' ? 34 * u : 0), 50 * u, this.w - 50 * u), row };
          s.lean.kick(-1.6); s.bend.kick(-8);
          this.splash(this.escapeAt.x, this.rows[row].y, 0.6);
          this.resetFloat();
          break;
        }
        case 'ready': this.aimed = null; this.stowed = true; break;
        case 'hot': this.hotZone.move(e.zone); break;
        case 'picked': s.gift.x = 0; s.gift.kick(6); s.hop.kick(-190); { const at = this.inBoat(0, -150); this.sparkle(at.x, at.y, 12); } break;
        case 'huntStart': this.mood.light = 'gold'; this.mood.startSweep(); this.koi.come(); break;
        case 'huntWon': this.koi.go(true); break;
        case 'huntLost': this.koi.go(false); break;
        case 'stormStart': this.mood.light = 'storm'; break;
        case 'stormEnd': this.mood.light = null; this.mood.showRainbow(); break;
        case 'rush': this.mood.light = 'dusk'; break;
        case 'hit':
          this.pranks.hit(e.card, { float: { x: this.float.x, y: this.waterAt() }, fish: this.fish }, e.long ?? (e.card === 'tangle' ? this.sim?.reel?.knot || undefined : undefined), this.crew.spot(e.by));
          s.hop.kick(-240); s.hat.kick(-280); s.hatTurn.kick(2.6);
          break;
        case 'tap': this.pranks.tap(e.card, this.sim?.bother?.left ?? 0); s.squash.kick(1.2); s.lean.kick(1.3); s.hat.kick(-90); break;
        case 'chased': case 'robbed': this.pranks.over(e.card, e.type === 'chased'); s.hop.kick(e.type === 'chased' ? -260 : -60); break;
        case 'duelSoon': this.giant.lurk(); s.nod.kick(-1.4); break;
        case 'duelStart': s.lean.kick(-3); s.squash.kick(-2.4); s.roll.kick(1.4); s.hat.kick(-300); this.leaper?.root.setVisible(false); break;
        case 'duelEnd': this.resetFloat(); break;
        case 'back': this.fish = { ...this.hookedAt }; this.splash(this.fish.x, this.fish.y, 0.6); break;
        case 'over': this.hotZone.move(null); break;
      }
    }
  }

  /** Where something is on the page, in CSS pixels, for the interface on top. */
  spot(name: 'float' | 'fish' | 'boat' | 'catch' | 'chest' | ZoneId): Spot {
    const { u } = this;
    if (name === 'shallows' || name === 'reef' || name === 'deep') {
      const { x, rows } = this.zones[name], low = this.h < 480 && this.w > this.h;
      // On a phone on its side the zones are close together, so their signs stand beside each other.
      return this.seen(low ? this.w * { shallows: 0.52, reef: 0.7, deep: 0.86 }[name] : (x[0] + x[1]) / 2, (this.rows[rows[0]].y + this.rows[rows[rows.length - 1]].y) / 2);
    }
    if (name === 'chest') return this.seen(this.chest.place.x, this.chest.place.y - 80 * u);
    if (name === 'float') return this.seen(this.float.x, this.waterAt());
    if (name === 'fish') return this.seen(this.fish.x, this.fish.y);
    if (name === 'catch') return this.seen(this.boatAt.x + 34 * u, this.boatAt.y - 262 * u);
    return this.seen(this.boatAt.x, this.boatAt.y);
  }

  private seen(x: number, y: number): Spot { const cam = this.cameras.main, z = cam.zoom / this.dpr; return { x: (x - cam.scrollX) * z, y: (y - cam.scrollY) * z }; }
  many(n: number): number { return max(1, Math.round(n * (this.calm ? 0.35 : 1) * this.plenty)); }
  private waterAt(): number { return this.rows[this.aimed?.row ?? 2]?.y ?? 0; }
  sparkle(x: number, y: number, n: number): void { this.sparks.explode(this.many(n), x / this.u, y / this.u); }

  // ------------------------------------------------------------------ frames
  override update(_time: number, delta: number): void {
    if (!this.built) return;
    const dt = min(0.05, delta / 1000);
    this.t += dt;
    // The rules follow the real time, also where the pictures cannot keep up.
    this.hooks.tick(min(0.25, delta / 1000));
    this.watchSpeed(delta);
    this.act();
    for (const spring of Object.values(this.s)) spring.step(dt);
    this.moveBay(dt);
    // The golden light ends with the hunt, also when the koi was won long before.
    if (this.mood.light === 'gold' && this.sim?.hunt === null) this.mood.light = null;
    this.mood.update(dt, this.t, this.island, this.sun, this.clouds.map(c => c.img));
    this.koi.update(dt, this.t);
    this.hotZone.update(dt, this.t);
    this.shoals.update(dt, this.t);
    this.chest.update(dt, this.t);
    this.moveBoat(dt);
    this.giant.update(dt, this.t, !!this.sim?.duel, { x: this.boatAt.x + 120 * this.u, y: this.boatAt.y - 40 * this.u }, this.crew.spot(this.rival) ?? { x: this.w * 0.84, y: this.rows[2].y });
    this.crew.giant = this.giant.here ? this.giant.mouth : null;
    this.moveTackle(dt);
    this.moveFish(dt);
    if (this.sim?.phase !== 'over') { this.crew.update(dt, this.t, this.inBoat(-18, -262)); this.pranks.update(dt, this.t, { tip: this.tipAt(), float: this.float, catch: this.phase === 'landing' && this.leaper ? this.leaper.root : this.inBoat(74, -130) }); }
    this.moveCamera();
  }

  private watchSpeed(delta: number): void {
    this.slow = lerp(this.slow, delta > 24 ? 1 : 0, 0.02);
    if (this.slow > 0.6 && this.plenty > 0.4) { this.plenty -= 0.3; this.slow = 0; this.glints.splice(this.glints.length >> 1).forEach(g => g.img.destroy()); }
  }

  /** What the otter wants to do. The springs decide how it gets there. */
  private act(): void {
    const { s, sim, phase } = this, at = sim?.at ?? 0, reel = sim?.reel, tight = reel?.tension ?? 0;
    let lean = 0, nod = 0, rod = 54, bend = 0.05, cheer = 0, shrug = 0, face = 'open smile', zoom = 0;
    s.sink.to = 0; s.dart.to = 0; s.bang.to = 0; s.jolt.to = 0; s.roll.to = 0; s.sag.to = 1; s.lunge.to = 0;
    switch (phase) {
      case 'casting': {
        const t = at / TIMES.cast;
        if (t < 0.36) { lean = -0.2; nod = -0.1; rod = 150; face = 'squint flat'; }
        else { lean = 0.2; nod = 0.08; rod = 24; face = t < 0.6 ? 'open oh' : 'open smile'; }
        break;
      }
      case 'waiting': lean = 0.075; nod = 0.02 + sin(this.t * 0.9) * 0.02; rod = 44; face = 'open flat'; break;
      case 'bite': lean = 0.17; nod = -0.08; rod = 36; bend = 0.75 + sin(this.t * 24) * 0.08; face = 'wide oh'; s.bang.to = 1; s.sink.to = 26 * this.u; s.roll.to = 0.05; break;
      case 'reeling': case 'duel': {
        const tug = reel!.mood === 'tug' || this.pranks.knotted;
        lean = this.pranks.shake(this.t) - 0.1 - tight * 0.12 + (tug ? 0.12 : 0); nod = 0.04; rod = lerp(74, 50, tight) - (tug ? 10 : 0);
        bend = 0.22 + tight * 0.72 + (tug ? 0.2 : 0);
        s.roll.to = 0.02 + tight * 0.05; s.sag.to = lerp(0.45, 0, clamp(tight * 2)); s.dart.to = tug ? 1 : 0; s.jolt.to = reel!.mood === 'warn' ? 1 : 0;
        zoom = 0.045;
        face = tug ? 'wide grit' : reel!.tooTight ? 'squint grit' : reel!.inGold ? 'happy grin' : sim!.holding ? 'open flat' : 'open smile';
        break;
      }
      case 'landing': lean = -0.16; nod = -0.2; rod = 92; bend = 0.3 * (1 - at); face = 'wide oh'; break;
      case 'reveal': cheer = 1; nod = -0.06; rod = 112; face = 'happy grin'; s.stow.to = at > 1.15 ? 1 : 0; break;
      case 'escaping': if (at > 0.28) { shrug = 1; nod = 0.16; rod = 104; face = 'side flat'; } else { face = 'wide oh'; rod = 92; } break;
      default: s.stow.to = 1; face = 'open smile';
    }
    s.lean.to = lean; s.nod.to = nod; s.rod.to = rod; s.bend.to = bend; s.cheer.to = cheer; s.shrug.to = shrug; s.zoom.to = this.calm ? 0 : zoom;
    this.wear(face);
  }

  private wear(face: string): void {
    // Open eyes blink now and then, sometimes twice.
    let [eyes, mouth] = face.split(' ');
    this.blinkIn -= 1 / 60;
    if (eyes === 'open' && this.blinkIn < 0.11) { eyes = 'shut'; if (this.blinkIn < 0) this.blinkIn = Math.random() < 0.22 ? 0.3 : 1.8 + Math.random() * 3; }
    const look = eyes + mouth;
    if (look === this.face) return;
    this.face = look;
    this.eyes.setTexture(`eyes-${eyes}`);
    this.mouth.setTexture(`mouth-${mouth}`);
  }

  private moveBay(dt: number): void {
    const { t, u, w } = this, swell = this.calm ? 0.35 : 1;
    this.rows.forEach((r, i) => {
      const scale = 0.5 * r.k * u, y = r.y + sin(t * 1.05 + i * 1.7) * 2.4 * r.k * u * swell;
      r.strip.y = y - WAVE.crest * scale;
      r.body.y = r.strip.y + (WAVE.high - WAVE.hem) * scale - 2;
      r.strip.tilePositionX = (sin(t * 0.42 + i * 2.1) * 26 * swell + (i % 2 ? 1 : -1) * t * 5 * swell) * r.k * u / scale;
    });
    for (const c of this.clouds) {
      c.x += c.speed * dt * swell;
      if (c.x > 1.25) c.x = -0.25;
      c.img.setPosition(c.x * w, c.y * this.horizon * 0.8 + 10 + sin(t * 0.5 + c.x * 9) * 2);
      this.fitPart(c.img, c.img.texture.key, c.size * u);
    }
    this.gulls.forEach((g, i) => {
      const x = (((t * 0.014 * swell + i * 0.045 + 0.2) % 1.4) - 0.2) * w;
      g.setPosition(x, this.horizon * (0.34 + i * 0.07) + sin(t * 0.8 + i) * 7);
      this.fitPart(g, 'gull', (0.62 - i * 0.1) * u);
      g.scaleY *= 0.82 + 0.3 * sin(t * 7 + i * 2);
    });
    for (const g of this.glints) {
      const life = (t * 0.55 + g.phase) % 3, shine = life < 1 ? sin(life * PI) : 0;
      if (life < dt * 0.56) { g.x = Math.random(); g.y = Math.random(); }
      const y = lerp(this.horizon + 6, this.boatAt.y + 60 * u, g.y ** 1.3), k = this.perspective(y);
      g.img.setPosition(g.warm ? this.sun.x + (g.x - 0.5) * (90 + 190 * k) * u : g.x * w, y).setAlpha(shine * (g.warm ? 0.85 : 0.6)).setDepth(this.depthAt(y) + 2);
      g.img.setDisplaySize(30 * k * u * (0.4 + shine * 0.6), 4.6 * k * u).setTint(g.warm ? 0xffe9ae : 0xffffff);
    }
    for (const r of this.rings) {
      r.age += dt;
      const p = r.age / r.long;
      r.img.setVisible(p < 1);
      if (p < 1) { const grow = 1 - (1 - p) ** 2; r.img.setDisplaySize(lerp(18, 150, grow) * r.size, lerp(6, 44, grow) * r.size).setAlpha((1 - p) ** 1.4); }
    }
  }

  // -------------------------------------------------------------------- boat
  /** From boat coordinates to the bay. */
  private inBoat(x: number, y: number): Spot { const p = this.boat.getWorldTransformMatrix().transformPoint(x, y); return { x: p.x ?? 0, y: p.y ?? 0 }; }

  private moveBoat(dt: number): void {
    const { t, u, s, sim } = this, wild = this.mood.light === 'storm' ? 1 + this.mood.amount * 1.5 : 1, swell = (this.calm ? 0.4 : 1) * wild;
    this.boat.setPosition(this.boatAt.x, this.boatAt.y + (sin(t * 1.35) * 3.2 * swell + s.dip.x * 0.1) * u).setScale(u).setRotation(sin(t * 1.02 + 0.8) * 0.017 * swell + s.roll.x);

    // Breathing, and stretching with every hop. What gets taller gets thinner.
    const breath = sin(t * 2.3) * 0.012, tall = clamp(1 + breath + s.squash.x * 0.055 - s.hop.v * 0.00035, 0.8, 1.2);
    this.angler.setPosition(SEAT.x, SEAT.y + min(2, s.hop.x)).setRotation(s.lean.x).setScale(2 - tall, tall);
    this.head.setRotation(s.nod.x - s.lean.x * 0.45 + sin(t * 1.15) * 0.012);
    const hat = ALL_PARTS['hat'].pivot;
    this.hat.setPosition(hat[0] - NECK.x, hat[1] - NECK.y + min(1.5, s.hat.x)).setRotation(s.hatTurn.x * 0.35 - s.nod.v * 0.03);
    this.tail.setRotation(sin(t * (this.phase === 'reveal' ? 13 : 1.9)) * (this.phase === 'reveal' ? 0.16 : 0.06) - s.lean.v * 0.03);
    this.scarfTail.setRotation(sin(t * 3.1) * 0.09 - s.lean.v * 0.09 + s.hop.v * 0.0012);

    if (sim?.reel && sim.holding && this.phase !== 'landing') this.crank += dt * (15 - sim.reel!.tension * 7) * (sim.reel!.inGold ? 1.7 : 1);
    this.drawArms();

    this.showGifts();

    const stow = clamp(s.stow.x), p = this.prize;
    if (!p) return;
    p.root.setVisible(!this.stowed || stow < 0.97);
    if (!p.root.visible) return;
    const { size, lands, rest } = DOLLS[p.id], act = p.perform(t, sim?.phase === 'reveal' ? sim.at : 1.4), still = 1 - stow, big = 0.8 * size * (1 - stow * 0.45);
    if (stow > 0.06) this.shelve(false);
    p.root.setPosition(74, rest + stow * 66 - act.hop * still).setRotation((lands === 'dive' ? PI / 2 : lands === 'stand' ? -PI / 2 : 0) + act.lean * still);
    if (lands === 'sit') p.root.setScale(big * act.wide, big * act.tall); else p.root.setScale(big * act.tall, big * act.wide);
  }

  /** The catch hangs over the front of the bucket, or stands inside. */
  private shelve(over: boolean): void { const fish = this.prize!.root as Phaser.GameObjects.GameObject, front = this.bucket as Phaser.GameObjects.GameObject; if (over) this.boat.moveAbove(fish, front); else this.boat.moveBelow(fish, front); }

  /** The streak, the lantern of the Final Rush, and what the player has picked. */
  private showGifts(): void {
    const { s, t, sim } = this, streak = sim?.streak ?? 0, late = !!sim && sim.rush;
    s.flame.to = streak >= STREAKS[1][0] ? 1.35 : streak >= STREAKS[0][0] ? 1 : 0;
    s.lantern.to = late ? 1 : 0;
    const grow = (img: Img, by: number, tall = 1): void => { img.setVisible(by > 0.03).setScale(img.getData('size') * by, img.getData('size') * by * tall); };
    grow(this.flame, s.flame.x * (1 + sin(t * 17) * 0.05), 1 + sin(t * 23) * 0.09);
    this.flame.setRotation(sin(t * 11) * 0.08 - s.roll.v * 0.12);
    grow(this.lantern, s.lantern.x);
    this.lampLight.setVisible(s.lantern.x > 0.05).setAlpha(clamp(s.lantern.x) * (0.8 + sin(t * 5) * 0.08));
    const own = sim?.upgrades ?? [], last = own[own.length - 1];
    for (const [id, img] of Object.entries(this.gifts)) grow(img, own.includes(id as UpgradeId) ? (id === last ? max(0, s.gift.x) : 1) : 0);
  }

  /** The rod, and arms that reach for it. Drawn from the otter's seat. */
  private drawArms(): void {
    const { s } = this, a = s.rod.x, r = (a * PI) / 180, shrug = clamp(s.shrug.x, -0.1, 1.15), cheer = clamp(s.cheer.x, -0.1, 1.2);
    // A rod that swings fast is left behind by its own tip.
    const look = ROD_LOOKS[this.gear], bend = clamp((s.bend.x + s.rod.v * 0.0011) * look.bend, -0.8, 1.4);
    const base = { x: 36 + (54 - a) * 0.2 + shrug * 4, y: -34 - max(0, a - 54) * 0.34 - max(0, 54 - a) * 0.3 + shrug * 20 };
    const d = { x: cos(r), y: -sin(r) }, n = { x: sin(r), y: cos(r) };
    const along = (p: number): Spot => ({ x: base.x + d.x * ROD * (p - 0.13 * bend * bend * p * p) + n.x * bend * 66 * p ** 2.3, y: base.y + d.y * ROD * (p - 0.13 * bend * bend * p * p) + n.y * bend * 66 * p ** 2.3 });

    const g = this.rod.clear(), steps = 14, strong = this.sim?.upgrades.includes('line'), handle = hex(look.grip), body = hex(look.body), ring = hex(strong ? PAINT.sun : look.ring), every = strong ? 2 : look.every;
    for (const pass of [0, 1]) {
      for (let i = 0; i < steps; i++) {
        const p = i / steps, from = along(i ? p : -0.1), to = along((i + 1) / steps), wide = lerp(look.wide[0], look.wide[1], p);
        const color = p < 0.17 ? handle : i === steps - 1 ? hex(PAINT.coral) : i % every ? body : ring;
        g.lineStyle(pass ? wide : wide + 4.6, pass ? color : hex(INK), 1).lineBetween(from.x, from.y, to.x, to.y);
        g.fillStyle(pass ? color : hex(INK), 1).fillCircle(to.x, to.y, (pass ? wide : wide + 4.6) / 2);
      }
    }
    const hub = along(0.2), cx = hub.x + n.x * 9, cy = hub.y + n.y * 9;
    g.fillStyle(hex(INK), 1).fillCircle(cx, cy, 10.4).fillStyle(hex(look.reel), 1).fillCircle(cx, cy, 7.8).fillStyle(0x8fa7ad, 1).fillCircle(cx, cy, 3.4);
    const kx = cx + cos(this.crank) * 11, ky = cy + sin(this.crank) * 11;
    g.lineStyle(4.6, hex(INK), 1).lineBetween(cx, cy, kx, ky).fillStyle(hex(INK), 1).fillCircle(kx, ky, 5).fillStyle(hex(PAINT.coral), 1).fillCircle(kx, ky, 3);
    this.tip = along(1);

    const grip = along(0.03), far = this.phase === 'reeling' || this.phase === 'duel' ? { x: kx, y: ky } : along(0.24);
    const wave = sin(this.t * 13) * 5 * clamp(cheer);
    this.limb(this.armBack.clear(), { x: 22, y: -56 }, { x: lerp(far.x, 74, shrug), y: lerp(far.y, -62, shrug) }, 12);
    this.limb(this.armFront.clear(), { x: -10, y: -56 }, { x: lerp(lerp(grip.x, -66 + wave, cheer), -66, shrug), y: lerp(lerp(grip.y, -112, cheer), -60, shrug) }, lerp(16, -6, clamp(cheer)));
  }
  private tip: Spot = { x: 0, y: 0 };

  private limb(g: Pen, from: Spot, to: Spot, drop: number): void {
    const mid = { x: (from.x + to.x) / 2 - 3, y: (from.y + to.y) / 2 + drop }, points: Spot[] = [];
    for (let i = 0; i <= 9; i++) { const p = i / 9, q = 1 - p; points.push({ x: q * q * from.x + 2 * q * p * mid.x + p * p * to.x, y: q * q * from.y + 2 * q * p * mid.y + p * p * to.y }); }
    const path = points as unknown as Phaser.Math.Vector2[];
    g.lineStyle(21, hex(INK), 1).strokePoints(path).fillStyle(hex(INK), 1).fillCircle(from.x, from.y, 10.5).fillCircle(to.x, to.y, 12.4);
    g.lineStyle(15, hex(PAINT.fur), 1).strokePoints(path).fillStyle(hex(PAINT.fur), 1).fillCircle(from.x, from.y, 7.5).fillStyle(0xa87450, 1).fillCircle(to.x, to.y, 9.4);
  }

  // ------------------------------------------------------------ line and float
  private tipAt(): Spot { const p = this.angler.getWorldTransformMatrix().transformPoint(this.tip.x, this.tip.y); return { x: p.x ?? 0, y: p.y ?? 0 }; }

  private resetFloat(): void { if (!this.built) return; this.moveBoat(0); const tip = this.tipAt(); this.float = { x: tip.x, y: tip.y + 30 * this.u }; this.floatWas = { ...this.float }; }

  private moveTackle(dt: number): void {
    const { u, t, s, sim, phase } = this, at = sim?.at ?? 0, tip = this.tipAt(), cast = at / TIMES.cast;
    const swinging = phase === 'ready' || phase === 'over' || phase === 'reveal' || phase === 'escaping' || (phase === 'casting' && cast < 0.44);
    let end: Spot = this.float, tilt = 0, size = 0.82, tremble = 0, depth = 183;

    if (swinging) this.dangle(dt, tip);
    else if (phase === 'casting') {
      this.thrownFrom ??= { ...this.float };
      const p = clamp((cast - 0.44) / 0.56), to = this.aimed!, y = this.rows[to.row].y;
      this.float = { x: lerp(this.thrownFrom.x, to.x, 1 - (1 - p) ** 1.3), y: lerp(this.thrownFrom.y, y, p * p * 0.75 + p * 0.25) - sin(p * PI) * 74 * u };
      tilt = p * 7; size = lerp(0.82, this.perspective(y), p);
      s.sag.x = -1.5 * (1 - p); s.sag.v = 0;
      if (p > 0.75) depth = this.rows[to.row].depth - 1;
    } else if (phase === 'waiting' || phase === 'bite') {
      const row = this.rows[this.aimed!.row], shake = phase === 'bite' ? sin(t * 31) * 2.6 * u : 0;
      size = row.k; tilt = sin(t * 1.7) * 0.1 + shake * 0.06;
      this.float = { x: this.aimed!.x + shake, y: row.strip.y + WAVE.crest * 0.5 * row.k * u - 2 * u * row.k + sin(t * 2.2) * 1.3 * u + s.sink.x };
      depth = row.depth - 1;
      if (phase === 'bite' && this.every(0.34, dt)) { this.ripple(this.float.x, row.y, 0.85, 0.8); this.drops.explode(this.many(5), this.float.x / u, row.y / u); }
    } else if (phase === 'reeling') {
      const k = this.perspective(this.fish.y);
      this.float = { x: this.fish.x + 16 * u * k, y: this.fish.y - 12 * u * k };
      size = k * 0.95; tilt = -0.5; depth = this.depthAt(this.fish.y) + 4; tremble = sim!.reel!.tension ** 2 * 3.4 * u;
    } else if (phase === 'landing' && this.leaper) end = this.mouthOf(this.leaper.root);
    else if (phase === 'duel') { end = this.float = this.giant.mouth; tremble = sim!.reel!.tension ** 2 * 3.4 * u; }

    const onHook = phase !== 'landing' && phase !== 'duel';
    this.bobber.setVisible(onHook).setPosition(this.float.x, this.float.y).setRotation(tilt).setDepth(depth);
    this.fitPart(this.bobber, 'bobber', size * u * 1.12);
    this.collar.setVisible(phase === 'reeling').setPosition(this.float.x, this.float.y + 7 * u * size).setDepth(depth + 1);
    if (phase === 'reeling') this.fitPart(this.collar, 'collar', size * u * (0.8 + 0.1 * sin(t * 15)));
    if (onHook) end = { x: this.float.x + sin(tilt) * 26 * u * size, y: this.float.y - cos(tilt) * 31 * u * size };
    this.drawLine(tip, end, swinging ? 0 : s.sag.x, tremble);
  }

  /** The float hangs from the tip like a small pendulum. */
  private dangle(dt: number, tip: Spot): void {
    const { u } = this, long = 34 * u, f = this.float, was = this.floatWas;
    if (!dt) return;
    const vx = (f.x - was.x) * 0.965, vy = (f.y - was.y) * 0.965;
    this.floatWas = { x: f.x, y: f.y };
    let x = f.x + vx, y = f.y + vy + 1500 * u * dt * dt;
    const dx = x - tip.x, dy = y - tip.y, far = Math.hypot(dx, dy) || 1;
    if (far > long) { x = tip.x + (dx / far) * long; y = tip.y + (dy / far) * long; }
    this.float = { x, y };
  }

  private drawLine(from: Spot, to: Spot, sag: number, tremble: number): void {
    const { u, t } = this, g = this.line.clear(), far = Math.hypot(to.x - from.x, to.y - from.y), mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 + sag * (16 * u + far * 0.13) };
    const points: Spot[] = [], nx = -(to.y - from.y) / (far || 1), ny = (to.x - from.x) / (far || 1);
    for (let i = 0; i <= 18; i++) {
      const p = i / 18, q = 1 - p, shiver = tremble ? sin(p * PI) * sin(t * 82 + p * 10) * tremble : 0;
      points.push({ x: q * q * from.x + 2 * q * p * mid.x + p * p * to.x + nx * shiver, y: q * q * from.y + 2 * q * p * mid.y + p * p * to.y + ny * shiver });
    }
    const path = points as unknown as Phaser.Math.Vector2[], tight = this.phase !== 'landing' && !!this.sim?.reel?.tooTight;
    g.lineStyle(3.2 * u, 0x1d5366, 0.34).strokePoints(path).lineStyle(1.7 * u, tight ? 0xffd9cc : this.sim?.upgrades.includes('line') ? 0xffe28a : 0xfffdf7, 1).strokePoints(path);
  }

  // -------------------------------------------------------------------- fish
  private moveFish(dt: number): void {
    const { u, t, s, sim, phase, shadow } = this, at = sim?.at ?? 0;
    shadow.setVisible(phase === 'waiting' || phase === 'bite' || phase === 'reeling');
    this.leaper?.root.setVisible(phase === 'landing' || phase === 'escaping');
    this.shine(dt);
    this.showMarks();
    let face = 1, turn = 0;

    if (phase === 'waiting') {
      const p = Number.isFinite(sim!.length) ? clamp(at / sim!.length) : 0, a = t * 1.75, wide = lerp(104, 44, p) * u * this.perspective(this.waterAt()) * 1.15, y = this.waterAt() + 24 * u, near = clamp(s.lunge.x, 0, 1);
      this.fish = { x: lerp(this.float.x + cos(a) * wide, this.float.x - 14 * u, near), y: lerp(y + sin(a) * wide * 0.27, y - 8 * u, near) };
      face = clamp(-sin(a) * 1.9, -1, 1);
      shadow.setAlpha(this.pranks.scared ? 0 : clamp(at * 1.6) * lerp(0.62, 1, p));
    } else if (phase === 'bite') { this.fish = { x: this.float.x - 8 * u, y: this.waterAt() + 22 * u + sin(t * 26) * 2 * u }; face = 1; turn = -0.25 + sin(t * 22) * 0.12; shadow.setAlpha(1); }
    else if (phase === 'reeling') {
      const reel = sim!.reel!, warn = reel.mood === 'warn';
      this.pulled = lerp(this.pulled, reel.progress, 1 - Math.exp(-dt * 5));
      const from = this.hookedAt, to = { x: this.boatAt.x + 158 * u, y: this.boatAt.y - 40 * u }, away = Math.atan2(from.y - to.y, from.x - to.x), p = this.pulled;
      // The line tightens as it swims away and loosens as it comes back, so the player can see it coming.
      const weave = sin(t * 2.3) * lerp(16, 8, p) * u, run = (s.dart.x * 48 + reel.swim * lerp(26, 15, p)) * u;
      this.fish = { x: lerp(from.x, to.x, p) + cos(away) * run + weave + (warn ? sin(t * 46) * 4 * u : 0), y: lerp(from.y + 8 * u, to.y, p) + sin(away) * run * 0.8 + cos(t * 3.1) * 4 * u };
      // On a narrow screen the gauge stands at the right edge, and the fish makes room for it.
      const right = this.w - 34 * u - (this.h > this.w * 1.05 ? 104 * (1 - smooth((this.fish.y / this.h - 0.56) / 0.08)) : 0);
      this.fish.x = lerp(this.fish.x, clamp(this.fish.x, 30 * u, right), clamp(at * 2.5));
      // It faces away from the boat. Before a tug it turns and shakes itself.
      face = warn ? cos(t * 21) : 1; turn = clamp(away, -0.5, 0.5) * 0.6 + sin(t * 9) * 0.13;
      shadow.setAlpha(0.95);
      this.wake += dt * (reel.mood === 'tug' ? 34 : sim!.holding ? 15 : 6) * this.plenty;
      while (this.wake > 1) { this.wake--; this.foam.explode(1, (this.fish.x + (Math.random() - 0.5) * 34 * u) / u, (this.fish.y - 4 * u) / u); if (reel.mood === 'tug') this.drops.explode(this.many(2), this.fish.x / u, this.fish.y / u); }
      // In the gold the bobber throws sparks.
      this.glint = reel.inGold ? this.glint + dt * 11 * this.plenty : 0.7;
      if (this.glint > 1) { this.glint--; this.sparks.explode(1, this.float.x / u, this.float.y / u); }
      if (this.every(0.5, dt)) this.ripple(this.fish.x, this.fish.y, 0.6, 0.9);
    } else if (phase === 'duel') {
      this.fish = this.giant.mouth;
      this.glint = sim!.reel!.inGold ? this.glint + dt * 11 * this.plenty : 0.7;
      if (this.glint > 1) { this.glint--; this.sparks.explode(1, this.fish.x / u, this.fish.y / u); }
    } else if (phase === 'landing') this.leap(clamp(at / sim!.length), dt);
    else if (phase === 'escaping') this.sayGoodbye(at / TIMES.escape);

    if (shadow.visible) {
      const k = this.perspective(this.fish.y) * u * 0.74 * SHADOW[sim!.zone], swim = 1 + sin(t * 13) * 0.045;
      this.fitPart(shadow, 'shadow', k);
      shadow.setPosition(this.fish.x, this.fish.y + 8 * u).setRotation(turn).setDepth(this.depthAt(this.fish.y) + 3);
      shadow.scaleX *= (abs(face) < 0.22 ? 0.22 * (face < 0 ? -1 : 1) : face) * swim;
      shadow.scaleY *= 2 - swim;
    }
  }

  private showMarks(): void {
    const { s, u, bang, jolt } = this, size = s.bang.x, k = this.perspective(this.waterAt());
    bang.setVisible(size > 0.03);
    if (bang.visible) {
      // It stays clear of the top bar, and is never small, however far the float is.
      bang.setPosition(this.hookedAt.x, this.hookedAt.y - 34 * u * k).setRotation(sin(this.t * 17) * 0.09);
      this.fitPart(bang, 'bang', size * u * max(0.8, k) * (1 + sin(this.t * 11) * 0.05));
    }
    jolt.setVisible(s.jolt.x > 0.03);
    if (jolt.visible) { jolt.setPosition(this.fish.x, this.fish.y - 40 * u); this.fitPart(jolt, 'jolt', s.jolt.x * u * 1.25); }
  }

  /** Rays of light behind a rare fish. */
  private shine(dt: number): void {
    const { u, sim, phase, rays } = this, last = sim?.log[sim.log.length - 1], on = !!last?.rare && (phase === 'landing' || phase === 'reveal');
    rays.setVisible(on);
    if (!on) return;
    const at = phase === 'landing' && this.leaper ? this.leaper.root : this.inBoat(74, -120), grow = phase === 'landing' ? smooth(sim!.at / 0.5) : 1 - smooth((sim!.at - 1) / 0.5);
    rays.setPosition(at.x, at.y).setDisplaySize(430 * u * grow, 430 * u * grow).setAlpha(0.9).setDepth(phase === 'landing' ? 182 : 158);
    if (!this.calm) rays.rotation += dt * 0.6;
  }

  /** Out of the water, over the rod and into the bucket. */
  private leap(t: number, dt: number): void {
    if (!this.leaper) return;
    const { u } = this, { root, id } = this.leaper, { size, lands, rest } = DOLLS[id], p = clamp(t / 0.97), to = this.inBoat(74, lands === 'dive' ? -112 : rest), from = this.breach;
    const top = { x: lerp(from.x, to.x, 0.42), y: min(from.y, to.y) - 330 * u }, q = 1 - p;
    root.setPosition(q * q * from.x + 2 * q * p * top.x + p * p * to.x, q * q * from.y + 2 * q * p * top.y + p * p * to.y);
    const near = lerp(0.74, 1.32, sin(p * PI)) * u * lerp(1, size, 0.8), shimmy = sin(this.t * 34) * 0.1 * sin(p * PI);
    // It leaves nose up, turns once with the most speed at the top, and arrives the way it will stay.
    const start = lands === 'sit' ? -0.5 : -1.25, end = PI * (lands === 'dive' ? 2.5 : lands === 'sit' ? 2 : 1.5);
    root.setRotation(lerp(start, end, smooth((p - 0.12) / 0.76))).setScale(near * (1 + shimmy), near * (1 - shimmy)).setDepth(183);
    this.leaper.flap(this.t, 1);
    if (p < 0.85 && this.every(0.035, dt)) this.drops.explode(this.many(2), root.x / u, root.y / u);
  }

  /** Half out of the water, a wink, a wave of the fin, and gone. */
  private sayGoodbye(t: number): void {
    if (!this.leaper) return;
    const { u } = this, { root } = this.leaper, row = this.rows[this.escapeAt.row], k = max(0.85, row.k) * u;
    const up = t < 0.72 ? popOut(t / 0.2) : 1 - smooth((t - 0.72) / 0.16);
    this.leaper.flap(0, 0);
    root.setPosition(this.escapeAt.x, row.y + lerp(84, -14, up) * k + sin(this.t * 5) * 1.5 * u).setRotation(PI / 2 - 0.14 + sin(this.t * 6) * 0.06).setScale(-k, k).setDepth(row.depth - 1);
    this.leaper.wave(t > 0.16 && t < 0.74 ? -0.9 + sin(this.t * 17) * 0.55 : 0);
    this.leaper.wink(t > 0.3 && t < 0.74);
    if (t > 0.76 && this.gone !== this.sim) { this.gone = this.sim; this.splash(this.escapeAt.x, row.y, 0.5); }
    if (t < 0.7) this.gone = null;
  }
  private gone: FishingSim | null = null;

  private mouthOf(root: Box): Spot { const p = root.getWorldTransformMatrix().transformPoint(62, 3); return { x: p.x ?? 0, y: p.y ?? 0 }; }

  // ------------------------------------------------------------------- water
  private beat = 0;
  /** True about once in this many seconds. */
  private every(seconds: number, dt: number): boolean { this.beat += dt; if (this.beat < seconds) return false; this.beat = 0; return true; }

  ripple(x: number, y: number, size: number, long: number): void {
    const r = this.rings.reduce((a, b) => (a.age / a.long > b.age / b.long ? a : b));
    r.age = 0; r.long = long; r.size = size * this.perspective(y) * this.u;
    r.img.setPosition(x, y + 3 * this.u).setDepth(this.depthAt(y + 2) + 3);
  }

  splash(x: number, y: number, size: number): void {
    const { u } = this;
    this.ripple(x, y, 0.7 + size * 0.5, 0.7 + size * 0.4);
    if (size > 0.6) this.ripple(x, y, 0.4 + size * 0.4, 0.5 + size * 0.3);
    (size > 0.6 ? this.bigDrops : this.drops).explode(this.many(8 + size * 16), x / u, y / u);
    this.foam.explode(this.many(4 + size * 8), x / u, y / u);
  }

  private moveCamera(): void {
    const cam = this.cameras.main, z = this.dpr * (1 + this.s.zoom.x), f = { x: lerp(this.boatAt.x, this.fish.x || this.w / 2, 0.55), y: lerp(this.boatAt.y, this.fish.y || this.h / 2, 0.5) };
    // Zooming in keeps the point between the boat and the fish where it is.
    cam.setZoom(z).setScroll(f.x * (1 - this.dpr / z), f.y * (1 - this.dpr / z));
  }
}

/** The moving picture of the bay. It shows a FishingSim and never changes one. */
export class BayStage {
  private game: Phaser.Game;
  private scene = new BayScene();
  private dpr = min(2, max(1, devicePixelRatio || 1));

  constructor(host: HTMLElement, hooks: StageHooks) {
    const { width, height } = host.getBoundingClientRect();
    this.scene.start(hooks, width, height, this.dpr);
    this.game = new Phaser.Game({
      type: Phaser.AUTO, parent: host, backgroundColor: PAINT.shallow, banner: false, audio: { noAudio: true }, input: false,
      scale: { mode: Phaser.Scale.NONE, width: width * this.dpr, height: height * this.dpr, zoom: 1 / this.dpr },
      render: { powerPreference: 'high-performance', stencil: false },
      scene: this.scene,
    });
  }

  setSim(sim: FishingSim | null): void { this.scene.begin(sim); }
  handle(events: FishingEvent[]): void { this.scene.handle(events); }
  room(mates: Mate[] | null, me?: number, starts?: number | null): void { this.scene.room(mates, me, starts); }
  happened(e: RoomEvent, mine: Mate | null): void { this.scene.happened(e, mine); }
  water(levels: Record<ZoneId, number> | null): void { this.scene.water(levels); }
  hold(rod: RodId | null): void { this.scene.hold(rod); }
  tug(share: number, rival: number): void { this.scene.tug(share, rival); }
  get ink(): BayScene['ink'] { return this.scene.ink; }
  aim(x: number, y: number): ZoneId { return this.scene.aim(x, y); }
  aimAt(zone: ZoneId): void { this.scene.aimAt(zone); }
  spot(name: Parameters<BayScene['spot']>[0]): Spot { return this.scene.spot(name); }

  resize(width: number, height: number): void {
    if (!this.game.isBooted || !width || !height) return;
    this.game.scale.resize(width * this.dpr, height * this.dpr);
    this.scene.resize(width, height);
  }

  destroy(): void { this.game.destroy(true); }
}
