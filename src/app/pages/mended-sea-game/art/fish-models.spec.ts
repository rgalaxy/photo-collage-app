import * as THREE from 'three';
import { PotKind, makePots } from './fish-models';

describe('fish models', () => {
  const pots = makePots();
  /** Rings and sides of each body, which always comes first in the geometry. */
  const BODY: Record<PotKind, number> = { goldfish: 45 * 28, puffer: 49 * 40, moonfish: 45 * 26, koi: 57 * 26 };
  const each = (kind: PotKind, name: string, look: (v: THREE.Vector3, i: number) => void): void => {
    const a = pots[kind].geometry.getAttribute(name), v = new THREE.Vector3();
    for (let i = 0; i < BODY[kind]; i++) look(v.fromBufferAttribute(a, i), i);
  };

  it('makes the puffer a true ball, apart from the stem of its tail', () => {
    let near = Infinity, far = 0, count = 0;
    each('puffer', 'position', v => { if (v.x < -0.2) return; const r = Math.hypot(v.x - 0.02, v.y, v.z); near = Math.min(near, r); far = Math.max(far, r); count++; });
    expect(count).toBeGreaterThan(800);
    expect(far - near).toBeLessThan(0.01);
  });

  it('points every skin outwards, so a fish that puffs up grows instead of shrinking', () => {
    for (const kind of Object.keys(BODY) as PotKind[]) {
      const at: THREE.Vector3[] = [];
      each(kind, 'position', v => at.push(v.clone()));
      let inwards = 0;
      each(kind, 'normal', (n, i) => { if (n.y * at[i].y + n.z * at[i].z < -0.001) inwards++; });
      expect(inwards).withContext(kind).toBe(0);
    }
  });

  it('puts the mouth at the front, away from the eyes', () => {
    for (const { mouth, eye } of Object.values(pots)) {
      expect(mouth.x).toBeGreaterThan(eye.x);
      expect(Math.hypot(mouth.x - eye.x, mouth.y - eye.y)).toBeGreaterThan(mouth.z + eye.w);
    }
  });
});
