import * as THREE from 'three';
import { clamp, curve, lerp, seeded } from './kit';

/**
 * The painter: every fish is decorated with a brush on a flat side view, which
 * is then wrapped around the 3D shape. Coordinates are the fish's own units, so
 * the drawing and the clay always line up. House rule: no gold paint. Gold is
 * only ever earned.
 */
export interface Box { x0: number; x1: number; y0: number; y1: number }
export type P2 = [number, number];

/** The outline of a fish seen from the side. s runs from the nose (0) to the tail root (1). */
export interface Outline { x(s: number): number; top(s: number): number; bottom(s: number): number }

const COBALT = { ink: '#14286e', mid: '#2748a3', wash: '#5b83cf', pale: '#a9c2ea' };

export class Painter {
  readonly canvas = document.createElement('canvas');
  readonly g: CanvasRenderingContext2D;
  readonly rand: () => number;

  constructor(readonly box: Box, seed: number, pxWide = 1024) {
    const { x0, x1, y0, y1 } = box;
    const k = pxWide / (x1 - x0);
    this.canvas.width = pxWide;
    this.canvas.height = Math.round(k * (y1 - y0));
    this.g = this.canvas.getContext('2d')!;
    this.g.setTransform(k, 0, 0, -k, -x0 * k, y1 * k);
    this.g.lineCap = 'round';
    this.g.lineJoin = 'round';
    this.rand = seeded(seed);
  }

  /** Browsers draw arcs too coarsely at this scale, so curves are laid down point by point. */
  arc(x: number, y: number, r: number, from = 0, to = Math.PI * 2): void {
    const n = Math.max(8, Math.ceil(Math.abs(to - from) * 6));
    for (let i = 0; i <= n; i++) { const a = lerp(from, to, i / n); this.g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  }

  bend(a: P2, m: P2, b: P2): void {
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, u = 1 - t;
      this.g.lineTo(u * u * a[0] + 2 * u * t * m[0] + t * t * b[0], u * u * a[1] + 2 * u * t * m[1] + t * t * b[1]);
    }
  }

  uv = (x: number, y: number): [number, number] => [
    (x - this.box.x0) / (this.box.x1 - this.box.x0), (y - this.box.y0) / (this.box.y1 - this.box.y0),
  ];

  texture(): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(this.canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  fill(color: string): void {
    this.g.fillStyle = color;
    this.g.fillRect(this.box.x0 - 1, this.box.y0 - 1, 9, 9);
  }

  /** Watery glaze with soft edges. */
  wash(x: number, y: number, rx: number, ry: number, color: string, alpha: number, turn = 0): void {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.scale(rx, ry);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, color);
    grad.addColorStop(0.6, color + 'b0');
    grad.addColorStop(1, color + '00');
    g.globalAlpha = alpha;
    g.fillStyle = grad;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }

  /** One brush stroke: swells in the middle, thins at the ends, never perfectly even. */
  stroke(points: P2[], width: number, color: string, alpha = 1, taper: (t: number) => number = t => Math.sin(Math.PI * clamp(t * 0.94 + 0.05)) ** 0.6): void {
    const n = Math.max(10, points.length * 7);
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const left: P2[] = [], right: P2[] = [];
    const seed = this.rand() * 9;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = curve(xs, t), y = curve(ys, t);
      const dx = curve(xs, Math.min(1, t + 0.01)) - curve(xs, Math.max(0, t - 0.01));
      const dy = curve(ys, Math.min(1, t + 0.01)) - curve(ys, Math.max(0, t - 0.01));
      const len = Math.hypot(dx, dy) || 1;
      const w = width * 0.5 * taper(t) * (0.88 + 0.12 * Math.sin(t * 17 + seed));
      left.push([x - (dy / len) * w, y + (dx / len) * w]);
      right.push([x + (dy / len) * w, y - (dx / len) * w]);
    }
    const { g } = this;
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.beginPath();
    left.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
    right.reverse().forEach(p => g.lineTo(...p));
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  }

  clipBody(o: Outline, from = 0, to = 1): void {
    const { g } = this;
    g.beginPath();
    for (let i = 0; i <= 60; i++) { const s = lerp(from, to, i / 60); g.lineTo(o.x(s), o.top(s) * 1.02); }
    for (let i = 60; i >= 0; i--) { const s = lerp(from, to, i / 60); g.lineTo(o.x(s), o.bottom(s) * 1.02); }
    g.closePath();
    g.clip();
  }

  /** Overlapping scales, each with its own pool of glaze. */
  scales(o: Outline, from: number, size: number, ink: string, glaze: string, strength: (s: number, up: number) => number): void {
    const { g } = this;
    const x0 = o.x(from), x1 = o.x(1);
    const cols = Math.ceil(Math.abs(x0 - x1) / (size * 0.8));
    for (let c = cols; c >= 0; c--) {
      const x = x0 - c * size * 0.8;
      const s = lerp(from, 1, c / cols);
      const top = o.top(s), bottom = o.bottom(s);
      const rows = Math.ceil((top - bottom) / size) + 1;
      for (let r = 0; r <= rows; r++) {
        const y = bottom + (r + (c % 2 ? 0.5 : 0)) * size;
        const k = strength(s, clamp((y - bottom) / (top - bottom)));
        if (k <= 0.02) continue;
        const grad = g.createLinearGradient(x + size * 0.5, y, x - size * 0.55, y);
        grad.addColorStop(0, glaze + 'ee');
        grad.addColorStop(1, glaze + '10');
        g.globalAlpha = k * (0.75 + this.rand() * 0.25);
        g.fillStyle = grad;
        g.beginPath();
        this.arc(x, y, size * 0.56, Math.PI * 0.5, Math.PI * 1.5);
        g.lineTo(x + size * 0.5, y - size * 0.3);
        g.lineTo(x + size * 0.5, y + size * 0.3);
        g.fill();
        g.strokeStyle = ink;
        g.lineWidth = size * (0.09 + this.rand() * 0.05);
        g.globalAlpha = clamp(k * 1.15);
        g.beginPath();
        this.arc(x, y, size * 0.56, Math.PI * 0.56, Math.PI * 1.44);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
  }

  /** A painted peony with a wash in every petal. */
  peony(x: number, y: number, r: number, ink: string, glaze: string): void {
    const { g } = this;
    for (const [petals, k] of [[8, 1], [6, 0.66], [4, 0.36]] as const) {
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * Math.PI * 2 + k * 2;
        const px = x + Math.cos(a) * r * k * 0.62, py = y + Math.sin(a) * r * k * 0.62;
        const pr = (r * k * 2.1) / petals + r * 0.12;
        const grad = g.createRadialGradient(x, y, r * 0.05, px, py, pr * 1.25);
        grad.addColorStop(0, glaze);
        grad.addColorStop(1, '#f4f8fd');
        g.fillStyle = grad;
        g.strokeStyle = ink;
        g.lineWidth = r * 0.05;
        g.beginPath();
        for (let j = 0; j <= 20; j++) {
          const b = (j / 20) * Math.PI * 2;
          const rr = pr * (1 + 0.13 * Math.cos(b * 3 - a * 3));
          g.lineTo(px + Math.cos(b) * rr, py + Math.sin(b) * rr);
        }
        g.closePath();
        g.fill();
        g.stroke();
      }
    }
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      this.dot(x + Math.cos(a) * r * 0.012 * i, y + Math.sin(a) * r * 0.012 * i, r * 0.05, ink);
    }
  }

  /** Curling vine with leaves (karakusa). */
  vine(points: P2[], size: number, ink: string): void {
    this.stroke(points, size * 0.22, ink, 0.95, () => 0.8);
    const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
    const n = points.length * 2;
    for (let i = 1; i < n; i++) {
      const t = i / n;
      const x = curve(xs, t), y = curve(ys, t);
      const side = i % 2 ? 1 : -1;
      const a0 = Math.atan2(curve(ys, t + 0.02) - y, curve(xs, t + 0.02) - x);
      const spiral: P2[] = [];
      for (let j = 0; j <= 12; j++) {
        const u = j / 12;
        const a = a0 + side * (0.4 + u * 4.6);
        const rr = size * (1.05 - u * 0.72);
        spiral.push([x + Math.cos(a0 + side * 1.2) * size * 0.9 + Math.cos(a - side * 2) * rr * 0.7, y + Math.sin(a0 + side * 1.2) * size * 0.9 + Math.sin(a - side * 2) * rr * 0.7]);
      }
      this.stroke(spiral, size * 0.2, ink, 0.9);
      const la = a0 - side * 0.9;
      this.stroke([[x, y], [x + Math.cos(la) * size * 0.5, y + Math.sin(la) * size * 0.5], [x + Math.cos(la + side * 0.3) * size * 1.1, y + Math.sin(la + side * 0.3) * size * 1.1]], size * 0.5, ink, 0.8);
    }
  }

  dot(x: number, y: number, r: number, color: string, alpha = 1): void {
    this.g.globalAlpha = alpha;
    this.g.fillStyle = color;
    this.g.beginPath();
    this.arc(x, y, r, 0, Math.PI * 2);
    this.g.fill();
    this.g.globalAlpha = 1;
  }

  ring(x: number, y: number, r: number, width: number, color: string, alpha = 1): void {
    this.g.globalAlpha = alpha;
    this.g.strokeStyle = color;
    this.g.lineWidth = width;
    this.g.beginPath();
    this.arc(x, y, r, 0, Math.PI * 2);
    this.g.stroke();
    this.g.globalAlpha = 1;
  }

  eye(x: number, y: number, r: number, iris: string): void {
    this.dot(x, y, r * 1.5, '#fbfdff');
    this.ring(x, y, r * 1.5, r * 0.16, COBALT.ink);
    this.dot(x, y, r * 1.12, iris);
    this.dot(x, y, r * 0.86, '#0a0a12');
  }

  /** Seigaiha: the classic pattern of overlapping waves. */
  waves(x0: number, y0: number, w: number, h: number, r: number, line: string, alpha: number): void {
    const { g } = this;
    g.strokeStyle = line;
    g.globalAlpha = alpha;
    const rows = Math.ceil(h / (r * 0.5)) + 1;
    for (let j = 0; j < rows; j++) {
      for (let i = -1; i < w / (r * 2) + 1; i++) {
        const cx = x0 + i * r * 2 + (j % 2 ? r : 0), cy = y0 + h - j * r * 0.5;
        for (const k of [0.95, 0.66, 0.38]) {
          g.lineWidth = r * 0.1;
          g.beginPath();
          this.arc(cx, cy, r * k, Math.PI * 0.17, Math.PI * 0.83);
          g.stroke();
        }
      }
    }
    g.globalAlpha = 1;
  }

  /** Fine network in an old glaze (kannyu), made by splitting the surface again and again. */
  crackle(box: Box, depth: number, color: string, alpha: number): void {
    const { g } = this;
    const split = (poly: P2[], d: number): void => {
      if (d === 0) return;
      const n = poly.length;
      let long = 0, best = 0;
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(poly[(i + 1) % n][0] - poly[i][0], poly[(i + 1) % n][1] - poly[i][1]);
        if (l > best) { best = l; long = i; }
      }
      const other = (long + Math.floor(n / 2)) % n;
      const cut = (i: number): P2 => {
        const t = 0.32 + this.rand() * 0.36;
        const a = poly[i], b = poly[(i + 1) % n];
        return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
      };
      const a = cut(long), b = cut(other);
      const bow = (this.rand() - 0.5) * 0.18 * Math.hypot(a[0] - b[0], a[1] - b[1]);
      const m: P2 = [(a[0] + b[0]) / 2 + bow, (a[1] + b[1]) / 2 - bow];
      g.globalAlpha = alpha * (0.35 + 0.65 * (d / depth)) * (0.6 + this.rand() * 0.4);
      g.strokeStyle = color;
      g.lineWidth = 0.0028 + 0.0045 * (d / depth);
      g.beginPath();
      this.bend(a, m, b);
      g.stroke();
      const one: P2[] = [a], two: P2[] = [b];
      for (let i = (long + 1) % n; i !== (other + 1) % n; i = (i + 1) % n) one.push(poly[i]);
      one.push(b, m);
      for (let i = (other + 1) % n; i !== (long + 1) % n; i = (i + 1) % n) two.push(poly[i]);
      two.push(a, m);
      split(one, d - 1);
      split(two, d - 1);
    };
    split([[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]], depth);
    g.globalAlpha = 1;
  }

  /** Fin rays fanning from a root to the edge. */
  rays(from: (t: number) => P2, to: (t: number) => P2, n: number, width: number, color: string, alpha: number, bow = 0): void {
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const a = from(t), b = to(t);
      const mx = (a[0] + b[0]) / 2 - (b[1] - a[1]) * bow * (t - 0.5), my = (a[1] + b[1]) / 2 + (b[0] - a[0]) * bow * (t - 0.5);
      this.stroke([a, [mx, my], b], width * (0.7 + this.rand() * 0.6), color, alpha * (0.7 + this.rand() * 0.3), u => 0.35 + 0.65 * u);
    }
  }
}

// ------------------------------------------------------------------ glazes

/** Goldfish: cobalt under a clear glaze (sometsuke). */
export function paintGoldfish(p: Painter, o: Outline, eye: P2): void {
  p.fill('#f1f5f9');
  const { g } = p;
  // Fins first: pale wash at the root, deep blue at the hem.
  p.wash(-1.35, 0.05, 0.95, 1.3, COBALT.wash, 0.42);
  p.wash(-2.05, 0.0, 0.95, 1.9, COBALT.mid, 1);
  p.wash(-1.7, 1.35, 0.9, 0.55, COBALT.ink, 0.75);
  p.wash(-1.7, -1.3, 0.9, 0.55, COBALT.ink, 0.75);
  p.wash(0, 1.12, 1.1, 0.42, COBALT.mid, 0.72);
  p.wash(-0.35, -0.98, 0.7, 0.42, COBALT.mid, 0.6);
  p.rays(() => [-0.66, 0.02], t => [-2.15 - 0.2 * Math.sin(t * 9), lerp(-1.25, 1.35, t)], 30, 0.026, COBALT.ink, 0.62, 0.35);
  p.rays(t => [lerp(0.5, -0.6, t), lerp(0.52, 0.3, t)], t => [lerp(0.32, -1.05, t), lerp(1.3, 0.95, t)], 17, 0.024, COBALT.ink, 0.65);
  p.rays(t => [lerp(0.2, -0.6, t), -0.35], t => [lerp(0.0, -1.0, t), -1.2], 14, 0.022, COBALT.ink, 0.55);

  g.save();
  p.clipBody(o);
  p.fill('#f3f7fa');
  p.wash(-0.05, 0.62, 1.1, 0.42, COBALT.wash, 0.75);
  p.scales(o, 0.36, 0.118, COBALT.ink, COBALT.mid, (s, up) => (0.2 + 0.75 * up ** 1.2) * clamp((s - 0.34) * 9));
  // White window with a peony on the flank.
  g.fillStyle = '#f5f9fc';
  g.strokeStyle = COBALT.ink;
  g.lineWidth = 0.022;
  g.beginPath();
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const r = 0.27 * (1 + 0.09 * Math.cos(a * 4));
    g.lineTo(-0.1 + Math.cos(a) * r * 1.25, -0.06 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  g.stroke();
  p.peony(-0.1, -0.06, 0.17, COBALT.ink, COBALT.wash);
  for (const s of [-1, 1]) p.vine([[-0.1 + s * 0.18, -0.06], [-0.1 + s * 0.24, 0.0], [-0.1 + s * 0.3, -0.05]], 0.035, COBALT.ink);
  // Face: gill plate, cheek vines, cap.
  p.wash(0.62, 0.42, 0.34, 0.26, COBALT.mid, 0.85);
  p.stroke([[0.3, 0.46], [0.18, 0.18], [0.2, -0.12], [0.34, -0.4]], 0.05, COBALT.ink);
  p.stroke([[0.35, 0.38], [0.245, 0.16], [0.26, -0.1], [0.37, -0.32]], 0.018, COBALT.mid);
  p.vine([[0.36, -0.22], [0.46, -0.14], [0.56, -0.2], [0.66, -0.12]], 0.05, COBALT.mid);
  p.stroke([[0.8, -0.05], [0.7, -0.08], [0.64, -0.13]], 0.022, COBALT.ink);
  g.restore();
  p.eye(eye[0], eye[1], 0.082, '#c8892e');
}

/** Puffer: carved celadon with a crackled glaze. */
export function paintPuffer(p: Painter, o: Outline, eye: P2): void {
  p.fill('#9fccb2');
  const { g } = p;
  p.wash(-1.1, 0, 0.6, 0.7, '#4f8f78', 0.9);
  p.rays(() => [-0.9, 0], t => [-1.65, lerp(-0.6, 0.6, t)], 14, 0.03, '#2f6a58', 0.5);
  g.save();
  p.clipBody(o);
  p.fill('#a8d3b9');
  p.wash(-0.05, 0.75, 1.1, 0.75, '#3f8a72', 0.95);
  p.wash(0, -0.75, 1.05, 0.5, '#eef6e6', 0.95);
  // Carved lotus petals, darker where the glaze pools.
  for (let row = 0; row < 3; row++) {
    const y = -0.5 + row * 0.34, n = 9;
    for (let i = 0; i < n; i++) {
      const x = lerp(-0.85, 0.42, (i + (row % 2) * 0.5) / n), w = 0.085, h = 0.3;
      const grad = g.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, '#d3ecd700');
      grad.addColorStop(1, '#e4f5e2');
      g.fillStyle = grad;
      g.globalAlpha = 0.6;
      g.beginPath();
      p.bend([x - w, y], [x - w * 1.1, y + h * 0.7], [x, y + h]);
      p.bend([x, y + h], [x + w * 1.1, y + h * 0.7], [x + w, y]);
      g.fill();
      p.stroke([[x - w, y], [x - w * 0.9, y + h * 0.62], [x, y + h], [x + w * 0.9, y + h * 0.62], [x + w, y]], 0.024, '#2c7460', 0.75, () => 1);
      p.stroke([[x, y + 0.03], [x, y + h * 0.7]], 0.014, '#2c7460', 0.5);
    }
  }
  for (let i = 0; i < 26; i++) {
    const x = lerp(-0.7, 0.75, p.rand()), y = lerp(0.42, 0.85, p.rand());
    p.wash(x, y, 0.07 + p.rand() * 0.07, 0.06 + p.rand() * 0.05, '#1f5c4c', 0.7);
  }
  p.wash(0.8, -0.05, 0.25, 0.2, '#f0b9a4', 0.6);
  g.restore();
  p.crackle({ x0: -1.6, x1: 1.1, y0: -1.1, y1: 1.1 }, 10, '#4a4a33', 0.42);
  p.eye(eye[0], eye[1], 0.135, '#e9b949');
}

/** Moonfish: bold overglaze colours (kutani). */
export function paintMoonfish(p: Painter, o: Outline, eye: P2): void {
  const RED = '#c22a1c', GREEN = '#1f8a63', YELLOW = '#f0b32c', PLUM = '#5d2a72';
  p.fill('#f6f2ea');
  const { g } = p;
  p.wash(-0.7, 1.5, 1.3, 1.1, PLUM, 1);
  p.wash(-0.7, -1.5, 1.3, 1.1, PLUM, 1);
  p.wash(-0.05, 1.0, 0.7, 0.55, RED, 1);
  p.wash(-0.05, -1.0, 0.7, 0.55, RED, 1);
  p.wash(-1.3, 0, 0.75, 0.75, RED, 0.95);
  p.wash(-1.65, 0, 0.5, 0.8, PLUM, 0.9);
  p.rays(t => [lerp(0.35, -0.5, t), lerp(0.8, 0.5, t)], t => [lerp(-0.4, -1.5, t), lerp(2.4, 1.3, t)], 18, 0.03, '#f8d9a0', 0.55);
  p.rays(t => [lerp(0.35, -0.5, t), lerp(-0.8, -0.5, t)], t => [lerp(-0.4, -1.5, t), lerp(-2.4, -1.3, t)], 18, 0.03, '#f8d9a0', 0.55);
  p.rays(() => [-0.7, 0], t => [-1.8, lerp(-0.75, 0.75, t)], 15, 0.026, '#f8d9a0', 0.6);

  g.save();
  p.clipBody(o);
  p.fill('#f7f4ee');
  // Each band is bounded by a brushed line, as wide as the body is tall.
  const band = (xa: number, xb: number, paint: () => void): void => {
    g.save();
    g.beginPath();
    for (let i = 0; i <= 20; i++) { const y = lerp(-1.1, 1.1, i / 20); g.lineTo(xa + 0.1 * Math.cos(y * 1.6), y); }
    for (let i = 20; i >= 0; i--) { const y = lerp(-1.1, 1.1, i / 20); g.lineTo(xb + 0.1 * Math.cos(y * 1.6), y); }
    g.clip();
    paint();
    g.restore();
    for (const x of [xa, xb]) p.stroke([[x + 0.1 * Math.cos(1.76), -1.1], [x + 0.1, 0], [x + 0.1 * Math.cos(1.76), 1.1]], 0.034, COBALT.ink, 1, () => 1);
  };
  band(0.06, 0.34, () => { p.fill(RED); p.waves(-0.1, -1.1, 0.7, 2.2, 0.1, '#ffe9cf', 0.9); });
  band(-0.3, -0.06, () => {
    p.fill(GREEN);
    p.wash(-0.1, 0.5, 0.4, 0.8, '#0c5a44', 0.7);
    for (let y = -0.9; y < 1; y += 0.3) p.peony(-0.09, y, 0.105, '#0b3a2d', YELLOW);
  });
  band(-0.66, -0.4, () => {
    p.fill(YELLOW);
    for (let y = -1; y < 1; y += 0.13) for (let x = -0.75; x < -0.2; x += 0.13) {
      p.stroke([[x, y], [x + 0.065, y + 0.065], [x + 0.13, y]], 0.018, RED, 0.9, () => 1);
      p.stroke([[x, y], [x + 0.065, y - 0.065], [x + 0.13, y]], 0.018, RED, 0.9, () => 1);
      p.dot(x + 0.065, y, 0.016, PLUM);
    }
  });
  p.vine([[0.46, -0.5], [0.52, -0.32], [0.48, -0.12]], 0.055, COBALT.mid);
  p.vine([[0.46, 0.55], [0.5, 0.42], [0.46, 0.34]], 0.05, COBALT.mid);
  p.wash(0.78, -0.02, 0.16, 0.13, RED, 0.9);
  p.stroke([[0.86, -0.05], [0.77, -0.08], [0.7, -0.05]], 0.026, COBALT.ink);
  g.restore();
  p.eye(eye[0], eye[1], 0.09, RED);
}

/** Koi: milky glaze with iron-red clouds and a few drops of ink. */
export function paintKoi(p: Painter, o: Outline, eye: P2): void {
  const RED = '#d2351a', DEEP = '#a3200f';
  p.fill('#f8f5f1');
  const { g } = p;
  p.wash(-1.5, 0.05, 0.55, 0.6, RED, 0.5);
  p.rays(() => [-1.12, 0], t => [-2.2, lerp(-0.8, 0.85, t)], 20, 0.022, COBALT.wash, 0.75, 0.2);
  p.rays(t => [lerp(0.35, -0.45, t), 0.35], t => [lerp(0.1, -0.85, t), 0.95], 16, 0.02, COBALT.wash, 0.7);
  p.rays(t => [lerp(-0.4, -0.8, t), -0.2], t => [lerp(-0.6, -1.15, t), -0.75], 9, 0.02, COBALT.wash, 0.7);
  g.save();
  p.clipBody(o);
  p.fill('#fbf8f4');
  const cloud = (x: number, y: number, r: number, color: string, alpha: number): void => {
    for (const [k, a] of [[1.12, 0.25], [1, 1]] as const) {
      g.globalAlpha = alpha * a;
      g.fillStyle = color;
      g.beginPath();
      const ph = p.rand() * 6;
      for (let i = 0; i <= 46; i++) {
        const t = (i / 46) * Math.PI * 2;
        const rr = r * k * (1 + 0.16 * Math.sin(t * 3 + ph) + 0.07 * Math.sin(t * 7 + ph * 2));
        g.lineTo(x + Math.cos(t) * rr * 1.45, y + Math.sin(t) * rr);
      }
      g.fill();
    }
    g.globalAlpha = 1;
  };
  cloud(0.68, 0.3, 0.2, RED, 0.96);
  cloud(0.18, 0.3, 0.27, RED, 0.96);
  cloud(-0.42, 0.22, 0.25, RED, 0.96);
  cloud(-0.95, 0.1, 0.14, RED, 0.96);
  p.wash(0.15, 0.45, 0.4, 0.2, DEEP, 0.6);
  p.wash(-0.45, 0.38, 0.4, 0.2, DEEP, 0.6);
  p.scales(o, 0.27, 0.1, '#7f94bd', '#c9d6ee', (s, up) => (0.3 + 0.3 * up) * clamp((s - 0.26) * 10));
  for (const [x, y, r] of [[-0.12, 0.36, 0.07], [-0.72, 0.2, 0.06], [0.42, 0.42, 0.05]]) cloud(x, y, r, '#15131c', 0.93);
  p.stroke([[0.58, 0.36], [0.48, 0.12], [0.5, -0.1], [0.6, -0.28]], 0.034, COBALT.ink, 0.85);
  p.wash(0.62, -0.1, 0.14, 0.12, '#f3a08a', 0.7);
  p.stroke([[1.06, -0.09], [0.96, -0.12], [0.88, -0.1]], 0.026, COBALT.ink);
  g.restore();
  p.eye(eye[0], eye[1], 0.062, '#d99a2b');
}

/** Dragon skin, unrolled: u runs along the body, v around it (0 and 1 = belly, 0.5 = back). */
export function paintDragonSkin(seed: number): THREE.CanvasTexture {
  const p = new Painter({ x0: 0, x1: 16, y0: 0, y1: 2 }, seed, 2048);
  p.fill('#eef3f8');
  const { g } = p;
  const back = g.createLinearGradient(0, 0, 0, 2);
  back.addColorStop(0, '#ffffff00');
  back.addColorStop(0.5, COBALT.mid + 'd8');
  back.addColorStop(1, '#ffffff00');
  g.fillStyle = back;
  g.fillRect(0, 0, 16, 2);
  const size = 0.2;
  for (let c = 82; c >= 0; c--) for (let r = 0; r <= 10; r++) {
    const x = c * size, y = (r + (c % 2 ? 0.5 : 0)) * size;
    const up = 1 - Math.abs(y - 1);
    if (up < 0.22) continue;
    const grad = g.createLinearGradient(x - size * 0.5, y, x + size * 0.6, y);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, up > 0.6 ? COBALT.mid : COBALT.wash);
    g.fillStyle = grad;
    g.beginPath();
    p.arc(x, y, size * 0.58, -Math.PI / 2, Math.PI / 2);
    g.lineTo(x - size * 0.5, y);
    g.fill();
    g.strokeStyle = up > 0.35 ? '#e8a93a' : COBALT.ink;
    g.lineWidth = 0.026;
    g.beginPath();
    p.arc(x, y, size * 0.58, -Math.PI * 0.46, Math.PI * 0.46);
    g.stroke();
  }
  // Belly plates.
  for (const y of [0, 2]) for (let x = 0; x < 16; x += 0.24) {
    g.fillStyle = '#fdf6e6';
    g.fillRect(x, y - 0.24, 0.22, 0.48);
    p.stroke([[x, y - 0.24], [x + 0.03, y], [x, y + 0.24]], 0.03, '#d9962f', 0.9, () => 1);
  }
  const t = p.texture();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Flat colours for the dragon's head, mane, horns and claws, picked by uv. */
export function paintDragonParts(): THREE.CanvasTexture {
  const p = new Painter({ x0: 0, x1: 4, y0: 0, y1: 4 }, 5, 512);
  const { g } = p;
  const tile = (i: number, j: number, a: string, b: string): void => {
    const grad = g.createLinearGradient(i, 0, i + 1, 0);
    grad.addColorStop(0, a);
    grad.addColorStop(1, b);
    g.fillStyle = grad;
    g.fillRect(i, j, 1, 1);
  };
  tile(0, 0, '#d3351b', '#ffb04a'); // mane: root to tip
  tile(1, 0, '#f0b13d', '#ffe09a'); // horn, claw
  tile(2, 0, '#f3f6fa', '#dfe8f5'); // face
  tile(3, 0, '#0b0b14', '#0b0b14'); // pupil
  tile(0, 1, '#b3261a', '#7c1410'); // mouth
  tile(1, 1, COBALT.mid, COBALT.wash); // brow
  tile(2, 1, '#ffc53d', '#ffe48f'); // iris
  tile(3, 1, '#fffdf5', '#fff4d9'); // teeth
  for (let i = 0; i < 14; i++) p.stroke([[0.02, 0.07 * i + 0.03], [0.5, 0.07 * i + 0.05], [0.98, 0.07 * i + 0.03]], 0.014, '#7c1410', 0.5);
  return p.texture();
}

export { COBALT };
