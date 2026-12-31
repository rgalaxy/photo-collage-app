import type Phaser from 'phaser';
import { LIGHTS, Light, mix, paintWave } from './art/paint';
import { Bay, Img, clamp, hex, lerp, smooth } from './bay-math';

const { sin, max } = Math;
/** How long the light takes to change, in seconds. */
const FADE = 1.6;

/**
 * The light and the weather of the match: the golden hunt, the storm with its
 * rainbow, and the sunset of the Final Rush. One at a time, faded over the day.
 */
export class BayMood {
  light: Light | null = null;
  /** 0 is plain day, 1 is all of `shown`. */
  amount = 0;
  private shown: Light | null = null;
  private sky!: Img; private rainbow!: Img; private sweep!: Img;
  private rain: Phaser.GameObjects.TileSprite[] = [];
  private lamps: { glow: Img; x: number; y: number; size: number; row: number }[] = [];
  private bowAt = 9;
  private sweepAt = 9;
  private ring = 0;

  constructor(private bay: Bay) {}

  build(): void {
    const { add, textures } = this.bay.stage;
    (Object.keys(LIGHTS) as Light[]).forEach(l => this.bay.rows.forEach((_, i) => paintWave(textures, `${l}${i}`, LIGHTS[l].water[i], i / (this.bay.rows.length - 1), i * 1.9 + 0.7, 0.5)));
    this.sky = add.image(0, 0, 'sky-gold').setOrigin(0, 0).setDepth(0.5).setVisible(false);
    this.rainbow = add.image(0, 0, 'rainbow').setOrigin(0.5, 1).setDepth(4).setVisible(false);
    this.sweep = add.image(0, 0, 'sweep').setOrigin(0.5, 0).setDepth(186).setVisible(false);
    this.rain = [0, 1].map(i => add.tileSprite(0, 0, 8, 8, 'rain').setOrigin(0, 0).setDepth(187 + i).setVisible(false));
    // Lights on the island, and paper lanterns that drift on the water.
    this.lamps = [[-111, -106, 1.5, -1], [-7, -21, 0.8, -1], [47, -17, 0.7, -1], [182, -26, 0.7, -1], [0.16, 0, 0.7, 1], [0.52, 0, 0.8, 2], [0.9, 0, 0.9, 2], [0.72, 0, 1, 3], [0.94, 0, 1.2, 4], [0.06, 0, 1.2, 4]]
      .map(([x, y, size, row]) => ({ glow: add.image(0, 0, 'glow').setBlendMode('ADD').setVisible(false), x, y, size, row }));
  }

  /** Two seconds of golden light run over the bay. */
  startSweep(): void { this.sweepAt = this.bay.calm ? 9 : 0; }
  showRainbow(): void { this.bowAt = 0; }
  /** Everything back to a sunny day, at once. */
  clear(): void { this.light = null; this.amount = 0; this.bowAt = 9; this.sweepAt = 9; }

  arrange(): void {
    const { w, h, u, horizon } = this.bay;
    this.sky.setDisplaySize(w, horizon + 30);
    this.rainbow.setPosition(w * 0.62, horizon + 4).setDisplaySize(horizon * 1.7, horizon * 0.88);
    this.rain.forEach((r, i) => r.setSize(w, h).setTileScale((i ? 1.25 : 0.8) * max(0.8, u)));
  }

  update(dt: number, t: number, island: Img, sun: Img, clouds: Img[]): void {
    const { bay } = this, { w, h, u, horizon, rows } = bay;
    // One light leaves before the next one comes.
    if (this.shown !== this.light && this.amount > 0) this.amount = max(0, this.amount - dt / FADE);
    else {
      if (this.shown !== this.light) { this.shown = this.light; if (this.light) { this.sky.setTexture(`sky-${this.light}`); rows.forEach((r, i) => r.over.setTexture(`${this.light}${i}`)); } }
      this.amount = this.light ? Math.min(1, this.amount + dt / FADE) : 0;
    }
    const a = smooth(this.amount), on = a > 0 && !!this.shown, look = this.shown ? LIGHTS[this.shown] : null;
    const storm = this.shown === 'storm' ? a : 0, dusk = this.shown === 'dusk' ? a : 0;

    this.sky.setVisible(on).setAlpha(a);
    rows.forEach((r, i) => {
      r.over.setVisible(on);
      if (on) { r.over.setPosition(r.strip.x, r.strip.y).setSize(r.strip.width, r.strip.height).setTileScale(r.strip.tileScaleX * 2).setAlpha(a); r.over.tilePositionX = r.strip.tilePositionX / 2; }
      r.body.setFillStyle(on ? hex(mix(r.color, look!.water[i], a)) : hex(r.color));
    });
    const land = look ? mixTint(0xffffff, look.land, a) : 0xffffff;
    island.setTint(land);
    clouds.forEach((c, i) => c.setTint(storm ? mixTint(0xffffff, 0x8598a3, a) : land).setAlpha(storm ? 1 : lerp(1, 0.9, a)).setScale(c.scaleX * (1 + storm * (0.5 + (i % 2) * 0.3)), c.scaleY * (1 + storm * 0.35)));
    sun.setAlpha(1 - storm * 0.85).setTint(mixTint(0xffffff, 0xffa06a, dusk)).setY(horizon * lerp(0.52, 0.86, dusk)).setDisplaySize(230 * u * (1 + dusk * 0.3), 230 * u * (1 + dusk * 0.3));

    this.rain.forEach((r, i) => {
      r.setVisible(storm > 0.02).setAlpha(storm * (bay.calm ? 0.35 : 0.62));
      const fall = (bay.calm ? 260 : 900) * (1 + i * 0.35);
      r.tilePositionY -= fall * dt; r.tilePositionX += fall * 0.22 * dt;
    });
    if (storm > 0.4 && (this.ring += dt * (bay.calm ? 3 : 9)) > 1) { this.ring = 0; const y = lerp(horizon + 12, h - 20 * u, Math.random() ** 1.2); bay.ripple(Math.random() * w, y, 0.32, 0.6); }

    this.bowAt += dt;
    const bow = clamp(this.bowAt / 1.5) * (1 - clamp((this.bowAt - 7) / 2));
    this.rainbow.setVisible(bow > 0).setAlpha(bow * 0.85);

    this.sweepAt += dt;
    const p = this.sweepAt / 1.7;
    this.sweep.setVisible(p < 1);
    if (p < 1) this.sweep.setPosition(lerp(-w * 0.3, w * 1.3, p), 0).setDisplaySize(w * 0.55, h).setAlpha(0.9);

    this.lamps.forEach((l, i) => {
      l.glow.setVisible(dusk > 0.05);
      if (dusk <= 0.05) return;
      const size = l.size * (1 + sin(t * (3 + i * 0.4) + i) * 0.08);
      if (l.row < 0) l.glow.setPosition(island.x + (l.x * island.displayWidth) / 640, island.y + (l.y * island.displayHeight) / 196).setDisplaySize(54 * size * (island.displayWidth / 640) * 1.7, 54 * size * (island.displayWidth / 640) * 1.7).setDepth(6);
      else { const r = rows[l.row], x = ((l.x + t * 0.006 * (i % 2 ? 1 : -1)) % 1 + 1) % 1; l.glow.setPosition(x * w, r.y - 4 * u + sin(t * 1.4 + i) * 2 * u).setDisplaySize(58 * size * r.k * u, 46 * size * r.k * u).setDepth(r.depth + 1); }
      l.glow.setAlpha(dusk);
    });
  }
}

const mixTint = (a: number, b: number, t: number): number => { const at = (s: number): number => { const x = (a >> s) & 255, y = (b >> s) & 255; return Math.round(x + (y - x) * t) << s; }; return at(16) | at(8) | at(0); };
