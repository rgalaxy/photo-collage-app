import { CROP, CROPS, CropId, DAY_NIGHT_SECONDS, GRID, MONKEY_PATIENCE, RAIN_SECONDS, TERRACE_NAMES, Terrace, short, terraceAt } from './kebun-data';
import { OWN_ROTTEN_ART, Sprite, SpriteKey, SpriteSet, TERRACE_COLORS, TERRACE_GLOW, TREE_CROPS } from './kebun-assets';
import { KebunSim, Plot } from './kebun-sim';
import { CLOUD_H, CLOUD_W, CloudPainter, drawSky, skyAt } from './kebun-sky';

/** Art units: one tile is 128 wide, 64 deep; each terrace step is LIFT high. */
const TILE = 128;
const LIFT = 40;
const FONT = "'Lemon', 'Baloo 2', sans-serif";
const INK = '#1d1b4a';

/** How long a part of the hill stays lit after picking a seed that likes it. */
const LIT_SECONDS = 3.5;

/** The part of the canvas the interface leaves free, in CSS pixels. */
export interface Viewport { x: number; y: number; w: number; h: number }

interface Floater { x: number; y: number; text: string; color: string; age: number; size: number }
interface Flight { from: [number, number]; to: [number, number]; key: SpriteKey; age: number; delay: number }
interface Puff { x: number; y: number; age: number; drift: number }
interface Prop { c: number; r: number; dx: number; dy: number; key: (sim: KebunSim) => SpriteKey | null; sway?: number }

/** What stands on the strip behind the plots. Bought tools appear here. */
const PROPS: Prop[] = [
  { c: -1, r: -1, dx: 0, dy: 0, key: () => 'pisang', sway: 0.012 },
  { c: -1, r: 0, dx: 0, dy: 0, key: s => (s.levels.gembor ? 'gembor' : 'bunga') },
  { c: 0, r: -1, dx: 0, dy: 0, key: s => (s.levels.arit ? 'arit' : 'bunga') },
  { c: -1, r: 1, dx: 0, dy: 0, key: s => (s.levels.bibit ? 'bibit' : null) },
  { c: 1, r: -1, dx: 0, dy: 0, key: s => (s.levels.kompos ? 'kompos' : null) },
  { c: -1, r: 2, dx: -14, dy: 0, key: () => 'penjor', sway: 0.02 },
  { c: 2, r: -1, dx: 0, dy: 4, key: s => (s.levels.sawah ? 'sawah' : 'bunga'), sway: 0.02 },
  { c: -1, r: 3, dx: 0, dy: 0, key: s => `lumbung-${s.levels.lumbung}` as SpriteKey },
  { c: 3, r: -1, dx: 0, dy: 0, key: () => 'warung' },
];

export class KebunRenderer {
  /** Off for the title screen, where the hill is only a backdrop. */
  showMarkers = true;

  private g: CanvasRenderingContext2D;
  private sky: CanvasRenderingContext2D;
  private sim: KebunSim | null = null;
  private view: Viewport = { x: 0, y: 0, w: 1, h: 1 };
  private w = 1;
  private h = 1;
  private dpr = 1;
  private skyDpr = 1;
  /** CSS pixels per art unit, and where cell (0, 0) at sea level sits. */
  private unit = 1;
  private ox = 0;
  private oy = 0;
  private cache = new Map<string, HTMLCanvasElement>();
  private ground: HTMLCanvasElement | null = null;
  private clouds = new CloudPainter();
  private time = 0;
  /** Extra sky time on the title and final screens, where the game clock stands still. */
  private idle = 0;
  private skyAge = 1;
  private pops = new Map<number, number>();
  /** Seed in the player's hand, and how much longer its terrace stays lit. */
  private selected: CropId | null = null;
  private lit = 0;
  private barnPop = 1;
  private barnAlarm = 0;
  private floaters: Floater[] = [];
  private flights: Flight[] = [];
  private puffs: Puff[] = [];
  private puffIn = 0;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private canvas: HTMLCanvasElement, private skyCanvas: HTMLCanvasElement, private sprites: SpriteSet) {
    this.g = canvas.getContext('2d')!;
    this.sky = skyCanvas.getContext('2d')!;
  }

  setSim(sim: KebunSim): void {
    this.sim = sim;
    this.floaters = [];
    this.flights = [];
    this.pops.clear();
    this.idle = 0;
  }

  resize(w: number, h: number, view: Viewport): void {
    this.w = w;
    this.h = h;
    this.view = view;
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.skyDpr = Math.min(this.dpr, 1.5);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.skyCanvas.width = Math.round(w * this.skyDpr);
    this.skyCanvas.height = Math.round(h * this.skyDpr);
    // The hill is 640 wide; 500 tall fits every plot and its treetops. The
    // volcano may peek out behind the interface.
    // The title screen is only a picture, so it leaves room for all of it.
    this.unit = this.showMarkers ? Math.min(view.w / 652, view.h / 500, 1.4) : Math.min(view.w / 700, view.h / 640, 1.4);
    this.ox = view.x + view.w / 2;
    this.oy = view.y + view.h / 2 - (this.showMarkers ? 34 : -4) * this.unit;
    this.cache.clear();
    this.ground = null;
    this.skyAge = 1;
  }

  // ---------------------------------------------------------------- geometry
  /** Centre of a tile's top face, in CSS pixels. */
  private at(c: number, r: number, lift = terraceAt(c, r)): [number, number] {
    return [
      this.ox + (c - r) * (TILE / 2) * this.unit,
      this.oy + ((c + r) * (TILE / 4) - lift * LIFT) * this.unit,
    ];
  }

  plotCenter(id: number): [number, number] {
    const p = this.sim!.plots[id];
    return this.at(p.c, p.r);
  }

  /**
   * Which plot is under the finger. Tall ripe trees can be tapped on their
   * crown; everything else is picked by its tile.
   */
  plotAt(x: number, y: number): number | null {
    if (!this.sim) return null;
    const u = this.unit;
    let tile: number | null = null;
    let crown: number | null = null;
    for (const p of this.sim.plots) {
      const [px, py] = this.at(p.c, p.r);
      if (Math.abs(x - px) / (66 * u) + Math.abs(y - py) / (34 * u) <= 1) tile = p.id;
      const tall = p.crop && TREE_CROPS.includes(p.crop) && (p.state === 'ripe' || p.state === 'rotten');
      if (tall && Math.hypot((x - px) / (34 * u), (y - (py - 66 * u)) / (44 * u)) <= 1) crown = p.id;
    }
    return crown ?? tile;
  }

  /** Which landmark is under the finger, so tapping it can open its panel. */
  landmarkAt(x: number, y: number): 'barn' | 'shop' | null {
    const near = (c: number, r: number): boolean => {
      const [px, py] = this.at(c, r);
      return Math.abs(x - px) < 50 * this.unit && y < py + 24 * this.unit && y > py - 100 * this.unit;
    };
    return near(-1, 3) ? 'barn' : near(3, -1) ? 'shop' : null;
  }

  // ----------------------------------------------------------------- effects
  pop(plot: number): void { this.pops.set(plot, 0); }

  float(plot: number, text: string, color = '#ffffff', size = 17, below = 0): void {
    const [x, y] = this.plotCenter(plot);
    this.floaters.push({ x, y: y - 40 * this.unit + below, text, color, size, age: 0 });
  }

  /** Send harvested crops flying into the barn. */
  fly(plot: number, crop: CropId, count: number): void {
    const from = this.plotCenter(plot);
    const to = this.at(-1, 3);
    for (let i = 0; i < Math.min(count, 4); i++) {
      this.flights.push({
        from: [from[0] + (i - 1) * 12 * this.unit, from[1] - 30 * this.unit],
        to: [to[0], to[1] - 50 * this.unit], key: `item-${crop}`, age: 0, delay: i * 0.06,
      });
    }
  }

  /** Pick a seed: the part of the hill it likes lights up, with its name. */
  select(crop: CropId): void {
    this.selected = crop;
    this.lit = LIT_SECONDS;
  }

  /** Shake the barn and flash its sign: no room for this harvest. */
  alarmBarn(): void { this.barnAlarm = 1; }

  /** Repaint the static layer, e.g. after land or a tool was bought. */
  refreshGround(): void { this.ground = null; }

  // -------------------------------------------------------------------- draw
  draw(dt: number): void {
    const sim = this.sim;
    if (!sim) return;
    this.time += dt;
    if (!this.showMarkers && !this.calm) this.idle += dt * 2.5;
    const phase = ((sim.time + this.idle) % DAY_NIGHT_SECONDS) / DAY_NIGHT_SECONDS;
    const { g, dpr } = this;

    // Clouds drift slowly, so the sky only needs half the frames.
    this.skyAge += dt;
    if (this.skyAge > 1 / 31) {
      this.skyAge = 0;
      this.sky.setTransform(this.skyDpr, 0, 0, this.skyDpr, 0, 0);
      drawSky(this.sky, this.w, this.h, phase, this.calm ? 0 : this.time, this.clouds, this.skyDpr);
    }

    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    this.drawSmoke(dt);
    this.ground ??= this.paintGround(sim);
    g.drawImage(this.ground, 0, 0, this.w, this.h);

    this.barnPop = Math.min(1, this.barnPop + dt * 4);
    const cells = [...sim.plots].sort((a, b) => a.c + a.r - (b.c + b.r));
    this.lit = Math.max(0, this.lit - dt);
    if (this.showMarkers) for (const p of cells) if (p.state === 'locked') this.lightTile(p);
    for (const p of PROPS) this.drawProp(sim, p);
    for (const p of cells) this.drawPlot(sim, p, dt);
    this.tint(phase);
    const { night } = skyAt(phase);
    if (night > 0) this.drawLamps(night);
    this.drawFrontClouds(phase);
    if (sim.rainLeft > 0) this.drawRain(Math.min(1, sim.rainLeft, RAIN_SECONDS - sim.rainLeft + 0.2));
    if (this.showMarkers) {
      for (const p of cells) this.drawMarker(sim, p);
      this.drawBarnSign(sim, dt);
      this.drawLitName();
    }
    this.drawMonkey(sim);
    this.drawFlights(dt);
    this.drawFloaters(dt);
  }

  private bitmap(key: SpriteKey): { img: HTMLCanvasElement; s: Sprite } {
    const s = this.sprites.get(key)!;
    let img = this.cache.get(key);
    if (!img) {
      const k = this.unit * this.dpr;
      img = document.createElement('canvas');
      img.width = Math.max(1, Math.ceil(s.def.w * k));
      img.height = Math.max(1, Math.ceil(s.def.h * k));
      img.getContext('2d')!.drawImage(s.image, 0, 0, img.width, img.height);
      this.cache.set(key, img);
    }
    return { img, s };
  }

  /** The ripe picture, browned: used for crops without their own rotten art. */
  private rottenBitmap(crop: CropId): { img: HTMLCanvasElement; s: Sprite } {
    if (OWN_ROTTEN_ART.includes(crop)) return this.bitmap(`${crop}-rotten`);
    const { img, s } = this.bitmap(`${crop}-ripe`);
    const id = `${crop}-browned`;
    let out = this.cache.get(id);
    if (!out) {
      out = document.createElement('canvas');
      out.width = img.width;
      out.height = img.height;
      const g = out.getContext('2d')!;
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.fillStyle = 'rgba(92, 70, 48, 0.68)';
      g.fillRect(0, 0, out.width, out.height);
      this.cache.set(id, out);
    }
    return { img: out, s };
  }

  private stamp(
    g: CanvasRenderingContext2D, b: { img: HTMLCanvasElement; s: Sprite }, x: number, y: number,
    o: { sx?: number; sy?: number; skew?: number; alpha?: number } = {},
  ): void {
    const { w, h, x: ax, y: ay } = b.s.def;
    const u = this.unit;
    g.save();
    g.translate(x, y);
    if (o.skew) g.transform(1, 0, o.skew, 1, 0, 0);
    if (o.sx !== undefined || o.sy !== undefined) g.scale(o.sx ?? 1, o.sy ?? 1);
    if (o.alpha !== undefined) g.globalAlpha = o.alpha;
    g.drawImage(b.img, -ax * u, -ay * u, w * u, h * u);
    g.restore();
  }

  /** Everything that only changes when something is bought: hill and volcano. */
  private paintGround(sim: KebunSim): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext('2d')!;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const [vx, vy] = this.at(-1, -1, 2);
    this.stamp(g, this.bitmap('volcano'), vx, vy + 34 * this.unit);
    for (let sum = -2; sum <= (GRID - 1) * 2; sum++) {
      for (let c0 = -1; c0 < GRID; c0++) {
        const r0 = sum - c0;
        if (r0 < -1 || r0 >= GRID) continue;
        const [x, y] = this.at(c0, r0);
        this.stamp(g, this.bitmap(`ground-${terraceAt(c0, r0)}`), x, y);
        const plot = c0 >= 0 && r0 >= 0 ? sim.plots[r0 * GRID + c0] : null;
        if (plot?.state === 'locked') this.stamp(g, this.bitmap('locked'), x, y);
      }
    }
    if (this.showMarkers) this.paintNames(g);
    return c;
  }

  /** Middle of a stretch of wall under a terrace's edge, on its left or right side. */
  private wall(terrace: Terrace, side: -1 | 1): [number, number] {
    const edge = 3 - terrace;
    // The coast's banner hangs closer to the front, clear of the clouds.
    const along = terrace === 0 ? 2 : (edge - 1) / 2;
    const [x, y] = side < 0 ? this.at(along, edge, terrace) : this.at(edge, along, terrace);
    return [x + side * (TILE / 4) * this.unit, y + (TILE / 8 + 21) * this.unit];
  }

  /** Cloth banners with the name of each terrace, hung along its walls. */
  private paintNames(g: CanvasRenderingContext2D): void {
    const u = this.unit;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const terrace of [2, 1, 0] as const) {
      for (const side of [-1, 1] as const) {
        const [x, y] = this.wall(terrace, side);
        g.save();
        g.translate(x, y);
        g.transform(1, -side * 0.5, 0, 1, 0, 0);
        g.font = `${19 * u}px ${FONT}`;
        const w = g.measureText(TERRACE_NAMES[terrace]).width + 18 * u;
        g.fillStyle = '#fffdf5';
        g.strokeStyle = INK;
        g.lineWidth = 2.6 * u;
        g.beginPath();
        g.roundRect(-w / 2, -12 * u, w, 24 * u, 3 * u);
        g.fill();
        g.stroke();
        g.fillStyle = TERRACE_COLORS[terrace];
        g.fillText(TERRACE_NAMES[terrace], 0, 1.5 * u);
        g.restore();
      }
    }
  }

  /** Colour a tile while its terrace is lit. */
  private lightTile(p: Plot): void {
    if (!this.lit || !this.selected || CROP[this.selected].terrace !== p.terrace) return;
    const { g } = this;
    const u = this.unit;
    const [x, y] = this.at(p.c, p.r);
    const fade = Math.min(1, this.lit * 2);
    g.globalAlpha = fade * (this.calm ? 0.7 : 0.7 + 0.15 * Math.sin(this.time * 6));
    g.fillStyle = TERRACE_GLOW[p.terrace];
    g.beginPath();
    g.moveTo(x, y - 31 * u);
    g.lineTo(x + 62 * u, y);
    g.lineTo(x, y + 31 * u);
    g.lineTo(x - 62 * u, y);
    g.fill();
    g.globalAlpha = fade;
    this.ring(x, y, 1, '#ffffff', 3);
    g.globalAlpha = 1;
  }

  /** The lit terrace's name, large and in front of the crops. */
  private drawLitName(): void {
    if (!this.lit || !this.selected) return;
    const { terrace } = CROP[this.selected];
    const [x, y] = this.wall(terrace, -1);
    this.g.globalAlpha = Math.min(1, this.lit * 2);
    this.pill(x, y, TERRACE_NAMES[terrace], '#ffffff', TERRACE_COLORS[terrace], 1.35);
    this.g.globalAlpha = 1;
  }

  private drawProp(sim: KebunSim, p: Prop): void {
    const key = p.key(sim);
    if (!key) return;
    const [x, y] = this.at(p.c, p.r);
    const barnKey = key.startsWith('lumbung');
    const barn = barnKey ? Math.sin(this.barnPop * Math.PI) * 0.07 : 0;
    const shake = barnKey ? Math.sin(this.time * 55) * 7 * this.barnAlarm : 0;
    this.stamp(this.g, this.bitmap(key), x + (p.dx + shake) * this.unit, y + p.dy * this.unit, {
      skew: p.sway && !this.calm ? Math.sin(this.time * 1.3 + p.c * 2 + p.r) * p.sway : 0,
      sx: 1 + barn, sy: 1 - barn,
    });
  }

  private drawPlot(sim: KebunSim, p: Plot, dt: number): void {
    if (p.state === 'locked') return;
    const { g } = this;
    const [x, y] = this.at(p.c, p.r);
    const wet = p.composted || sim.rainLeft > 0;
    this.stamp(g, this.bitmap(p.crop === 'padi' && p.state !== 'rotten' ? 'paddy' : wet ? 'soil-rich' : 'soil'), x, y);

    if (this.showMarkers) {
      this.lightTile(p);
      this.drawRing(p, x, y);
    }

    let pop = this.pops.get(p.id) ?? 1;
    if (pop < 1) {
      pop = Math.min(1, pop + dt * 3.2);
      this.pops.set(p.id, pop);
    }
    // A squash that settles: wide and low first, then tall, then still.
    const squash = Math.sin(pop * Math.PI * 2.5) * (1 - pop) * 0.22;
    if (!p.crop) return;

    const wind = this.calm ? 0 : Math.sin(this.time * (sim.rainLeft > 0 ? 4 : 1.7) + p.c * 1.1 + p.r * 1.7);
    if (p.state === 'rotten') {
      this.stamp(g, this.rottenBitmap(p.crop), x, y, { sx: 1.02 + squash, sy: 0.8 - squash, skew: 0.1 });
      this.stamp(g, this.bitmap('stink'), x + Math.sin(this.time * 2 + p.id) * 4 * this.unit, y - 36 * this.unit, {
        alpha: 0.75 + 0.25 * Math.sin(this.time * 3 + p.id),
      });
      return;
    }
    if (p.state === 'ripe') {
      const worry = p.fresh / p.freshMax < 0.25 ? Math.sin(this.time * 30) * 0.02 : 0;
      this.stamp(g, this.bitmap(`${p.crop}-ripe`), x, y, {
        sx: 1 + squash, sy: 1 - squash + (this.calm ? 0 : Math.sin(this.time * 4 + p.id) * 0.012), skew: wind * 0.025 + worry,
      });
      return;
    }
    const def = CROP[p.crop];
    const grown = p.grown / p.need;
    const regrowing = p.harvestsLeft < def.harvests;
    if (grown < 0.35 && !regrowing) {
      const s = 0.55 + (grown / 0.35) * 0.55;
      this.stamp(g, this.bitmap(TREE_CROPS.includes(p.crop) ? 'sapling' : 'sprout'), x, y, { sx: s + squash, sy: s - squash, skew: wind * 0.03 });
    } else {
      const s = regrowing ? 0.94 + grown * 0.1 : 0.74 + ((grown - 0.35) / 0.65) * 0.3;
      this.stamp(g, this.bitmap(`${p.crop}-young`), x, y, { sx: s + squash, sy: s - squash, skew: wind * 0.025 });
    }
  }

  /** Signs, arrows and warnings that float above a plot. */
  private drawMarker(sim: KebunSim, p: Plot): void {
    const { g } = this;
    const u = this.unit;
    const [x, y] = this.at(p.c, p.r);
    if (p.state === 'locked') {
      this.drawSign(sim, p, x, y);
      return;
    }
    if (p.state === 'empty') {
      if (this.selected && CROP[this.selected].terrace === p.terrace) {
        const beat = 0.5 + 0.5 * Math.sin(this.time * 5);
        this.ring(x, y, 1, `rgba(255, 241, 107, ${0.55 + beat * 0.45})`, 3.2);
        this.chevrons(x, y - (4 + beat * 5) * u);
      }
      return;
    }
    if (p.state === 'rotten') {
      const cost = sim.cleanPrice(p);
      this.pill(x, y + 6 * u, cost ? `-${short(cost)}` : 'Clean', '#ffffff', '#7a2338');
      return;
    }
    if (p.state === 'ripe' && p.fresh / p.freshMax < 0.25 && this.sim?.monkey?.plot !== p.id) {
      this.pill(x, y - (58 + Math.abs(Math.sin(this.time * 8)) * 6) * u, '!', '#ffffff', '#e3262e');
    }
  }

  /**
   * One ring around the tile tells the whole story: it fills up while a crop
   * grows, then drains from green to red while the ripe crop waits.
   */
  private drawRing(p: Plot, x: number, y: number): void {
    if (p.state !== 'growing' && p.state !== 'ripe') return;
    this.ring(x, y, 1, 'rgba(29, 27, 74, 0.45)', 7);
    if (p.state === 'growing') {
      this.ring(x, y, p.grown / p.need, '#fff16b', 5);
      return;
    }
    const left = p.fresh / p.freshMax;
    this.ring(x, y, left, left > 0.5 ? '#5dff7f' : left > 0.25 ? '#ffb01f' : Math.sin(this.time * 14) > 0 ? '#ff3b30' : '#ffffff', 6.5);
  }

  /** Outline of a tile, filled from the front corner up both sides. */
  private ring(x: number, y: number, part: number, color: string, width: number): void {
    const { g } = this;
    const a = 57 * this.unit;
    const b = 28.5 * this.unit;
    const t = Math.max(0, Math.min(1, part)) * 2;
    g.strokeStyle = color;
    g.lineWidth = Math.max(2, width * this.unit);
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    for (const side of [-1, 1]) {
      const near = Math.min(1, t);
      const far = Math.max(0, t - 1);
      g.moveTo(x, y + b);
      g.lineTo(x + side * a * near, y + b - b * near);
      if (far) g.lineTo(x + side * a * (1 - far), y - b * far);
    }
    g.stroke();
  }

  private chevrons(x: number, y: number): void {
    const { g } = this;
    const u = this.unit;
    for (const [color, width] of [[INK, 9], ['#fff16b', 4.5]] as const) {
      g.strokeStyle = color;
      g.lineWidth = width * u;
      g.lineJoin = g.lineCap = 'round';
      g.beginPath();
      for (const dy of [0, 10]) {
        g.moveTo(x - 10 * u, y + (dy + 4) * u);
        g.lineTo(x, y + (dy - 5) * u);
        g.lineTo(x + 10 * u, y + (dy + 4) * u);
      }
      g.stroke();
    }
  }

  /** Each terrace shows one price sign, on the next plot in line. */
  private drawSign(sim: KebunSim, p: Plot, x: number, y: number): void {
    const next = this.nextForSale(sim, p.terrace);
    if (next?.id !== p.id) return;
    const { g } = this;
    const u = this.unit;
    const price = sim.plotPrice(p);
    const can = sim.cash >= price;
    const hop = can && !this.calm ? Math.abs(Math.sin(this.time * 3)) * 5 * u : 0;
    if (can) this.ring(x, y, 1, 'rgba(255, 255, 255, 0.85)', 3);
    const big = Math.max(1.12, 0.72 / u);
    this.stamp(g, this.bitmap('sign'), x, y + 6 * u - hop, { sx: big, sy: big, alpha: can ? 1 : 0.82 });
    this.text(short(price), x, y + (6 - 37 * big) * u - hop, 19 * big * u, can ? '#0f7a35' : '#7a5a4a');
  }

  private nextForSale(sim: KebunSim, terrace: Terrace): Plot | null {
    return sim.plots.filter(p => p.terrace === terrace && p.state === 'locked').sort((a, b) => b.c + b.r - (a.c + a.r))[0] ?? null;
  }

  /** The barn always shows how full it is, and says so in red when it is full. */
  private drawBarnSign(sim: KebunSim, dt: number): void {
    this.barnAlarm = Math.max(0, this.barnAlarm - dt * 1.4);
    const u = this.unit;
    const [x, y] = this.at(-1, 3);
    const full = sim.stored >= sim.capacity;
    this.pill(x, y + 22 * u, `${sim.stored}/${sim.capacity}`, full ? '#ffffff' : INK, full ? '#e3262e' : '#fffdf5');
    if (!full) return;
    const hop = this.calm ? 0 : Math.abs(Math.sin(this.time * 5)) * 6 * u;
    // Kept inside the screen on narrow phones, where the barn sits at the edge.
    this.pill(Math.max(x, 62), y - 104 * u - hop, 'Barn full!', '#ffffff', '#e3262e', 1.1 + this.barnAlarm * 0.35);
  }

  private pill(x: number, y: number, text: string, color: string, back: string, scale = 1): void {
    const { g } = this;
    const size = Math.max(11, 17 * this.unit) * scale;
    g.font = `${size}px ${FONT}`;
    const w = g.measureText(text).width + size;
    g.fillStyle = back;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(x - w / 2, y - size * 0.8, w, size * 1.6, size * 0.8);
    g.fill();
    g.stroke();
    this.text(text, x, y, size, color);
  }

  private text(t: string, x: number, y: number, size: number, color: string, outline = 0): void {
    const { g } = this;
    g.font = `${size}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    if (outline) {
      g.strokeStyle = INK;
      g.lineWidth = outline;
      g.strokeText(t, x, y);
    }
    g.fillStyle = color;
    g.fillText(t, x, y);
  }

  private drawMonkey(sim: KebunSim): void {
    if (!sim.monkey) return;
    const u = this.unit;
    const [x, y] = this.plotCenter(sim.monkey.plot);
    const age = MONKEY_PATIENCE - sim.monkey.left;
    const drop = Math.max(0, 1 - age * 3) ** 2 * 160 * u;
    const bob = Math.abs(Math.sin(this.time * 7)) * 5 * u;
    this.stamp(this.g, this.bitmap('monkey'), x, y + 8 * u - drop - bob, { sx: 1.12, sy: 1.12 });
    this.pill(x, y - 92 * u - drop, 'Shoo!', INK, '#ffd21f');
  }

  // ----------------------------------------------------------------- weather
  private tint(phase: number): void {
    const { g } = this;
    const sky = skyAt(phase);
    const rain = this.sim!.rainLeft > 0;
    if (!sky.tintAmount && !rain) return;
    g.save();
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = sky.tintAmount;
    g.fillStyle = sky.tint;
    g.fillRect(0, 0, this.w, this.h);
    if (rain) {
      g.globalAlpha = 0.16;
      g.fillStyle = '#23407a';
      g.fillRect(0, 0, this.w, this.h);
    }
    g.restore();
  }

  private drawLamps(on: number): void {
    const { g } = this;
    const u = this.unit;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const [c, r, dy, size] of [[3, -1, -40, 120], [-1, 3, -50, 95], [-1, 2, -120, 60]] as const) {
      const [x, y] = this.at(c, r);
      const s = size * u * (1 + Math.sin(this.time * 3 + c) * 0.03);
      const glow = g.createRadialGradient(x, y + dy * u, 0, x, y + dy * u, s);
      glow.addColorStop(0, `rgba(255, 196, 92, ${0.55 * on})`);
      glow.addColorStop(1, 'rgba(255, 160, 60, 0)');
      g.fillStyle = glow;
      g.fillRect(x - s, y + dy * u - s, s * 2, s * 2);
    }
    // Fireflies over the terraces.
    for (let i = 0; i < 14; i++) {
      const t = this.time * 0.4 + i * 2.1;
      const x = this.ox + Math.sin(t * 0.7 + i) * 270 * u;
      const y = this.oy + (40 + Math.cos(t + i * 1.7) * 120) * u;
      g.fillStyle = `rgba(232, 255, 122, ${on * (0.4 + 0.4 * Math.sin(t * 5))})`;
      g.beginPath();
      g.arc(x, y, 2.6 * u, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /** Clouds in front hide the flat bottom of the hill, so it floats. */
  private drawFrontClouds(phase: number): void {
    const u = this.unit;
    const sway = this.calm ? 0 : Math.sin(this.time * 0.35) * 8 * u;
    for (const [shape, dx, dy, size] of [[2, -262, 236, 0.92], [0, 268, 232, 0.98], [1, 112, 312, 1.05], [2, -84, 326, 1.05], [1, 10, 366, 1.3]] as const) {
      const img = this.clouds.get(shape, phase, this.skyDpr);
      const w = CLOUD_W * size * u;
      const h = CLOUD_H * size * u;
      this.g.drawImage(img, this.ox + dx * u - w / 2 + sway * (dx > 0 ? 1 : -1), this.oy + dy * u - h / 2, w, h);
    }
  }

  private drawSmoke(dt: number): void {
    if (this.calm) return;
    const { g } = this;
    const [x, y] = this.at(-1, -1, 2);
    this.puffIn -= dt;
    if (this.puffIn <= 0) {
      this.puffIn = 0.8;
      this.puffs.push({ x: 0, y: 0, age: 0, drift: Math.random() * 14 - 4 });
    }
    this.puffs = this.puffs.filter(p => (p.age += dt / 4.5) < 1);
    g.fillStyle = '#ffffff';
    for (const p of this.puffs) {
      g.globalAlpha = 0.5 * (1 - p.age);
      g.beginPath();
      g.arc(x + (p.drift + 34) * p.age * this.unit, y + (-140 - p.age * 90) * this.unit, (8 + p.age * 20) * this.unit, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  private drawRain(strength: number): void {
    const { g } = this;
    g.strokeStyle = `rgba(223, 246, 255, ${0.6 * strength})`;
    g.lineWidth = 1.6;
    g.lineCap = 'round';
    g.beginPath();
    const n = Math.round(Math.min(110, this.w / 6));
    for (let i = 0; i < n; i++) {
      const speed = 640 + (i % 5) * 90;
      const y = ((i * 97.3 + this.time * speed) % (this.h + 60)) - 30;
      const x = (i * 61.7 + this.w - y * 0.18) % this.w;
      g.moveTo(x, y);
      g.lineTo(x - 3.2, y + 17);
    }
    g.stroke();
  }

  // ------------------------------------------------------------ flying things
  private drawFlights(dt: number): void {
    this.flights = this.flights.filter(f => {
      if (f.delay > 0) {
        f.delay -= dt;
        return true;
      }
      f.age += dt / 0.5;
      if (f.age >= 1) {
        this.barnPop = 0;
        return false;
      }
      const t = f.age * f.age * (3 - 2 * f.age);
      const x = f.from[0] + (f.to[0] - f.from[0]) * t;
      const y = f.from[1] + (f.to[1] - f.from[1]) * t - Math.sin(Math.PI * t) * 90 * this.unit;
      const s = Math.max(0.72, 0.42 / this.unit) * (1.1 - t * 0.35);
      this.stamp(this.g, this.bitmap(f.key), x, y, { sx: s, sy: s });
      return true;
    });
  }

  private drawFloaters(dt: number): void {
    this.floaters = this.floaters.filter(f => (f.age += dt / 1.1) < 1);
    for (const f of this.floaters) {
      this.g.globalAlpha = Math.min(1, (1 - f.age) * 2.2);
      const grow = Math.min(1, f.age * 8);
      this.text(f.text, f.x, f.y - f.age * 38, f.size * (0.6 + 0.4 * grow), f.color, 5);
    }
    this.g.globalAlpha = 1;
  }
}

/** A finished-looking hill for the title screen. */
export function showcaseSim(): KebunSim {
  const sim = new KebunSim(5);
  sim.time = DAY_NIGHT_SECONDS * 0.12;
  const layout: Record<number, CropId> = {
    0: 'teh', 1: 'kopi', 4: 'apel', 5: 'teh', 2: 'durian', 6: 'cabai', 10: 'cabai', 8: 'durian', 9: 'cabai',
    3: 'kelapa', 7: 'padi', 11: 'bawang', 15: 'padi', 14: 'bawang', 13: 'padi', 12: 'kelapa',
  };
  sim.plots.forEach(p => {
    p.crop = layout[p.id] ?? CROPS[0].id;
    p.state = 'ripe';
    p.fresh = p.freshMax = 1;
    p.harvestsLeft = 1;
  });
  Object.assign(sim.levels, { gembor: 1, bibit: 1, arit: 1, lumbung: 2, sawah: 1, kompos: 1 });
  return sim;
}
