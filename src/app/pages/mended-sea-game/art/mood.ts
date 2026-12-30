import * as THREE from 'three';
import { SEA, clamp, lerp } from './kit';

/** Five times of day, one per minute. Everything in the sea is tinted from here. */
export interface Mood {
  high: string; mid: string; deep: string;
  ink: string; sun: string; halo: string;
  key: string; keyPower: number;
  sky: string; ground: string; fill: number;
  rim: string; sand: string; caustic: number; env: number; lantern: number; stars: number;
}

export const MOODS: Mood[] = [
  { // Dawn: shell pink over sleeping blue
    high: '#f7c9b8', mid: '#c08fae', deep: '#4c5c93', ink: '#33305e', sun: '#ff6b4a', halo: '#ffd2a8',
    key: '#ffd9bf', keyPower: 2.3, sky: '#ffd6d0', ground: '#5a6aa8', fill: 1.0, rim: '#ffc0b0', sand: '#b39ba9', caustic: 0.7, env: 0.8, lantern: 0.7, stars: 0.15,
  },
  { // Morning: celadon
    high: '#d8efd9', mid: '#79b9ad', deep: '#1f6474', ink: '#0f3f4a', sun: '#fff3cf', halo: '#f2ffe0',
    key: '#fff4dc', keyPower: 2.6, sky: '#dff6ec', ground: '#3f8088', fill: 1.05, rim: '#bff0e2', sand: '#a9ab98', caustic: 0.95, env: 0.9, lantern: 0, stars: 0,
  },
  { // Noon: cobalt and light
    high: '#c4ecf5', mid: '#4a9fcb', deep: '#123f86', ink: '#0d2c66', sun: '#ffffff', halo: '#e4fbff',
    key: '#fffaf0', keyPower: 2.9, sky: '#dcf4ff', ground: '#2f66a8', fill: 1.1, rim: '#aee4ff', sand: '#a3a9a8', caustic: 1.1, env: 0.95, lantern: 0, stars: 0,
  },
  { // Dusk: persimmon and plum
    high: '#ffb45e', mid: '#c04a5e', deep: '#33164f', ink: '#2a0f3d', sun: '#ffe08a', halo: '#ff9a4a',
    key: '#ffc27a', keyPower: 2.5, sky: '#ffbf8a', ground: '#6b3168', fill: 0.95, rim: '#ffa46e', sand: '#a5788a', caustic: 0.8, env: 0.75, lantern: 1.1, stars: 0,
  },
  { // Night: indigo, moon and gold
    high: '#3a5c9e', mid: '#1c2f6b', deep: '#080d2a', ink: '#04061a', sun: '#f4f0dc', halo: '#7fa4e8',
    key: '#a9c4ff', keyPower: 1.7, sky: '#5f82cc', ground: '#1a1f55', fill: 0.85, rim: '#8fb4ff', sand: '#5a6292', caustic: 0.55, env: 0.5, lantern: 2.2, stars: 1,
  },
];

export interface Lights { key: THREE.DirectionalLight; hemi: THREE.HemisphereLight }

const COLORS = ['high', 'mid', 'deep', 'ink', 'sun', 'halo', 'key', 'sky', 'ground', 'rim', 'sand'] as const;
const NUMBERS = ['keyPower', 'fill', 'caustic', 'env', 'lantern', 'stars'] as const;
type ColorName = (typeof COLORS)[number];
type NumberName = (typeof NUMBERS)[number];

/** The current blend between two moods. */
export class Weather {
  readonly color = Object.fromEntries(COLORS.map(k => [k, new THREE.Color()])) as Record<ColorName, THREE.Color>;
  readonly value = Object.fromEntries(NUMBERS.map(k => [k, 0])) as Record<NumberName, number>;
  private readonly parsed = MOODS.map(m => Object.fromEntries(COLORS.map(k => [k, new THREE.Color(m[k])])) as Record<ColorName, THREE.Color>);

  /** `day` runs from 0 (dawn) to 5 (end of the night). Each mood holds, then melts into the next. */
  set(day: number): void {
    const at = clamp(day, 0, MOODS.length - 0.001);
    const i = Math.floor(at), next = Math.min(MOODS.length - 1, i + 1);
    const f = at - i, t = clamp((f - 0.68) / 0.32);
    const e = t * t * (3 - 2 * t);
    for (const k of COLORS) this.color[k].lerpColors(this.parsed[i][k], this.parsed[next][k], e);
    for (const k of NUMBERS) this.value[k] = lerp(MOODS[i][k], MOODS[next][k], e);
    SEA.uCaustic.value = this.value.caustic;
    SEA.uCausticColor.value.copy(this.color.key);
    SEA.uRim.value.copy(this.color.rim);
    SEA.uBack.value = 0.12 + 0.22 * this.value.env;
  }
}
