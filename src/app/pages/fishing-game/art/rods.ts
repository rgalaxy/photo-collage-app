import { ROD_IDS, RodId } from '../fishing-data';
import { INK, PAINT, pen, thin } from './parts';

/** How a rod looks in the hands of the otter, and on its card. */
export interface RodLook {
  /** At the handle and at the tip. */
  wide: [number, number];
  grip: string;
  /** Its color, and the one of every `every`th piece. */
  body: string; ring: string; every: number;
  reel: string;
  /** How much it bends, compared with the others. */
  bend: number;
}
export const ROD_LOOKS: Record<RodId, RodLook> = {
  bamboo: { wide: [6.2, 2.1], grip: '#5f8f4e', body: '#d8c65c', ring: '#8fa03a', every: 3, reel: '#d5e3e2', bend: 1.25 },
  oak: { wide: [9, 3.4], grip: PAINT.woodDark, body: '#a5673c', ring: '#7c4a2b', every: 5, reel: '#e3b34f', bend: 0.7 },
  needle: { wide: [4.6, 1.4], grip: PAINT.coral, body: '#e6eef5', ring: '#8fb0cc', every: 4, reel: '#a9c2d8', bend: 1 },
};

/** The picture on a card: the rod with its reel, bent a little by the float. */
const picture = (id: RodId): string => {
  const { wide: [thick, fine], grip, body, ring, every, reel } = ROD_LOOKS[id], steps = 14, up = id === 'oak' ? 6 : 13;
  const at = (p: number): [number, number] => { const q = 1 - p; return [q * q * -38 + 2 * q * p * 4 + p * p * 34, q * q * 34 + 2 * q * p * (-10 - up) + p * p * -26]; };
  const piece = (i: number, more: number, color: string): string => { const [a, b] = [at(i / steps), at((i + 1) / steps)], w = (thick + (fine - thick) * (i / steps)) * 1.25 + more; return `<path d="M${a.map(n => n.toFixed(1)).join(' ')} L${b.map(n => n.toFixed(1)).join(' ')}" ${thin(color, +w.toFixed(1))}/>`; };
  const all = Array.from({ length: steps }, (_, i) => i), [hx, hy] = at(0.24), [tx, ty] = at(1);
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-48 -40 100 82" width="200" height="164">${all.map(i => piece(i, 5, INK)).join('')}${all.map(i => piece(i, 0, i < 3 ? grip : i % every === 0 ? ring : body)).join('')}
    <circle cx="${hx + 7}" cy="${hy + 9}" r="${id === 'oak' ? 11 : 8.6}" fill="${reel}" ${pen(3)}/><circle cx="${hx + 7}" cy="${hy + 9}" r="3" fill="${INK}"/><path d="M${hx + 7} ${hy + 9} l10 5" ${thin(INK, 3.4)}/><circle cx="${hx + 18}" cy="${hy + 14.5}" r="3.4" fill="${PAINT.coral}" ${pen(2)}/>
    <path d="M${tx} ${ty} Q${tx + 6} ${ty + 12} ${tx + 5} ${ty + 24}" ${thin(INK, 1.8)}/><circle cx="${tx + 5}" cy="${ty + 31}" r="7" fill="${PAINT.foam}" ${pen(2.6)}/><path d="M${tx - 2} ${ty + 31} a7 7 0 0 1 14 0Z" fill="${PAINT.coral}" ${pen(2.2)}/></svg>`)}`;
};
export const ROD_PICTURES = Object.fromEntries(ROD_IDS.map(id => [id, picture(id)])) as Record<RodId, string>;
