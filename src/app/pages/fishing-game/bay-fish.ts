import { DOLLS, FISH_PARTS, Swimmer } from './art/fish';
import { Bay, Box, Img, clamp, popOut } from './bay-math';

const { sin, cos, abs, PI } = Math;
/** How far a turtle can pull its head in. */
const DEEP = 46;

/** A fish made of parts, with one trick that only its species does. */
export class FishDoll {
  readonly root: Box;
  private parts = new Map<string, Img>();
  private eyes: Img[] = [];
  private winks: Img[] = [];

  constructor(bay: Bay, readonly id: Swimmer) {
    const { order, eyes } = DOLLS[id];
    this.root = bay.stage.add.container(0, 0).setVisible(false);
    for (const key of order) {
      if (key === 'eye') for (const [x, y, size] of eyes) {
        this.eyes.push(bay.part('eye', this.root).setPosition(x, y).setDisplaySize(24 * size, 24 * size));
        this.winks.push(bay.part('wink', this.root).setPosition(x, y).setDisplaySize(24 * size, 24 * size).setVisible(false));
      } else if (key === `${id}-left`) this.parts.set('left', bay.part(`${id}-fin`, this.root).setX(-FISH_PARTS[`${id}-fin`].pivot[0]));
      else this.parts.set(key.slice(id.length + 1), bay.part(key, this.root));
    }
    this.parts.get('big')?.setVisible(false);
    this.parts.forEach(p => { p.setData('w', p.scaleX); p.setData('h', p.scaleY); });
    this.stretch('left', -1);
  }

  private stretch(name: string, x: number, y = 1): void { const p = this.parts.get(name); p?.setScale(p.getData('w') * x, p.getData('h') * y); }
  private turn(name: string, by: number): void { this.parts.get(name)?.setRotation(by); }
  wink(on: boolean, both = false): void { this.eyes.forEach((e, i) => { const shut = on && (both || i === this.eyes.length - 1); e.setVisible(!shut); this.winks[i].setVisible(shut); }); }
  /** `level` waves the fin, for a goodbye. */
  wave(angle: number): void { this.turn('fin', angle); }

  /** Swimming or flying through the air. */
  flap(t: number, hard: number): void {
    this.turn('tail', sin(t * 30) * 0.4 * hard);
    if (this.id === 'lanternray') this.fly(t, 14, 0.3);
    else if (this.id === 'crab') this.snap(sin(t * 22));
    else if (this.id === 'flyingfish') this.glide(t, 24, 0.5);
    else { this.turn('fin', sin(t * 26) * 0.4 * hard); this.turn('top', this.id === 'octopus' ? sin(t * 14) * 0.3 : 0); }
    if (this.id === 'moonjelly' || this.id === 'octopus') { this.turn('tail', sin(t * 9) * 0.12); this.stretch('tail', 1 + sin(t * 12) * 0.08, 1 - sin(t * 12) * 0.12); }
    this.wink(false);
    this.puff(0);
  }

  private fly(t: number, speed: number, far: number): void { const f = sin(t * speed); this.stretch('fin', 1 - abs(f) * 0.12, 1 + f * far); this.stretch('left', -(1 - abs(f) * 0.12), 1 + f * far); this.turn('fin', f * -0.16); this.turn('left', f * 0.16); this.turn('tail', sin(t * speed * 0.4) * 0.22); }

  /** Both claws. */
  private snap(by: number): void { this.turn('fin', by * 0.34); this.turn('left', by * -0.34); }
  /** Both wings, the one behind a little later. */
  private glide(t: number, speed: number, far: number): void { this.turn('fin', sin(t * speed) * far); this.turn('top', sin(t * speed - 0.7) * far * 0.8); }

  private puff(p: number): void {
    const big = this.parts.get('big');
    if (!big) return;
    const size = popOut(p);
    big.setVisible(p > 0.02);
    for (const n of ['body', 'tail']) this.parts.get(n)!.setVisible(p < 0.5);
    this.stretch('big', 0.72 + size * 0.28, 0.6 + size * 0.4);
    this.eyes.forEach(e => e.setPosition(31 - p * 8, -7 - p * 5));
  }

  /** The turtle pulls its head in. */
  private hide(p: number): void { this.parts.get('top')!.setX(DEEP * -p + FISH_PARTS['turtle-top'].pivot[0]); this.eyes.concat(this.winks).forEach(e => e.setX(DOLLS.turtle.eyes[0][0] - DEEP * p)); }

  /**
   * What it does in the bucket, `at` seconds after it landed. Returns how it
   * leans, jumps and stretches there, in its own size.
   */
  perform(t: number, at: number): { lean: number; hop: number; wide: number; tall: number } {
    const out = { lean: sin(t * 9) * 0.05, hop: 0, wide: 1, tall: 1 + sin(t * 18) * 0.03 };
    this.turn('tail', sin(t * 17) * 0.42);
    this.wink(false);
    switch (this.id) {
      // So nervous that it cannot stop shaking.
      case 'anchovy': out.lean = sin(t * 58) * 0.09; out.hop = abs(sin(t * 15)) * 9; this.turn('tail', sin(t * 46) * 0.6); break;
      // Left, right, snap, snap.
      case 'crab': { const step = sin(t * 8); out.lean = step * 0.16; out.hop = abs(step) * 10; this.snap(sin(t * 25)); this.turn('tail', step * 0.1); this.wink(at > 0.7 && at < 0.95); break; }
      // A bow to the left, a bow to the right.
      case 'clownfish': out.lean = sin(t * 7) * 0.34; out.hop = abs(sin(t * 7)) * 12; out.wide = 1 + sin(t * 14) * 0.07; break;
      // It would rather be flying.
      case 'flyingfish': { const up = sin(clamp((at - 0.15) / 0.95) * PI); this.glide(t, 38, 0.42); out.hop = up * 46 + sin(t * 20) * 3; out.lean = sin(t * 6) * 0.1; break; }
      // It fills itself with air, and lets go of it at the end.
      case 'pufferfish': { const p = at < 1.05 ? clamp((at - 0.12) / 0.22) : 1 - clamp((at - 1.05) / 0.12); this.puff(p); out.lean = sin(t * 5) * 0.07; out.wide = out.tall = 1 + p * sin(t * 22) * 0.02; this.turn('fin', sin(t * 24) * 0.7); break; }
      // It breathes light.
      case 'moonjelly': { const f = sin(t * 5.4); out.wide = 1 + f * 0.1; out.tall = 1 - f * 0.12; out.hop = 6 + f * 7; this.turn('tail', sin(t * 3) * 0.1); this.stretch('tail', 1 - f * 0.12, 1 + f * 0.16); this.wink(at % 1.2 > 1, true); break; }
      // Its tail plays the drums on the bucket.
      case 'mackerel': this.turn('tail', (sin(t * 34) > 0 ? 1 : -1) * 0.5 * abs(sin(t * 8.5))); break;
      // It talks and talks.
      case 'parrotfish': this.turn('top', abs(sin(t * 15)) * 0.42); out.lean = sin(t * 7.5) * 0.12; break;
      // The mane opens, and everybody has to look.
      case 'lionfish': { const open = popOut(clamp((at - 0.1) / 0.35)), shake = sin(t * 30) * 0.05; this.stretch('top', 0.6 + open * 0.5, 0.45 + open * 0.65); this.turn('top', shake); this.stretch('fin', 0.6 + open * 0.5); this.turn('fin', shake * 3); out.lean = sin(t * 4) * 0.08; break; }
      // No bones at all, and very friendly.
      case 'octopus': { const f = sin(t * 7); out.wide = 1 + f * 0.09; out.tall = 1 - f * 0.1; this.turn('top', sin(t * 11) * 0.36 - 0.1); this.turn('tail', 0); this.stretch('tail', 1 + sin(t * 7 + 1) * 0.1, 1 - sin(t * 7 + 1) * 0.1); this.wink(at > 0.6 && at < 0.95); break; }
      // Is it safe out there?
      case 'turtle': { const p = clamp((at - 0.1) / 0.12) * (1 - clamp((at - 0.62) / 0.3)); this.hide(p); out.hop = p * -5; out.lean = sin(t * 4) * 0.06 * (1 - p); this.turn('tail', sin(t * 8) * 0.2 * (1 - p)); this.turn('fin', sin(t * 8) * 0.34 * (1 - p)); break; }
      // The crown must sit well.
      case 'seahorse': { const hop = clamp(at / 0.7); const crown = this.parts.get('top')!; crown.setY(-52 - sin(hop * PI) * 34).setRotation(hop * PI * 2); out.lean = at > 0.8 ? sin(clamp((at - 0.8) / 0.5) * PI) * 0.34 : 0; this.turn('tail', sin(t * 5) * 0.12); this.turn('fin', sin(t * 34) * 0.4); break; }
      // Snap, snap.
      case 'snapper': { const bite = Math.max(0, sin(t * 13)); this.turn('top', bite * 0.6); out.hop = bite * 10; break; }
      // Too heavy to move, and not amused.
      case 'grouper': out.lean = sin(t * 2.4) * 0.05; out.tall = 1 + sin(t * 5) * 0.035; out.wide = 2 - out.tall; this.turn('tail', sin(t * 5) * 0.3); this.wink(at > 0.55 && at < 0.8, true); break;
      // It plays with its own lamp, and tries to catch it.
      case 'anglerfish': { const f = sin(t * 6.5); this.turn('top', f * 0.34); out.lean = f * 0.12; out.hop = Math.max(0, f) * 14; this.turn('fin', sin(t * 20) * 0.4); break; }
      // Bang, bang, bang.
      case 'hammerhead': { const f = (t * 2.6) % 1, hit = f < 0.6 ? f / 0.6 : 1 - (f - 0.6) / 0.4; out.lean = -0.26 + hit * 0.52; out.hop = hit * 8; this.wink(f > 0.55 && f < 0.75, true); break; }
      // En garde!
      case 'swordfish': { const f = sin(t * 10); out.lean = f * 0.2; out.hop = Math.max(0, cos(t * 20)) * 16; break; }
      // It still thinks it is flying.
      case 'lanternray': this.fly(t, 9, 0.42); out.hop = 8 + sin(t * 9) * 8; out.lean = sin(t * 3) * 0.08; break;
    }
    return out;
  }
}
