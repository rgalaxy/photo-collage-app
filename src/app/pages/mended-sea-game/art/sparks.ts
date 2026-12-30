import * as THREE from 'three';
import { clamp, lerp, seeded } from './kit';

/** Everything small that flies, falls or glows, in one draw call. The pictures are brushed onto a little atlas. */

const COLS = 6, ROWS = 4, CELL = 128;
export const SPARK = { glow: 0, gleam: 1, petal: 2, enso: 3, bubble: 4, ink: 5, leaf: 6, streak: 7, digit: 8, plus: 18 } as const;
const MAX = 900;

export interface Spark {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  drag: number; fall: number; sway: number;
  age: number; life: number;
  from: number; to: number;
  turn: number; spin: number;
  cell: number; color: THREE.Color; alpha: number;
  /** 1 adds light, 0 paints over. */
  light: number;
  /** Streaks point where they fly. */
  aim: boolean;
}

function atlas(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = COLS * CELL; c.height = ROWS * CELL;
  const g = c.getContext('2d')!;
  const rand = seeded(6);
  const cell = (i: number, draw: () => void): void => { g.save(); g.translate((i % COLS) * CELL + CELL / 2, Math.floor(i / COLS) * CELL + CELL / 2); g.fillStyle = g.strokeStyle = '#fff'; draw(); g.restore(); };
  cell(SPARK.glow, () => { const r = g.createRadialGradient(0, 0, 0, 0, 0, 62); r.addColorStop(0, '#fff'); r.addColorStop(0.18, '#ffffffc0'); r.addColorStop(0.5, '#ffffff30'); r.addColorStop(1, '#ffffff00'); g.fillStyle = r; g.fillRect(-64, -64, 128, 128); });
  cell(SPARK.gleam, () => {
    for (const [a, l] of [[0, 60], [Math.PI / 2, 60], [Math.PI / 4, 26], [-Math.PI / 4, 26]]) { g.save(); g.rotate(a); g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, 3, 0, l > 30 ? 6 : 4); g.quadraticCurveTo(0, 3, l, 0); g.quadraticCurveTo(0, -3, 0, l > 30 ? -6 : -4); g.quadraticCurveTo(0, -3, -l, 0); g.fill(); g.restore(); }
    g.beginPath(); g.arc(0, 0, 7, 0, 7); g.fill();
  });
  cell(SPARK.petal, () => {
    const r = g.createLinearGradient(0, 46, 0, -46); r.addColorStop(0, '#e56a8a'); r.addColorStop(0.45, '#ffc4d2'); r.addColorStop(1, '#fff4f6'); g.fillStyle = r;
    g.beginPath(); g.moveTo(0, 48); g.bezierCurveTo(-40, 14, -36, -34, -12, -46); g.lineTo(0, -34); g.lineTo(12, -46); g.bezierCurveTo(36, -34, 40, 14, 0, 48); g.fill();
  });
  cell(SPARK.enso, () => { // one breath, one stroke
    for (let b = 0; b < 26; b++) {
      const r = 38 + b * 0.62 + rand() * 1.4, dry = 0.25 + rand() * 0.75;
      g.globalAlpha = 0.35 + rand() * 0.5; g.lineWidth = 0.7 + rand() * 1.5;
      g.beginPath();
      for (let i = 0; i <= 60; i++) { const t = i / 60; if (t > 0.55 + dry * 0.4) break; const a = 1.9 + t * 6.0; const w = 1 + 0.05 * Math.sin(t * 5); g.lineTo(Math.cos(a) * r * w, Math.sin(a) * r * (2 - w)); }
      g.stroke();
    }
  });
  cell(SPARK.bubble, () => { g.lineWidth = 5; g.globalAlpha = 0.85; g.beginPath(); g.arc(0, 0, 46, 0.4, 5.9); g.stroke(); g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 32, 3.6, 4.5); g.stroke(); });
  cell(SPARK.ink, () => { for (let i = 0; i < 26; i++) { const a = rand() * 6.3, d = rand() * 26, r = 10 + rand() * 24; const q = g.createRadialGradient(Math.cos(a) * d, Math.sin(a) * d, 0, Math.cos(a) * d, Math.sin(a) * d, r); q.addColorStop(0, '#ffffff66'); q.addColorStop(0.7, '#ffffff30'); q.addColorStop(1, '#ffffff00'); g.fillStyle = q; g.fillRect(-64, -64, 128, 128); } });
  cell(SPARK.leaf, () => { g.beginPath(); for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283, r = 24 + rand() * 26; g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.75); } g.closePath(); g.fill(); g.globalAlpha = 0.3; g.fillStyle = '#7a4a00'; g.beginPath(); g.moveTo(-30, 6); g.lineTo(26, -14); g.lineTo(30, 10); g.fill(); });
  cell(SPARK.streak, () => { const r = g.createLinearGradient(-60, 0, 60, 0); r.addColorStop(0, '#ffffff00'); r.addColorStop(0.75, '#ffffffd0'); r.addColorStop(1, '#fff'); g.fillStyle = r; g.beginPath(); g.moveTo(-60, 0); g.quadraticCurveTo(20, 9, 58, 0); g.quadraticCurveTo(20, -9, -60, 0); g.fill(); });
  g.font = "700 104px 'Kaisei Decol', Georgia, serif";
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  [...'0123456789+'].forEach((ch, i) => cell(SPARK.digit + i, () => { g.lineWidth = 13; g.strokeStyle = '#3a1d05'; g.strokeText(ch, 0, 5); g.fillText(ch, 0, 5); }));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Sparks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private list: Spark[] = [];
  private pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private color = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    const q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.getAttribute('position'));
    g.setAttribute('uv', q.getAttribute('uv'));
    for (const [n, a] of [['aPos', this.pos], ['aLook', this.look], ['aColor', this.color]] as const) { a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); }
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uAtlas: { value: atlas() } },
      vertexShader: `attribute vec4 aPos, aLook, aColor; varying vec2 vUv; varying vec4 vColor; varying float vLight;
        void main(){ float c = cos(aLook.y), s = sin(aLook.y); vec2 p = mat2(c, s, -s, c) * position.xy * aLook.x;
          vec4 v = viewMatrix * vec4(aPos.xyz, 1.); v.xy += p; gl_Position = projectionMatrix * v;
          vec2 cell = vec2(mod(aLook.z, ${COLS}.), floor(aLook.z / ${COLS}.)); vUv = (vec2(cell.x, ${ROWS - 1}. - cell.y) + uv) / vec2(${COLS}., ${ROWS}.); vColor = aColor; vLight = aLook.w; }`,
      fragmentShader: `uniform sampler2D uAtlas; varying vec2 vUv; varying vec4 vColor; varying float vLight;
        void main(){ vec4 t = texture2D(uAtlas, vUv); float a = t.a * vColor.a; if(a < .003) discard; gl_FragColor = linearToOutputTexel(vec4(t.rgb * vColor.rgb, 1.)); gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1. - vLight)); }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50;
  }

  add(s: Partial<Spark> & { x: number; y: number; cell: number }): void {
    if (this.list.length >= MAX) this.list.shift();
    this.list.push({ z: 1, vx: 0, vy: 0, vz: 0, drag: 1.5, fall: 0, sway: 0, age: 0, life: 1, from: 0.3, to: 0, turn: 0, spin: 0, color: WHITE, alpha: 1, light: 0, aim: false, ...s });
  }

  /** Throw a handful in all directions. */
  burst(n: number, x: number, y: number, power: number, make: (i: number) => Partial<Spark> & { cell: number }): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.7, p = power * (0.35 + Math.random() * 0.9);
      this.add({ x, y, vx: Math.cos(a) * p, vy: Math.sin(a) * p, vz: (Math.random() - 0.3) * p * 0.5, turn: Math.random() * 6.3, spin: (Math.random() - 0.5) * 5, ...make(i) });
    }
  }

  number(value: number, x: number, y: number, color: THREE.Color, size = 0.5): void {
    const text = `+${Math.round(value)}`;
    [...text].forEach((ch, i) => this.add({
      x: x + (i - (text.length - 1) / 2) * size * 0.56, y, z: 2.4, vy: 1.5, drag: 1.7, life: 1.15, from: size, to: size, cell: ch === '+' ? SPARK.plus : SPARK.digit + +ch, color,
    }));
  }

  clear(): void { this.list = []; }

  update(dt: number, time: number): void {
    let n = 0;
    this.list = this.list.filter(s => (s.age += dt) < s.life);
    for (const s of this.list) {
      const k = Math.max(0, 1 - s.drag * dt);
      s.vx *= k; s.vy = s.vy * k - s.fall * dt; s.vz *= k;
      s.x += (s.vx + Math.sin(time * 1.6 + s.turn * 3) * s.sway) * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.turn += s.spin * dt;
      const t = s.age / s.life;
      const size = lerp(s.from, s.to, 1 - (1 - t) ** 2.2);
      const fade = clamp(s.age * 9) * clamp((1 - t) * 2.6);
      this.pos.setXYZW(n, s.x, s.y, s.z, 0);
      this.look.setXYZW(n, size, s.aim ? Math.atan2(s.vy, s.vx) : s.turn, s.cell, s.light);
      this.color.setXYZW(n, s.color.r, s.color.g, s.color.b, s.alpha * fade);
      n++;
    }
    this.pos.needsUpdate = this.look.needsUpdate = this.color.needsUpdate = true;
    this.mesh.geometry.instanceCount = n;
  }
}
const WHITE = new THREE.Color('#ffffff');
