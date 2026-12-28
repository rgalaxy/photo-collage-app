/**
 * The sky: a looping day and night, with "mega mendung" clouds, the banded rain
 * clouds of Cirebon batik. Drawn in code because the colours never stand still.
 * `phase` runs from 0 (sunrise) to 1 (just before the next sunrise).
 */
type RGB = [number, number, number];

interface SkyPalette {
  at: number;
  top: string; mid: string; low: string;
  /** Cloud bands, inside to outside. */
  bands: [string, string, string, string, string];
  sun: string;
  /** Tint laid over the island. */
  tint: string; tintAmount: number;
  /** 0 by day, 1 at night: fades in the stars, moon and lamps. */
  night: number;
}

const DAWN: Omit<SkyPalette, 'at'> = { top: '#5b58c8', mid: '#f48fa6', low: '#ffd59a', bands: ['#fff3e6', '#ffc6bd', '#f191b0', '#b06ac4', '#6a58c4'], sun: '#ffe08a', tint: '#ff8f8f', tintAmount: 0.14, night: 0 };
const NIGHT: Omit<SkyPalette, 'at'> = { top: '#11123d', mid: '#2b2d80', low: '#7a5aa8', bands: ['#cfc4f2', '#9a92de', '#6a63c0', '#423f98', '#27276c'], sun: '#ff8a5a', tint: '#262a7c', tintAmount: 0.36, night: 1 };

const PALETTES: SkyPalette[] = [
  { at: 0, ...DAWN },
  { at: 0.1, top: '#2aa6df', mid: '#92dff0', low: '#fff1c9', bands: ['#ffffff', '#cdeffa', '#8fd3f0', '#4fa9de', '#2478c0'], sun: '#fff1a8', tint: '#ffe9a8', tintAmount: 0.05, night: 0 },
  { at: 0.38, top: '#1692dc', mid: '#6fd0f2', low: '#d8f6f0', bands: ['#ffffff', '#c4ebfb', '#7cc8f0', '#3a95dc', '#1b62b8'], sun: '#fff6c4', tint: '#ffffff', tintAmount: 0, night: 0 },
  { at: 0.5, top: '#f0663f', mid: '#ffa24a', low: '#ffe394', bands: ['#fff6d8', '#ffd98a', '#ffab5a', '#f0703f', '#c43d4a'], sun: '#fff0a0', tint: '#ff8a2a', tintAmount: 0.17, night: 0 },
  { at: 0.58, top: '#54297f', mid: '#d8467a', low: '#ff9a5a', bands: ['#ffd9b8', '#ff9f8a', '#d95a8c', '#8f3a92', '#4f2a80'], sun: '#ffb35a', tint: '#7a2f8f', tintAmount: 0.26, night: 0.45 },
  { at: 0.66, ...NIGHT },
  { at: 0.92, ...NIGHT },
  { at: 1, ...DAWN },
];

const rgb = (hex: string): RGB => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as RGB;
const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};

export function skyAt(phase: number): Omit<SkyPalette, 'at'> {
  const i = Math.max(0, PALETTES.filter(p => p.at <= phase).length - 1);
  const a = PALETTES[i];
  const b = PALETTES[Math.min(i + 1, PALETTES.length - 1)];
  const t = b === a ? 0 : (phase - a.at) / (b.at - a.at);
  return {
    top: mix(a.top, b.top, t), mid: mix(a.mid, b.mid, t), low: mix(a.low, b.low, t),
    bands: a.bands.map((c, k) => mix(c, b.bands[k], t)) as SkyPalette['bands'],
    sun: mix(a.sun, b.sun, t), tint: mix(a.tint, b.tint, t),
    tintAmount: a.tintAmount + (b.tintAmount - a.tintAmount) * t,
    night: a.night + (b.night - a.night) * t,
  };
}

/** Cloud outlines: scalloped tops, curled ends, drawn around (0, 0). */
const CLOUDS = [
  'M-88 10C-112 12-118-8-100-14C-104-34-72-42-62-26C-56-52-16-56-8-32C4-50 38-44 38-22C52-34 78-24 74-6C96-10 104 12 86 16C70 22 62 12 52 8C48 22 22 24 14 12C4 26-24 26-32 12C-42 24-74 24-88 10Z',
  'M-60 8C-80 10-84-8-68-12C-70-30-42-34-34-20C-26-40 8-40 12-20C24-30 46-22 42-6C62-10 68 10 52 12C40 16 34 8 26 6C20 18 0 18-6 8C-16 20-48 20-60 8Z',
  'M-120 12C-146 14-150-10-130-14C-132-36-100-42-90-26C-82-46-50-46-44-26C-34-58 14-62 24-32C36-50 70-44 70-22C84-34 112-26 108-6C134-10 140 14 120 16C104 22 94 12 84 8C78 24 50 24 42 10C30 28-4 28-14 12C-26 26-58 26-66 10C-78 24-106 24-120 12Z',
];

const PAD = 34;
/** Room for the widest cloud plus its outermost band. */
export const CLOUD_W = 448;
export const CLOUD_H = 236;

/** Draws and caches the clouds, repainting only when the light has changed. */
export class CloudPainter {
  private cache = new Map<string, HTMLCanvasElement>();
  private key = '';

  get(shape: number, phase: number, scale: number): HTMLCanvasElement {
    const key = `${Math.round(phase * 48)}|${scale.toFixed(2)}`;
    if (key !== this.key) {
      this.key = key;
      this.cache.clear();
    }
    const id = String(shape);
    let c = this.cache.get(id);
    if (!c) {
      c = document.createElement('canvas');
      c.width = Math.ceil(CLOUD_W * scale);
      c.height = Math.ceil(CLOUD_H * scale);
      const g = c.getContext('2d')!;
      g.scale(scale, scale);
      g.translate(CLOUD_W / 2, CLOUD_H / 2 + 14);
      g.lineJoin = 'round';
      const path = new Path2D(CLOUDS[shape]);
      const { bands } = skyAt(Math.round(phase * 48) / 48);
      // Parallel bands: the same outline stroked ever thinner.
      for (let i = 4; i >= 1; i--) {
        g.strokeStyle = bands[i];
        g.lineWidth = (PAD * i) / 2;
        g.stroke(path);
      }
      g.fillStyle = bands[0];
      g.fill(path);
      this.cache.set(id, c);
    }
    return c;
  }
}

interface DriftingCloud { shape: number; x: number; y: number; size: number; speed: number }

const BACK_CLOUDS: DriftingCloud[] = [
  { shape: 2, x: 0.12, y: 0.16, size: 0.95, speed: 0.0035 },
  { shape: 1, x: 0.62, y: 0.1, size: 0.7, speed: 0.005 },
  { shape: 0, x: 0.92, y: 0.3, size: 1, speed: 0.0028 },
  { shape: 1, x: 0.36, y: 0.38, size: 0.6, speed: 0.0045 },
  { shape: 2, x: 0.7, y: 0.62, size: 1.05, speed: 0.0022 },
  { shape: 0, x: 0.1, y: 0.7, size: 1.1, speed: 0.003 },
];

/** Fixed star positions, as shares of the sky, with a twinkle offset. */
const STARS = Array.from({ length: 70 }, (_, i) => ({
  x: (i * 0.618034) % 1, y: ((i * 0.754878) % 1) * 0.72, size: 0.8 + (i % 4) * 0.45, beat: i * 1.7,
}));

/** Where the sun or moon stands on its arc; `t` runs 0 to 1 from rise to set. */
function arc(w: number, h: number, t: number): { x: number; y: number; alpha: number } {
  return { x: w * (0.06 + 0.88 * t), y: h * (0.52 - 0.4 * Math.sin(Math.PI * t)), alpha: Math.max(0, Math.min(1, Math.min(t, 1 - t) * 9)) };
}

function drawSun(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number, time: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(time * 0.05);
  g.fillStyle = color;
  g.globalAlpha = 0.35 * alpha;
  for (let i = 0; i < 16; i++) {
    g.rotate(Math.PI / 8);
    g.beginPath();
    g.moveTo(-r * 0.17, r * 1.25);
    g.lineTo(0, r * (i % 2 ? 2 : 1.7));
    g.lineTo(r * 0.17, r * 1.25);
    g.fill();
  }
  g.globalAlpha = alpha;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawMoon(g: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(-0.5);
  const glow = g.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 2.6);
  glow.addColorStop(0, 'rgba(255, 244, 200, 0.4)');
  glow.addColorStop(1, 'rgba(255, 244, 200, 0)');
  g.globalAlpha = alpha;
  g.fillStyle = glow;
  g.fillRect(-r * 3, -r * 3, r * 6, r * 6);
  // A crescent: the outer edge, then back along a flatter inner curve.
  g.fillStyle = '#fff3c4';
  g.beginPath();
  g.arc(0, 0, r, Math.PI * 0.5, Math.PI * 1.5);
  g.bezierCurveTo(-r * 0.62, -r * 0.55, -r * 0.62, r * 0.55, 0, r);
  g.fill();
  g.restore();
}

export function drawSky(g: CanvasRenderingContext2D, w: number, h: number, phase: number, time: number, clouds: CloudPainter, dpr: number): void {
  const sky = skyAt(phase);
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, sky.top);
  grad.addColorStop(0.5, sky.mid);
  grad.addColorStop(1, sky.low);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  if (sky.night > 0) {
    g.fillStyle = '#fff8dc';
    for (const s of STARS) {
      g.globalAlpha = sky.night * (0.55 + 0.4 * Math.sin(time * 1.6 + s.beat));
      g.beginPath();
      g.arc(s.x * w, s.y * h, s.size, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  const r = Math.max(24, Math.min(w, h) * 0.06);
  const sun = arc(w, h, phase / 0.62);
  if (phase < 0.62) drawSun(g, sun.x, sun.y, r, sky.sun, sun.alpha, time);
  const moon = arc(w, h, (phase - 0.6) / 0.4);
  if (phase > 0.6) drawMoon(g, moon.x, moon.y, r * 1.05, moon.alpha);

  const unit = Math.max(0.62, Math.min(1.25, w / 900));
  for (const c of BACK_CLOUDS) {
    const img = clouds.get(c.shape, phase, dpr);
    const cw = CLOUD_W * unit * c.size;
    const ch = CLOUD_H * unit * c.size;
    const x = (((c.x + time * c.speed) % 1.6) - 0.3) * w;
    g.drawImage(img, x - cw / 2, c.y * h - ch / 2, cw, ch);
  }
}
