import type Phaser from 'phaser';
import type { ZoneId } from './fishing-data';

/** Small tools that everything in the bay shares. */
export type Img = Phaser.GameObjects.Image;
export type Box = Phaser.GameObjects.Container;
export interface Spot { x: number; y: number }

export const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => { const c = clamp(t); return c * c * (3 - 2 * c); };
export const popOut = (t: number): number => { const c = clamp(t) - 1; return 1 + 2.6 * c * c * c + 1.6 * c * c; };
export const hex = (s: string): number => parseInt(s.slice(1), 16);

/** A value on a spring. Every movement of the otter goes through one, so each pose overshoots and settles by itself. */
export class Spring {
  v = 0;
  to: number;
  constructor(public x: number, private stiff: number, private damp: number) { this.to = x; }
  kick(v: number): void { this.v += v; }
  step(dt: number): void {
    for (let left = dt; left > 0; left -= 1 / 120) {
      const s = Math.min(left, 1 / 120);
      this.v += ((this.to - this.x) * this.stiff - this.v * this.damp) * s;
      this.x += this.v * s;
    }
  }
}

/** A sheet of water. Things standing in it are drawn behind the crest of the next one, which hides their feet. */
export interface Row { y: number; k: number; depth: number; color: string; strip: Phaser.GameObjects.TileSprite; body: Phaser.GameObjects.Rectangle; /** The same sheet in the light of the moment. */ over: Phaser.GameObjects.TileSprite }

/** Where in the bay a zone is: from left to right, and on which sheets of water. */
export interface Area { x: [number, number]; rows: number[] }

/** What the guests of the bay need to know about it. */
export interface Bay {
  readonly stage: Phaser.Scene;
  readonly w: number; readonly h: number; readonly u: number;
  readonly horizon: number;
  readonly boatAt: Spot;
  readonly rows: Row[];
  readonly zones: Record<ZoneId, Area>;
  readonly calm: boolean;
  part(key: string, into?: Box, from?: Spot): Img;
  fitPart(img: Img, key: string, scale: number): void;
  perspective(y: number): number;
  depthAt(y: number): number;
  splash(x: number, y: number, size: number): void;
  ripple(x: number, y: number, size: number, long: number): void;
  sparkle(x: number, y: number, n: number): void;
  many(n: number): number;
}
