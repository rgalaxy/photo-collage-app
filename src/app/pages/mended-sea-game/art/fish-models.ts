import * as THREE from 'three';
import { Mold, Vec3, clamp, curve, lerp, place, seeded, smooth } from './kit';
import { Box, Outline, P2, Painter, paintDragonParts, paintDragonSkin, paintGoldfish, paintKoi, paintMoonfish, paintPuffer } from './paint';
import { CELLS, Porcelain, porcelain, shardGeometry } from './porcelain';

/** The clay: every creature is modelled here in code. The nose points to +x. */

export type PotKind = 'goldfish' | 'puffer' | 'moonfish' | 'koi';

export interface Pot {
  geometry: THREE.BufferGeometry;
  shards: THREE.BufferGeometry;
  map: THREE.Texture;
  seeds: THREE.Vector3[];
  /** Where cracks must not go, see `uEye`. */
  eye: THREE.Vector4;
  /** The lips: x, y and radius, see `uMouth`. */
  mouth: THREE.Vector4;
  /** Nose to tail tip. */
  size: number;
}

interface Shape extends Outline { width(s: number): number; nose: number; root: number }

/** Body outline from a few hand-placed heights. The nose is always rounded. */
function shape(nose: number, root: number, tops: number[], bottoms: number[], widths: number[], round = 0.2): Shape {
  const cap = (s: number): number => { const t = clamp(s / round); return Math.sqrt(1 - (1 - t) ** 2); };
  return {
    nose, root,
    x: s => lerp(nose, root, s),
    top: s => curve(tops, s) * cap(s),
    bottom: s => -curve(bottoms, s) * cap(s),
    width: s => curve(widths, s) * cap(s),
  };
}

type Uv = (x: number, y: number) => [number, number];

function body(m: Mold, o: Shape, uv: Uv, sOf: (x: number) => number, rings = 44, sides = 28, soft = 0.92, roundBack = false): void {
  const base = m.count;
  for (let i = 0; i <= rings; i++) {
    // More rings where the outline turns fast: at the nose, and behind if that is round too.
    const s = roundBack ? 0.5 - 0.5 * Math.cos((i / rings) * Math.PI) : 1 - Math.cos((i / rings) * Math.PI * 0.5);
    const x = o.x(s), top = o.top(s), bottom = o.bottom(s), w = o.width(s);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const c = Math.cos(a), n = Math.sin(a);
      const y = Math.sign(n) * Math.abs(n) ** soft * (n > 0 ? top : -bottom);
      const z = Math.sign(c) * Math.abs(c) ** soft * w;
      m.vertex([x, y, z], uv(x, y), sOf(x));
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
    const a = base + i * sides + j, b = base + i * sides + ((j + 1) % sides);
    m.quad(a, b, b + sides, a + sides);
  }
}

interface Fin {
  root(a: number): Vec3;
  tip(a: number): Vec3;
  /** Pushes the middle of the fin out of the straight line between root and tip. */
  bow?: Vec3;
  folds?: number;
  depth?: number;
  flex: number;
  delay?: number;
  na?: number;
  nb?: number;
}

function fin(m: Mold, f: Fin, uv: (x: number, y: number, a: number, b: number) => [number, number], sOf: (x: number) => number): void {
  const na = f.na ?? 22, nb = f.nb ?? 10;
  const base = m.count;
  const bow = f.bow ?? [0, 0, 0];
  for (let i = 0; i <= na; i++) {
    const a = i / na;
    const r = f.root(a), t = f.tip(a);
    for (let j = 0; j <= nb; j++) {
      const b = j / nb;
      const p = [0, 1, 2].map(k => {
        const mid = (r[k] + t[k]) / 2 + bow[k];
        return (1 - b) ** 2 * r[k] + 2 * b * (1 - b) * mid + b * b * t[k];
      }) as Vec3;
      p[2] += Math.sin(a * (f.folds ?? 5) * Math.PI * 2) * (f.depth ?? 0.05) * b;
      m.vertex(p, uv(p[0], p[1], a, b), sOf(p[0]), f.flex * b * b, (f.delay ?? 0) + a * 3.2 + b * 1.6, 0.35 + 0.65 * b);
    }
  }
  for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
    const a = base + i * (nb + 1) + j;
    m.quad(a, a + 1, a + nb + 2, a + nb + 1);
  }
}

/** Both eyes: glossy domes sitting on the painted rings. Returns the space they need, see `uEye`. */
function eyes(m: Mold, o: Shape, at: P2, r: number, uv: Uv, sOf: (x: number) => number): THREE.Vector4 {
  const s = (o.nose - at[0]) / (o.nose - o.root);
  const h = at[1] > 0 ? o.top(s) : -o.bottom(s);
  const z = o.width(s) * Math.sqrt(1 - clamp(Math.abs(at[1]) / h, 0, 0.95) ** 2);
  const dome = new THREE.SphereGeometry(1, 18, 12);
  for (const side of [-1, 1]) m.add(dome, place(at[0], at[1], side * (z - r * 0.25), r, r, r * 0.72), uv, sOf);
  return new THREE.Vector4(at[0], at[1], z, r * 1.3);
}

/** A ring of lips around the nose. Returns where the mouth is, see `uMouth`. */
function lips(m: Mold, x: number, y: number, r: number, uv: Uv, sOf: (x: number) => number): THREE.Vector4 {
  m.add(new THREE.TorusGeometry(1, 0.42, 10, 20), place(x, y, 0, r, r, r * 1.1, 0, Math.PI / 2, 0), uv, sOf);
  return new THREE.Vector4(x, y, r, 0);
}

function pickSeeds(box: Box, depth: number, first: P2, seed: number, eye: THREE.Vector4): THREE.Vector3[] {
  const rand = seeded(seed);
  const seeds = [new THREE.Vector3(first[0], first[1], 0.02)];
  while (seeds.length < CELLS) {
    let best = new THREE.Vector3(), far = -1;
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Vector3(lerp(box.x0, box.x1, rand()), lerp(box.y0, box.y1, rand()), (rand() - 0.5) * depth);
      const d = Math.min(...seeds.map(q => q.distanceTo(c)));
      if (d > far) { far = d; best = c; }
    }
    seeds.push(best);
  }
  // Each eye is the middle of a piece of its own, and no other piece starts close to it.
  const sockets = [1, -1].map(side => new THREE.Vector3(eye.x, eye.y, side * eye.z));
  for (const socket of sockets) {
    const near = seeds.slice(1).filter(q => !sockets.includes(q)).sort((a, b) => a.distanceTo(socket) - b.distanceTo(socket))[0];
    seeds[seeds.indexOf(near)] = socket;
  }
  const room = eye.w * 2.4;
  for (const q of seeds) for (const socket of sockets) {
    const gap = q.distanceTo(socket);
    if (q !== socket && gap < room) q.sub(socket).multiplyScalar(room / Math.max(gap, 0.01)).add(socket);
  }
  // Cracks start in the middle and work outwards, so sort the rest by distance.
  return seeds.sort((a, b) => a.distanceTo(seeds[0]) - b.distanceTo(seeds[0]));
}

function finish(m: Mold, p: Painter, size: number, box: Box, depth: number, first: P2, seed: number, eye: THREE.Vector4, mouth: THREE.Vector4): Pot {
  const geometry = m.build();
  const seeds = pickSeeds(box, depth, first, seed, eye);
  return { geometry, shards: shardGeometry(geometry, seeds), map: p.texture(), seeds, eye, mouth, size };
}

// ------------------------------------------------------------------- species

function goldfish(): Pot {
  const o = shape(0.86, -0.68, [0.3, 0.42, 0.66, 0.74, 0.62, 0.38, 0.15], [0.24, 0.42, 0.56, 0.6, 0.52, 0.32, 0.12], [0.24, 0.35, 0.42, 0.43, 0.36, 0.2, 0.05], 0.26);
  const p = new Painter({ x0: -2.4, x1: 1.1, y0: -1.75, y1: 1.75 }, 11);
  const eye: P2 = [0.56, 0.1];
  paintGoldfish(p, o, eye);
  const m = new Mold();
  const sOf = (x: number): number => (0.86 - x) / 3;
  body(m, o, p.uv, sOf);
  const space = eyes(m, o, eye, 0.122, p.uv, sOf);
  const mouth = lips(m, 0.85, -0.07, 0.062, p.uv, sOf);
  // The famous double tail.
  for (const side of [-1, 1]) {
    fin(m, {
      root: a => [-0.6, lerp(-0.13, 0.15, a), side * 0.03],
      tip: a => {
        const t = lerp(-1.12, 1.16, a), fork = Math.abs(2 * a - 1);
        const len = 1.5 * (0.6 + 0.42 * fork ** 1.1) * (1 + 0.035 * Math.sin(a * 44));
        return [-0.6 - Math.cos(t) * len, Math.sin(t) * len * 1.02 + 0.04, side * (0.16 + 0.42 * fork)];
      },
      bow: [0.03, 0.05, side * 0.13], folds: 4, depth: 0.09, flex: 0.2, delay: side, na: 40, nb: 14,
    }, p.uv, sOf);
    fin(m, { // pectoral
      root: a => [lerp(0.34, 0.2, a), -0.2, side * 0.38],
      tip: a => [lerp(0.2, -0.28, a), -0.5 - 0.16 * Math.sin(a * 3), side * (0.62 + 0.18 * a)],
      folds: 3, depth: 0.03, flex: 0.26, delay: 2 * side, na: 12, nb: 7,
    }, (_x, _y, a, b) => p.uv(-1.0 - b * 0.9, (a - 0.5) * 0.9), sOf);
    fin(m, { // belly
      root: a => [lerp(0.12, -0.18, a), -0.5, side * 0.12],
      tip: a => [lerp(-0.08, -0.68, a), -1.08 + 0.1 * a, side * 0.34],
      folds: 3, depth: 0.04, flex: 0.16, delay: side, na: 12, nb: 7,
    }, p.uv, sOf);
  }
  fin(m, { // sail
    root: a => [lerp(0.4, -0.52, a), o.top((0.86 - lerp(0.4, -0.52, a)) / 1.54) - 0.05, 0],
    tip: a => [lerp(0.16, -1.02, a), lerp(1.24, 0.72, a ** 1.4) + 0.08 * Math.sin(a * 3.1) + 0.02 * Math.sin(a * 50), 0.05],
    bow: [0.08, 0.06, 0], folds: 4, depth: 0.06, flex: 0.12, na: 30,
  }, p.uv, sOf);
  return finish(m, p, 3, { x0: -1.8, x1: 0.8, y0: -0.8, y1: 0.95 }, 0.5, [0.05, 0.05], 3, space, mouth);
}

/** A ball with a short stem behind it for the tail. */
function ball(r: number, mid: number, root: number, stem: number, stemWide: number): Shape {
  const nose = mid + r;
  const at = (s: number, thick: number): number => {
    const x = lerp(nose, root, s), round = Math.sqrt(Math.max(0, r * r - (x - mid) ** 2));
    if (x > mid) return round;
    // Blend the two so there is no edge where the stem starts.
    const neck = thick * smooth(mid - r * 0.3, mid - r * 0.8, x), k = 0.14, h = clamp(0.5 + (round - neck) / (2 * k));
    return lerp(neck, round, h) + k * h * (1 - h);
  };
  return { nose, root, x: s => lerp(nose, root, s), top: s => at(s, stem), bottom: s => -at(s, stem), width: s => at(s, stemWide) };
}

function puffer(): Pot {
  const R = 0.92, MID = 0.02;
  const o = ball(R, MID, -1.04, 0.16, 0.09);
  const p = new Painter({ x0: -1.8, x1: 1.2, y0: -1.5, y1: 1.5 }, 23);
  const eye: P2 = [0.6, 0.24];
  paintPuffer(p, o, eye);
  const m = new Mold();
  // Only the tail swims. The ball itself never bends out of shape.
  const sOf = (x: number): number => 0.95 * smooth(-0.75, -1.7, x);
  const skin = (x: number, y = 0): number => Math.sqrt(Math.max(0, R * R - (x - MID) ** 2 - y * y));
  body(m, o, p.uv, sOf, 48, 40, 1, true);
  const space = eyes(m, o, eye, 0.2, p.uv, sOf);
  const mouth = lips(m, 0.93, -0.12, 0.08, p.uv, sOf).setW(1);
  // Spines, evenly spread over the ball with the golden angle. The face stays smooth.
  const cone = new THREE.ConeGeometry(1, 1, 7, 1);
  const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
  for (let i = 0; i < 170; i++) {
    const h = 1 - (2 * (i + 0.5)) / 170, a = i * 2.39996, w = Math.sqrt(1 - h * h);
    dir.set(Math.cos(a) * w, h, Math.sin(a) * w);
    if (dir.x < -0.9 || (dir.x > 0.3 && Math.abs(dir.y) < 0.72)) continue;
    q.setFromUnitVectors(up, dir);
    const at = dir.clone().multiplyScalar(R + 0.04);
    at.x += MID;
    const belly = dir.y < 0.1;
    m.add(cone, new THREE.Matrix4().compose(at, q, new THREE.Vector3(0.032, 0.13, 0.032)), () => (belly ? p.uv(0.1, -0.7) : p.uv(-0.1, 0.72)), sOf);
  }
  fin(m, {
    root: a => [-0.98, lerp(-0.13, 0.13, a), 0],
    tip: a => [-1.6 + 0.12 * Math.cos((a - 0.5) * 3), lerp(-0.52, 0.52, a), 0],
    folds: 4, depth: 0.05, flex: 0.2, na: 18,
  }, p.uv, sOf);
  for (const v of [1, -1]) fin(m, {
    root: a => { const x = lerp(-0.34, -0.7, a); return [x, v * (skin(x) - 0.04), 0]; },
    tip: a => [lerp(-0.6, -1.16, a), v * lerp(1.24, 0.78, a), 0],
    folds: 3, depth: 0.04, flex: 0.2, delay: v, na: 12,
  }, p.uv, sOf);
  for (const side of [-1, 1]) fin(m, {
    root: a => { const y = lerp(-0.24, 0.06, a); return [0.16, y, side * (skin(0.16, y) - 0.03)]; },
    tip: a => [-0.24 - 0.1 * Math.sin(a * 3.1), lerp(-0.5, 0.2, a), side * 1.26],
    folds: 3, depth: 0.05, flex: 0.38, delay: side * 2, na: 14, nb: 7,
  }, (_x, _y, a, b) => p.uv(-1.05 - b * 0.55, (a - 0.5) * 0.7), sOf);
  return finish(m, p, 2.6, { x0: -1.0, x1: 0.85, y0: -0.8, y1: 0.8 }, 1.3, [0.05, 0.05], 8, space, mouth);
}

function moonfish(): Pot {
  const o = shape(0.94, -0.76, [0.34, 0.62, 0.9, 1.02, 0.92, 0.56, 0.17], [0.34, 0.62, 0.9, 1.02, 0.92, 0.56, 0.17], [0.2, 0.28, 0.32, 0.3, 0.23, 0.13, 0.05], 0.3);
  const p = new Painter({ x0: -2.6, x1: 1.2, y0: -2.6, y1: 2.6 }, 37);
  const eye: P2 = [0.6, 0.12];
  paintMoonfish(p, o, eye);
  const m = new Mold();
  const sOf = (x: number): number => (0.98 - x) / 3.1;
  body(m, o, p.uv, sOf, 44, 26);
  const space = eyes(m, o, eye, 0.125, p.uv, sOf);
  const mouth = lips(m, 0.93, -0.03, 0.058, p.uv, sOf);
  for (const v of [1, -1]) {
    fin(m, { // the sickle fins above and below
      root: a => { const x = lerp(0.34, -0.6, a); return [x, v * (o.top((0.94 - x) / 1.7) - 0.05), 0]; },
      tip: a => [lerp(-0.62, -1.18, a) - 0.95 * (1 - a) ** 3, v * lerp(2.42, 0.62, a ** 0.62), 0.03],
      bow: [0.26, v * 0.02, 0], folds: 3, depth: 0.05, flex: 0.2, delay: v, na: 34, nb: 14,
    }, p.uv, sOf);
    fin(m, { // trailing ribbons
      root: a => [0.24 - a * 0.1, v * 0.86, v * 0.05],
      tip: a => [-1.7 - a * 0.2, v * (1.35 - a * 0.1), v * 0.14],
      bow: [0.5, v * 0.75, 0], folds: 1, depth: 0.03, flex: 0.38, delay: v * 2, na: 4, nb: 22,
    }, p.uv, sOf);
  }
  fin(m, {
    root: a => [-0.7, lerp(-0.15, 0.15, a), 0],
    tip: a => [-1.42 - 0.3 * Math.abs(2 * a - 1) ** 1.5, lerp(-0.74, 0.74, a), 0],
    folds: 5, depth: 0.05, flex: 0.22, na: 26,
  }, p.uv, sOf);
  for (const side of [-1, 1]) fin(m, {
    root: a => [0.42, lerp(-0.2, 0.02, a), side * 0.27],
    tip: a => [0.02, lerp(-0.42, 0.1, a), side * 0.56],
    folds: 3, depth: 0.03, flex: 0.3, delay: side, na: 12, nb: 6,
  }, (_x, _y, a, b) => p.uv(-1.0 - b * 0.55, (a - 0.5) * 0.7), sOf);
  return finish(m, p, 3.1, { x0: -1.3, x1: 0.8, y0: -1.4, y1: 1.4 }, 0.35, [0.05, 0.0], 21, space, mouth);
}

function koi(): Pot {
  const o = shape(1.14, -1.16, [0.2, 0.33, 0.45, 0.47, 0.43, 0.35, 0.25, 0.13], [0.18, 0.29, 0.38, 0.41, 0.37, 0.29, 0.2, 0.11], [0.2, 0.29, 0.35, 0.35, 0.3, 0.22, 0.13, 0.05], 0.14);
  const p = new Painter({ x0: -2.45, x1: 1.4, y0: -1.3, y1: 1.3 }, 47);
  const eye: P2 = [0.82, 0.1];
  paintKoi(p, o, eye);
  const m = new Mold();
  const sOf = (x: number): number => (1.14 - x) / 3.35;
  body(m, o, p.uv, sOf, 56, 26);
  const space = eyes(m, o, eye, 0.092, p.uv, sOf);
  const mouth = lips(m, 1.13, -0.08, 0.062, p.uv, sOf);
  for (const side of [-1, 1]) {
    // Whiskers.
    fin(m, { root: a => [1.06, -0.12 - a * 0.02, side * 0.12], tip: a => [0.98, -0.42 - a * 0.02, side * 0.32], bow: [0.12, -0.02, 0], folds: 0, depth: 0, flex: 0.1, na: 2, nb: 8 }, p.uv, sOf);
    fin(m, {
      root: a => [lerp(0.56, 0.4, a), -0.24, side * 0.28],
      tip: a => [lerp(0.42, -0.16, a), -0.56 + 0.06 * a, side * (0.86 - 0.12 * a)],
      folds: 4, depth: 0.03, flex: 0.24, delay: side * 2, na: 14, nb: 7,
    }, p.uv, sOf);
    fin(m, {
      root: a => [lerp(-0.1, -0.28, a), -0.32, side * 0.14],
      tip: a => [lerp(-0.28, -0.66, a), -0.64 + 0.05 * a, side * 0.4],
      folds: 3, depth: 0.02, flex: 0.16, delay: side, na: 10, nb: 6,
    }, p.uv, sOf);
    fin(m, {
      root: a => [-1.1, lerp(-0.1, 0.12, a), side * 0.012],
      tip: a => {
        const t = lerp(-0.82, 0.86, a), fork = Math.abs(2 * a - 1);
        const len = 1.12 * (0.6 + 0.4 * fork ** 1.2) * (1 + 0.03 * Math.sin(a * 40));
        return [-1.1 - Math.cos(t) * len, Math.sin(t) * len, side * 0.09 * fork];
      },
      bow: [0, 0.02, 0], folds: 4, depth: 0.05, flex: 0.2, delay: side * 0.3, na: 30, nb: 12,
    }, p.uv, sOf);
  }
  fin(m, {
    root: a => { const x = lerp(0.3, -0.5, a); return [x, o.top((1.14 - x) / 2.3) - 0.03, 0]; },
    tip: a => [lerp(0.06, -0.86, a), lerp(0.94, 0.58, a ** 0.8), 0.02],
    bow: [0.05, 0.03, 0], folds: 4, depth: 0.04, flex: 0.1, na: 24,
  }, p.uv, sOf);
  fin(m, { root: a => [lerp(-0.66, -0.88, a), -0.2, 0], tip: a => [lerp(-0.86, -1.24, a), -0.62 + 0.1 * a, 0], folds: 2, depth: 0.03, flex: 0.14, na: 10 }, p.uv, sOf);
  return finish(m, p, 3.35, { x0: -1.8, x1: 1.0, y0: -0.55, y1: 0.65 }, 0.4, [0.1, 0.05], 33, space, mouth);
}

export function makePots(): Record<PotKind, Pot> {
  return { goldfish: goldfish(), puffer: puffer(), moonfish: moonfish(), koi: koi() };
}

// -------------------------------------------------------------------- dragon

export const DRAGON_POINTS = 36;
export const DRAGON_LENGTH = 8.4;

export interface DragonClay { skin: THREE.BufferGeometry; parts: THREE.BufferGeometry; skinMap: THREE.Texture; partsMap: THREE.Texture; seeds: THREE.Vector3[] }

export function makeDragonClay(): DragonClay {
  const L = DRAGON_LENGTH;
  const girth = (s: number): number => curve([0.27, 0.33, 0.39, 0.42, 0.42, 0.39, 0.34, 0.27, 0.19, 0.11, 0.03], s);

  const skin = new Mold();
  const rings = 190, sides = 18;
  for (let i = 0; i <= rings; i++) {
    const s = i / rings, r = girth(s);
    for (let j = 0; j <= sides; j++) {
      const v = j / sides, a = -Math.PI / 2 + v * Math.PI * 2;
      skin.vertex([0, Math.sin(a) * r * 1.06, Math.cos(a) * r], [s * (L / 16) * 1.15, v], s);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
    const a = i * (sides + 1) + j;
    skin.quad(a, a + 1, a + sides + 2, a + sides + 1);
  }

  const m = new Mold();
  const tile = (i: number, j: number) => (a: number, b: number): [number, number] => [(i + 0.03 + 0.94 * clamp(a)) / 4, (j + 0.03 + 0.94 * clamp(b)) / 4];
  const MANE = tile(0, 0), HORN = tile(1, 0), FACE = tile(2, 0), PUPIL = tile(3, 0), MOUTH = tile(0, 1), BROW = tile(1, 1), IRIS = tile(2, 1), TOOTH = tile(3, 1);
  const flat = (t: (a: number, b: number) => [number, number], k = 0.3) => (): [number, number] => t(k, 0.5);

  // Flame-shaped ridge down the whole back.
  const steps = 150;
  const base = m.count;
  for (let i = 0; i <= steps; i++) {
    const s = 0.03 + 0.97 * (i / steps), r = girth(s) * 1.03;
    const tooth = (i % 5) / 5;
    const h = (0.16 + 0.24 * tooth) * (0.45 + 0.9 * Math.sin(Math.PI * clamp(s * 0.9 + 0.12)));
    m.vertex([0, r - 0.05, 0], MANE(0, tooth), s, 0, 0, 0.3);
    m.vertex([-0.14 * tooth, r + h, 0], MANE(0.4 + 0.6 * tooth, tooth), s, 0.09, i * 0.2, 0.9);
  }
  for (let i = 0; i < steps; i++) m.quad(base + i * 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);

  const tuft = (s: number, root: Vec3, tip: Vec3, w: number, flex: number, delay: number, bow: Vec3 = [0, 0.14, 0]): void =>
    fin(m, {
      root: a => [root[0], root[1] + (a - 0.5) * w, root[2]],
      tip: a => [tip[0] + 0.1 * Math.abs(a - 0.5), tip[1] + (a - 0.5) * w * 0.25, tip[2]],
      bow, folds: 1, depth: 0.03, flex, delay, na: 4, nb: 10,
    }, (_x, _y, a, b) => MANE(b, a), () => s);

  // Tail flame.
  for (let i = 0; i < 7; i++) {
    const k = i / 6 - 0.5;
    tuft(1, [0.1, k * 0.06, 0], [-0.85 - 0.5 * (1 - Math.abs(k) * 2), k * 1.5, (i % 2 - 0.5) * 0.2], 0.16, 0.16, i, [0, k * 0.25, 0]);
  }

  // Head. Muzzle, brow and jaw are lofted; x grows towards the nose.
  const loft = (xs: number[], tops: number[], bottoms: number[], widths: number[], uv: (t: number, up: number) => [number, number], flexible = 0): void => {
    const b0 = m.count, N = 22, S = 16;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const x = curve(xs, t), top = curve(tops, t), bot = curve(bottoms, t), w = curve(widths, t);
      for (let j = 0; j < S; j++) {
        const a = (j / S) * Math.PI * 2, n = Math.sin(a), c = Math.cos(a);
        const up = (n + 1) / 2;
        m.vertex([x, lerp(bot, top, up), Math.sign(c) * Math.abs(c) ** 0.8 * w], uv(t, up), 0, flexible, 0, 0);
      }
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) {
      const a = b0 + i * S + j, c = b0 + i * S + ((j + 1) % S);
      m.quad(a, c, c + S, a + S);
    }
  };
  loft([-0.25, 0.05, 0.35, 0.62, 0.92, 1.16, 1.22], [0.3, 0.43, 0.42, 0.25, 0.2, 0.22, 0.08], [-0.26, -0.2, -0.1, -0.05, -0.03, -0.02, 0.03], [0.28, 0.4, 0.38, 0.27, 0.23, 0.21, 0.03],
    (_t, up) => (up < 0.2 ? MOUTH(0.3, 0.5) : FACE(0.2 + 0.4 * up, 0.5)));
  loft([-0.2, 0.05, 0.35, 0.65, 0.88, 0.96], [-0.18, -0.2, -0.24, -0.27, -0.26, -0.3], [-0.28, -0.4, -0.42, -0.4, -0.38, -0.34], [0.22, 0.32, 0.27, 0.2, 0.15, 0.03],
    (_t, up) => (up > 0.8 ? MOUTH(0.2, 0.5) : FACE(0.7, 0.5)));
  const ball = new THREE.SphereGeometry(1, 14, 10), cone = new THREE.ConeGeometry(1, 1, 8);
  // Tongue.
  tuft(0, [0.35, -0.17, 0], [1.02, -0.2, 0], 0.03, 0.03, 0, [0, 0.03, 0]);
  for (const side of [-1, 1]) {
    m.add(ball, place(1.1, 0.19, side * 0.12, 0.11, 0.09, 0.09), flat(FACE, 0.9), 0);
    m.add(ball, place(1.18, 0.2, side * 0.14, 0.04, 0.035, 0.05), flat(MOUTH, 0.9), 0);
    m.add(ball, place(0.42, 0.24, side * 0.3, 0.14, 0.14, 0.11), flat(IRIS), 0);
    m.add(ball, place(0.475, 0.245, side * 0.365, 0.068, 0.09, 0.055), flat(PUPIL), 0);
    m.add(ball, place(0.4, 0.38, side * 0.29, 0.25, 0.075, 0.13, 0, 0, -0.32), flat(BROW), 0);
    for (let i = 0; i < 5; i++) m.add(cone, place(0.6 + i * 0.12, -0.09, side * (0.2 - i * 0.008), 0.028, 0.12 + (i === 4 ? 0.1 : 0), 0.028, Math.PI), flat(TOOTH), 0);
    for (let i = 0; i < 3; i++) m.add(cone, place(0.58 + i * 0.13, -0.22, side * 0.15, 0.024, 0.1, 0.024), flat(TOOTH), 0);
    // Antlers.
    const horn = (pts: Vec3[], r: number): void => {
      const path = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(...q)));
      const g = new THREE.TubeGeometry(path, 14, 1, 7);
      const gp = g.getAttribute('position');
      const c = new THREE.Vector3(), v = new THREE.Vector3();
      for (let i = 0; i < gp.count; i++) {
        const t = Math.floor(i / 8) / 14;
        path.getPointAt(Math.min(1, t), c);
        v.fromBufferAttribute(gp, i).sub(c).multiplyScalar(r * (1 - t * 0.85)).add(c);
        gp.setXYZ(i, v.x, v.y, v.z);
      }
      m.add(g, new THREE.Matrix4(), (_x, y) => HORN(y - 0.3, 0.5), 0);
    };
    horn([[0.12, 0.36, side * 0.18], [-0.16, 0.66, side * 0.3], [-0.52, 0.86, side * 0.36], [-0.78, 1.12, side * 0.3]], 0.062);
    horn([[-0.2, 0.68, side * 0.31], [-0.16, 0.92, side * 0.4], [-0.26, 1.12, side * 0.44]], 0.042);
    horn([[-0.5, 0.85, side * 0.36], [-0.72, 0.86, side * 0.46], [-0.92, 0.92, side * 0.48]], 0.036);
    // Mane: layers of flame around the cheeks.
    for (let i = 0; i < 6; i++) {
      const a = lerp(-1.25, 1.15, i / 5);
      tuft(0, [-0.02, Math.sin(a) * 0.3, side * (0.26 + 0.08 * Math.cos(a))], [-0.75 - 0.3 * Math.cos(a), Math.sin(a) * 0.82 + 0.08, side * (0.4 + 0.12 * Math.cos(a))], 0.2, 0.13, i + side, [0, Math.sin(a) * 0.12, side * 0.12]);
    }
    tuft(0, [0.62, -0.38, side * 0.06], [0.3, -0.82, side * 0.12], 0.02, 0.1, side, [0.12, -0.02, 0]);
    // Long whiskers.
    fin(m, {
      root: a => [1.06, 0.1 + a * 0.035, side * 0.19], tip: a => [-0.75, 0.5 + a * 0.012, side * 0.95],
      bow: [0.95, 0.5, side * 0.35], folds: 0, depth: 0, flex: 0.3, delay: side, na: 2, nb: 26,
    }, () => HORN(0.6, 0.5), () => 0);
  }
  // Four short legs with golden claws.
  for (const [s, side] of [[0.24, 1], [0.27, -1], [0.6, 1], [0.63, -1]]) {
    const r = girth(s);
    const limb = (a: Vec3, b: Vec3, ra: number, rb: number, uv: () => [number, number]): void => {
      const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
      const dir = to.clone().sub(from);
      const g = new THREE.CylinderGeometry(rb, ra, dir.length(), 10, 3);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      m.add(g, new THREE.Matrix4().compose(from.add(to).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)), uv, s);
    };
    const hip: Vec3 = [0, -r * 0.5, side * r * 0.75], knee: Vec3 = [-0.22, -r - 0.18, side * (r + 0.12)], foot: Vec3 = [0.12, -r - 0.46, side * (r + 0.16)];
    m.add(ball, place(hip[0] - 0.04, hip[1] - 0.04, hip[2], 0.24, 0.27, 0.16), flat(BROW, 0.6), s);
    limb(hip, knee, 0.2, 0.1, flat(BROW, 0.7));
    limb(knee, foot, 0.1, 0.07, flat(BROW, 0.9));
    m.add(ball, place(knee[0], knee[1], knee[2], 0.11), flat(BROW, 0.8), s);
    m.add(ball, place(foot[0], foot[1], foot[2], 0.1, 0.07, 0.1), flat(BROW, 0.9), s);
    for (let i = 0; i < 4; i++) {
      const a = lerp(-0.7, 0.7, i / 3);
      limb([foot[0] + 0.03, foot[1], foot[2]], [foot[0] + 0.2 * Math.cos(a) + 0.04, foot[1] - 0.14, foot[2] + 0.2 * Math.sin(a)], 0.034, 0.004, flat(HORN));
    }
    tuft(s, [-0.24, -r - 0.16, side * (r + 0.12)], [-0.62, -r - 0.02, side * (r + 0.2)], 0.16, 0.08, side);
  }

  const seeds: THREE.Vector3[] = [];
  const rand = seeded(77);
  for (let i = 0; i < CELLS; i++) seeds.push(new THREE.Vector3(-((i * 5) % CELLS + 0.5) * (L / CELLS), (rand() - 0.5) * 0.7, (rand() - 0.5) * 0.7));
  return { skin: skin.build(), parts: m.build(), skinMap: paintDragonSkin(9), partsMap: paintDragonParts(), seeds };
}

export function dragonMaterials(clay: DragonClay): [Porcelain, Porcelain] {
  const skin = porcelain(clay.skinMap, clay.seeds, DRAGON_LENGTH, { serpent: DRAGON_POINTS, roughness: 0.2 });
  const parts = porcelain(clay.partsMap, clay.seeds, DRAGON_LENGTH, { serpent: DRAGON_POINTS, roughness: 0.3 });
  const path = Array.from({ length: DRAGON_POINTS }, (_, i) => new THREE.Vector3(-i * (DRAGON_LENGTH / (DRAGON_POINTS - 1)), 0, 0));
  skin.u.uPath.value = parts.u.uPath.value = path;
  skin.u.uSeams.value = 3;
  skin.u.uGauge.value = 0.045;
  parts.u.uFin.value = 1;
  return [skin, parts];
}

export { smooth };
