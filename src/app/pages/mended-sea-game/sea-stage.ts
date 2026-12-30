import * as THREE from 'three';

import { Backdrop } from './art/backdrop';
import { DRAGON_LENGTH, DRAGON_POINTS, DragonClay, Pot, PotKind, dragonMaterials, makeDragonClay, makePots } from './art/fish-models';
import { Garden } from './art/garden';
import { Iron as IronSkin, bellParts, hammerheadGeometry, ironMaterial, kettleParts, lanternMesh } from './art/iron';
import { SEA, clamp, damp, lerp, seeded, smooth } from './art/kit';
import { studioLight } from './art/light';
import { Weather } from './art/mood';
import { Porcelain, ShardMaterial, porcelain, shardMaterial } from './art/porcelain';
import { SPARK, Sparks } from './art/sparks';
import { HermitView, brushModel, coinMeshes, goldDrops, hermitView, malletModel } from './art/trinkets';
import { CHAPTER_SECONDS, CHOMPS, CoinKind, GULP, IRON, MAX_DROPS, SPECIES, ToolId } from './sea-data';
import { Bounds, Coin, Fish, Iron, SeaEvent, SeaSim } from './sea-sim';

/**
 * Turns the rules into a living picture. It never changes the rules: it reads
 * the sim every frame, and reacts to the events the sim reports.
 */

const FOV = 26;
const DRAGON_SCALE = 0.72;
const COIN_LIMIT = 90;
const FISH_SCALE: Record<PotKind, number> = { goldfish: 0.84, puffer: 0.86, moonfish: 0.78, koi: 0.9 };
const SIZE_SCALE = [0.62, 0.82, 1];
const YAW = 0.36;

const GOLD = new THREE.Color('#ffc247'), PALE = new THREE.Color('#ffe9b0'), WHITE = new THREE.Color('#ffffff'), INK = new THREE.Color('#0b1030');
const HOT = new THREE.Color('#ff8a3a'), PINK = new THREE.Color('#ffd0dc'), SILVER = new THREE.Color('#e8f0fa'), COPPER = new THREE.Color('#ffb48a'), RED = new THREE.Color('#e8452c');
const COIN_COLOR: Record<CoinKind, THREE.Color> = { copper: COPPER, silver: SILVER, gold: GOLD, pearl: PINK };

interface FishView {
  node: THREE.Object3D; skins: Porcelain[]; kind: Fish['kind'];
  turn: number; phase: number; pitch: number; scale: number; pop: number; fill: number; seams: number;
  glow: number; flash: number; crack: number; ring: Ring;
  /** How far the mouth is open for food nearby, and seconds since the last bite. */
  gape: number; chew: number; path?: THREE.Vector3[]; ascend: number;
}
interface IronView { node: THREE.Group; skins: IronSkin[]; turn: number; phase: number; flash: number; heat: number; shake: number; legs: THREE.Object3D[]; claws: THREE.Object3D[]; lid?: THREE.Object3D; jaw?: THREE.Object3D; lantern?: THREE.Object3D; ring: Ring }
type Ring = THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
interface Flying { kind: CoinKind; x: number; y: number; z: number; t: number; bend: number; spin: number }
/** A drop on its way into a mouth. */
interface Morsel { fish: number; x: number; y: number; z: number; t: number }
interface Wreck { mesh: THREE.Mesh; skin: ShardMaterial; t: number }

export interface Insets { top: number; bottom: number }

export class SeaStage {
  readonly renderer: THREE.WebGLRenderer;
  bounds: Bounds = { half: 9.5, floor: -4.2, surface: 4.8 };
  /** Called each time a collected coin lands in the purse. */
  onPurse: () => void = () => undefined;

  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1.6, 1, 90);
  private key = new THREE.DirectionalLight();
  private hemi = new THREE.HemisphereLight();
  private fog = new THREE.Fog('#88aabb', 28, 42);
  private weather = new Weather();
  private backdrop: Backdrop;
  private garden = new Garden();
  private sparks = new Sparks();
  private pots: Record<PotKind, Pot> = makePots();
  private dragonClay: DragonClay | null = null;
  private ironClay: { hammer: THREE.BufferGeometry; kettle: ReturnType<typeof kettleParts>; bell: ReturnType<typeof bellParts> } | null = null;
  private coins = coinMeshes(COIN_LIMIT);
  private drops = goldDrops(MAX_DROPS * 3 + 4);
  private shades: THREE.InstancedMesh;
  private shoal: THREE.InstancedMesh;

  private sim: SeaSim | null = null;
  private fish = new Map<number, FishView>();
  private iron = new Map<number, IronView>();
  private hermits = new Map<number, HermitView & { turn: number; walk: number }>();
  private wrecks: Wreck[] = [];
  private flying: Flying[] = [];
  private morsels: Morsel[] = [];
  private spare: Ring[] = [];

  private size = { w: 1, h: 1 };
  private distance = 26;
  private tilt = { x: 0, y: 0, toX: 0, toY: 0 };
  private quake = 0;
  private dread = 0;
  private gateLight = 0;
  private day = 0;
  private dayTo = 0;
  private purse = new THREE.Vector3(-8, 5, 2);
  /** One lamp for the lantern fish and the rising koi. It always exists: adding a light would compile every shader again. */
  private lamp = new THREE.PointLight('#ff9d45', 0, 9, 1.5);
  private gone = false;
  private pace = { ratio: 1, sharp: 1, before: 0, settled: false, sum: 0, frames: 0, slow: 0 };
  private calm: boolean;
  /** Finale: everybody swims in one great ring. */
  private ringTime = -1;
  private m4 = new THREE.Matrix4();
  private v3 = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private eul = new THREE.Euler();
  private one = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.pace.ratio = Math.min(devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.pace.ratio);
    this.scene.environment = studioLight(this.renderer);
    this.scene.fog = this.fog;
    this.key.position.set(-5, 12, 9);
    this.backdrop = new Backdrop(this.renderer);
    this.shades = this.makeShades();
    this.shoal = this.makeShoal();
    this.scene.add(this.key, this.hemi, this.lamp, this.backdrop.mesh, this.garden.group, this.shoal, this.shades, this.drops, this.sparks.mesh, ...Object.values(this.coins));
    this.weather.set(0);
    canvas.addEventListener('webglcontextlost', this.lost);
    canvas.addEventListener('webglcontextrestored', this.restored);
  }

  // ------------------------------------------------------------------- setup
  /** A phone may take the graphics memory back, for example while another app is open. */
  onLost: () => void = () => undefined;
  onRestored: () => void = () => undefined;
  private lost = (): void => this.onLost();
  /** three.js uploads models and textures again by itself, but not what we painted on the graphics card. */
  private restored = (): void => {
    this.scene.environment = studioLight(this.renderer);
    this.backdrop.paint(this.renderer);
    this.onRestored();
    void this.warmUpLater();
  };

  /** Compile the shaders without freezing the page. */
  async warmUp(): Promise<void> {
    const samples: THREE.Object3D[] = [];
    const pot = this.pots.goldfish;
    samples.push(new THREE.Mesh(pot.geometry, porcelain(pot.map, pot.seeds, pot.size, { eye: pot.eye, mouth: pot.mouth })), this.takeRing());
    this.scene.add(...samples);
    await this.renderer.compileAsync(this.scene, this.camera);
    this.scene.remove(...samples);
    this.dropRing(samples[1] as Ring);
  }

  /** The rest, prepared while the title screen is up so nothing stutters later. */
  async warmUpLater(): Promise<void> {
    const group = new THREE.Group();
    const clay = this.dragon(), iron = this.irons(), [skin, parts] = dragonMaterials(clay);
    const lost = new THREE.Mesh(this.pots.goldfish.shards, shardMaterial(this.pots.goldfish.map));
    group.add(new THREE.Mesh(clay.skin, skin), new THREE.Mesh(clay.parts, parts), new THREE.Mesh(iron.hammer, ironMaterial(4)), new THREE.Mesh(iron.bell.body, ironMaterial(4, true)), lanternMesh(), lost, hermitView().group);
    group.traverse(o => { o.frustumCulled = false; });
    await this.renderer.compileAsync(group, this.camera, this.scene);
    // A shader is only really ready once it has drawn something. Draw each one
    // for a single frame without leaving a mark, spread over several frames.
    for (const o of [...group.children]) {
      if (this.gone) return;
      const mats: THREE.Material[] = [];
      o.traverse(x => mats.push(...[(x as THREE.Mesh).material ?? []].flat()));
      const before = mats.map(m => [m.colorWrite, m.depthWrite]);
      mats.forEach(m => { m.colorWrite = m.depthWrite = false; });
      this.scene.add(o);
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      this.scene.remove(o);
      mats.forEach((m, i) => { [m.colorWrite, m.depthWrite] = before[i]; });
    }
  }

  private dragon(): DragonClay { return (this.dragonClay ??= makeDragonClay()); }
  private irons(): NonNullable<SeaStage['ironClay']> { return (this.ironClay ??= { hammer: hammerheadGeometry(), kettle: kettleParts(), bell: bellParts() }); }

  /** `insets` are the strips covered by the interface, in pixels. */
  resize(w: number, h: number, insets: Insets): void {
    if (!w || !h) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    const high = aspect >= 1.1 ? 12 : clamp(9.4 / aspect, 12, 17.5);
    this.distance = high / 2 / Math.tan((FOV * Math.PI) / 360);
    this.camera.aspect = aspect;
    this.camera.position.set(0, 0, this.distance);
    this.camera.updateProjectionMatrix();
    const px = high / h;
    this.bounds = { half: (high * aspect) / 2, floor: -high / 2 + insets.bottom * px + 0.42, surface: high / 2 - insets.top * px };
    if (this.sim) this.sim.bounds = this.bounds;
    this.fog.near = this.distance + 3;
    this.fog.far = this.distance + 17;
    this.garden.arrange({ ...this.bounds, surface: high / 2 - 0.5 });
  }

  setPurse(px: number, py: number): void { const p = this.toWorld(px, py); this.purse.set(p.x, p.y, 2); }

  setSim(sim: SeaSim): void {
    this.clear();
    this.sim = sim;
    sim.bounds = this.bounds;
    this.ringTime = -1;
    this.dayTo = this.day = 0;
  }

  /** Title screen and finale choose their own hour. */
  setDay(day: number, now = false): void { this.dayTo = day; if (now) this.day = day; }

  private clear(): void {
    for (const v of this.fish.values()) this.dropFish(v);
    for (const v of this.iron.values()) this.dropIron(v);
    for (const h of this.hermits.values()) this.scene.remove(h.group);
    for (const w of this.wrecks) { this.scene.remove(w.mesh); w.skin.dispose(); }
    this.fish.clear(); this.iron.clear(); this.hermits.clear();
    this.wrecks = []; this.flying = [];
    this.sparks.clear();
    this.dread = this.gateLight = this.quake = 0;
  }

  dispose(): void {
    this.gone = true;
    this.renderer.domElement.removeEventListener('webglcontextlost', this.lost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.restored);
    this.clear();
    this.scene.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const x of [m.material].flat()) { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); }
    });
    for (const p of Object.values(this.pots)) { p.geometry.dispose(); p.shards.dispose(); p.map.dispose(); }
    this.scene.environment?.dispose();
    this.backdrop.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  // ----------------------------------------------------------------- pointer
  toWorld(px: number, py: number): { x: number; y: number } {
    const high = this.distance * Math.tan((FOV * Math.PI) / 360) * 2, k = high / this.size.h;
    // The camera always looks straight ahead, so only its own drift matters.
    return { x: (px - this.size.w / 2) * k + this.camera.position.x, y: (this.size.h / 2 - py) * k + this.camera.position.y };
  }

  toScreen(x: number, y: number): { x: number; y: number } {
    const high = this.distance * Math.tan((FOV * Math.PI) / 360) * 2, k = this.size.h / high;
    return { x: (x - this.camera.position.x) * k + this.size.w / 2, y: this.size.h / 2 - (y - this.camera.position.y) * k };
  }

  lookAt(px: number, py: number): void {
    if (this.calm) return;
    this.tilt.toX = (px / this.size.w - 0.5) * 0.9;
    this.tilt.toY = (0.5 - py / this.size.h) * 0.45;
  }

  // ------------------------------------------------------------------ events
  handle(events: SeaEvent[]): void { for (const e of events) this.react(e); }

  private react(e: SeaEvent): void {
    const s = this.sparks;
    switch (e.type) {
      case 'drop':
        s.add({ x: e.x, y: e.y, z: 1.2, cell: SPARK.enso, from: 0.15, to: 1.1, life: 0.55, color: GOLD, alpha: 0.75, turn: Math.random() * 6 });
        break;
      case 'eat': {
        const v = this.fish.get(e.fish.id);
        if (v) v.chew = 0;
        this.morsels.push({ fish: e.fish.id, x: e.drop.x, y: e.drop.y, z: e.drop.z, t: 0 });
        break;
      }
      case 'grow': {
        const v = this.fish.get(e.fish.id);
        if (v) { v.pop = 0.3; v.flash = 0.35; }
        s.add({ x: e.fish.x, y: e.fish.y, z: 0, cell: SPARK.enso, from: 0.4, to: 2.7, life: 0.8, color: WHITE, alpha: 0.7, turn: Math.random() * 6 });
        s.burst(8, e.fish.x, e.fish.y, 2, () => ({ cell: SPARK.gleam, from: 0.35, to: 0.05, life: 0.8, color: PALE, light: 1, z: 1.5 }));
        break;
      }
      case 'mend': this.mend(e.fish, e.master, e.bonus); break;
      case 'shatter': this.shatter(e.fish); break;
      case 'collect': {
        const c = e.coin;
        this.flying.push({ kind: c.kind, x: c.x, y: c.y, z: c.z, t: 0, bend: (Math.random() - 0.5) * 3, spin: Math.random() * 6 });
        s.add({ x: c.x, y: c.y, z: 1.6, cell: SPARK.gleam, from: 0.9, to: 0.1, life: 0.34, color: COIN_COLOR[c.kind], light: 1, spin: 3 });
        s.number(c.value, c.x, c.y + 0.5, COIN_COLOR[c.kind], 0.36 + Math.min(0.3, c.value / 900));
        break;
      }
      case 'lost':
        s.add({ x: e.coin.x, y: e.coin.y, z: 1, cell: SPARK.ink, from: 0.3, to: 0.8, life: 0.5, color: INK, alpha: 0.4 });
        break;
      case 'buy':
        s.burst(16, e.fish.x, this.bounds.surface - 0.2, 1.8, () => ({ cell: SPARK.bubble, from: 0.12, to: 0.3, life: 1.4, color: WHITE, alpha: 0.8, fall: -1.4, z: 0.6 }));
        s.add({ x: e.fish.x, y: this.bounds.surface, z: 0, cell: SPARK.enso, from: 0.5, to: 3, life: 0.9, color: WHITE, alpha: 0.6 });
        break;
      case 'tool': this.sparkleTool(); break;
      case 'warn': this.dread = 1; this.quake = Math.max(this.quake, 0.35); break;
      case 'aim': { const v = this.iron.get(e.iron.id); if (v) v.heat = 1; break; }
      case 'hit': this.clang(e.iron, e.x, e.y, e.by); break;
      case 'bite': {
        this.quake = Math.max(this.quake, 0.5);
        const v = this.fish.get(e.fish.id);
        if (v) v.flash = 0.8;
        s.burst(12, e.fish.x, e.fish.y, 3.4, () => ({ cell: SPARK.leaf, from: 0.16, to: 0.03, life: 0.8, color: WHITE, z: 1.4, fall: 2 }));
        s.add({ x: e.fish.x, y: e.fish.y, z: 1.6, cell: SPARK.gleam, from: 2.2, to: 0.2, life: 0.22, color: WHITE, light: 1 });
        break;
      }
      case 'slain': this.slay(e.iron); break;
      case 'rise': this.gateLight = 1; break;
      case 'dragon': this.dragonBorn(e.fish); break;
      case 'chapter': this.dayTo = e.index; break;
      default: break;
    }
  }

  private mend(f: Fish, master: boolean, bonus: number): void {
    const v = this.fish.get(f.id), s = this.sparks;
    if (v) { v.fill = 0; v.glow = master ? 1.5 : 1; v.pop = 0.3; }
    s.add({ x: f.x, y: f.y, z: -0.4, cell: SPARK.glow, from: 1, to: master ? 7 : 4.6, life: 0.75, color: GOLD, light: 1, alpha: 0.65 });
    s.add({ x: f.x, y: f.y, z: 1, cell: SPARK.enso, from: 0.6, to: master ? 4.6 : 3.1, life: 0.95, color: GOLD, turn: Math.random() * 6, spin: 0.5 });
    if (master) s.add({ x: f.x, y: f.y, z: 1, cell: SPARK.enso, from: 0.3, to: 3, life: 1.3, color: PALE, turn: Math.random() * 6, spin: -0.8 });
    s.burst(master ? 40 : 22, f.x, f.y, master ? 4.4 : 3, i => ({ cell: i % 3 ? SPARK.leaf : SPARK.gleam, from: i % 3 ? 0.2 : 0.45, to: 0.03, life: 1.1 + Math.random() * 0.9, color: i % 2 ? GOLD : PALE, light: i % 3 ? 0 : 1, fall: 0.7, sway: 0.5, z: 1.4 }));
    if (bonus) s.number(bonus, f.x, f.y + 1.1, PALE, 0.62);
  }

  private shatter(f: Fish): void {
    const v = this.fish.get(f.id), pot = this.pots[f.kind as PotKind], s = this.sparks;
    this.quake = Math.max(this.quake, 0.55);
    if (v && pot) {
      const skin = shardMaterial(pot.map);
      const mesh = new THREE.Mesh(pot.shards, skin);
      mesh.position.copy(v.node.position);
      mesh.rotation.copy(v.node.rotation);
      mesh.scale.copy(v.node.scale);
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.wrecks.push({ mesh, skin, t: 0 });
    }
    s.add({ x: f.x, y: f.y, z: 0, cell: SPARK.ink, from: 0.8, to: 4.4, life: 1.3, color: INK, alpha: 0.6, turn: Math.random() * 6 });
    s.add({ x: f.x, y: f.y, z: 1.5, cell: SPARK.gleam, from: 3, to: 0.2, life: 0.25, color: WHITE, light: 1 });
    s.burst(26, f.x, f.y, 4.2, () => ({ cell: SPARK.leaf, from: 0.14, to: 0.02, life: 1.2, color: WHITE, fall: 2.6, z: 1.2 }));
  }

  private clang(e: Iron, x: number, y: number, by: string): void {
    const v = this.iron.get(e.id), s = this.sparks;
    if (v) { v.flash = 0.75; v.shake = 1; }
    this.quake = Math.max(this.quake, 0.16);
    s.burst(by === 'hand' ? 11 : 18, x, y, 7, i => ({ cell: SPARK.streak, aim: true, from: 0.55, to: 0.12, life: 0.3 + Math.random() * 0.25, color: i % 3 ? HOT : PALE, light: 1, drag: 3.2, fall: 5, z: 2.2 }));
    s.add({ x, y, z: 2.2, cell: SPARK.gleam, from: 1.5, to: 0.2, life: 0.18, color: PALE, light: 1, turn: Math.random() });
    s.add({ x, y, z: 2, cell: SPARK.enso, from: 0.3, to: 1.7, life: 0.35, color: by === 'dragon' ? GOLD : WHITE, turn: Math.random() * 6 });
  }

  private slay(e: Iron): void {
    const s = this.sparks, big = e.kind === 'bell' ? 2 : 1;
    this.quake = Math.max(this.quake, 0.5 * big);
    s.add({ x: e.x, y: e.y, z: 0, cell: SPARK.glow, from: 2, to: 8 * big, life: 0.7, color: HOT, light: 1, alpha: 0.7 });
    s.add({ x: e.x, y: e.y, z: 0.5, cell: SPARK.ink, from: 1.4, to: 5.5 * big, life: 1.6, color: INK, alpha: 0.7 });
    s.add({ x: e.x, y: e.y, z: 1, cell: SPARK.enso, from: 0.8, to: 4 * big, life: 0.7, color: PALE, alpha: 0.5, spin: 0.6 });
    s.burst(28 * big, e.x, e.y, 8, () => ({ cell: SPARK.streak, aim: true, from: 0.8, to: 0.1, life: 0.6, color: HOT, light: 1, drag: 2.6, fall: 4, z: 1.6 }));
    // Beaten iron comes apart into cherry blossom.
    s.burst(46 * big, e.x, e.y, 3.8 * big, () => ({ cell: SPARK.petal, from: 0.26, to: 0.2, life: 2.6 + Math.random() * 1.8, color: WHITE, fall: 0.55, sway: 1.1, z: 1.2, spin: (Math.random() - 0.5) * 3 }));
  }

  private dragonBorn(f: Fish): void {
    const s = this.sparks;
    this.gateLight = 1.6;
    this.quake = 0.9;
    s.add({ x: f.x, y: f.y, z: 0, cell: SPARK.glow, from: 3, to: 18, life: 1.3, color: GOLD, light: 1, alpha: 0.9 });
    for (let i = 0; i < 3; i++) s.add({ x: f.x, y: f.y, z: 1, cell: SPARK.enso, from: 0.5, to: 5 + i * 3, life: 0.9 + i * 0.3, color: i % 2 ? PALE : GOLD, alpha: 0.65, turn: i * 2, spin: 0.7 - i * 0.5 });
    s.burst(70, f.x, f.y, 7, i => ({ cell: i % 2 ? SPARK.leaf : SPARK.petal, from: 0.3, to: 0.06, life: 2 + Math.random() * 1.6, color: i % 2 ? GOLD : WHITE, fall: 0.6, sway: 1, z: 1.4 }));
  }

  private sparkleTool(): void {
    for (let i = 0; i < 18; i++) this.sparks.add({ x: (Math.random() - 0.5) * this.bounds.half * 1.6, y: this.bounds.surface, cell: SPARK.leaf, from: 0.2, to: 0.06, life: 2, color: GOLD, fall: 0.9, sway: 1, spin: 2, turn: Math.random() * 6 });
  }

  /** Everybody gathers for the appraisal. */
  gather(): void { this.ringTime = 0; this.dayTo = 4; for (const v of this.iron.values()) this.dropIron(v); this.iron.clear(); }

  /** A gold flourish on one kind of fish while the appraiser looks at it. */
  honour(kind: Fish['kind']): void {
    for (const f of this.sim?.fish ?? []) {
      if (f.kind !== kind) continue;
      const v = this.fish.get(f.id);
      if (!v) continue;
      v.glow = 1; v.pop = 0.25;
      const p = v.path ? v.path[0] : v.node.position;
      this.sparks.burst(7, p.x, p.y, 2, () => ({ cell: SPARK.gleam, from: 0.5, to: 0.05, life: 0.9, color: PALE, light: 1, z: p.z + 1 }));
    }
  }

  // ------------------------------------------------------------------- frame
  draw(dt: number, moving = true): void {
    this.measure(dt);
    const t = (SEA.uTime.value += moving ? dt : 0);
    if (moving) this.live(dt, t);
    this.day = damp(this.day, this.dayTo, 0.5, dt);
    this.light();
    this.moveCamera(dt, t);
    this.renderer.render(this.scene, this.camera);
  }

  private live(dt: number, t: number): void {
    const sim = this.sim;
    if (!sim) return;
    if (!sim.over && sim.time > 0 && this.ringTime < 0) this.dayTo = Math.max(this.dayTo, sim.time / CHAPTER_SECONDS);
    if (this.ringTime >= 0) this.ringTime += dt;
    this.dread = damp(this.dread, sim.iron.length && !sim.over ? 0.35 : 0, 0.9, dt);
    this.gateLight = damp(this.gateLight, sim.fish.some(f => f.rising > 0) ? 1.3 : 0, 1.4, dt);

    const seen = new Set<number>();
    sim.fish.forEach((f, i) => { seen.add(f.id); this.showFish(f, dt, t, i, sim.fish.length); });
    for (const [id, v] of this.fish) if (!seen.has(id)) { this.dropFish(v); this.fish.delete(id); }

    // Gold light around a koi on its way up.
    const riser = sim.fish.find(f => f.rising > 0);
    this.lamp.intensity = damp(this.lamp.intensity, riser ? 34 : 0, 3, dt);
    if (riser) { this.lamp.color.set('#ffc45c'); this.lamp.position.set(riser.x, riser.y, 1.6); }

    seen.clear();
    for (const e of sim.iron) { seen.add(e.id); this.showIron(e, dt, t); }
    for (const [id, v] of this.iron) if (!seen.has(id)) { this.dropIron(v); this.iron.delete(id); }

    this.showCoins(sim.coins, dt, t);
    this.showDrops(dt, t);
    this.showHermits(dt, t);
    this.showShades();
    this.showShoal(t);
    for (const w of this.wrecks) { w.t += dt; w.skin.u.uBurst.value = w.t; }
    this.wrecks = this.wrecks.filter(w => { if (w.t < 2.2) return true; this.scene.remove(w.mesh); w.skin.dispose(); return false; });
    this.ambience(dt);
    this.sparks.update(dt, t);
  }

  private light(): void {
    const w = this.weather;
    w.set(this.day);
    this.key.color.copy(w.color.key);
    this.key.intensity = w.value.keyPower * (1 - this.dread * 0.45);
    this.hemi.color.copy(w.color.sky);
    this.hemi.groundColor.copy(w.color.ground);
    this.hemi.intensity = w.value.fill * (1 - this.dread * 0.3);
    this.scene.environmentIntensity = w.value.env;
    this.fog.color.copy(w.color.mid).lerp(w.color.deep, 0.25);
    this.backdrop.update(w, this.day, this.camera.aspect, this.camera.position.x * 0.012, this.camera.position.y * 0.012);
    this.backdrop.shade = this.dread * 0.75;
    this.garden.update(w, this.gateLight * 0.4);
  }

  private moveCamera(dt: number, t: number): void {
    this.tilt.x = damp(this.tilt.x, this.tilt.toX, 2.2, dt);
    this.tilt.y = damp(this.tilt.y, this.tilt.toY, 2.2, dt);
    this.quake = damp(this.quake, 0, 5.5, dt);
    const q = this.calm ? 0 : this.quake * 0.32;
    this.camera.position.set(this.tilt.x + Math.sin(t * 61) * q, this.tilt.y + Math.sin(t * 73 + 1) * q, this.distance);
  }

  /**
   * Lower the resolution a little if this device cannot keep up. If that does
   * not make it faster, pixels are not the problem: go back to the sharp picture.
   */
  private measure(dt: number): void {
    const p = this.pace;
    if (dt <= 0 || dt > 0.2 || p.settled) return;
    p.sum += dt; p.frames++;
    if (p.frames < 90) return;
    const mean = p.sum / p.frames;
    p.frames = p.sum = 0;
    if (p.before && mean > p.before * 0.88) { p.settled = true; this.setRatio(p.sharp); return; }
    p.before = 0;
    p.slow = mean > 0.024 ? p.slow + 1 : 0;
    if (p.slow < 2 || p.ratio <= 0.8) return;
    p.slow = 0;
    p.before = mean;
    p.sharp = p.ratio;
    this.setRatio(Math.max(0.75, p.ratio * 0.8));
  }

  private setRatio(ratio: number): void {
    this.pace.ratio = ratio;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.size.w, this.size.h, false);
  }

  // -------------------------------------------------------------------- fish
  private addFish(f: Fish): FishView {
    const base = { kind: f.kind, turn: f.vx < 0 ? 1 : 0, phase: Math.random() * 6, pitch: 0, scale: 0.01, pop: 0, fill: 1.4, seams: f.seams, glow: 0, flash: 0, crack: 0, ring: this.takeRing(), gape: 0, chew: 9, ascend: 0 };
    let view: FishView;
    if (f.kind === 'dragon') {
      const clay = this.dragon(), skins = dragonMaterials(clay), node = new THREE.Group();
      node.add(new THREE.Mesh(clay.skin, skins[0]), new THREE.Mesh(clay.parts, skins[1]));
      node.traverse(o => { o.frustumCulled = false; });
      const path = skins[0].u.uPath.value, dir = f.vx < 0 ? 1 : -1;
      path.forEach((p, i) => p.set(f.x + dir * i * 0.05, f.y - i * 0.06, 0));
      for (const s of skins) s.u.uScale.value = DRAGON_SCALE;
      view = { ...base, node, skins, path };
    } else {
      const pot = this.pots[f.kind], skin = porcelain(pot.map, pot.seeds, pot.size, { eye: pot.eye, mouth: pot.mouth });
      skin.u.uGauge.value = f.kind === 'moonfish' ? 0.034 : 0.03;
      const node = new THREE.Mesh(pot.geometry, skin);
      node.rotation.order = 'YZX';
      view = { ...base, node, skins: [skin] };
    }
    this.scene.add(view.node);
    this.fish.set(f.id, view);
    return view;
  }

  private dropFish(v: FishView): void {
    this.scene.remove(v.node);
    v.skins.forEach(s => s.dispose());
    this.dropRing(v.ring);
  }

  private showFish(f: Fish, dt: number, t: number, i: number, n: number): void {
    const v = this.fish.get(f.id) ?? this.addFish(f);
    v.glow = damp(v.glow, 0, 1.1, dt);
    v.flash = damp(v.flash, 0, 7, dt);
    v.pop = damp(v.pop, 0, 6, dt);
    v.fill = Math.min(1.4, v.fill + dt * 1.25);
    v.crack = damp(v.crack, f.crack, f.crack < v.crack ? 5 : 12, dt);
    if (f.kind === 'dragon') return this.showDragon(f, v, dt, t, i, n);

    let { x, y, z, vx, vy } = f;
    if (this.ringTime >= 0) ({ x, y, z, vx, vy } = this.inRing(v.node.position, i, n, dt));
    const speed = Math.hypot(vx, vy);
    const want = Math.abs(vx) > 0.12 ? (vx < 0 ? 1 : 0) : v.turn > 0.5 ? 1 : 0;
    const before = v.turn;
    v.turn = damp(v.turn, want, 5.2, dt);
    v.pitch = damp(v.pitch, clamp(Math.atan2(vy, Math.max(0.7, Math.abs(vx))) * 0.6, -0.7, 0.7), 4, dt);
    v.phase += dt * (2.6 + speed * 3.4);
    const u = v.skins[0].u, bite = this.chewing(f, v, dt);
    u.uGape.value = bite.gape;
    u.uPhase.value = v.phase;
    u.uAmp.value = 0.16 + Math.min(0.24, speed * 0.075);
    u.uTurn.value = clamp((v.turn - before) / Math.max(dt, 0.004) * 0.16, -0.7, 0.7);
    u.uFin.value = 0.8 + Math.min(0.7, speed * 0.22);
    u.uPuff.value = damp(u.uPuff.value, f.puff * 1.5 + bite.full * (f.kind === 'puffer' ? 0.55 : 0.2) + (f.kind === 'puffer' ? 0.05 * Math.sin(t * 2 + f.id) : 0), 9, dt);
    u.uCrack.value = v.crack;
    u.uSeams.value = f.seams;
    u.uFill.value = v.fill;
    u.uGlow.value = v.glow;
    u.uFlash.value = v.flash;
    v.scale = damp(v.scale, SIZE_SCALE[f.size], 5, dt);
    v.ascend = damp(v.ascend, f.rising > 0 ? 1.6 : 0, f.rising > 0 ? 0.9 : 6, dt);
    u.uAscend.value = v.ascend;
    const size = FISH_SCALE[f.kind] * v.scale * (1 + v.pop);
    const node = v.node;
    // Trembling before it breaks.
    const fear = smooth(0.55, 1, f.crack) * 0.05;
    node.position.set(x + Math.sin(t * 53 + f.id) * fear, y + Math.sin(t * 2.1 + f.id) * 0.06 + Math.cos(t * 47 + f.id) * fear, z);
    node.scale.set(size * (1 + v.pop * 0.3 - bite.munch * 0.07), size * (1 - v.pop * 0.25 + bite.munch * 0.06), size);
    // It looks up from its meal, towards you.
    const yaw = YAW + bite.full * (f.kind === 'puffer' ? 0.2 : 0.34);
    node.rotation.set(0, lerp(-yaw, -Math.PI + yaw, v.turn), v.pitch + bite.munch * 0.07);
    if (f.rising > 0) {
      node.rotation.y -= (3 - f.rising) ** 2 * 1.9;
      node.rotation.z = damp(node.rotation.z, 1.1, 2, dt) * smooth(0, 1.5, 3 - f.rising);
      if (Math.random() < dt * 60) this.sparks.add({ x: x + (Math.random() - 0.5) * 2, y: y - 1.4, z: 0.5, vy: 3 + Math.random() * 3, cell: Math.random() < 0.6 ? SPARK.leaf : SPARK.petal, from: 0.24, to: 0.05, life: 1.2, color: GOLD, sway: 1.4, drag: 0.4 });
      if (Math.random() < dt * 9) this.sparks.add({ x, y, z: -0.5, cell: SPARK.glow, from: 1.5, to: 5, life: 0.6, color: GOLD, light: 1, alpha: 0.4 });
    }
    this.warnRing(v.ring, x, y, SPECIES[f.kind].reach * v.scale * 1.75, f.crack, t);
  }

  /**
   * Eating: the mouth opens as food comes close, snaps shut on it, and munches
   * three times with full cheeks. `CHOMPS` is also what you hear, see `SeaAudio.eat`.
   */
  private chewing(f: Fish, v: FishView, dt: number): { gape: number; full: number; munch: number } {
    let near = Infinity;
    if (this.ringTime < 0 && this.sim!.drops.length && this.sim!.wants(f)) {
      this.mouthOf(f, v);
      for (const d of this.sim!.drops) near = Math.min(near, Math.hypot(d.x - this.v3.x, d.y - this.v3.y));
    }
    v.gape = damp(v.gape, smooth(1.7, 0.5, near), 14, dt);
    const before = v.chew, t = (v.chew += dt);
    if (t > 1.3) return { gape: v.gape, full: 0, munch: 0 };
    let gape = 1 - smooth(GULP - 0.04, GULP + 0.05, t), munch = 0;
    CHOMPS.forEach((at, i) => {
      const k = 1 - i * 0.18;
      gape = Math.max(gape, (0.6 * k) * Math.max(0, 1 - Math.abs(t - at + 0.07) / 0.075));
      munch += k * Math.max(0, 1 - Math.abs(t - at) / 0.085);
      if (before < at && t >= at) {
        this.mouthOf(f, v);
        this.sparks.burst(i ? 2 : 4, this.v3.x, this.v3.y, 0.9, () => ({ cell: SPARK.leaf, from: 0.12, to: 0.02, life: 0.7, color: GOLD, z: 1.4, fall: 0.9 }));
      }
    });
    if (before < 0.8 && t >= 0.8) {
      this.mouthOf(f, v);
      const { x, y } = this.v3;
      this.sparks.burst(2, x, y + 0.1, 0.35, () => ({ cell: SPARK.bubble, from: 0.09, to: 0.2, life: 1.2, color: WHITE, alpha: 0.8, fall: -1.3, z: 1.2 }));
    }
    return { gape: Math.max(gape, v.gape * smooth(0.7, 1.1, t)), full: smooth(0.02, 0.14, t) * (1 - smooth(0.75, 1.3, t)), munch };
  }

  /** Puts the place of a fish's mouth in `v3`. */
  private mouthOf(f: Fish, v: FishView): void {
    const { x, y } = this.pots[f.kind as PotKind].mouth;
    v.node.localToWorld(this.v3.set(x, y, 0));
  }

  /** The brushed circle around a pot that is about to break. It closes as time runs out. */
  private warnRing(ring: Ring, x: number, y: number, r: number, crack: number, t: number): void {
    const show = this.ringTime >= 0 ? 0 : smooth(0.3, 0.42, crack);
    ring.visible = show > 0.01;
    if (!ring.visible) return;
    const u = ring.material.uniforms, beat = 1 + 0.05 * Math.sin(t * lerp(6, 16, crack)) * crack;
    ring.position.set(x, y, 1.9);
    ring.scale.setScalar(r * 1.75 * beat);
    u['uFill'].value = 1 - crack;
    u['uColor'].value.copy(crack > 0.72 ? RED : GOLD);
    u['uAlpha'].value = show * 0.9;
  }

  private showDragon(f: Fish, v: FishView, dt: number, t: number, i: number, n: number): void {
    const path = v.path!, head = path[0], N = DRAGON_POINTS, step = (DRAGON_LENGTH * DRAGON_SCALE) / (N - 1);
    const grown = smooth(0, 1.6, f.age);
    let x = f.x, y = f.y, z = Math.sin(t * 0.7 + f.id) * 1.5;
    if (this.ringTime >= 0) ({ x, y, z } = this.inRing(head, i, n, dt, true));
    const wave = Math.sin(t * 2.6 + f.id) * 0.34;
    const dx = x - head.x, dy = y + wave - head.y;
    const d = Math.hypot(dx, dy) || 1;
    // The head never stops, so the body always flows.
    const pull = Math.min(d, Math.max(1.2, d * 4) * dt * 2.2);
    head.x += (dx / d) * pull + (Math.sign(f.vx || 1) * 0.12) * dt; head.y += (dy / d) * pull;
    head.z = damp(head.z, z, 1.6, dt);
    for (let k = 1; k < N; k++) {
      const a = path[k - 1], b = path[k];
      if (k > 1) { const c = path[k - 2]; const s = Math.min(1, dt * 7); b.x += (a.x * 2 - c.x - b.x) * s * 0.16; b.y += (a.y * 2 - c.y - b.y) * s * 0.16; b.z += (a.z - b.z) * s * 0.1; }
      const ex = b.x - a.x, ey = b.y - a.y, ez = b.z - a.z, e = Math.hypot(ex, ey, ez) || 1, l = (step * lerp(0.35, 1, grown)) / e;
      b.set(a.x + ex * l, a.y + ey * l + Math.sin(t * 3 - k * 0.42) * 0.006, a.z + ez * l);
    }
    for (const s of v.skins) { s.u.uScale.value = DRAGON_SCALE * lerp(0.25, 1, grown) * (1 + v.pop * 0.4); s.u.uGlow.value = v.glow + (1 - grown) * 1.2; s.u.uFlash.value = v.flash; s.u.uAscend.value = (1 - grown) * 1.4; }
    v.skins[0].u.uCrack.value = v.skins[1].u.uCrack.value = 0;
    v.ring.visible = false;
    if (Math.random() < dt * 14) { const p = path[Math.floor(Math.random() * N)]; this.sparks.add({ x: p.x, y: p.y, z: p.z, cell: SPARK.leaf, from: 0.13, to: 0.03, life: 1.6, color: GOLD, sway: 0.6, fall: 0.4, spin: 3 }); }
  }

  /** A slow whirlpool of everything you raised: dragons outside, small fry inside. */
  private inRing(at: { x: number; y: number; z: number }, i: number, n: number, dt: number, wide = false): { x: number; y: number; z: number; vx: number; vy: number } {
    const { half, floor, surface } = this.bounds, t = this.ringTime;
    const lane = i % 3, a = (i / n) * Math.PI * 2 * 1.618 + t * (0.42 - lane * 0.05);
    const rx = Math.min(half * 0.86, 9.5) * (wide ? 1 : 0.86 - lane * 0.2), ry = ((surface - floor) / 2) * (wide ? 0.82 : 0.74 - lane * 0.17);
    const gx = Math.cos(a) * rx, gy = (surface + floor) / 2 + 0.3 + Math.sin(a) * ry, gz = wide ? Math.sin(a * 2) : lane - 1;
    const k = 1 - Math.exp(-dt * 1.5 * Math.min(1, t));
    const x = lerp(at.x, gx, k), y = lerp(at.y, gy, k), z = lerp(at.z, gz, k);
    return { x, y, z, vx: (x - at.x) / Math.max(dt, 0.004), vy: (y - at.y) / Math.max(dt, 0.004) };
  }

  // -------------------------------------------------------------------- iron
  private addIron(e: Iron): IronView {
    const node = new THREE.Group(), clay = this.irons();
    const v: IronView = { node, skins: [], turn: e.face < 0 ? 1 : 0, phase: 0, flash: 0, heat: 0, shake: 0, legs: [], claws: [], ring: this.takeRing() };
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = node): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; to.add(o); return o; };
    if (e.kind === 'hammerhead') {
      const m = ironMaterial(4.4);
      v.skins.push(m);
      mesh(clay.hammer, m);
      node.scale.setScalar(0.82);
    } else if (e.kind === 'kettle') {
      const m = ironMaterial(2);
      m.u.uAmp.value = 0;
      v.skins.push(m);
      mesh(clay.kettle.body, m);
      v.lid = mesh(clay.kettle.lid, m);
      v.lid.position.y = 0.54;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
          const hip = new THREE.Group();
          hip.position.set(-0.38 + i * 0.36, -0.22, side * 0.5);
          hip.rotation.y = side > 0 ? (1 - i) * 0.4 : Math.PI - (1 - i) * 0.4;
          mesh(clay.kettle.leg, m, hip);
          v.legs.push(hip);
          node.add(hip);
        }
        const claw = new THREE.Group();
        claw.position.set(0.55, -0.16, side * 0.5);
        mesh(clay.kettle.claw, m, claw);
        v.claws.push(claw);
        node.add(claw);
      }
      node.scale.setScalar(0.92);
    } else {
      const m = ironMaterial(4, true);
      m.u.uAmp.value = 0.12;
      v.skins.push(m);
      mesh(clay.bell.body, m);
      mesh(clay.bell.fins, m);
      v.jaw = mesh(clay.bell.jaw, m);
      v.jaw.position.x = 1.32;
      const stalk = new THREE.CatmullRomCurve3(clay.bell.stalk.map(p => new THREE.Vector3(...p)));
      mesh(new THREE.TubeGeometry(stalk, 26, 0.05, 8), m);
      const hang = new THREE.Group();
      hang.position.set(...clay.bell.stalk[3]);
      const l = lanternMesh();
      l.position.y = -0.45;
      hang.add(l);
      v.lantern = hang;
      node.add(hang);
      node.scale.setScalar(1.12);
    }
    node.rotation.order = 'YZX';
    this.scene.add(node);
    this.iron.set(e.id, v);
    return v;
  }

  private dropIron(v: IronView): void { this.scene.remove(v.node); v.skins.forEach(s => s.dispose()); this.dropRing(v.ring); }

  private showIron(e: Iron, dt: number, t: number): void {
    const v = this.iron.get(e.id) ?? this.addIron(e);
    const speed = Math.hypot(e.vx, e.vy);
    v.phase += dt * (2.2 + speed * 1.7);
    v.flash = damp(v.flash, 0, 9, dt);
    v.shake = damp(v.shake, 0, 6, dt);
    v.heat = damp(v.heat, e.mode === 'aim' || e.mode === 'strike' ? 1 : 0.12, 5, dt);
    v.turn = damp(v.turn, e.face < 0 ? 1 : 0, 3.6, dt);
    for (const s of v.skins) { s.u.uPhase.value = v.phase; s.u.uFlash.value = v.flash; s.u.uHeat.value = v.heat; if (e.kind === 'hammerhead') s.u.uAmp.value = 0.12 + Math.min(0.3, speed * 0.05); }
    const { node } = v, jolt = Math.sin(t * 70) * v.shake * 0.09;
    node.position.set(e.x + jolt, e.y + (e.kind === 'kettle' ? 0.68 : Math.sin(t * 1.3 + e.id) * 0.1) + jolt * 0.6, e.kind === 'kettle' ? 1.1 : 0.4);
    node.rotation.y = lerp(-YAW - 0.12, -Math.PI + YAW + 0.12, v.turn);
    if (e.kind === 'hammerhead') node.rotation.z = clamp(e.vy * 0.1, -0.5, 0.5) + (e.mode === 'aim' ? 0.22 * Math.sin(e.modeTime * 3.6) : 0);
    if (e.kind === 'kettle') {
      const walk = Math.abs(e.vx) > 0.1 ? 1 : 0.15, w = t * 13;
      v.legs.forEach((l, i) => { const p = w + (i % 2) * Math.PI + (i > 2 ? Math.PI : 0); l.rotation.x = -Math.max(0, Math.sin(p)) * 0.4 * walk; l.rotation.z = Math.cos(p) * 0.35 * walk; });
      v.claws.forEach((c, i) => { c.rotation.z = 0.25 * Math.sin(t * 5 + i * 2); });
      node.rotation.z = Math.sin(w * 0.5) * 0.05 * walk;
      const steam = Math.max(0, Math.sin(t * 15)) * 0.09 + v.shake * 0.35;
      v.lid!.position.y = 0.54 + steam;
      v.lid!.rotation.z = Math.sin(t * 19) * 0.09 + v.shake * 0.3;
      if (Math.random() < dt * 7) this.sparks.add({ x: e.x + e.face * 1.15, y: e.y + 1.15, z: 1.3, vx: e.face * 0.5, cell: SPARK.bubble, from: 0.08, to: 0.26, life: 1.6, color: WHITE, alpha: 0.75, fall: -1.3, sway: 0.6 });
    }
    if (e.kind === 'bell') {
      const open = e.mode === 'aim' ? smooth(0, 0.9, e.modeTime) : e.mode === 'strike' ? 1 - smooth(0.1, 0.35, e.modeTime) : 0.25 + 0.12 * Math.sin(t * 1.7);
      v.jaw!.rotation.z = -0.06 - open * 0.62;
      node.rotation.z = Math.sin(t * 0.9) * 0.06 + v.shake * 0.12 * Math.sin(t * 24);
      v.lantern!.rotation.z = Math.sin(t * 1.9) * 0.22 - clamp(e.vx, -2, 2) * 0.1 * e.face;
      this.lamp.color.set('#ff9d45');
      this.lamp.intensity = 26;
      v.lantern!.localToWorld(this.lamp.position.set(0, -0.45, 0));
      if (Math.random() < dt * 10) this.sparks.add({ x: e.x + e.face * 2.5 + (Math.random() - 0.5), y: e.y + 1.2 + (Math.random() - 0.5), z: 1, cell: SPARK.glow, from: 0.28, to: 0.05, life: 1.2, color: HOT, light: 1, sway: 0.8, fall: -0.5 });
    }
    // Its health, as a closing brush ring.
    const r = v.ring, u = r.material.uniforms, hurt = e.hp < e.maxHp;
    r.visible = hurt && e.mode !== 'leave';
    if (r.visible) { r.position.set(e.x, e.y + (e.kind === 'kettle' ? 0.6 : 0), 2.4); r.scale.setScalar(IRON[e.kind].reach * 2.3); u['uFill'].value = damp(u['uFill'].value, e.hp / e.maxHp, 14, dt); u['uColor'].value.copy(WHITE); u['uAlpha'].value = 0.55; }
    else u['uFill'].value = 1;
  }

  private takeRing(): Ring {
    const r = this.spare.pop() ?? new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, toneMapped: false,
      uniforms: { uFill: { value: 1 }, uAlpha: { value: 0 }, uColor: { value: new THREE.Color() }, uNoise: SEA.uNoise, uTime: SEA.uTime },
      vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vP; uniform float uFill, uAlpha, uTime; uniform vec3 uColor; uniform sampler2D uNoise;
        void main(){ float r = length(vP), a = atan(vP.x, vP.y) / 6.2831853; a = fract(a + 1.);
          float dry = texture2D(uNoise, vec2(r * .5, a * .25 + .1)).r; float hair = texture2D(uNoise, vec2(r * .9 + .3, a * .04)).r;
          float wide = .075 * (1. - .55 * a); float d = abs(r - .88 - .02 * sin(a * 9.));
          float ink = smoothstep(wide, wide * .5, d) * step(a, uFill) * mix(1., step(.42, hair * .7 + dry * .3), smoothstep(uFill * .35, uFill, a));
          float ghost = smoothstep(.02, .0, d) * .22; float o = max(ink, ghost) * uAlpha; if(o < .01) discard;
          gl_FragColor = linearToOutputTexel(vec4(uColor, 1.)); gl_FragColor.a = o; }`,
    }));
    r.material.uniforms['uFill'].value = 1;
    r.material.uniforms['uAlpha'].value = 0;
    r.visible = false;
    r.renderOrder = 40;
    this.scene.add(r);
    return r;
  }

  private dropRing(r: Ring): void { this.scene.remove(r); r.visible = false; this.spare.push(r); }

  // ----------------------------------------------------------- small things
  private showCoins(coins: Coin[], dt: number, t: number): void {
    const n: Record<CoinKind, number> = { copper: 0, silver: 0, gold: 0, pearl: 0 };
    const put = (kind: CoinKind, x: number, y: number, z: number, rx: number, ry: number, rz: number, s: number): void => {
      if (n[kind] >= COIN_LIMIT) return;
      this.m4.compose(this.v3.set(x, y, z), this.quat.setFromEuler(this.eul.set(rx, ry, rz)), this.one.setScalar(s));
      this.coins[kind].setMatrixAt(n[kind]++, this.m4);
    };
    for (const c of coins) {
      const falling = c.y > this.bounds.floor + 0.02, lying = smooth(0, 0.4, c.rest);
      const size = Math.min(1, c.age * 5) * (0.9 + Math.min(0.5, c.value / 700));
      // Blink before it sinks into the sand.
      const fading = c.rest > 6.5 ? 0.6 + 0.4 * Math.abs(Math.sin(c.rest * 7)) : 1;
      const spin = c.age * 3.4 + c.id;
      put(c.kind, c.x, c.y + 0.12 + (falling ? 0 : 0.05 * Math.sin(t * 2 + c.id)), c.z, lerp(0.25 * Math.sin(spin * 0.7), -0.5, lying), falling ? spin : lerp(spin % 6.28, 0.5, lying) + Math.sin(t * 1.2 + c.id) * 0.5, lerp(0.3, 0.12, lying), size * fading);
      if (Math.random() < dt * 0.5) this.sparks.add({ x: c.x + (Math.random() - 0.5) * 0.4, y: c.y + 0.3, z: c.z + 0.4, cell: SPARK.gleam, from: 0.05, to: 0.5, life: 0.4, color: COIN_COLOR[c.kind], light: 1 });
    }
    for (const f of this.flying) {
      f.t += dt * 1.9;
      const k = f.t * f.t * (3 - 2 * f.t), arc = Math.sin(Math.PI * clamp(f.t));
      put(f.kind, lerp(f.x, this.purse.x, k) + arc * f.bend, lerp(f.y, this.purse.y, k) + arc * 0.8, lerp(f.z, this.purse.z, k), 0, f.spin + f.t * 14, 0, 1.15 - k * 0.55);
    }
    this.flying = this.flying.filter(f => { if (f.t < 1) return true; this.onPurse(); return false; });
    for (const k of Object.keys(n) as CoinKind[]) { this.coins[k].count = n[k]; this.coins[k].instanceMatrix.needsUpdate = true; }
  }

  private showDrops(dt: number, t: number): void {
    const drops = this.sim!.drops;
    drops.forEach((d, i) => {
      const w = Math.sin(t * 9 + d.id) * 0.1, melt = d.rest > 0 ? clamp(1 - d.rest / 2.5) : 1;
      this.m4.compose(this.v3.set(d.x, d.y, d.z), this.quat.setFromEuler(this.eul.set(0, 0, w)), this.one.set((1 - w) * (2 - melt), (1 + w) * melt, 1));
      this.drops.setMatrixAt(i, this.m4);
      if (Math.random() < dt * 26) this.sparks.add({ x: d.x + (Math.random() - 0.5) * 0.12, y: d.y + 0.16, z: d.z, cell: Math.random() < 0.3 ? SPARK.leaf : SPARK.glow, from: 0.3, to: 0.02, life: 0.7, color: GOLD, light: 1, alpha: 0.5, sway: 0.3 });
    });
    // The last bit of the way, into the mouth.
    let n = drops.length;
    this.morsels = this.morsels.filter(m => {
      const v = this.fish.get(m.fish), f = this.sim!.fish.find(q => q.id === m.fish), k = (m.t += dt) / GULP;
      if (!v || !f || f.kind === 'dragon' || k >= 1) return false;
      this.mouthOf(f, v);
      this.m4.compose(this.v3.set(lerp(m.x, this.v3.x, k), lerp(m.y, this.v3.y, k), lerp(m.z, this.v3.z, k)), this.quat.identity(), this.one.setScalar(1 - k * 0.45));
      if (n < MAX_DROPS * 3 + 4) this.drops.setMatrixAt(n++, this.m4);
      return true;
    });
    this.drops.count = n;
    this.drops.instanceMatrix.needsUpdate = true;
  }

  private showHermits(dt: number, t: number): void {
    for (const h of this.sim!.hermits) {
      let v = this.hermits.get(h.id);
      if (!v) { v = { ...hermitView(), turn: 0, walk: 0 }; v.group.rotation.order = 'YZX'; this.scene.add(v.group); this.hermits.set(h.id, v); }
      v.turn = damp(v.turn, h.face < 0 ? 1 : 0, 6, dt);
      v.walk = damp(v.walk, h.moving ? 1 : 0, 8, dt);
      const w = t * 17;
      v.group.position.set(h.x, this.bounds.floor + 0.02 + Math.abs(Math.sin(w)) * 0.05 * v.walk, 1.7);
      v.group.scale.setScalar(0.98);
      v.group.rotation.y = lerp(-0.55, -Math.PI + 0.55, v.turn);
      v.group.rotation.z = Math.sin(w * 0.5) * 0.06 * v.walk;
      v.legs.forEach((l, i) => { l.rotation.x = -Math.max(0, Math.sin(w + (i % 2) * 3.14)) * 0.5 * v!.walk; });
      v.claws.forEach((c, i) => { c.rotation.z = 0.3 * Math.sin(t * 3 + i * 1.7) + v!.walk * 0.4; });
      v.cup.rotation.x = Math.sin(t * 1.4 + h.id) * 0.05;
    }
  }

  /** Soft shadows on the sand say how high everything swims. */
  private makeShades(): THREE.InstancedMesh {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
      vertexShader: 'varying vec2 vP; varying float vA; void main(){ vP = uv * 2. - 1.; vA = instanceMatrix[1].y; mat4 k = instanceMatrix; k[1].y = 1.; gl_Position = projectionMatrix * modelViewMatrix * k * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vP; varying float vA; void main(){ float d = dot(vP, vP); gl_FragColor = vec4(.02, .03, .12, (1. - smoothstep(.05, 1., d)) * vA); }',
    }), 60);
    m.frustumCulled = false;
    m.renderOrder = 1;
    return m;
  }

  private showShades(): void {
    const { floor } = this.bounds;
    let n = 0;
    const put = (x: number, z: number, high: number, wide: number, deep: number, power: number): void => {
      const far = clamp(high / 9), k = 1 + far * 0.9;
      this.m4.makeScale(wide * k, power * (1 - far * 0.8), deep * k).setPosition(x + high * 0.12, floor + Garden.height(x, z) + 0.03, z);
      if (n < 60) this.shades.setMatrixAt(n++, this.m4);
    };
    for (const f of this.sim!.fish) {
      const v = this.fish.get(f.id);
      if (!v) continue;
      if (v.path) for (const i of [2, 10, 18, 26]) put(v.path[i].x, v.path[i].z, v.path[i].y - floor, 1.4, 0.7, 0.24);
      else put(v.node.position.x, v.node.position.z, v.node.position.y - floor, SPECIES[f.kind].reach * 1.7 * v.scale, 0.65, 0.34);
    }
    for (const e of this.sim!.iron) put(e.x, e.kind === 'kettle' ? 1.1 : 0.4, e.kind === 'kettle' ? 0 : e.y - floor, IRON[e.kind].reach * 2.2, 1.3, 0.6);
    for (const h of this.sim!.hermits) put(h.x, 1.7, 0, 1.3, 0.8, 0.55);
    this.shades.count = n;
    this.shades.instanceMatrix.needsUpdate = true;
  }

  /** Ink-stroke fish far away, painted rather than fired. */
  private makeShoal(): THREE.InstancedMesh {
    const s = new THREE.Shape();
    s.moveTo(0.5, 0); s.quadraticCurveTo(0.2, 0.2, -0.25, 0.03); s.lineTo(-0.52, 0.19); s.lineTo(-0.43, 0); s.lineTo(-0.52, -0.17); s.lineTo(-0.25, -0.03); s.quadraticCurveTo(0.2, -0.17, 0.5, 0);
    const m = new THREE.InstancedMesh(new THREE.ShapeGeometry(s, 8), new THREE.MeshBasicMaterial({ color: '#0d2c66', transparent: true, opacity: 0.42, side: THREE.DoubleSide, fog: false }), 46);
    m.frustumCulled = false;
    return m;
  }

  private showShoal(t: number): void {
    const wide = this.bounds.half * 1.9 + 7, rand = seeded(9);
    (this.shoal.material as THREE.MeshBasicMaterial).color.copy(this.weather.color.ink);
    for (let i = 0; i < this.shoal.count; i++) {
      const group = i % 3, way = group === 1 ? -1 : 1;
      const cx = (((t * (0.55 + group * 0.14) + group * 11) % (wide * 2)) - wide) * way;
      const a = rand() * 6.28, r = Math.sqrt(rand()) * 3.2, wob = rand() * 6.28;
      const x = cx + Math.cos(a) * r + Math.sin(t * 0.7 + wob) * 0.3, y = -0.4 + group * 1.7 + Math.sin(a) * r * 0.34 + Math.sin(t * 0.4 + group) * 0.6 + Math.sin(t * 1.1 + wob) * 0.12;
      const beat = 0.82 + 0.18 * Math.sin(t * 9 + wob), size = 0.42 + rand() * 0.3;
      this.m4.compose(this.v3.set(x, y, -9.5 - group), this.quat.setFromEuler(this.eul.set(0, 0, 0.1 * Math.cos(t * 0.7 + wob))), this.one.set(size * way * beat, size, 1));
      this.shoal.setMatrixAt(i, this.m4);
    }
    this.shoal.instanceMatrix.needsUpdate = true;
  }

  private ambience(dt: number): void {
    const { half, floor, surface } = this.bounds, s = this.sparks;
    // A petal now and then, dust in the light, a thread of bubbles from the old pot.
    if (Math.random() < dt * 0.9) s.add({ x: (Math.random() * 2 - 1) * half, y: surface + 0.4, z: -3 + Math.random() * 6, cell: SPARK.petal, from: 0.2, to: 0.18, life: 14, color: WHITE, fall: 0.5, drag: 1, sway: 0.8, spin: 0.7, turn: Math.random() * 6 });
    if (Math.random() < dt * 7) s.add({ x: (Math.random() * 2 - 1) * half, y: lerp(floor, surface, Math.random()), z: -4 + Math.random() * 8, cell: SPARK.glow, from: 0.04, to: 0.13, life: 4, color: PALE, light: 1, alpha: 0.4, sway: 0.2, drag: 0.4 });
    if (Math.random() < dt * 2.2 && Math.sin(SEA.uTime.value * 0.7) > 0) s.add({ x: -half * 0.86 + Math.random() * 0.4, y: floor + 1.7, z: -1.4, cell: SPARK.bubble, from: 0.06, to: 0.34, life: 4.5, color: WHITE, alpha: 0.7, fall: -0.75, drag: 0.7, sway: 0.5 });
  }

  // ------------------------------------------------------------------- icons
  /** Portraits for the shop, taken with the real models. */
  icons(size = 200): Record<PotKind | ToolId | 'drop', string> {
    const target = new THREE.WebGLRenderTarget(size, size, { samples: 4, type: THREE.HalfFloatType });
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(20, 1, 0.1, 50);
    scene.environment = this.scene.environment;
    const key = new THREE.DirectionalLight('#fff6e6', 2.4);
    key.position.set(-3, 6, 6);
    scene.add(key, new THREE.HemisphereLight('#eaf6ff', '#8fa0b8', 1.1));
    const data = new Uint16Array(size * size * 4), half = THREE.DataUtils.fromHalfFloat, canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const g = canvas.getContext('2d')!;
    const curveTo = (v: number): number => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055);
    const shoot = (o: THREE.Object3D, span: number, cx = 0, cy = 0): string => {
      scene.add(o);
      cam.position.set(cx, cy, span / 2 / Math.tan(Math.PI / 18));
      this.renderer.setRenderTarget(target);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.clear();
      this.renderer.render(scene, cam);
      this.renderer.readRenderTargetPixels(target, 0, 0, size, size, data);
      this.renderer.setRenderTarget(null);
      scene.remove(o);
      const img = g.createImageData(size, size);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const a = ((size - 1 - y) * size + x) * 4, b = (y * size + x) * 4, al = Math.min(1, half(data[a + 3]));
        for (let c = 0; c < 3; c++) img.data[b + c] = al > 0 ? curveTo(half(data[a + c]) / Math.max(al, 0.001)) : 0;
        img.data[b + 3] = al * 255;
      }
      g.putImageData(img, 0, 0);
      return canvas.toDataURL('image/webp', 0.92);
    };
    const pot = (k: PotKind): THREE.Mesh => { const p = this.pots[k], m = porcelain(p.map, p.seeds, p.size, { eye: p.eye }); m.u.uPhase.value = 1.4; const o = new THREE.Mesh(p.geometry, m); o.rotation.y = -0.5; return o; };
    const caustic = SEA.uCaustic.value;
    SEA.uCaustic.value = 0;
    const crab = hermitView().group;
    crab.rotation.y = -0.6;
    const brush = brushModel(), mallet = malletModel();
    brush.rotation.z = -0.6;
    mallet.rotation.set(0.2, -0.5, 0.6);
    const drop = goldDrops(1);
    drop.count = 1;
    drop.setMatrixAt(0, new THREE.Matrix4());
    const out = {
      goldfish: shoot(pot('goldfish'), 3.1, -0.45, 0.02), puffer: shoot(pot('puffer'), 2.7, -0.15, 0), moonfish: shoot(pot('moonfish'), 4.0, -0.3, 0), koi: shoot(pot('koi'), 3.7, -0.32, 0.05),
      hermit: shoot(crab, 1.75, 0.1, 0.62), brush: shoot(brush, 2.9, 0.38, 0.42), mallet: shoot(mallet, 2.6, -0.28, 0.12), drop: shoot(drop, 0.62, 0, 0.08),
    };
    SEA.uCaustic.value = caustic;
    target.dispose();
    return out;
  }
}
