import type Phaser from 'phaser';
import { CREW_PARTS } from './crew';
import { EXTRAS } from './extras';
import { FISH_PARTS } from './fish';
import { GIANT_PARTS } from './giant';
import { mix } from './mix';
import { PAINT, PARTS, Part, svgOf } from './parts';

export { mix };
export const ALL_PARTS: Record<string, Part> = { ...PARTS, ...FISH_PARTS, ...GIANT_PARTS, ...EXTRAS, ...CREW_PARTS };

/** Turns the drawings into textures, and paints the ones that are simpler with a brush than as SVG. */

type Ctx = CanvasRenderingContext2D;

const canvasOf = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
};

/** Dry-brush streaks that give flat colors the feel of paint on paper. */
const grain = (): HTMLCanvasElement => {
  const [c, g] = canvasOf(256, 256);
  for (let i = 0; i < 520; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, long = 8 + Math.random() * 40;
    g.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(40,30,50,.045)';
    g.lineWidth = 0.6 + Math.random() * 2.2;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + long, y + long * 0.18); g.stroke();
  }
  return c;
};

/** `scale` is how many pixels one drawing unit gets. What is there already is not painted again. */
export async function paintParts(textures: Phaser.Textures.TextureManager, scale: number, parts = ALL_PARTS): Promise<void> {
  const paper = grain();
  await Promise.all(Object.entries(parts).map(async ([key, part]) => {
    if (textures.exists(key)) return;
    const picture = new Image();
    picture.src = `data:image/svg+xml,${encodeURIComponent(svgOf(part, scale))}`;
    await picture.decode();
    const [c, g] = canvasOf(part.box[2] * scale, part.box[3] * scale);
    g.drawImage(picture, 0, 0, c.width, c.height);
    if (!/^(eyes|mouth|shadow|eye|wink|bang|blot)/.test(key)) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = g.createPattern(paper, 'repeat')!; g.fillRect(0, 0, c.width, c.height); }
    if (!textures.exists(key)) textures.addCanvas(key, c);
  }));
}

/** Pixels in a wave picture: it repeats sideways, and its mean crest lies at `crest`. */
export const WAVE = { wide: 1024, high: 220, crest: 40, /** Left empty at the bottom. */ hem: 12 };

/** One sheet of water. The crest catches the light and everything below it is a calm color. `fine` is the sharpness: half is enough for a passing mood. */
export function paintWave(textures: Phaser.Textures.TextureManager, key: string, color: string, near: number, seed: number, fine = 1): void {
  const [c, g] = canvasOf(WAVE.wide * fine, WAVE.high * fine), turn = (Math.PI * 2) / WAVE.wide;
  const crest = (x: number): number => WAVE.crest + 13 * Math.sin(x * turn * 5 + seed) + 7 * Math.sin(x * turn * 8 + seed * 2.3) + 4 * Math.sin(x * turn * 13 + seed * 4);
  const trace = (dy: number, from = 0, to: number = WAVE.wide): void => { g.beginPath(); for (let x = from; x <= to; x += 4) g[x === from ? 'moveTo' : 'lineTo'](x, crest(x) + dy); };

  g.scale(fine, fine);
  trace(0);
  g.lineTo(WAVE.wide, WAVE.high); g.lineTo(0, WAVE.high); g.closePath();
  const light = g.createLinearGradient(0, WAVE.crest - 20, 0, WAVE.high);
  light.addColorStop(0, mix(color, '#ffffff', 0.3));
  light.addColorStop(0.35, mix(color, '#ffffff', 0.1));
  light.addColorStop(1, color);
  g.fillStyle = light;
  g.fill();

  g.lineCap = 'round';
  // The foam line swells and thins like a brush stroke.
  g.fillStyle = PAINT.foam;
  g.globalAlpha = 0.55 + near * 0.4;
  g.beginPath();
  const thick = (x: number): number => (5.5 + 3 * Math.sin(x * turn * 6 + seed * 3) + 2 * Math.sin(x * turn * 11 + seed)) * (0.75 + near * 0.35);
  for (let x = 0; x <= WAVE.wide; x += 4) g[x ? 'lineTo' : 'moveTo'](x, crest(x) - 1);
  for (let x = WAVE.wide; x >= 0; x -= 4) g.lineTo(x, crest(x) + thick(x));
  g.fill();
  // Loose strokes below it, following the same swell.
  g.strokeStyle = mix(color, '#ffffff', 0.62);
  for (const [dy, alpha, start] of [[27, 0.5, 40], [27, 0.5, 560], [52, 0.32, 300], [52, 0.32, 800], [84, 0.22, 90], [84, 0.22, 620]]) {
    const at = (start + seed * 97) % (WAVE.wide - 240), long = 110 + ((seed * 53 + start) % 110);
    g.globalAlpha = alpha; g.lineWidth = 4.5; trace(dy, Math.floor(at / 4) * 4, Math.floor((at + long) / 4) * 4); g.stroke();
  }
  // The picture repeats, also downwards. Without a clear last line its bottom would shine through above the crest.
  // The water of a storm or a sunset lies on top of the day, so it reaches a little lower and hides its edge.
  const hem = fine === 1 ? WAVE.hem : WAVE.hem / 2;
  g.globalAlpha = 1; g.clearRect(0, WAVE.high - hem, WAVE.wide, hem);
  textures.addCanvas(key, c);
}

/** The light of each part of the match. The water goes from far to near. */
export type Light = 'gold' | 'storm' | 'dusk';
export const LIGHTS: Record<Light, { sky: [number, string][]; water: string[]; land: number }> = {
  gold: { sky: [[0, '#ffd77c'], [0.5, '#ffe6a6'], [1, '#fff6d6']], water: ['#ffeeb4', '#fde08c', '#f6cd68', '#eab850', '#d9a144', '#c08a40', '#a0733c', '#835f3a'], land: 0xfff0b4 },
  storm: { sky: [[0, '#5d7585'], [0.5, '#8399a3'], [1, '#b4c0bf']], water: ['#a5bfc2', '#86a8af', '#688f9b', '#4e7b8b', '#3b697c', '#2f5a6f', '#264d62', '#1f4256'], land: 0xa9bcc4 },
  dusk: { sky: [[0, '#5a4f8a'], [0.4, '#c56f91'], [0.75, '#f99a77'], [1, '#ffd08a']], water: ['#ffbd92', '#f8a08a', '#dc8592', '#b27097', '#855f94', '#624f88', '#4b4479', '#3c3a69'], land: 0xe0a0a8 },
};

export function paintSky(textures: Phaser.Textures.TextureManager): void {
  const day: [number, string][] = [[0, '#79c8e0'], [0.45, '#b4e3e4'], [0.8, '#f3efd2'], [1, '#ffe9c0']];
  for (const [key, stops] of [['sky', day], ...Object.entries(LIGHTS).map(([k, l]) => [`sky-${k}`, l.sky])] as [string, [number, string][]][]) {
    const [c, g] = canvasOf(16, 256), sky = g.createLinearGradient(0, 0, 0, 256);
    stops.forEach(([at, color]) => sky.addColorStop(at, color));
    g.fillStyle = sky; g.fillRect(0, 0, 16, 256);
    textures.addCanvas(key, c);
  }

  const [s, h] = canvasOf(480, 480);
  for (const [r, a] of [[236, 0.12], [184, 0.16], [136, 0.26]]) { h.fillStyle = `rgba(255,232,160,${a})`; h.beginPath(); h.arc(240, 240, r, 0, 7); h.fill(); }
  h.fillStyle = '#ffe49a'; h.beginPath(); h.arc(240, 240, 92, 0, 7); h.fill();
  h.fillStyle = '#fff3c9'; h.beginPath(); h.arc(228, 226, 74, 0, 7); h.fill();
  textures.addCanvas('sun', s);

  const [b, r] = canvasOf(640, 330);
  r.lineWidth = 17;
  ['#f2785c', '#f9ae5c', '#ffdf7a', '#8fd0a0', '#7cc3dc', '#a898d4'].forEach((color, i) => { r.strokeStyle = color; r.globalAlpha = 0.75; r.beginPath(); r.arc(320, 326, 306 - i * 16, Math.PI, 0); r.stroke(); });
  textures.addCanvas('rainbow', b);
}

/** Small things that fly: drops, foam, sparks and rings. */
export function paintBits(textures: Phaser.Textures.TextureManager): void {
  const bit = (key: string, w: number, h: number, draw: (g: Ctx) => void): void => { const [c, g] = canvasOf(w, h); draw(g); textures.addCanvas(key, c); };
  bit('drop', 32, 32, g => {
    g.fillStyle = '#d9f5f1'; g.beginPath(); g.arc(16, 16, 13, 0, 7); g.fill();
    g.lineWidth = 3; g.strokeStyle = '#4fa9b3'; g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(12, 12, 4.5, 0, 7); g.fill();
  });
  bit('puff', 48, 48, g => { g.fillStyle = PAINT.foam; g.beginPath(); g.arc(24, 24, 22, 0, 7); g.fill(); });
  bit('spark', 64, 64, g => {
    g.translate(32, 32); g.beginPath();
    for (let i = 0; i < 8; i++) { const r = i % 2 ? 9 : 29, a = (i * Math.PI) / 4; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = '#fff6d8'; g.stroke(); g.fillStyle = PAINT.sun; g.fill();
  });
  bit('glint', 64, 12, g => { g.fillStyle = PAINT.foam; g.beginPath(); g.ellipse(32, 6, 31, 5, 0, 0, 7); g.fill(); });
  bit('ring', 256, 96, g => {
    // Two ovals that are not quite centred, so the line is thick in front and thin behind.
    g.fillStyle = PAINT.foam; g.beginPath(); g.ellipse(128, 48, 122, 44, 0, 0, 7); g.ellipse(128, 45, 113, 38, 0, 0, 7, true); g.fill('evenodd');
  });
  bit('rain', 256, 256, g => {
    g.strokeStyle = '#eef8fa'; g.lineCap = 'round';
    for (let i = 0; i < 26; i++) { const x = (i * 97) % 256, y = (i * 61) % 256, long = 26 + (i * 13) % 22; g.globalAlpha = 0.35 + (i % 4) * 0.14; g.lineWidth = 1.6 + (i % 3) * 0.7; for (const dy of [0, -256]) { g.beginPath(); g.moveTo(x, y + dy); g.lineTo(x - long * 0.22, y + dy + long); g.stroke(); } }
  });
  bit('glow', 128, 128, g => { const l = g.createRadialGradient(64, 64, 0, 64, 64, 64); l.addColorStop(0, 'rgba(255,240,180,.95)'); l.addColorStop(0.35, 'rgba(255,214,110,.5)'); l.addColorStop(1, 'rgba(255,190,80,0)'); g.fillStyle = l; g.fillRect(0, 0, 128, 128); });
  bit('rays', 512, 512, g => {
    g.translate(256, 256);
    const l = g.createRadialGradient(0, 0, 20, 0, 0, 250); l.addColorStop(0, 'rgba(255,246,200,.95)'); l.addColorStop(1, 'rgba(255,217,120,0)'); g.fillStyle = l;
    for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(250, -(26 + (i % 2) * 16)); g.lineTo(250, 26 + (i % 2) * 16); g.closePath(); g.fill(); }
  });
  bit('bubble', 256, 256, g => {
    const l = g.createRadialGradient(118, 108, 20, 128, 128, 122); l.addColorStop(0, 'rgba(200,245,250,.06)'); l.addColorStop(0.72, 'rgba(180,238,245,.2)'); l.addColorStop(0.94, 'rgba(255,255,255,.62)'); l.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = l; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineCap = 'round'; g.lineWidth = 11; g.beginPath(); g.arc(128, 128, 96, 3.5, 4.4); g.stroke(); g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 98, 0.5, 0.8); g.stroke();
    g.strokeStyle = 'rgba(242,120,92,.35)'; g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 108, -0.9, 0.3); g.stroke();
  });
  // The front of the golden wave.
  bit('sweep', 256, 8, g => { const l = g.createLinearGradient(0, 0, 256, 0); l.addColorStop(0, 'rgba(255,224,130,0)'); l.addColorStop(0.7, 'rgba(255,236,170,.85)'); l.addColorStop(1, 'rgba(255,255,240,0)'); g.fillStyle = l; g.fillRect(0, 0, 256, 8); });
}
