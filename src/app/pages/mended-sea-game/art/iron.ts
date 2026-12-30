import * as THREE from 'three';
import { GLSL_CAUSTIC, GLSL_NOISE, Mold, SEA, Vec3, clamp, curve, lerp, place, seeded } from './kit';

/**
 * The intruders are cast iron and bronze, the natural enemies of porcelain:
 *  - Hammerhead: a shark forged like an actual hammer
 *  - Kettle crab: a runaway iron teapot (tetsubin) that steals coins
 *  - Bell angler: a temple bell with teeth and a paper lantern
 */
export type IronKind = 'hammerhead' | 'kettle' | 'bell';

export interface IronUniforms {
  uPhase: { value: number };
  uAmp: { value: number };
  uTurn: { value: number };
  uSize: { value: number };
  /** Hit flash, and the furnace glow inside: rises when it is about to attack. */
  uFlash: { value: number };
  uHeat: { value: number };
}
export type Iron = THREE.MeshStandardMaterial & { u: IronUniforms };

/** Vertex colour alpha-like channels live in aRig: x spine, y flex, z hobnails (0 or 1), w glow. */
export function ironMaterial(size: number, bronze = false): Iron {
  const u: IronUniforms = { uPhase: { value: 0 }, uAmp: { value: 0.1 }, uTurn: { value: 0 }, uSize: { value: size }, uFlash: { value: 0 }, uHeat: { value: 0.3 } };
  const m = new THREE.MeshStandardMaterial({ color: bronze ? '#3f7467' : '#3a3d46', metalness: 0.82, roughness: 0.46, side: THREE.DoubleSide }) as Iron;
  m.u = u;
  m.defines = { ...m.defines, ...(bronze ? { BRONZE: 1 } : {}) };
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, u, SEA);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aRig; uniform float uPhase, uAmp, uTurn, uSize; varying vec4 vRig; varying vec3 vObj, vWorld; varying vec2 vNail;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        float s = aRig.x; float ang = uPhase - s * 3.; float k = .1 + s * s;
        float slope = (uAmp * (2. * s * sin(ang) - k * 3. * cos(ang)) + 2. * uTurn * s) / uSize;
        objectNormal = normalize(objectNormal + vec3(slope * objectNormal.z, 0., 0.));`)
      .replace('#include <begin_vertex>', `vec3 transformed = position; vObj = position; vRig = aRig; vNail = uv;
        transformed.z += uAmp * k * sin(ang) + uTurn * s * s + aRig.y * sin(uPhase * .8 + s * 4.);
        vWorld = (modelMatrix * vec4(transformed, 1.)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uFlash, uHeat, uTime, uCaustic; uniform vec3 uCausticColor, uRim; varying vec4 vRig; varying vec3 vObj, vWorld; varying vec2 vNail;
        ${GLSL_NOISE}${GLSL_CAUSTIC}
        vec2 nailAt(vec2 p){ p.x += .5 * mod(floor(p.y), 2.); return fract(p) - .5; }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float rust = smoothstep(.52, .78, noise3(vObj * 3.1) * .65 + noise3(vObj * 11.) * .35);
        #ifdef BRONZE
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .27, .12), 1. - smoothstep(.3, .62, noise3(vObj * 2.3) * .7 + noise3(vObj * 9.) * .3));
        #else
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .125, .07), rust * .5);
        #endif`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .85, rust * .7);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec2 q = nailAt(vNail); float d = length(q); float inside = (1. - smoothstep(.3, .36, d)) * vRig.z;
          vec3 px = normalize(dFdx(vViewPosition)), py = normalize(cross(normal, px));
          vec2 g = vec2(dFdx(vNail.x), dFdx(vNail.y)); vec2 gy = vec2(dFdy(vNail.x), dFdy(vNail.y));
          vec3 tu = normalize(dFdx(vViewPosition) * gy.y - dFdy(vViewPosition) * g.y + 1e-6), tv = normalize(dFdy(vViewPosition) * g.x - dFdx(vViewPosition) * gy.x + 1e-6);
          float sg = sign(g.x * gy.y - g.y * gy.x);
          normal = normalize(normal + (tu * q.x + tv * q.y) * sg * inside * 3.2 * smoothstep(.02, .3, d));
          normal = normalize(normal + (vec3(noise3(vObj * 16.), noise3(vObj * 16. + 7.), noise3(vObj * 16. + 13.)) - .5) * .3); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float coal = vRig.w * (.55 + .45 * noise3(vObj * 6. + vec3(0., -uTime * 2.4, uTime)));
        totalEmissiveRadiance += vec3(1., .3, .05) * coal * (.55 + uHeat * 3.);
        totalEmissiveRadiance += vec3(1., .22, .03) * uHeat * uHeat * .22 * (.5 + noise3(vObj * 4. + uTime));
        totalEmissiveRadiance += vec3(1., .85, .6) * uFlash;`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float fres = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.6);
        reflectedLight.indirectSpecular += uRim * fres * .5;
        reflectedLight.directDiffuse += uCausticColor * caustic(vWorld.xz * .16 + vWorld.y * vec2(.05, -.04), uTime * .55 + 23.) * .12 * uCaustic;`);
  };
  m.customProgramCacheKey = () => (bronze ? 'iron-bronze' : 'iron');
  return m;
}

type Rig = { flex?: number; nails?: number; glow?: number };

/** Lathe-like loft along x with its own hobnail grid. */
function loft(m: Mold, xs: number[], tops: number[], bottoms: number[], widths: number[], sOf: (x: number) => number, rig: Rig & { rings?: number; soft?: number; nailScale?: number } = {}): void {
  const N = rig.rings ?? 44, S = 28, base = m.count, soft = rig.soft ?? 0.9;
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = curve(xs, t), top = curve(tops, t), bot = curve(bottoms, t), w = curve(widths, t);
    for (let j = 0; j <= S; j++) {
      const a = (j / S) * Math.PI * 2, n = Math.sin(a), c = Math.cos(a);
      const y = Math.sign(n) * Math.abs(n) ** soft * (n > 0 ? top : -bot);
      m.vertex([x, y, Math.sign(c) * Math.abs(c) ** soft * w], [x * (rig.nailScale ?? 8), (j / S) * 22], sOf(x), rig.flex ?? 0, y > bot * 0.35 ? rig.nails ?? 0 : 0, rig.glow ?? 0);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) {
    const a = base + i * (S + 1) + j;
    m.quad(a, a + S + 1, a + S + 2, a + 1);
  }
}

function plate(m: Mold, pts: [number, number][], z: number, thick: number, sOf: (x: number) => number, rig: Rig = {}, tilt = 0): void {
  const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 6 });
  g.translate(0, 0, -thick / 2);
  add(m, g, new THREE.Matrix4().makeTranslation(0, 0, z).multiply(new THREE.Matrix4().makeRotationX(tilt)), sOf, rig);
}

function add(m: Mold, g: THREE.BufferGeometry, at: THREE.Matrix4, s: number | ((x: number) => number), rig: Rig = {}): void {
  const from = m.count;
  m.add(g, at, (x, y) => [x * 8, y * 8], s, rig.flex ?? 0);
  for (let i = from; i < m.count; i++) { m.rig[i * 4 + 2] = rig.nails ?? 0; m.rig[i * 4 + 3] = rig.glow ?? 0; }
}

const ball = new THREE.SphereGeometry(1, 16, 12);
const cone = new THREE.ConeGeometry(1, 1, 7);

export function hammerheadGeometry(): THREE.BufferGeometry {
  const m = new Mold();
  const sOf = (x: number): number => clamp((1.6 - x) / 4.4);
  loft(m, [1.3, 1.05, 0.6, 0.1, -0.5, -1.1, -1.7, -2.1], [0.2, 0.36, 0.5, 0.58, 0.52, 0.36, 0.2, 0.12], [-0.16, -0.3, -0.42, -0.46, -0.4, -0.27, -0.15, -0.1], [0.24, 0.36, 0.46, 0.48, 0.4, 0.27, 0.14, 0.06], sOf, { nails: 1, rings: 60 });
  // The hammer: a square iron head on the end of the neck, striking faces to both sides.
  const block = new THREE.CylinderGeometry(0.27, 0.27, 1.5, 8, 1);
  add(m, block, place(1.42, 0.04, 0, 1.15, 1, 0.95, Math.PI / 2, 0, 0), sOf);
  for (const side of [-1, 1]) {
    add(m, new THREE.CylinderGeometry(0.34, 0.3, 0.2, 8, 1), place(1.42, 0.04, side * 0.8, 1.1, 1, 0.95, side * Math.PI / 2, 0, 0), sOf);
    add(m, ball, place(1.66, 0.13, side * 0.62, 0.105, 0.105, 0.105), sOf, { glow: 1 });
    add(m, new THREE.TorusGeometry(0.13, 0.035, 8, 18), place(1.66, 0.13, side * 0.62, 1, 1, 1, 0, Math.PI / 2, 0), sOf);
    // Gill vents glow like furnace slits.
    for (let i = 0; i < 4; i++) add(m, new THREE.CapsuleGeometry(0.028, 0.26, 3, 6), place(0.86 - i * 0.13, 0.02, side * (0.4 + i * 0.022), 1, 1, 0.8, 0, 0, 0.25), sOf, { glow: 1 });
    plate(m, [[0.5, 0], [0.1, 0.02], [-0.55, -0.85], [-0.2, -0.75]], side * 0.36, 0.05, sOf, { flex: 0.02 }, side * -0.75);
    plate(m, [[-1.0, -0.2], [-1.25, -0.18], [-1.5, -0.5], [-1.2, -0.45]], side * 0.12, 0.03, sOf, {}, side * -0.4);
  }
  // Mouth with crooked iron teeth.
  add(m, new THREE.CylinderGeometry(0.2, 0.26, 0.05, 16), place(1.16, -0.27, 0, 1.2, 1, 1.05, 0, 0, 0.12), sOf, { glow: 0.5 });
  for (let i = 0; i < 9; i++) {
    const a = lerp(-1.9, 1.9, i / 8);
    add(m, cone, place(1.14 + Math.cos(a) * 0.25, -0.33, Math.sin(a) * 0.24, 0.038, 0.13 + (i % 2) * 0.04, 0.038, Math.PI), sOf);
  }
  plate(m, [[0.42, 0.46], [-0.42, 0.44], [-0.62, 1.22], [-0.42, 1.24], [-0.05, 0.92]], 0, 0.07, sOf);
  plate(m, [[-1.3, 0.22], [-1.6, 0.18], [-1.72, 0.45]], 0, 0.04, sOf);
  plate(m, [[-1.95, 0.1], [-2.0, -0.1], [-2.5, -0.72], [-2.36, -0.05], [-2.92, 1.02], [-2.62, 0.92]], 0, 0.06, sOf);
  // Rivets where the head joins the body.
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; add(m, ball, place(1.08, 0.03 + Math.sin(a) * 0.35, Math.cos(a) * 0.38, 0.042), sOf); }
  return m.build();
}

/** The kettle's body; legs, lid and claws are separate so they can move. */
export function kettleParts(): { body: THREE.BufferGeometry; lid: THREE.BufferGeometry; leg: THREE.BufferGeometry; claw: THREE.BufferGeometry } {
  const nose = (): number => 0;
  const body = new Mold();
  const profile: [number, number][] = [[0.02, -0.52], [0.46, -0.5], [0.72, -0.34], [0.86, -0.06], [0.82, 0.2], [0.62, 0.4], [0.42, 0.48], [0.38, 0.52]];
  const N = 40, base = body.count, P = 28;
  for (let i = 0; i <= P; i++) {
    const t = i / P, r = curve(profile.map(p => p[0]), t), y = curve(profile.map(p => p[1]), t);
    for (let j = 0; j <= N; j++) { const a = (j / N) * Math.PI * 2; body.vertex([Math.cos(a) * r, y, Math.sin(a) * r], [(j / N) * 34, t * 15], 0, 0, t > 0.25 && t < 0.85 ? 1 : 0, 0); }
  }
  for (let i = 0; i < P; i++) for (let j = 0; j < N; j++) { const a = base + i * (N + 1) + j; body.quad(a, a + N + 1, a + N + 2, a + 1); }
  const tube = (m: Mold, pts: Vec3[], r0: number, r1: number, rig: Rig = {}): void => {
    const path = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(path, 18, 1, 10), gp = g.getAttribute('position'), c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < gp.count; i++) { const t = Math.floor(i / 11) / 18; path.getPointAt(Math.min(1, t), c); v.fromBufferAttribute(gp, i).sub(c).multiplyScalar(lerp(r0, r1, t)).add(c); gp.setXYZ(i, v.x, v.y, v.z); }
    g.computeVertexNormals();
    add(m, g, new THREE.Matrix4(), nose, rig);
  };
  tube(body, [[0.7, -0.05, 0], [0.98, 0.08, 0], [1.08, 0.34, 0], [1.26, 0.46, 0]], 0.17, 0.085);
  tube(body, [[-0.5, 0.42, 0], [-0.55, 0.95, 0], [0, 1.22, 0], [0.55, 0.95, 0], [0.5, 0.42, 0]], 0.05, 0.05);
  for (const side of [-1, 1]) {
    tube(body, [[0.42, 0.3, side * 0.42], [0.55, 0.56, side * 0.46], [0.6, 0.72, side * 0.46]], 0.045, 0.035);
    add(body, ball, place(0.62, 0.78, side * 0.46, 0.13), nose);
    add(body, ball, place(0.7, 0.8, side * 0.48, 0.085), nose, { glow: 1 });
  }
  const lid = new Mold();
  add(lid, new THREE.SphereGeometry(0.42, 26, 8, 0, Math.PI * 2, 0, Math.PI / 2), place(0, 0, 0, 1, 0.42, 1), nose);
  add(lid, new THREE.CylinderGeometry(0.44, 0.44, 0.04, 28), place(0, 0, 0, 1), nose);
  add(lid, ball, place(0, 0.24, 0, 0.1, 0.09, 0.1), nose);
  const leg = new Mold(); // hangs from the hip at the origin, bent outwards along +z
  tube(leg, [[0, 0, 0], [0, 0.18, 0.28], [0, 0.04, 0.52], [0, -0.44, 0.66]], 0.075, 0.022);
  const claw = new Mold();
  tube(claw, [[0, 0, 0], [0.22, -0.12, 0.08], [0.42, 0.02, 0.1]], 0.08, 0.07);
  add(claw, ball, place(0.5, 0.06, 0.1, 0.17, 0.14, 0.12), nose, { nails: 1 });
  add(claw, cone, place(0.68, 0.16, 0.1, 0.075, 0.32, 0.07, 0, 0, -1.2), nose);
  add(claw, cone, place(0.68, -0.02, 0.1, 0.06, 0.3, 0.06, 0, 0, -1.75), nose);
  return { body: body.build(), lid: lid.build(), leg: leg.build(), claw: claw.build() };
}

export function bellParts(): { body: THREE.BufferGeometry; jaw: THREE.BufferGeometry; fins: THREE.BufferGeometry; stalk: Vec3[] } {
  const none = (): number => 0;
  const body = new Mold();
  // The bell lies on its side: crown towards the tail (-x), mouth open to +x.
  const xs = [-1.7, -1.62, -1.3, -0.7, 0, 0.7, 1.16, 1.3, 1.34, 1.24], rs = [0.04, 0.62, 1.02, 1.2, 1.28, 1.34, 1.42, 1.52, 1.44, 1.26];
  const N = 52, P = 46, base = body.count;
  for (let i = 0; i <= P; i++) {
    const t = i / P, x = curve(xs, t), band = Math.max(0, 1 - Math.abs(x + 0.42) * 14) + Math.max(0, 1 - Math.abs(x - 0.78) * 14) + Math.max(0, 1 - Math.abs(x + 1.3) * 14);
    const r = curve(rs, t) + band * 0.05;
    for (let j = 0; j <= N; j++) { const a = (j / N) * Math.PI * 2; body.vertex([x, Math.sin(a) * r, Math.cos(a) * r], [x * 5.5, (j / N) * 30], 0, 0, x < -0.48 && x > -1.2 ? 1 : 0, 0); }
  }
  for (let i = 0; i < P; i++) for (let j = 0; j < N; j++) { const a = base + i * (N + 1) + j; body.quad(a, a + 1, a + N + 2, a + N + 1); }
  // A furnace throat instead of a clapper.
  add(body, new THREE.SphereGeometry(1, 24, 14), place(0.35, 0, 0, 0.5, 1.12, 1.12), none, { glow: 0.55 });
  const rand = seeded(4);
  const teeth = (m: Mold, from: number, to: number, n: number, dir: number): void => {
    for (let i = 0; i < n; i++) {
      const a = lerp(from, to, i / (n - 1)), len = 0.42 + rand() * 0.42;
      const at = place(1.34, Math.sin(a) * 1.36, Math.cos(a) * 1.36, 0.085, len, 0.085);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.75, -Math.sin(a) * 0.9 * dir, -Math.cos(a) * 0.55).normalize());
      at.compose(new THREE.Vector3(1.36, Math.sin(a) * 1.36, Math.cos(a) * 1.36), q, new THREE.Vector3(0.085, len, 0.085));
      add(m, cone, at, none);
    }
  };
  teeth(body, 0.25, Math.PI - 0.25, 11, 1);
  for (const side of [-1, 1]) {
    add(body, ball, place(0.62, 0.72, side * 1.1, 0.27), none);
    add(body, ball, place(0.72, 0.76, side * 1.17, 0.19), none, { glow: 1 });
    add(body, new THREE.TorusGeometry(0.26, 0.055, 8, 24), place(0.72, 0.76, side * 1.18, 1, 1, 1, 0, side * 0.7, 0), none);
  }
  // Dragon-loop crown.
  add(body, new THREE.TorusGeometry(0.3, 0.09, 10, 24), place(-1.78, 0, 0, 1, 1, 1), none);
  const jaw = new Mold();
  const arc = new THREE.TorusGeometry(1.36, 0.17, 12, 30, Math.PI);
  add(jaw, arc, place(0, 0, 0, 1, 1, 1, 0, Math.PI / 2, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI)), none, {});
  for (let i = 0; i < 10; i++) {
    const a = lerp(Math.PI + 0.3, Math.PI * 2 - 0.3, i / 9), len = 0.4 + rand() * 0.4;
    add(jaw, cone, place(0.08, Math.sin(a) * 1.33 + len * 0.42, Math.cos(a) * 1.33, 0.08, len, 0.08), none);
  }
  const fins = new Mold();
  const sOf = (x: number): number => clamp((-1.5 - x) / 1.6);
  plate(fins, [[-1.7, 0.2], [-1.7, -0.2], [-2.7, -1.05], [-2.4, 0], [-2.9, 1.15]], 0, 0.06, sOf);
  plate(fins, [[-0.2, 1.24], [-1.2, 1.05], [-1.5, 1.75], [-0.95, 1.6], [-0.7, 2.0]], 0, 0.06, () => 0);
  return { body: body.build(), jaw: jaw.build(), fins: fins.build(), stalk: [[-0.3, 1.25, 0], [0.4, 2.15, 0], [1.6, 2.35, 0], [2.35, 1.6, 0]] };
}

/** Ribbed paper lantern, glowing from inside. */
export function lanternMesh(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 36; i++) { const t = i / 36; pts.push(new THREE.Vector2(0.15 + 0.23 * Math.sin(Math.PI * t) ** 0.7 + 0.012 * Math.cos(t * Math.PI * 22), lerp(-0.4, 0.4, t))); }
  const g = new THREE.LatheGeometry(pts, 24);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d')!;
  const grad = x.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#e2521f'); grad.addColorStop(0.5, '#ffd58a'); grad.addColorStop(1, '#e2521f');
  x.fillStyle = grad; x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#1a0b06'; x.fillRect(0, 0, 256, 9); x.fillRect(0, 119, 256, 9);
  x.fillStyle = '#5a140a';
  for (let i = 0; i < 2; i++) { x.save(); x.translate(64 + i * 128, 64); for (let k = 0; k < 3; k++) { x.rotate(Math.PI * 2 / 3); x.beginPath(); x.ellipse(11, 0, 12, 7, 0.7, 0, 7); x.fill(); } x.restore(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: 1.7, roughness: 0.8 }));
}
