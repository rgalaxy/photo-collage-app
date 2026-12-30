import * as THREE from 'three';

/** Shared building blocks for all the artwork: random numbers, shader snippets, lofted shapes. */

export type Vec3 = [number, number, number];

/** Small seeded random generator, so every visit paints the same pots. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Move towards a target at a rate that does not depend on the frame rate. */
export const damp = (from: number, to: number, rate: number, dt: number): number => lerp(to, from, Math.exp(-rate * dt));

/** Smooth curve through evenly spaced values, t from 0 to 1. */
export function curve(values: readonly number[], t: number): number {
  const n = values.length - 1;
  const f = clamp(t) * n;
  const i = Math.min(n - 1, Math.floor(f));
  const u = f - i;
  const p0 = values[Math.max(0, i - 1)], p1 = values[i], p2 = values[i + 1], p3 = values[Math.min(n, i + 2)];
  return 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u * u * u);
}

function noiseTexture(): THREE.DataTexture {
  const n = 256, rand = seeded(2024), layer = Float32Array.from({ length: n * n }, () => rand());
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    data[i] = layer[y * n + x] * 255;
    data[i + 1] = layer[((y - 17 + n) % n) * n + ((x - 37 + n) % n)] * 255;
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Values every material reads. Changing one here changes the whole sea. */
export const SEA = {
  uTime: { value: 0 },
  uCaustic: { value: 1 },
  uCausticColor: { value: new THREE.Color('#fff3d8') },
  uRim: { value: new THREE.Color('#9fd4ff') },
  uBack: { value: 0.35 },
  uNoise: { value: noiseTexture() },
};

/**
 * Smooth noise from one small texture. A 3D lookup costs a single texture read:
 * green holds the same noise as red, shifted by one layer.
 */
export const GLSL_NOISE = /* glsl */ `
uniform sampler2D uNoise;
float hash21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  vec2 rg = textureLod(uNoise, (i.xy + vec2(37., 17.) * i.z + f.xy + .5) / 256., 0.).yx;
  return mix(rg.x, rg.y, f.z);
}
float noise2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return textureLod(uNoise, (i + f + .5) / 256., 0.).x; }
float fbm2(vec2 p){ float a=.5, s=0.; for(int i=0;i<5;i++){ s+=a*noise2(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;

/** Dancing light under water. */
export const GLSL_CAUSTIC = /* glsl */ `
float caustic(vec2 p, float t){
  vec2 q = mod(p * 6.2831853, 6.2831853) - 250.; vec2 i = q; float c = 1.;
  for(int n = 0; n < 3; n++){
    float tt = t * (1. - 3.5 / float(n + 1));
    i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1. / length(vec2(q.x / (sin(i.x + tt) / .005), q.y / (cos(i.y + tt) / .005)));
  }
  c = 1.17 - pow(c / 3., 1.4);
  return pow(abs(c), 8.);
}
`;

/** A triangle mesh under construction, with the extra per-vertex data our shaders use. */
export class Mold {
  readonly pos: number[] = [];
  readonly uv: number[] = [];
  /** x: place along the spine (0 nose, 1 tail). y: how much it flutters. z: flutter delay. w: how thin it is. */
  readonly rig: number[] = [];
  readonly index: number[] = [];

  get count(): number { return this.pos.length / 3; }

  vertex(p: Vec3, uv: [number, number], s = 0, flex = 0, delay = 0, thin = 0): number {
    this.pos.push(...p);
    this.uv.push(...uv);
    this.rig.push(s, flex, delay, thin);
    return this.count - 1;
  }

  quad(a: number, b: number, c: number, d: number): void { this.index.push(a, b, c, a, c, d); }

  /** Add a ready-made three.js shape. */
  add(geo: THREE.BufferGeometry, place: THREE.Matrix4, uv: (x: number, y: number, z: number) => [number, number], s: number | ((x: number) => number), flex = 0): void {
    const g = geo.index ? geo : geo.clone();
    const base = this.count;
    const p = g.getAttribute('position');
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(place);
      this.vertex([v.x, v.y, v.z], uv(v.x, v.y, v.z), typeof s === 'number' ? s : s(v.x), flex, 0, 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.index.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.index.push(base + i);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aRig', new THREE.Float32BufferAttribute(this.rig, 4));
    g.setIndex(this.index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

export const place = (x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
