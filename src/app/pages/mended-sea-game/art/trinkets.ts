import * as THREE from 'three';
import type { CoinKind } from '../sea-data';
import { Mold, Vec3, curve, lerp, place } from './kit';
import { COBALT, Painter } from './paint';
import { kettleParts } from './iron';

/** Coins, gold drops, tools and the little teacup crab. */

const extrude = (shape: THREE.Shape, depth: number, bevel: number): THREE.BufferGeometry => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 20 });
  g.translate(0, 0, -depth / 2);
  return g;
};

function merge(parts: [THREE.BufferGeometry, THREE.Matrix4?][]): THREE.BufferGeometry {
  const m = new Mold();
  for (const [g, at] of parts) m.add(g, at ?? new THREE.Matrix4(), (x, y) => [x, y], 0);
  return m.build();
}

/** Round coin with a square hole, and four raised marks. */
function mon(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, 0.27, 0, Math.PI * 2, false);
  const h = new THREE.Path();
  h.moveTo(-0.075, -0.075); h.lineTo(-0.075, 0.075); h.lineTo(0.075, 0.075); h.lineTo(0.075, -0.075); h.closePath();
  s.holes.push(h);
  const rim = new THREE.TorusGeometry(0.27, 0.03, 8, 36);
  const marks: [THREE.BufferGeometry, THREE.Matrix4][] = [];
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; marks.push([new THREE.BoxGeometry(0.075, 0.1, 0.09), place(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0, 1, 1, 1, 0, 0, a)]); }
  const frame = new THREE.TorusGeometry(0.115, 0.017, 6, 4);
  return merge([[extrude(s, 0.03, 0.012)], [rim], [frame, place(0, 0, 0.02, 1, 1, 1, 0, 0, Math.PI / 4)], [frame, place(0, 0, -0.02, 1, 1, 1, 0, 0, Math.PI / 4)], ...marks]);
}

/** Oval gold piece with hammered lines. */
function koban(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.absellipse(0, 0, 0.25, 0.4, 0, Math.PI * 2, false, 0);
  const lines: [THREE.BufferGeometry, THREE.Matrix4][] = [];
  for (let i = -5; i <= 5; i++) { const w = 0.42 * Math.sqrt(1 - (i / 6.2) ** 2); lines.push([new THREE.CapsuleGeometry(0.011, w, 3, 6), place(0, i * 0.058, 0, 1, 1, 4.4, 0, 0, Math.PI / 2)]); }
  return merge([[extrude(s, 0.035, 0.018)], ...lines]);
}

export function coinMeshes(limit: number): Record<CoinKind, THREE.InstancedMesh> {
  const metal = (color: string, roughness: number, glow: number): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, metalness: 1, roughness, emissive: color, emissiveIntensity: glow });
  const round = mon();
  const make = (g: THREE.BufferGeometry, m: THREE.Material): THREE.InstancedMesh => { const i = new THREE.InstancedMesh(g, m, limit); i.frustumCulled = false; i.count = 0; return i; };
  return {
    copper: make(round, metal('#d9783f', 0.36, 0.12)),
    silver: make(round, metal('#dfe6ee', 0.26, 0.12)),
    gold: make(koban(), metal('#ffbe3d', 0.24, 0.2)),
    pearl: make(new THREE.SphereGeometry(0.27, 24, 18), new THREE.MeshPhysicalMaterial({ color: '#fff3ee', roughness: 0.14, iridescence: 1, iridescenceIOR: 1.7, emissive: '#ffd9e6', emissiveIntensity: 0.25 })),
  };
}

/** Molten gold, pinched into a drop. */
export function goldDrops(limit: number): THREE.InstancedMesh {
  const g = new THREE.SphereGeometry(0.15, 20, 16), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const y = Math.max(-1, Math.min(1, p.getY(i) / 0.15)); const k = y > 0 ? (1 - y) ** 0.75 * 0.9 + 0.1 * (1 - y) : 1; p.setXYZ(i, p.getX(i) * k, y > 0 ? y * 0.3 : y * 0.15, p.getZ(i) * k); }
  g.computeVertexNormals();
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: '#ffb52e', metalness: 1, roughness: 0.14, emissive: '#ff9a1f', emissiveIntensity: 0.55 }), limit);
  m.frustumCulled = false;
  m.count = 0;
  return m;
}

export interface HermitView { group: THREE.Group; legs: THREE.Object3D[]; cup: THREE.Object3D; claws: THREE.Object3D[] }

/** A hermit crab that moved into a mended teacup. */
export function hermitView(): HermitView {
  const group = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: '#e2552f', roughness: 0.28 });
  const p = new Painter({ x0: 0, x1: 4, y0: 0, y1: 1.6 }, 3, 512);
  p.fill('#f6f9fb');
  p.waves(0, 0, 4, 0.55, 0.18, COBALT.mid, 0.95);
  for (let i = 0; i < 4; i++) p.peony(0.5 + i, 1.0, 0.26, COBALT.ink, COBALT.wash);
  p.stroke([[0, 1.45], [2, 1.45], [4, 1.45]], 0.05, COBALT.ink, 1, () => 1);
  p.stroke([[0.9, 0], [1.15, 0.5], [0.95, 0.9], [1.3, 1.6]], 0.075, '#e9a72f', 1, () => 1);
  p.stroke([[1.1, 0.6], [1.7, 0.8], [2.3, 0.5], [2.6, 0]], 0.06, '#e9a72f', 1, () => 1);
  const cup = new THREE.Group();
  const pts = [0.02, 0.2, 0.24, 0.36, 0.44, 0.48, 0.5].map((r, i) => new THREE.Vector2(r, [0, 0, 0.08, 0.16, 0.34, 0.52, 0.66][i]));
  const smooth = Array.from({ length: 25 }, (_, i) => new THREE.Vector2(curve(pts.map(q => q.x), i / 24), curve(pts.map(q => q.y), i / 24)));
  const bowl = new THREE.Mesh(new THREE.LatheGeometry(smooth, 36), new THREE.MeshStandardMaterial({ map: p.texture(), roughness: 0.14, side: THREE.DoubleSide }));
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.042, 10, 20), new THREE.MeshStandardMaterial({ color: '#f4f8fb', roughness: 0.14 }));
  handle.position.set(-0.5, 0.36, 0);
  cup.add(bowl, handle);
  cup.position.set(-0.12, 0.92, 0);
  cup.rotation.z = Math.PI - 0.42;
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.27, 20, 14), shell);
  face.position.set(0.24, 0.3, 0);
  face.scale.set(1, 0.72, 1);
  group.add(cup, face);
  const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.1 }), black = new THREE.MeshStandardMaterial({ color: '#08080f', roughness: 0.06 });
  const { leg } = kettleParts();
  const legs: THREE.Object3D[] = [], claws: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.24, 8), shell);
    stalk.position.set(0.38, 0.56, side * 0.1);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.088, 14, 10), white);
    eye.position.set(0.39, 0.7, side * 0.1);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.052, 12, 8), black);
    pupil.position.set(0.443, 0.705, side * 0.122);
    group.add(stalk, eye, pupil);
    for (let i = 0; i < 3; i++) {
      const l = new THREE.Mesh(leg, shell);
      l.position.set(0.02 + i * 0.15, 0.24, side * 0.12);
      l.scale.setScalar(0.52);
      l.rotation.y = side > 0 ? (i - 1) * 0.45 : Math.PI - (i - 1) * 0.45;
      legs.push(l);
      group.add(l);
    }
    const claw = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(side > 0 ? 0.14 : 0.1, 14, 10), shell);
    palm.scale.set(1.25, 0.9, 0.7);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 8), shell);
    tip.position.set(0.15, 0.07, 0); tip.rotation.z = -1.1;
    const tip2 = tip.clone(); tip2.position.y = -0.04; tip2.rotation.z = -1.7;
    claw.add(palm, tip, tip2);
    claw.position.set(0.52, 0.22, side * 0.24);
    claws.push(claw);
    group.add(claw);
  }
  return { group, legs, cup, claws };
}

function tube(points: Vec3[], r: (t: number) => number, sides = 14): THREE.BufferGeometry {
  const path = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(path, 28, 1, sides), gp = g.getAttribute('position'), c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < gp.count; i++) { const t = Math.floor(i / (sides + 1)) / 28; path.getPointAt(Math.min(1, t), c); v.fromBufferAttribute(gp, i).sub(c).multiplyScalar(r(t)).add(c); gp.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  return g;
}

const std = (color: string, roughness: number, metalness = 0): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, metalness });

/** Bamboo brush loaded with gold. */
export function brushModel(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(tube([[0, 0.35, 0], [0, 1.0, 0], [0, 1.75, 0]], t => 0.11 + 0.012 * Math.max(0, Math.cos(t * 19) - 0.8) * 5), std('#d8b25e', 0.4)));
  g.add(new THREE.Mesh(tube([[0, 0.2, 0], [0, 0.42, 0]], () => 0.135), std('#23130c', 0.3)));
  g.add(new THREE.Mesh(tube([[0, 0.24, 0], [0.01, -0.1, 0], [0.05, -0.55, 0]], t => 0.135 + 0.11 * Math.sin(t * 2.4) - 0.2 * t * t), std('#f4e6d2', 0.7)));
  g.add(new THREE.Mesh(tube([[0.015, -0.12, 0], [0.03, -0.35, 0], [0.07, -0.68, 0]], t => 0.215 * (1 - t) ** 0.7 + 0.004), new THREE.MeshStandardMaterial({ color: '#ffb52e', metalness: 1, roughness: 0.16, emissive: '#ff9a1f', emissiveIntensity: 0.4 })));
  return g;
}

export function malletModel(): THREE.Group {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(tube([[0, -0.9, 0], [0, 0, 0], [0, 0.75, 0]], t => lerp(0.1, 0.075, t)), std('#7b3f1d', 0.45)));
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 1.0, 26), std('#b8713a', 0.4));
  head.rotation.z = Math.PI / 2; head.position.y = 0.72;
  g.add(head);
  for (const s of [-1, 1]) { const band = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.05, 10, 30), std('#ffbe3d', 0.22, 1)); band.rotation.y = Math.PI / 2; band.position.set(s * 0.34, 0.72, 0); g.add(band); }
  return g;
}
