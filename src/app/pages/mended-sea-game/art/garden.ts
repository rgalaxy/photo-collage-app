import * as THREE from 'three';
import { GLSL_CAUSTIC, GLSL_NOISE, Mold, SEA, clamp, curve, lerp, place, seeded, smooth } from './kit';
import { Painter, COBALT } from './paint';
import { CELLS, porcelain } from './porcelain';
import { Weather } from './mood';

/** The seabed is a zen garden: raked sand, old stones, a lantern, a gate, and a pot somebody mended. */

const MAX_STONES = 8;
const quiet = (m: THREE.Object3D, cast = true): void => m.traverse(o => { o.castShadow = cast; o.receiveShadow = true; });

function stoneMaterial(color: string, moss: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, SEA, { uMoss: { value: moss } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorld, vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.)).xyz; vUp = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorld, vUp; uniform float uTime, uCaustic, uMoss; uniform vec3 uCausticColor;${GLSL_NOISE}${GLSL_CAUSTIC}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float grain = noise3(vWorld * 5.) * .5 + noise3(vWorld * 15.) * .3 + noise3(vWorld * 40.) * .2;
        diffuseColor.rgb *= .62 + .75 * grain;
        float moss = smoothstep(.35, .8, vUp.y + (noise3(vWorld * 4.) - .5) * .9) * uMoss;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .33, .2) * (.7 + .8 * noise3(vWorld * 22.)), moss);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal + (vec3(noise3(vWorld * 7.), noise3(vWorld * 7. + 5.), noise3(vWorld * 7. + 11.)) - .5) * .75 + (vec3(noise3(vWorld * 24.), noise3(vWorld * 24. + 5.), 0.) - .5) * .3);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.directDiffuse += diffuseColor.rgb * uCausticColor * caustic(vWorld.xz * .16 + vWorld.y * vec2(.05, -.04), uTime * .55 + 23.) * uCaustic * .7 * clamp(vUp.y + .4, 0., 1.);`);
  };
  m.customProgramCacheKey = () => 'stone';
  return m;
}

function rock(seed: number, flat: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 5);
  const p = g.getAttribute('position');
  const rand = seeded(seed);
  // Chop flat faces off a ball, the way old stones look.
  const cuts = Array.from({ length: 11 }, () => ({ n: new THREE.Vector3(rand() - 0.5, rand() - 0.35, rand() - 0.5).normalize(), d: 0.62 + rand() * 0.28 }));
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const c of cuts) { const over = v.dot(c.n) - c.d; if (over > 0) v.addScaledVector(c.n, -over * 0.9); }
    v.y *= flat;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function lanternOfStone(): { stone: THREE.BufferGeometry; fire: THREE.BufferGeometry } {
  const m = new Mold(), no = (): [number, number] => [0, 0];
  const hex = (r0: number, r1: number, h: number, y: number, sides = 6): void => m.add(new THREE.CylinderGeometry(r1, r0, h, sides), place(0, y, 0), no, 0);
  hex(0.62, 0.52, 0.2, 0.1); hex(0.42, 0.34, 0.16, 0.28);
  m.add(new THREE.CylinderGeometry(0.2, 0.25, 1.0, 14), place(0, 0.84, 0), no, 0);
  m.add(new THREE.CylinderGeometry(0.27, 0.27, 0.08, 14), place(0, 0.84, 0), no, 0);
  hex(0.3, 0.56, 0.2, 1.42); hex(0.56, 0.56, 0.08, 1.56);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; m.add(new THREE.BoxGeometry(0.12, 0.44, 0.12), place(Math.sin(a) * 0.38, 1.82, Math.cos(a) * 0.38, 1, 1, 1, 0, a), no, 0); }
  // Roof with lifted corners.
  const N = 48, base = m.count, prof = [[0.12, 2.52], [0.2, 2.4], [0.42, 2.22], [0.82, 2.08], [0.86, 2.02], [0.4, 2.02]];
  prof.forEach(([r, y], k) => {
    for (let j = 0; j <= N; j++) {
      const a = (j / N) * Math.PI * 2;
      const corner = Math.abs(Math.cos(a * 3)) ** 5;
      const wide = r / Math.max(0.866, Math.cos(((a + Math.PI / 6) % (Math.PI / 3)) - Math.PI / 6));
      m.vertex([Math.sin(a) * wide, y + (k > 1 && k < 5 ? corner * 0.14 * (r / 0.8) : 0), Math.cos(a) * wide], [0, 0]);
    }
  });
  for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < N; j++) { const a = base + i * (N + 1) + j; m.quad(a, a + N + 1, a + N + 2, a + 1); }
  m.add(new THREE.SphereGeometry(0.15, 12, 10), place(0, 2.62, 0, 1, 1.25, 1), no, 0);
  const fire = new THREE.CylinderGeometry(0.3, 0.3, 0.42, 12);
  fire.translate(0, 1.82, 0);
  return { stone: m.build(), fire };
}

function gate(): THREE.BufferGeometry {
  const m = new Mold(), no = (): [number, number] => [0, 0];
  for (const side of [-1, 1]) {
    m.add(new THREE.CylinderGeometry(0.2, 0.25, 5.4, 18), place(side * 2.05, 2.5, 0, 1, 1, 1, 0, 0, side * 0.03), no, 0);
    m.add(new THREE.CylinderGeometry(0.33, 0.37, 0.5, 18), place(side * 2.14, 0.1, 0), no, 0);
  }
  m.add(new THREE.BoxGeometry(5.3, 0.34, 0.24), place(0, 3.95, 0), no, 0);
  m.add(new THREE.BoxGeometry(0.34, 0.75, 0.2), place(0, 4.48, 0), no, 0);
  // Two stacked top beams that curve up at the ends.
  for (const [y, w, h, d] of [[5.02, 6.1, 0.26, 0.42], [5.3, 6.7, 0.28, 0.58]]) {
    const g = new THREE.BoxGeometry(w, h, d, 24, 1, 1), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) / (w / 2); p.setY(i, p.getY(i) + Math.abs(x) ** 3 * 0.42); }
    m.add(g, place(0, y, 0), no, 0);
  }
  return m.build();
}

/** Ribbons of seaweed. They sway in the shader. */
function kelpSkin(tones: [string, string]): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.35, side: THREE.DoubleSide });
  const a = new THREE.Color(tones[0]), b = new THREE.Color(tones[1]);
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, SEA, { uLow: { value: a }, uTop: { value: b } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vH; varying float vAcross;')
      .replace('#include <begin_vertex>', `vec3 transformed = position; float h = position.y; vH = h; vAcross = position.x;
        float id = instanceMatrix[3].x * 3.1 + instanceMatrix[3].z * 1.7;
        transformed.x *= .55 + .75 * sin(3.14159 * clamp(h * .8 + .16, 0., 1.)) * (1. - h * h * .8) + .12 * sin(h * 24. + id);
        transformed.z += transformed.x * sin(h * 7. + id + uTime * .6) * .5;
        float sway = h * h; transformed.x += sway * (2.2 * sin(uTime * .55 + id - h * 2.2) + 1.3 * sin(uTime * .9 + id * 2.));`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uLow, uTop, uRim; uniform float uBack; varying float vH; varying float vAcross;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(uLow, uTop, vH) * (.82 + .3 * smoothstep(.0, .05, abs(vAcross)));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uBack * .5 + uRim * vH * vH * .06;');
  };
  m.customProgramCacheKey = () => 'kelp';
  return m;
}

function kelp(count: number, spread: (i: number) => [number, number, number, number], g: THREE.BufferGeometry, m: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(g, m, count);
  for (let i = 0; i < count; i++) { const [x, y, z, h] = spread(i); mesh.setMatrixAt(i, place(x, y, z, 0.2 + h * 0.025, h, 1, 0, (i * 1.7) % 1.2 - 0.6)); }
  mesh.frustumCulled = false;
  return mesh;
}

/** Coral grown like an old cherry tree. */
function coralTree(seed: number): { wood: THREE.BufferGeometry; tips: THREE.Vector3[] } {
  const m = new Mold(), rand = seeded(seed), tips: THREE.Vector3[] = [];
  const no = (): [number, number] => [0, 0];
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number): void => {
    const pts = [from.clone()];
    const d = dir.clone();
    const at = from.clone();
    for (let i = 0; i < 4; i++) {
      d.x += (rand() - 0.5) * 0.85; d.z += (rand() - 0.5) * 0.6; d.y += (rand() - 0.42) * 0.5;
      d.normalize();
      at.addScaledVector(d, len / 4);
      pts.push(at.clone());
    }
    const path = new THREE.CatmullRomCurve3(pts);
    const g = new THREE.TubeGeometry(path, 12, 1, 8), gp = g.getAttribute('position'), c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < gp.count; i++) { const t = Math.floor(i / 9) / 12; path.getPointAt(Math.min(1, t), c); v.fromBufferAttribute(gp, i).sub(c).multiplyScalar(r * lerp(1, 0.62, t)).add(c); gp.setXYZ(i, v.x, v.y, v.z); }
    m.add(g, new THREE.Matrix4(), no, 0);
    if (depth === 0) { tips.push(at.clone()); return; }
    if (depth <= 1) tips.push(at.clone());
    const kids = depth > 2 ? 2 : 3;
    for (let i = 0; i < kids; i++) {
      const a = (i / kids) * Math.PI * 2 + rand() * 1.4;
      grow(at, new THREE.Vector3(Math.cos(a) * 0.95 + d.x * 0.5, 0.36 + rand() * 0.35, Math.sin(a) * 0.6), len * (0.6 + rand() * 0.16), r * 0.6, depth - 1);
    }
  };
  grow(new THREE.Vector3(), new THREE.Vector3(0.45, 1, 0), 1.35, 0.17, 3);
  return { wood: m.build(), tips };
}

function blossoms(tips: THREE.Vector3[], perTip: number, seed: number): THREE.InstancedMesh {
  // One flower: five cupped petals.
  const m = new Mold();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a), px = -s, pz = c;
    const mid = m.vertex([0, 0, 0], [0, 0]);
    const l = m.vertex([c * 0.6 + px * 0.42, 0.22, s * 0.6 + pz * 0.42], [0, 0.7]);
    const t1 = m.vertex([c * 1.0 + px * 0.2, 0.34, s * 1.0 + pz * 0.2], [0, 1]);
    const n = m.vertex([c * 0.88, 0.31, s * 0.88], [0, 1]);
    const t2 = m.vertex([c * 1.0 - px * 0.2, 0.34, s * 1.0 - pz * 0.2], [0, 1]);
    const r = m.vertex([c * 0.6 - px * 0.42, 0.22, s * 0.6 - pz * 0.42], [0, 0.7]);
    m.index.push(mid, l, n, l, t1, n, mid, n, r, n, t2, r);
  }
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, side: THREE.DoubleSide });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, SEA);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vR;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = uv.y; transformed.y += sin(uTime * 1.3 + instanceMatrix[3].x * 4. + instanceMatrix[3].y * 3.) * .12;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vR; uniform float uBack;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = diffuseColor.rgb * mix(vec3(.86, .16, .3), vec3(1., .82, .84), smoothstep(.0, .8, vR));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uBack * .6;');
  };
  mat.customProgramCacheKey = () => 'blossom';
  const mesh = new THREE.InstancedMesh(m.build(), mat, tips.length * perTip);
  const rand = seeded(seed);
  let i = 0;
  for (const t of tips) for (let k = 0; k < perTip; k++) {
    // Flattened clouds, like the pads of a bonsai.
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 0.52, size = 0.06 + rand() * 0.05;
    mesh.setMatrixAt(i, place(t.x + Math.cos(a) * r, t.y + (rand() - 0.3) * 0.26, t.z + Math.sin(a) * r * 0.8, size, size, size, (rand() - 0.5) * 1.6, rand() * 6, (rand() - 0.5) * 1.6));
    mesh.setColorAt(i++, new THREE.Color().setHSL(0.97, 0.5, 0.86 + rand() * 0.12));
  }
  return mesh;
}

function oldPot(): THREE.Mesh {
  const p = new Painter({ x0: 0, x1: 6, y0: 0, y1: 3 }, 91, 1536);
  p.fill('#eef3f6');
  const { g } = p;
  const pool = g.createLinearGradient(0, 0, 0, 3);
  pool.addColorStop(0, COBALT.mid + '90'); pool.addColorStop(0.3, '#ffffff00'); pool.addColorStop(0.8, '#ffffff00'); pool.addColorStop(1, COBALT.wash + '80');
  g.fillStyle = pool;
  g.fillRect(0, 0, 6, 3);
  p.waves(0, 0.05, 6, 0.75, 0.2, COBALT.ink, 0.95);
  for (const y of [0.86, 0.92, 2.36, 2.42]) p.stroke([[0, y], [3, y], [6, y]], 0.035, COBALT.ink, 1, () => 1);
  for (let i = 0; i < 4; i++) {
    p.peony(0.75 + i * 1.5, 1.62, 0.44, COBALT.ink, COBALT.wash);
    p.vine([[1.1 + i * 1.5, 1.5], [1.35 + i * 1.5, 1.95], [1.6 + i * 1.5, 1.6], [1.9 + i * 1.5, 1.8]], 0.11, COBALT.mid);
  }
  for (let i = 0; i < 12; i++) p.stroke([[i * 0.5, 2.5], [i * 0.5 + 0.25, 2.8], [i * 0.5 + 0.5, 2.5]], 0.05, COBALT.mid);
  const profile = [0.42, 0.62, 0.98, 1.22, 1.3, 1.2, 0.92, 0.62, 0.5, 0.52, 0.62];
  const m = new Mold(), R = 46, N = 48;
  for (let i = 0; i <= R; i++) for (let j = 0; j <= N; j++) {
    const t = i / R, a = (j / N) * Math.PI * 2, r = curve(profile, t);
    m.vertex([Math.cos(a) * r, t * 2.6, Math.sin(a) * r], [j / N, t]);
  }
  for (let i = 0; i < R; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j; m.quad(a, a + N + 1, a + N + 2, a + 1); }
  const rand = seeded(12);
  const seeds = Array.from({ length: CELLS }, (_, i) => new THREE.Vector3(Math.cos(i * 2.4) * 1.1, 0.2 + rand() * 2.3, Math.sin(i * 2.4) * 1.1));
  const mat = porcelain(p.texture(), seeds, 3);
  mat.u.uSeams.value = 3;
  mat.u.uAmp.value = 0;
  mat.u.uGauge.value = 0.036;
  return new THREE.Mesh(m.build(), mat);
}

const SAND_VERTEX = '#include <begin_vertex>\nvWorld = (modelMatrix * vec4(position, 1.)).xyz;';

export interface Layout { half: number; floor: number; surface: number }

export class Garden {
  readonly group = new THREE.Group();
  private sand: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private stones: { value: THREE.Vector4[] } = { value: Array.from({ length: MAX_STONES }, () => new THREE.Vector4(0, 0, -99, 0)) };
  private fire = new THREE.MeshBasicMaterial({ color: '#ffb050' });
  private glow = new THREE.PointLight('#ff9d45', 0, 9, 1.6);
  private gateGlow: { value: number } = { value: 0 };
  private items: { node: THREE.Object3D; at: [number, number, number]; size: number; stone?: number; wide?: boolean }[] = [];
  private weeds: THREE.InstancedMesh[] = [];
  // Kept for the whole visit: throwing them away would compile the shader again.
  private ribbon = new THREE.PlaneGeometry(1, 1, 2, 18).translate(0, 0.5, 0);
  private green = kelpSkin(['#0c3a4a', '#6fb79c']);
  private blue = kelpSkin(['#12344f', '#5a93a6']);
  private dark = kelpSkin(['#04141f', '#123a48']);
  private layout: Layout = { half: 10, floor: -4.5, surface: 5 };
  readonly surfaceMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor() {
    // --- sand
    // Long enough towards the viewer for a tall phone, where the floor sits high.
    const geo = new THREE.PlaneGeometry(64, 44, 160, 88);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, 4);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, Garden.height(p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, color: '#d8d0c0' });
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, SEA, { uStones: this.stones });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld;').replace('#include <begin_vertex>', SAND_VERTEX);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWorld; uniform float uTime, uCaustic; uniform vec3 uCausticColor; uniform vec4 uStones[${MAX_STONES}];${GLSL_NOISE}${GLSL_CAUSTIC}
          // Rake lines run straight, and in rings around every stone.
          float rake(vec2 p, out vec2 dir){
            float best = 1.25; float phase = p.y; dir = vec2(0., 1.);
            for(int i = 0; i < ${MAX_STONES}; i++){ vec2 q = (p - uStones[i].xz) * vec2(1., 1.25); float l = length(q); float d = l - uStones[i].w; if(d < best){ best = d; phase = d; dir = q / max(l, .001); } }
            return phase; }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 rd; float ph = rake(vWorld.xz + (noise2(vWorld.xz * 1.3) - .5) * .06, rd) * 6.2831853 / .27;
          float groove = .5 + .5 * sin(ph);
          float grit = hash21(floor(vWorld.xz * 95.));
          diffuseColor.rgb *= (.74 + .3 * groove) * (.9 + .2 * grit) * (.9 + .2 * noise2(vWorld.xz * .7));`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(normal - (viewMatrix * vec4(rd.x, 0., rd.y, 0.)).xyz * cos(ph) * .75);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.directDiffuse += diffuseColor.rgb * uCausticColor * caustic(vWorld.xz * .15, uTime * .55 + 23.) * uCaustic * 1.05;`);
    };
    this.sand = new THREE.Mesh(geo, mat);
    this.sand.receiveShadow = true;
    this.group.add(this.sand);

    // --- stones
    const dark = stoneMaterial('#59616b', 0.85), pale = stoneMaterial('#8d9490', 0.45);
    const put = (node: THREE.Object3D, at: [number, number, number], size: number, stone?: number, cast = true): void => { quiet(node, cast); this.group.add(node); this.items.push({ node, at, size, stone }); };
    put(new THREE.Mesh(rock(3, 1.25), dark), [-0.36, -0.15, -4.4], 1.25, 1.35);
    put(new THREE.Mesh(rock(8, 0.75), dark), [-0.2, -0.1, -3.5], 0.66, 0.72);
    put(new THREE.Mesh(rock(15, 1.5), dark), [0.93, -0.2, -3.4], 1.15, 1.2);
    put(new THREE.Mesh(rock(22, 0.7), dark), [0.4, -0.12, -2.0], 0.5, 0.56);
    put(new THREE.Mesh(rock(29, 1.1), dark), [-1.0, -0.2, -5.6], 1.5, 1.6);

    // --- stone lantern
    const l = lanternOfStone(), lantern = new THREE.Group();
    lantern.add(new THREE.Mesh(l.stone, pale));
    const flame = new THREE.Mesh(l.fire, this.fire);
    lantern.add(flame);
    this.glow.position.set(0, 1.85, 0.7);
    lantern.add(this.glow);
    lantern.rotation.set(0, 0.35, -0.035);
    put(lantern, [0.7, -0.05, -2.6], 1.06, 0.78);
    flame.castShadow = false;

    // --- the gate
    const lacquer = new THREE.MeshStandardMaterial({ color: '#c8301a', roughness: 0.38 });
    lacquer.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, SEA, { uGate: this.gateGlow });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; uniform float uGate, uTime;${GLSL_NOISE}`)
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(.05, .06, .08), diffuseColor.rgb * (.8 + .4 * noise3(vP * vec3(9., 1.4, 9.))), smoothstep(.2, .5, vP.y + noise3(vP * 6.) * .2)); if(vP.y > 5.18) diffuseColor.rgb *= .2;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1., .6, .2) * uGate * (.5 + .5 * noise3(vP * 3. - vec3(0., uTime * 2., 0.)));');
    };
    const torii = new THREE.Mesh(gate(), lacquer);
    torii.rotation.y = -0.32;
    put(torii, [0.3, -0.3, -8.5], 1.12);

    // --- coral tree on its rock
    const tree = new THREE.Group(), t = coralTree(18);
    tree.add(new THREE.Mesh(t.wood, stoneMaterial('#6d3038', 0.12)), blossoms(t.tips, 24, 5));
    put(tree, [-0.37, 0.92, -4.3], 1.12);
    const small = new THREE.Group(), t2 = coralTree(41);
    small.add(new THREE.Mesh(t2.wood, stoneMaterial('#6d3038', 0.12)), blossoms(t2.tips, 16, 9));
    small.scale.x = -1;
    put(small, [0.92, 0.98, -3.6], 0.62);

    // --- the mended pot
    const pot = oldPot();
    pot.rotation.set(0.25, 0.4, 0.62);
    put(pot, [-0.74, -0.35, -2.0], 0.92, 1.1);

    // --- water surface, seen from below
    this.surfaceMesh = new THREE.Mesh(new THREE.PlaneGeometry(70, 30), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: { uTime: SEA.uTime, uNoise: SEA.uNoise, uColor: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform float uTime; uniform vec3 uColor; ${GLSL_NOISE}${GLSL_CAUSTIC}
        void main(){ vec2 p = vW.xz; p += vec2(noise2(p * .5 + uTime * .2), noise2(p * .5 - uTime * .17)) * 1.4;
          float c = caustic(p * vec2(.07, .1), uTime * .5 + 9.); float w = noise2(p * vec2(.6, 1.6) + uTime * .3);
          float a = (c * .8 + smoothstep(.45, .9, w) * .28) * smoothstep(-15., -3., vW.z) * smoothstep(10., 3., vW.z);
          gl_FragColor = vec4(uColor * a, 1.); #include <colorspace_fragment>
        }`.replace('#include <colorspace_fragment>', '\n#include <colorspace_fragment>\n'),
    }));
    this.surfaceMesh.rotation.x = Math.PI / 2;
    this.group.add(this.surfaceMesh);
  }

  static height(x: number, z: number): number {
    const back = smooth(-5, -14, z);
    return 0.12 * Math.sin(x * 0.42 + z * 0.3) * smooth(1.5, -4, z) + back * (1.1 + 0.5 * Math.sin(x * 0.31 + 1)) + 0.02 * Math.sin(x * 1.7);
  }

  arrange(layout: Layout): void {
    this.layout = layout;
    const { half, floor, surface } = layout;
    const k = clamp(half / 9, 0.62, 1.08);
    this.sand.position.y = floor;
    this.surfaceMesh.position.set(0, surface + 0.9, -5);
    let n = 0;
    this.stones.value.forEach(s => s.set(0, 0, -99, 0));
    for (const it of this.items) {
      const spread = 1 + Math.max(0, -it.at[2]) * 0.028;
      const x = it.at[0] * half * spread, z = it.at[2];
      it.node.position.set(x, floor + Garden.height(x, z) + it.at[1] * k, z);
      it.node.scale.setScalar(it.size * k);
      if (it.stone && n < MAX_STONES) this.stones.value[n++].set(x, 0, z, it.stone * k);
    }
    for (const w of this.weeds) { this.group.remove(w); w.dispose(); }
    const rand = seeded(63);
    const tall = (surface - floor);
    const bank = (n2: number, x: () => number, z: () => number, h: () => number, skin: THREE.Material): void => {
      const m = kelp(n2, () => { const px = x(), pz = z(); return [px, floor + Garden.height(px, pz) - 0.1, pz, h()]; }, this.ribbon, skin);
      this.weeds.push(m);
      this.group.add(m);
    };
    this.weeds = [];
    bank(20, () => -half * (0.98 + rand() * 0.36), () => -3 - rand() * 4.5, () => tall * (0.34 + rand() * 0.5), this.green);
    bank(20, () => half * (1.02 + rand() * 0.36), () => -4 - rand() * 4.5, () => tall * (0.3 + rand() * 0.46), this.green);
    bank(14, () => half * (-0.05 + rand() * 0.24), () => -7.5 - rand() * 3, () => tall * (0.14 + rand() * 0.2), this.blue);
    // Close to the glass: dark shapes that frame the picture.
    bank(7, () => -half * (0.86 + rand() * 0.16), () => 4.4 + rand() * 1.4, () => tall * (0.22 + rand() * 0.4), this.dark);
    bank(7, () => half * (0.86 + rand() * 0.16), () => 4.4 + rand() * 1.4, () => tall * (0.2 + rand() * 0.36), this.dark);
  }

  /** Where the lantern and the gate are, for special effects. */
  get gatePosition(): THREE.Vector3 { return this.items.find(i => i.at[2] === -8.5)!.node.position; }

  update(w: Weather, gateLight: number): void {
    this.sand.material.color.copy(w.color.sand);
    const t = SEA.uTime.value;
    const flicker = 0.88 + 0.08 * Math.sin(t * 9) + 0.06 * Math.sin(t * 23.7);
    const on = w.value.lantern;
    this.fire.color.setRGB(1, 0.62, 0.24).multiplyScalar(0.16 + on * 0.75 * flicker);
    this.glow.intensity = on * 13 * flicker;
    this.gateGlow.value = gateLight + on * 0.02;
    this.surfaceMesh.material.uniforms['uColor'].value.copy(w.color.halo).multiplyScalar(0.2 + 0.09 * w.value.caustic);
  }
}
