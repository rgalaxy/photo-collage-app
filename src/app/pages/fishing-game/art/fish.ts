import { FishId } from '../fishing-data';
import { INK, PAINT, Part, pen, thin } from './parts';

/**
 * Eighteen species and the Golden Koi. A fish looks to the right and its middle
 * is at 0, 0. It is a small paper doll: a body, and parts that move around
 * their pivots. Those that do not swim like a fish look at us instead.
 */
const P = PAINT;
export type Swimmer = FishId | 'koi';

export interface Doll {
  /** Drawn in this order, from back to front. 'eye' and 'wink' stand for the eyes. */
  order: string[];
  /** Where each eye is, and how big. */
  eyes: [number, number, number][];
  /** Size in the air, compared with the others. */
  size: number;
  /** Head first into the bucket, sitting in it and looking around, or upright on its tail. */
  lands: 'dive' | 'sit' | 'stand';
  /** Height of its middle in the bucket, in boat coordinates. */
  rest: number;
  /** Hangs over the rim instead of sitting inside. */
  over?: boolean;
  /** For the picture on the card: left, top, width, height. */
  frame: [number, number, number, number];
}

const fade = (id: string, stops: [number, string][]): string => `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join('')}</linearGradient></defs>`;
const cheek = (x: number, y: number, r = 5.5): string => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.62}" fill="${P.coral}" opacity=".55"/>`;
const part = (box: Part['box'], pivot: Part['pivot'], svg: string): Part => ({ box, pivot, svg });
/** Spines with skin between them, like an open fan. The angles are in degrees. */
const fan = (x: number, y: number, from: number, to: number, spines: number, long: number, color: string, stripe: string): string => {
  const at = (i: number, r: number): string => { const a = ((from + (to - from) * i / (spines - 1)) * Math.PI) / 180; return `${(x + Math.cos(a) * r).toFixed(1)} ${(y + Math.sin(a) * r).toFixed(1)}`; };
  const all = Array.from({ length: spines }, (_, i) => i);
  return `<path d="M${x} ${y} ${all.map(i => `L${at(i, long)}${i < spines - 1 ? ` L${at(i + 0.5, long * 0.66)}` : ''}`).join(' ')}Z" fill="${color}" ${pen(2.4)}/><path d="${all.map(i => `M${at(i, long * 0.3)} L${at(i, long * 0.92)}`).join(' ')}" ${thin(stripe, 2.8)} stroke-dasharray="7 6"/>`;
};

const WING = (skin: string, rib: string): string => `<path d="M22 -5 C16 -36 -16 -66 -56 -73 C-53 -64 -56 -60 -63 -56 C-52 -51 -51 -45 -56 -39 C-43 -37 -40 -31 -43 -24 C-26 -22 -10 -10 6 4Z" fill="${skin}" ${pen(2.6)}/><path d="M12 -8 C0 -32 -22 -52 -46 -64 M8 -6 C-6 -26 -26 -40 -50 -53 M4 -3 C-10 -18 -28 -28 -46 -36" ${thin(rib, 2.4)}/>`;

export const FISH_PARTS: Record<string, Part> = {
  eye: part([-12, -12, 24, 24], [0, 0], `<circle r="8.6" fill="#fff" ${pen(2.4)}/><circle cx="2" r="4.8" fill="${INK}"/><circle cx="3.7" cy="-2" r="1.8" fill="#fff"/>`),
  wink: part([-12, -12, 24, 24], [0, 0], `<path d="M-8 -1 Q0 7 8 -1" ${thin(INK, 3.2)}/>`),

  // ------------------------------------------------------------- the Shallows
  'anchovy-tail': part([-88, -22, 40, 44], [-52, 0], `<path d="M-49 0 C-60 -4 -66 -15 -82 -18 C-75 -7 -75 7 -82 18 C-66 15 -60 4 -49 0Z" fill="#6f93bd" ${pen(2.6)}/><path d="M-60 -3 L-72 -11 M-60 3 L-72 11" ${thin('#c5d9ec', 2.2)}/>`),
  'anchovy-body': part([-60, -30, 130, 54], [0, 0], `${fade('a', [[0, '#4f77a8'], [0.4, '#7ea4cc'], [0.54, '#eef6f8'], [1, '#ffffff']])}
    <path d="M-14 -14 L-4 -26 L8 -15Z" fill="#6f93bd" ${pen(2.4)}/><path d="M-22 11 l-8 7 l-2 -9 M10 14 l-7 7 l-3 -8" fill="#c5d9ec" ${pen(2)}/>
    <path d="M64 1 C52 -14 14 -19 -16 -14 C-36 -11 -48 -4 -55 0 C-46 6 -34 11 -14 14 C16 18 50 14 64 1Z" fill="url(#a)" ${pen(3)}/>
    <path d="M-44 -2 Q-4 -8 26 -4" ${thin('#ffffff', 4)}/><path d="M-36 4 h5 M-24 5 h5 M-12 6 h5 M0 6 h5 M12 6 h5" ${thin('#a9c3d8', 2.4)}/>
    <path d="M27 -13 Q21 0 27 12" ${thin(INK, 2, 'opacity=".6"')}/><path d="M61 4 Q54 9 47 6" ${thin(INK, 2.4)}/>${cheek(36, 7, 4.5)}`),
  'anchovy-fin': part([-6, -2, 28, 22], [16, 3], `<path d="M19 2 C8 2 -2 9 -2 15 C6 17 17 12 21 6Z" fill="#9fbddb" ${pen(2.3)}/>`),

  /** Its legs. */
  'crab-tail': part([-72, 0, 144, 54], [0, 12], `${[[11, INK], [5.6, '#e8703a']].map(([w, c]) => `<path d="M-34 12 C-50 8 -60 18 -63 34 M-31 18 C-43 18 -50 30 -49 43 M-22 22 C-31 26 -35 36 -32 46 M34 12 C50 8 60 18 63 34 M31 18 C43 18 50 30 49 43 M22 22 C31 26 35 36 32 46" ${thin(`${c}`, +w)}/>`).join('')}`),
  'crab-body': part([-54, -56, 108, 90], [0, 0], `${fade('x', [[0, '#f59a4e'], [0.6, '#e8703a'], [1, '#c9512a']])}<path d="M-14 -26 L-16 -42 M14 -26 L16 -42" ${thin(INK, 9.4)}/><path d="M-14 -26 L-16 -42 M14 -26 L16 -42" ${thin('#f59a4e', 4.6)}/>
    <path d="M-48 2 C-50 -20 -28 -32 0 -32 C28 -32 50 -20 48 2 C44 22 24 29 0 29 C-24 29 -44 22 -48 2Z" fill="url(#x)" ${pen(3.2)}/><path d="M-32 16 C-16 24 16 24 32 16 C22 26 -22 26 -32 16Z" fill="#fbe3c0"/>
    <path d="M-34 -12 Q-24 -23 -10 -25" ${thin('#ffd0a0', 4)}/><circle cx="12" cy="-19" r="3.6" fill="#ffd0a0" opacity=".8"/><circle cx="24" cy="-13" r="2.8" fill="#ffd0a0" opacity=".8"/><circle cx="28" cy="-4" r="2" fill="#ffd0a0" opacity=".8"/>
    <path d="M-10 1 Q0 12 10 1" ${thin(INK, 2.8)}/>${cheek(-24, 3, 6.5)}${cheek(24, 3, 6.5)}`),
  /** One claw. Mirrored for the other side. */
  'crab-fin': part([30, -66, 64, 82], [40, 6], `<path d="M40 7 C54 9 62 0 65 -12" ${thin(INK, 15)}/><path d="M40 7 C54 9 62 0 65 -12" ${thin('#e8703a', 9)}/><path d="M54 -12 C44 -32 54 -56 76 -62 C71 -52 70 -46 72 -38 C76 -47 82 -52 89 -52 C94 -32 84 -10 68 -6 C62 -5 57 -7 54 -12Z" fill="#f28243" ${pen(3)}/><path d="M60 -24 C58 -36 62 -44 68 -50" ${thin('#ffd0a0', 3.4)}/>`),

  'clownfish-tail': part([-84, -34, 52, 68], [-42, 0], `<path d="M-38 0 C-50 -8 -56 -28 -72 -28 C-84 -26 -80 -10 -76 0 C-80 10 -84 26 -72 28 C-56 28 -50 8 -38 0Z" fill="#e9b04a" ${pen(2.8)}/><path d="M-54 -6 L-68 -16 M-54 0 L-70 0 M-54 6 L-68 16" ${thin('#b97a22', 2.4)}/>`),
  'clownfish-body': part([-56, -56, 124, 104], [0, 0], `${fade('b', [[0, '#8d2f46'], [0.6, '#b8475a'], [1, '#d56a6c']])}<clipPath id="bc"><path d="M52 3 C48 -26 18 -37 -8 -34 C-32 -30 -46 -14 -48 0 C-46 16 -32 30 -8 33 C18 36 48 30 52 3Z"/></clipPath>
    <path d="M-34 -24 C-30 -46 -14 -52 -6 -44 C2 -54 18 -50 24 -30Z" fill="#e9b04a" ${pen(2.6)}/><path d="M-18 30 C-20 42 -8 46 4 34Z" fill="#e9b04a" ${pen(2.4)}/>
    <path d="M52 3 C48 -26 18 -37 -8 -34 C-32 -30 -46 -14 -48 0 C-46 16 -32 30 -8 33 C18 36 48 30 52 3Z" fill="url(#b)"/>
    <g clip-path="url(#bc)"><path d="M-40 -40 Q-28 0 -40 40 L-26 40 Q-14 0 -26 -40Z M-10 -40 Q4 0 -10 40 L6 40 Q20 0 6 -40Z" fill="#fbe3a6" ${pen(2.4)}/></g>
    <path d="M52 3 C48 -26 18 -37 -8 -34 C-32 -30 -46 -14 -48 0 C-46 16 -32 30 -8 33 C18 36 48 30 52 3Z" fill="none" ${pen(3)}/>
    <path d="M46 14 Q38 22 30 17" ${thin(INK, 2.6)}/>${cheek(28, 12)}<circle cx="54" cy="2" r="8" fill="${P.coral}" ${pen(2.6)}/><circle cx="51.5" cy="-1" r="2.2" fill="#fff" opacity=".9"/>`),
  /** The ruff of a clown. */
  'clownfish-top': part([-2, -44, 32, 88], [16, 0], `<path d="M8 -36 C22 -38 24 -28 18 -26 C28 -24 28 -14 20 -13 C30 -10 30 0 21 1 C30 4 29 14 20 14 C27 18 26 28 17 26 C21 32 16 38 8 36 C14 20 16 -14 8 -36Z" fill="${P.foam}" ${pen(2.4)}/><path d="M14 -26 L18 -26 M16 -13 L20 -13 M17 1 L21 1 M16 14 L20 14 M14 26 L17 26" ${thin('#c9d8d2', 2)}/>`),
  'clownfish-fin': part([-20, 2, 32, 32], [6, 8], `<path d="M9 5 C-4 6 -16 16 -14 26 C-4 28 8 20 12 11Z" fill="#e9b04a" ${pen(2.4)}/><path d="M3 13 L-7 21" ${thin('#b97a22', 2)}/>`),

  'flyingfish-tail': part([-94, -34, 54, 78], [-48, 0], `<path d="M-46 0 C-57 -6 -64 -22 -82 -28 C-75 -13 -73 -5 -71 2 C-73 14 -80 27 -90 38 C-66 32 -55 10 -46 0Z" fill="#5673c4" ${pen(2.6)}/><path d="M-59 -5 L-73 -18 M-60 6 L-77 27" ${thin('#c3d2f5', 2.4)}/>`),
  'flyingfish-body': part([-60, -26, 128, 50], [0, 0], `${fade('y', [[0, '#3c55a8'], [0.42, '#7390dc'], [0.56, '#f3f3fb'], [1, '#ffffff']])}<path d="M-30 11 l-8 9 l-3 -11" fill="#c3d2f5" ${pen(2)}/>
    <path d="M62 1 C52 -14 16 -19 -14 -15 C-36 -12 -46 -4 -54 0 C-46 6 -34 12 -12 15 C18 19 50 14 62 1Z" fill="url(#y)" ${pen(3)}/><path d="M-40 -4 Q-6 -11 22 -8" ${thin('#c3d2f5', 3)}/><path d="M26 -13 Q20 0 26 13" ${thin(INK, 2, 'opacity=".6"')}/><path d="M59 5 Q52 11 45 7" ${thin(INK, 2.4)}/>${cheek(35, 8, 4.8)}`),
  /** The two wings, one in front of the body and one behind it. */
  'flyingfish-fin': part([-68, -78, 96, 88], [14, -2], `${WING('#dcebff', '#8fabe6')}`),
  'flyingfish-top': part([-30, -108, 66, 112], [16, -6], `<g transform="rotate(38 16 -6)">${WING('#a9c2f2', '#6d8bd2')}</g>`),

  'pufferfish-tail': part([-78, -22, 40, 44], [-44, 0], `<path d="M-40 0 C-50 -6 -56 -16 -70 -16 C-74 -6 -74 6 -70 16 C-56 16 -50 6 -40 0Z" fill="#e3b75c" ${pen(2.6)}/><path d="M-54 -4 L-66 -8 M-54 4 L-66 8" ${thin('#a8772c', 2.2)}/>`),
  'pufferfish-body': part([-54, -44, 116, 84], [0, 0], `${fade('p', [[0, '#c89a45'], [0.45, '#ecc978'], [0.62, '#fff6e2'], [1, '#ffffff']])}
    <path d="M-22 -28 l3 -11 l7 8 M-2 -32 l5 -10 l6 10 M18 -28 l8 -8 l2 11 M-30 24 l-4 9 l10 -4 M-6 30 l0 9 l9 -7 M16 27 l6 7 l5 -10" fill="#f7e7bd" ${pen(2.2)}/>
    <path d="M54 6 C52 -16 28 -31 0 -31 C-26 -31 -44 -16 -48 0 C-44 16 -26 29 0 30 C28 31 50 26 54 6Z" fill="url(#p)" ${pen(3)}/>
    <path d="M-30 -14 q4 -6 9 -2 q0 7 -7 7Z M-10 -22 q6 -5 10 1 q-2 7 -9 5Z M-14 -8 q6 -4 9 2 q-3 6 -9 3Z M8 -20 q6 -3 9 3 q-4 5 -9 1Z" fill="#a8772c" opacity=".8"/>
    <path d="M50 11 Q44 17 38 12 Q43 7 50 11Z" fill="${P.coral}" ${pen(2.2)}/>${cheek(30, 13)}`),
  'pufferfish-big': part([-74, -70, 148, 140], [0, 0], `<defs><radialGradient id="pb" cx=".45" cy=".3" r=".8"><stop offset="0" stop-color="#f5dc9a"/><stop offset=".45" stop-color="#ecc978"/><stop offset=".62" stop-color="#fff3da"/><stop offset="1" stop-color="#ffffff"/></radialGradient></defs>
    <path d="${Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * Math.PI * 2, at = (r: number, d: number): string => `${(Math.cos(a + d) * r).toFixed(1)} ${(Math.sin(a + d) * r).toFixed(1)}`; return `M${at(49, -0.13)} L${at(65, 0)} L${at(49, 0.13)}Z`; }).join('')}" fill="#f7e7bd" ${pen(2.4)}/>
    <circle r="52" fill="url(#pb)" ${pen(3.2)}/>
    <path d="M-34 -22 q6 -8 13 -2 q-1 9 -10 8Z M-10 -38 q8 -6 13 1 q-3 9 -12 6Z M14 -36 q8 -4 11 4 q-5 7 -11 2Z M-26 -2 q7 -5 11 2 q-4 7 -11 3Z" fill="#a8772c" opacity=".8"/>
    <path d="M44 12 Q36 20 29 13 Q36 5 44 12Z" fill="${P.coral}" ${pen(2.4)}/>${cheek(20, 16, 8)}<path d="M-20 34 q6 5 12 4 M4 38 q7 1 12 -3" ${thin('#e4d3ab', 3)}/>`),
  'pufferfish-fin': part([-18, -4, 28, 26], [4, 4], `<path d="M7 1 C-4 0 -14 8 -12 17 C-3 20 7 14 9 7Z" fill="#e3b75c" ${pen(2.3)}/>`),

  'moonjelly-tail': part([-44, -8, 88, 86], [0, 2], `<g ${thin(INK, 7.4)}><path d="M-30 4 C-40 22 -22 34 -32 54 M30 4 C40 22 22 34 32 54 M-11 6 C-20 26 -2 42 -12 68 M11 6 C20 26 2 42 12 68"/></g><g ${thin('#bcd9f4', 3.6)}><path d="M-30 4 C-40 22 -22 34 -32 54 M30 4 C40 22 22 34 32 54"/></g><g ${thin('#ffe9a8', 3.6)}><path d="M-11 6 C-20 26 -2 42 -12 68 M11 6 C20 26 2 42 12 68"/></g>`),
  'moonjelly-body': part([-56, -62, 112, 78], [0, 0], `<defs><radialGradient id="j" cx=".4" cy=".2" r=".9"><stop offset="0" stop-color="#ffffff"/><stop offset=".5" stop-color="#d3e8fb"/><stop offset="1" stop-color="#9cc3ea"/></radialGradient></defs>
    <path d="M-48 4 C-52 -34 -28 -56 0 -56 C28 -56 52 -34 48 4 C42 12 34 4 28 8 C20 14 14 5 6 9 C0 12 -4 12 -10 8 C-16 4 -22 13 -30 8 C-36 4 -42 12 -48 4Z" fill="url(#j)" ${pen(3)}/>
    <path d="M8 -48 C-8 -46 -14 -34 -6 -25 C2 -18 14 -22 16 -28 C6 -26 0 -36 8 -48Z" fill="#ffe08a" ${pen(2)}/>
    <path d="M-38 -14 C-36 -30 -28 -40 -18 -45" ${thin('#ffffff', 5)}/><path d="M-5 -2 Q0 3 5 -2" ${thin(INK, 2.6)}/>${cheek(-25, -3)}${cheek(25, -3)}`),

  // ----------------------------------------------------------------- the Reef
  'mackerel-tail': part([-92, -38, 56, 76], [-46, 0], `<path d="M-42 1 C-58 -5 -66 -27 -87 -32 C-77 -14 -77 14 -86 32 C-66 27 -58 8 -42 1Z" fill="#2c7f93" ${pen(2.8)}/><path d="M-55 -5 L-74 -21 M-55 6 L-74 21" ${thin('#8fd3d0', 2.6)}/>`),
  'mackerel-body': part([-58, -46, 130, 80], [0, 0], `${fade('m', [[0, '#1f7186'], [0.42, '#4fb0b4'], [0.56, '#f7efd9'], [1, '#fffaf0']])}<path d="M-14 -20 C-4 -40 12 -43 24 -38 C20 -30 24 -24 32 -20Z" fill="${P.coral}" ${pen(2.6)}/>
    <path d="M-24 -17 l-6 -8 l-5 10 M-36 -12 l-6 -7 l-4 9 M-26 17 l-6 8 l-5 -10 M-38 11 l-6 7 l-3 -9" fill="${P.sun}" ${pen(2)}/>
    <path d="M66 2 C54 -18 22 -28 -8 -23 C-30 -19 -42 -8 -50 -4 L-50 5 C-42 10 -24 23 2 24 C32 25 56 17 66 2Z" fill="url(#m)" ${pen(3)}/>
    <path d="M-34 -13 q7 5 3 11 M-22 -18 q8 7 3 15 M-9 -21 q9 8 3 18 M5 -22 q9 8 3 18 M18 -21 q7 7 3 14" ${thin('#164f62', 3.8)}/>
    <path d="M-30 -15 Q-4 -24 24 -18" ${thin('#a5e2dc', 2.4, 'opacity=".7"')}/>
    <path d="M27 -14 Q19 1 27 15" ${thin(INK, 2.2, 'opacity=".7"')}/><path d="M64 4 Q57 12 49 9" ${thin(INK, 2.6)}/>${cheek(36, 10)}`),
  'mackerel-fin': part([-10, -2, 38, 36], [18, 5], `<path d="M22 3 C8 4 -6 18 -5 28 C6 31 22 22 26 9Z" fill="${P.sun}" ${pen(2.6)}/><path d="M16 11 L4 23 M20 14 L12 24" ${thin('#d3932a', 2)}/>`),

  'parrotfish-tail': part([-98, -44, 60, 88], [-50, 0], `<path d="M-46 0 C-60 -8 -64 -36 -92 -38 C-82 -20 -80 -8 -80 0 C-80 8 -82 20 -92 38 C-64 36 -60 8 -46 0Z" fill="#f08aa0" ${pen(2.8)}/><path d="M-60 -9 L-80 -27 M-61 0 L-74 0 M-60 9 L-80 27" ${thin(P.sun, 3)}/>`),
  'parrotfish-body': part([-60, -58, 134, 104], [0, 0], `${fade('q', [[0, '#2fa39a'], [0.45, '#54c3a8'], [0.75, '#8fdcae'], [1, '#f4e38f']])}<clipPath id="qc"><path d="M58 4 C60 -20 36 -40 4 -38 C-26 -36 -46 -16 -54 -5 L-54 5 C-46 18 -26 34 2 35 C34 36 56 26 58 4Z"/></clipPath>
    <path d="M-36 -24 C-30 -50 6 -56 30 -36Z" fill="#f08aa0" ${pen(2.6)}/><path d="M-28 -32 L-24 -26 M-14 -41 L-10 -33 M2 -45 L4 -36" ${thin(P.sun, 2.8)}/><path d="M-22 32 C-18 42 0 44 8 34Z" fill="#f08aa0" ${pen(2.4)}/>
    <path d="M58 4 C60 -20 36 -40 4 -38 C-26 -36 -46 -16 -54 -5 L-54 5 C-46 18 -26 34 2 35 C34 36 56 26 58 4Z" fill="url(#q)" ${pen(3)}/>
    <g clip-path="url(#qc)"><path d="M-40 -12 q6 6 0 12 q6 6 0 12 M-26 -20 q7 7 0 13 q7 7 0 13 q7 7 0 13 M-11 -26 q8 7 0 14 q8 7 0 14 q8 7 0 14 q7 7 0 12" ${thin('#1f7f7c', 2.6, 'opacity=".6"')}/><path d="M58 -12 C44 -12 34 -16 26 -24" ${thin('#f08aa0', 5)}/><path d="M56 16 C44 20 32 20 24 14" ${thin('#f08aa0', 5)}/></g>
    <path d="M12 -22 Q4 0 12 22" ${thin(INK, 2.2, 'opacity=".6"')}/><path d="M53 -9 C66 -8 72 0 68 6 C62 7 56 5 52 3Z" fill="#fff3d2" ${pen(2.6)}/>${cheek(30, 11)}`),
  /** The lower half of the beak. */
  'parrotfish-top': part([44, -2, 28, 24], [50, 6], `<path d="M51 4 C57 6 62 7 66 7 C66 14 58 19 50 16Z" fill="#fbe3b0" ${pen(2.6)}/>`),
  'parrotfish-fin': part([-26, -4, 40, 34], [6, 4], `<path d="M10 0 C-6 0 -22 10 -20 22 C-6 26 10 16 13 7Z" fill="${P.sun}" ${pen(2.5)}/><path d="M2 8 L-12 17 M6 12 L-3 20" ${thin('#d3932a', 2)}/>`),

  'lionfish-tail': part([-94, -38, 56, 76], [-46, 0], `${fan(-42, 0, 142, 218, 5, 46, '#f3c9b4', '#a63f46')}`),
  /** The mane. */
  'lionfish-top': part([-66, -88, 116, 78], [0, -16], `${fan(0, -14, -160, -38, 8, 64, '#e58a78', '#fff1de')}`),
  'lionfish-body': part([-58, -44, 124, 90], [0, 0], `<clipPath id="ic"><path d="M58 5 C52 -19 28 -33 2 -31 C-22 -29 -38 -14 -50 -5 L-50 6 C-38 15 -22 29 2 31 C30 32 52 25 58 5Z"/></clipPath><path d="M-20 26 L-26 40 L-8 31Z" fill="#e58a78" ${pen(2.3)}/>
    <path d="M58 5 C52 -19 28 -33 2 -31 C-22 -29 -38 -14 -50 -5 L-50 6 C-38 15 -22 29 2 31 C30 32 52 25 58 5Z" fill="#fff1de"/>
    <g clip-path="url(#ic)"><path d="M-44 -40 Q-34 0 -44 40 M-30 -40 Q-19 0 -30 40 M-14 -40 Q-2 0 -14 40 M3 -40 Q15 0 3 40" ${thin('#b8464a', 7)}/><path d="M-22 -40 Q-11 0 -22 40 M-5 -40 Q7 0 -5 40 M44 -30 C36 -20 38 -2 50 22" ${thin('#dc7a6c', 3)}/></g>
    <path d="M58 5 C52 -19 28 -33 2 -31 C-22 -29 -38 -14 -50 -5 L-50 6 C-38 15 -22 29 2 31 C30 32 52 25 58 5Z" fill="none" ${pen(3)}/>
    <path d="M30 -28 C32 -36 38 -40 45 -40 C42 -35 41 -30 40 -24Z" fill="#e58a78" ${pen(2.2)}/><path d="M54 13 Q46 21 38 15" ${thin(INK, 2.6)}/><path d="M50 21 q3 6 0 12 M42 24 q2 6 -1 11" ${thin(INK, 2.4)}/>${cheek(29, 12)}`),
  'lionfish-fin': part([-50, 0, 62, 60], [6, 7], `${fan(8, 8, 88, 178, 6, 48, '#f3c9b4', '#a63f46')}`),

  'octopus-tail': part([-66, -6, 132, 78], [0, 6], `<g ${thin(INK, 18)}><path d="M-30 6 C-38 26 -58 24 -54 44 C-52 54 -42 54 -42 46 M30 6 C38 26 58 24 54 44 C52 54 42 54 42 46 M-13 10 C-16 32 -30 38 -24 56 C-21 64 -11 62 -13 54 M13 10 C16 32 30 38 24 56 C21 64 11 62 13 54"/></g><g ${thin('#8a68b4', 12.4)}><path d="M-30 6 C-38 26 -58 24 -54 44 C-52 54 -42 54 -42 46 M30 6 C38 26 58 24 54 44 C52 54 42 54 42 46 M-13 10 C-16 32 -30 38 -24 56 C-21 64 -11 62 -13 54 M13 10 C16 32 30 38 24 56 C21 64 11 62 13 54"/></g><g fill="#e8d3f2"><circle cx="-46" cy="28" r="2.6"/><circle cx="-52" cy="38" r="2.6"/><circle cx="46" cy="28" r="2.6"/><circle cx="52" cy="38" r="2.6"/><circle cx="-19" cy="34" r="2.6"/><circle cx="-25" cy="45" r="2.6"/><circle cx="19" cy="34" r="2.6"/><circle cx="25" cy="45" r="2.6"/></g>`),
  'octopus-body': part([-52, -76, 104, 98], [0, 0], `<defs><radialGradient id="o" cx=".4" cy=".25" r=".85"><stop offset="0" stop-color="#c3a3e0"/><stop offset=".5" stop-color="#9a78c4"/><stop offset="1" stop-color="#7c59a6"/></radialGradient></defs>
    <path d="M-38 10 C-34 -2 -46 -14 -45 -34 C-44 -58 -22 -70 0 -70 C22 -70 44 -58 45 -34 C46 -14 34 -2 38 10 C26 20 -26 20 -38 10Z" fill="url(#o)" ${pen(3.2)}/>
    <circle cx="-20" cy="-54" r="5" fill="#e8d3f2" opacity=".7"/><circle cx="-6" cy="-61" r="3.4" fill="#e8d3f2" opacity=".7"/><circle cx="26" cy="-48" r="4" fill="#e8d3f2" opacity=".5"/><circle cx="-34" cy="-40" r="3" fill="#e8d3f2" opacity=".6"/>
    <path d="M-7 -8 Q0 0 7 -8" ${thin(INK, 2.8)}/>${cheek(-27, -9, 6.5)}${cheek(27, -9, 6.5)}`),
  /** The arm that waves. */
  'octopus-top': part([26, -58, 52, 74], [36, 6], `<path d="M36 6 C56 6 62 -10 58 -26 C55 -40 66 -46 68 -36" ${thin(INK, 18)}/><path d="M36 6 C56 6 62 -10 58 -26 C55 -40 66 -46 68 -36" ${thin('#9a78c4', 12.4)}/><circle cx="54" cy="-4" r="2.6" fill="#e8d3f2"/><circle cx="56" cy="-16" r="2.6" fill="#e8d3f2"/><circle cx="57" cy="-28" r="2.6" fill="#e8d3f2"/>`),

  'turtle-tail': part([-78, 6, 64, 48], [-36, 16], `<path d="M-46 14 L-72 25 L-46 25Z" fill="#6cb48c" ${pen(2.6)}/><path d="M-32 16 C-46 24 -62 38 -56 46 C-40 50 -22 36 -18 22Z" fill="#6cb48c" ${pen(2.8)}/><path d="M-36 28 L-47 39" ${thin('#3f8262', 2.4)}/>`),
  /** Its head goes into the shell. */
  'turtle-top': part([30, -36, 70, 62], [44, 8], `<path d="M36 18 C44 6 46 -8 54 -18 C64 -34 92 -32 95 -13 C97 3 84 11 73 11 C65 12 58 20 50 23Z" fill="#7cc49a" ${pen(3)}/><path d="M58 -23 q5 -5 10 -4 M56 -12 q3 -4 6 -4" ${thin('#3f8262', 3)}/><path d="M94 -5 Q86 5 77 1" ${thin(INK, 2.6)}/>${cheek(70, 2, 5)}`),
  'turtle-body': part([-64, -50, 128, 80], [0, 0], `${fade('t', [[0, '#c98d4a'], [1, '#8d5a30']])}<path d="M-52 12 C-50 -24 -26 -45 2 -45 C32 -45 52 -22 54 10 C34 20 -34 22 -52 12Z" fill="url(#t)" ${pen(3.2)}/>
    <path d="M-14 -30 L10 -32 L20 -14 L8 2 L-14 3 L-25 -13Z" fill="#e0aa62" ${pen(2.4)}/><path d="M-25 -13 L-45 -10 M-14 3 L-20 15 M8 2 L14 14 M20 -14 L46 -14 M10 -32 L16 -43 M-14 -30 L-20 -40" ${thin(INK, 2.4)}/><path d="M-9 -24 L5 -25" ${thin('#f6d49a', 3.6)}/>
    <path d="M-58 8 C-30 21 36 19 58 5 C63 14 54 20 42 22 C12 28 -30 28 -50 21 C-59 18 -61 13 -58 8Z" fill="#f4dfa4" ${pen(2.8)}/>`),
  'turtle-fin': part([-24, 6, 62, 58], [24, 16], `<path d="M34 14 C32 32 16 54 -10 60 C-20 60 -18 52 -10 45 C2 34 6 22 13 14Z" fill="#7cc49a" ${pen(2.8)}/><path d="M20 25 q-3 5 -7 8 M10 38 q-5 5 -9 7" ${thin('#3f8262', 3.4)}/>`),

  'seahorse-tail': part([-34, 24, 56, 56], [2, 30], `<path d="M4 26 C8 48 -2 66 -16 64 C-28 60 -24 46 -14 48 C-9 50 -11 56 -15 55" ${thin(INK, 17)}/><path d="M4 26 C8 48 -2 66 -16 64 C-28 60 -24 46 -14 48 C-9 50 -11 56 -15 55" ${thin('#4fb39b', 11)}/><path d="M0 40 l10 3 M-4 52 l9 6" ${thin('#2c8a77', 2.4)}/>`),
  'seahorse-body': part([-40, -62, 92, 104], [0, 0], `${fade('s', [[0, '#6fd0b2'], [1, '#3fa18c']])}
    <path d="M-20 -6 C-34 -12 -36 8 -22 14 C-32 18 -28 30 -16 26Z" fill="#f7d774" ${pen(2.4)}/><path d="M-20 0 L-27 0 M-20 8 L-27 9 M-18 18 L-24 21" ${thin('#d3932a', 2)}/>
    <path d="M-8 -52 C-26 -48 -26 -28 -12 -22 C-24 -8 -24 20 -6 36 C2 40 12 38 14 30 C26 12 24 -8 14 -20 C20 -22 24 -26 26 -30 L44 -28 C48 -30 48 -38 44 -40 L26 -42 C20 -54 4 -58 -8 -52Z" fill="url(#s)" ${pen(3)}/>
    <path d="M4 -14 C16 -2 18 14 8 32" ${thin('#fbf0c4', 9)}/><path d="M3 -8 L15 -11 M6 1 L18 0 M7 11 L18 12 M5 21 L14 24" ${thin('#2c8a77', 2.4)}/>
    <path d="M-20 -40 l-8 -4 l5 8 M-22 -30 l-8 0 l7 6" fill="#f7d774" ${pen(2)}/><circle cx="45" cy="-34" r="2.6" fill="${INK}"/>${cheek(14, -27, 5)}`),
  'seahorse-top': part([-30, -84, 44, 36], [-6, -52], `<path d="M-22 -54 L-26 -76 L-14 -66 L-6 -80 L2 -66 L13 -77 L10 -54 Q-6 -48 -22 -54Z" fill="${P.sun}" ${pen(2.6)}/><circle cx="-6" cy="-60" r="3.4" fill="${P.coral}" ${pen(1.6)}/><circle cx="-16" cy="-59" r="2.2" fill="#6fd0b2"/><circle cx="4" cy="-59" r="2.2" fill="#6fd0b2"/><path d="M-21 -70 l1 8" ${thin('#fff0b8', 2.4)}/>`),
  'seahorse-fin': part([-22, -12, 24, 26], [-2, 0], `<path d="M0 -8 C-12 -8 -20 0 -17 9 C-8 12 0 8 1 2Z" fill="#f7d774" ${pen(2.2)}/>`),

  // ----------------------------------------------------------------- the Deep
  'snapper-tail': part([-96, -42, 58, 84], [-50, 0], `<path d="M-46 0 C-58 -6 -66 -32 -90 -36 C-78 -16 -76 -6 -76 0 C-76 6 -78 16 -90 36 C-66 32 -58 6 -46 0Z" fill="#c9414c" ${pen(2.8)}/><path d="M-60 -7 L-78 -24 M-60 7 L-78 24" ${thin('#f6a08e', 2.8)}/>`),
  'snapper-body': part([-60, -62, 134, 100], [0, 0], `${fade('n', [[0, '#c9414c'], [0.5, '#ea6f66'], [0.72, '#fbc4b0'], [1, '#fff1e4']])}
    <path d="M-34 -20 L-30 -40 L-20 -33 L-13 -50 L-3 -39 L6 -55 L15 -39 L25 -48 L30 -28Z" fill="#e2574f" ${pen(2.6)}/><path d="M-26 24 L-20 34 L-8 28Z" fill="#e2574f" ${pen(2.3)}/>
    <path d="M62 8 C56 -20 34 -34 8 -34 C-22 -34 -44 -14 -54 -5 L-54 5 C-44 16 -24 29 4 30 C34 31 56 24 62 8Z" fill="url(#n)" ${pen(3)}/>
    <path d="M-34 -6 h8 M-22 -14 h8 M-22 2 h8 M-8 -20 h8 M-8 -5 h8 M-8 9 h8" ${thin('#a83340', 2.8, 'opacity=".6"')}/>
    <path d="M18 -20 Q10 0 18 18" ${thin(INK, 2.2, 'opacity=".65"')}/><path d="M62 8 L48 10" ${thin(INK, 2.8)}/><path d="M59 9 l-3 6 l-4 -5" fill="#fff" ${pen(1.8)}/><path d="M30 -23 L44 -16" ${thin(INK, 3.4)}/>${cheek(34, 13)}`),
  'snapper-top': part([26, 6, 40, 26], [32, 14], `<path d="M62 9 C60 20 48 30 28 27 C34 23 36 18 38 12 C46 14 54 12 62 9Z" fill="#fff1e4" ${pen(2.6)}/><path d="M52 12 l2.5 -5.5 l4 4" fill="#fff" ${pen(1.7)}/>`),
  'snapper-fin': part([-22, 0, 40, 32], [10, 6], `<path d="M14 3 C-2 2 -18 14 -15 24 C-2 28 14 19 17 10Z" fill="#c9414c" ${pen(2.5)}/><path d="M6 11 L-7 19" ${thin('#f6a08e', 2.2)}/>`),

  'grouper-tail': part([-112, -42, 58, 84], [-62, 0], `<path d="M-56 0 C-68 -12 -74 -36 -94 -36 C-108 -30 -106 -12 -104 0 C-106 12 -108 30 -94 36 C-74 36 -68 12 -56 0Z" fill="#7d8b5c" ${pen(3)}/><path d="M-72 -10 L-92 -24 M-74 0 L-96 0 M-72 10 L-92 24" ${thin('#54623d', 3)}/>`),
  'grouper-body': part([-72, -70, 162, 126], [0, 0], `${fade('g', [[0, '#6b7a4c'], [0.5, '#96a26c'], [0.8, '#d9d3a0'], [1, '#f2e8c4']])}
    <path d="M-52 -28 C-48 -52 -36 -56 -30 -44 C-26 -62 -12 -64 -6 -50 C0 -64 14 -62 18 -48 C26 -56 38 -50 40 -34Z" fill="#7d8b5c" ${pen(2.8)}/><path d="M-30 40 C-28 52 -8 54 0 44Z" fill="#7d8b5c" ${pen(2.6)}/>
    <path d="M72 10 C74 -22 44 -48 4 -47 C-34 -46 -58 -22 -66 -8 L-66 8 C-58 24 -34 44 2 45 C44 46 70 36 72 10Z" fill="url(#g)" ${pen(3.4)}/>
    <path d="M-46 -10 q8 -8 14 0 q-2 9 -12 7Z M-26 -28 q10 -7 16 2 q-4 9 -15 5Z M-22 -4 q8 -7 14 1 q-3 9 -13 6Z M2 -34 q9 -6 14 2 q-4 8 -13 4Z M-36 14 q7 -6 12 1 q-3 7 -11 5Z M-8 18 q7 -5 12 2 q-4 7 -11 3Z" fill="#54623d" opacity=".5"/>
    <path d="M10 -28 Q0 2 10 28" ${thin(INK, 2.4, 'opacity=".6"')}/>
    <path d="M56 8 C70 0 84 4 82 12 C80 18 66 18 56 16Z" fill="#f0968a" ${pen(2.8)}/><path d="M54 17 C66 18 80 20 78 27 C74 34 58 32 50 26Z" fill="#e47c74" ${pen(2.8)}/>
    <path d="M20 -26 Q34 -30 48 -17" ${thin(INK, 4.6)}/>${cheek(36, 14, 7)}`),
  'grouper-fin': part([-32, 0, 48, 40], [8, 8], `<path d="M12 4 C-8 4 -28 18 -24 31 C-8 36 12 24 16 12Z" fill="#7d8b5c" ${pen(2.7)}/><path d="M2 14 L-14 25 M7 18 L-4 28" ${thin('#54623d', 2.4)}/>`),

  'anglerfish-tail': part([-94, -34, 50, 68], [-50, 0], `<path d="M-46 0 C-56 -8 -62 -26 -80 -30 C-90 -24 -84 -8 -88 0 C-84 8 -90 24 -80 30 C-62 26 -56 8 -46 0Z" fill="#7a4d63" ${pen(2.8)}/><path d="M-60 -6 L-76 -18 M-62 0 L-80 0 M-60 6 L-76 18" ${thin('#c08ea0', 2.6)}/>`),
  /** The lamp on its rod. */
  'anglerfish-top': part([-2, -90, 82, 58], [6, -38], `<path d="M6 -38 C6 -70 34 -86 56 -64" ${thin(INK, 7)}/><path d="M6 -38 C6 -70 34 -86 56 -64" ${thin('#a87087', 2.8)}/><circle cx="60" cy="-54" r="17" fill="#ffe08a" opacity=".38"/><circle cx="60" cy="-54" r="10" fill="#ffe08a" ${pen(2.6)}/><circle cx="57" cy="-57" r="3.6" fill="#fffbe6"/>`),
  'anglerfish-body': part([-60, -56, 132, 108], [0, 0], `${fade('h', [[0, '#5f3b50'], [0.55, '#94607a'], [1, '#d6a9a4']])}<path d="M-30 -32 L-28 -50 L-16 -42 L-8 -53 L0 -40Z" fill="#7a4d63" ${pen(2.5)}/>
    <path d="M52 -8 C46 -32 22 -45 -4 -43 C-32 -41 -46 -20 -54 -5 L-54 6 C-44 26 -24 44 6 45 C40 46 66 36 66 14 C62 4 58 -2 52 -8Z" fill="url(#h)" ${pen(3.3)}/>
    <path d="M52 -6 C38 -4 20 2 8 16 C22 34 50 36 63 18 C62 8 58 0 52 -6Z" fill="#3b1c2b" ${pen(2.8)}/><path d="M24 24 C34 31 50 29 57 21 C48 15 34 16 24 24Z" fill="${P.coral}"/>
    <path d="M14 10 l5 10 l5 -15Z M27 3 l6 12 l5 -16Z M42 -3 l6 12 l4 -14Z M20 27 l5 -10 l6 14Z M36 32 l5 -12 l7 11Z M52 28 l4 -11 l5 5Z" fill="#fffdf0" ${pen(1.8)}/>
    <path d="M-34 -10 q5 -5 9 0 M-24 8 q5 -5 9 0 M-34 14 q4 -4 8 0 M-14 -22 q5 -5 9 0" ${thin('#5f3b50', 3)}/><path d="M8 -31 L29 -25" ${thin(INK, 4)}/>`),
  'anglerfish-fin': part([-36, 6, 38, 34], [-4, 14], `<path d="M0 11 C-14 9 -32 18 -32 30 C-22 38 -4 30 0 20Z" fill="#7a4d63" ${pen(2.6)}/><path d="M-8 18 L-22 26" ${thin('#c08ea0', 2.4)}/>`),

  'hammerhead-tail': part([-110, -54, 56, 90], [-62, 0], `<path d="M-58 0 C-71 -12 -78 -40 -106 -50 C-93 -27 -89 -10 -85 2 C-87 13 -91 22 -99 32 C-78 28 -69 10 -58 0Z" fill="#5d7688" ${pen(2.8)}/><path d="M-71 -9 L-92 -34 M-73 7 L-86 21" ${thin('#b7cad6', 2.6)}/>`),
  /** The eyes sit at the two ends of the hammer. When it stands up, it looks at us. */
  'hammerhead-body': part([-72, -64, 152, 122], [0, 0], `${fade('d', [[0, '#5d7688'], [0.5, '#8ba4b4'], [0.68, '#eef4f6'], [1, '#ffffff']])}<path d="M-14 -18 C-12 -36 -18 -50 -28 -58 C-4 -56 16 -40 22 -18Z" fill="#5d7688" ${pen(2.7)}/><path d="M-6 -44 C2 -38 8 -30 11 -22" ${thin('#b7cad6', 2.4)}/><path d="M-34 14 L-44 25 L-24 18Z" fill="#5d7688" ${pen(2.3)}/>
    <path d="M50 -15 C22 -25 -22 -22 -66 -4 L-66 4 C-32 16 14 25 50 16Z" fill="url(#d)" ${pen(3)}/><path d="M-50 -5 Q-16 -16 18 -14" ${thin('#b7cad6', 3)}/><path d="M24 -10 Q19 0 24 10 M16 -11 Q11 0 16 11 M8 -11 Q3 0 8 11" ${thin(INK, 2.4, 'opacity=".6"')}/>
    <path d="M40 -13 C44 -25 44 -38 48 -48 C54 -57 72 -55 73 -43 C70 -20 70 20 74 44 C73 55 55 58 49 49 C44 38 44 26 40 14 C38 5 38 -4 40 -13Z" fill="#8ba4b4" ${pen(3.2)}/><path d="M66 -30 C63 -10 63 10 66 31" ${thin('#c9d8e1', 4)}/>
    <path d="M52 -12 Q39 0 52 12" ${thin(INK, 2.8)}/><path d="M48 -8 l5 2 l-6 3 M45 -1 l6 2 l-5 3" fill="#fff" ${pen(1.6)}/><ellipse cx="53" cy="-22" rx="3.6" ry="5.6" fill="${P.coral}" opacity=".55"/><ellipse cx="53" cy="22" rx="3.6" ry="5.6" fill="${P.coral}" opacity=".55"/>`),
  'hammerhead-fin': part([-26, 4, 54, 50], [12, 10], `<path d="M20 9 C2 12 -18 32 -21 49 C-4 48 18 34 25 16Z" fill="#6f8a9c" ${pen(2.7)}/><path d="M12 19 L-10 38" ${thin('#b7cad6', 2.6)}/>`),

  'swordfish-tail': part([-114, -50, 56, 100], [-66, 0], `<path d="M-62 0 C-74 -10 -78 -38 -106 -44 C-92 -22 -90 -8 -90 0 C-90 8 -92 22 -106 44 C-78 38 -74 10 -62 0Z" fill="#2f4f78" ${pen(2.8)}/><path d="M-76 -9 L-94 -30 M-76 9 L-94 30" ${thin('#8fb0d6', 2.6)}/>`),
  'swordfish-body': part([-74, -66, 214, 100], [0, 0], `${fade('w', [[0, '#2b4a72'], [0.45, '#4a77a8'], [0.58, '#dfeaf2'], [1, '#ffffff']])}
    <path d="M48 -2 L132 -7 C134 -6 134 -3 132 -2 L50 9Z" fill="#c8d8e4" ${pen(2.6)}/><path d="M62 -1 L118 -4" ${thin('#ffffff', 2.4)}/>
    <path d="M-8 -22 C-4 -44 2 -56 -6 -62 C14 -58 26 -40 32 -20Z" fill="#2f4f78" ${pen(2.6)}/><path d="M8 -50 C14 -42 18 -34 20 -24 M4 -40 C8 -34 10 -28 11 -23" ${thin('#8fb0d6', 2.2)}/><path d="M-30 18 C-34 28 -26 32 -14 21Z" fill="#2f4f78" ${pen(2.3)}/>
    <path d="M60 2 C50 -16 22 -26 -8 -23 C-36 -19 -54 -8 -70 -3 L-70 4 C-54 9 -34 20 0 22 C30 23 52 16 60 2Z" fill="url(#w)" ${pen(3)}/>
    <path d="M-50 -6 Q-10 -18 26 -14" ${thin('#8fb0d6', 2.8, 'opacity=".8"')}/><path d="M22 -14 Q14 1 22 15" ${thin(INK, 2.2, 'opacity=".65"')}/><path d="M56 7 Q48 14 41 10" ${thin(INK, 2.6)}/>${cheek(29, 10, 5)}`),
  'swordfish-fin': part([-24, 0, 42, 34], [12, 6], `<path d="M16 3 C-2 4 -20 20 -18 28 C-2 28 14 20 19 10Z" fill="#4a77a8" ${pen(2.5)}/><path d="M8 11 L-8 23" ${thin('#8fb0d6', 2.2)}/>`),

  'lanternray-tail': part([-16, 26, 48, 86], [0, 34], `<path d="M0 32 C-10 54 8 66 4 82" ${thin(INK, 8.4)}/><path d="M0 32 C-10 54 8 66 4 82" ${thin('#3b6388', 4)}/><circle cx="6" cy="92" r="13" fill="#ffd96b" ${pen(2.8)}/><circle cx="2" cy="88" r="5" fill="#fff7d6"/><path d="M-3 82 Q6 77 15 82" ${thin(INK, 3)}/>`),
  /** Mirrored for the other side. */
  'lanternray-fin': part([6, -44, 88, 86], [16, 0], `${fade('l', [[0, '#3f6d96'], [1, '#24435f']])}<path d="M14 -34 C40 -40 74 -20 88 4 C70 4 62 14 54 16 C40 20 34 34 12 36Z" fill="url(#l)" ${pen(3)}/><circle cx="36" cy="-16" r="4.4" fill="#ffe08a"/><circle cx="54" cy="-6" r="3.6" fill="#ffe08a"/><circle cx="70" cy="1" r="2.6" fill="#ffe08a"/><circle cx="36" cy="8" r="3" fill="#ffe08a"/>`),
  'lanternray-body': part([-36, -50, 72, 96], [0, 0], `${fade('k', [[0, '#4c7ea9'], [1, '#2b4d6d']])}<path d="M-14 -40 C-18 -48 -26 -46 -25 -36 C-32 -18 -30 14 -14 34 C-6 42 6 42 14 34 C30 14 32 -18 25 -36 C26 -46 18 -48 14 -40 C6 -43 -6 -43 -14 -40Z" fill="url(#k)" ${pen(3)}/><path d="M-17 4 C-14 24 14 24 17 4 C8 -2 -8 -2 -17 4Z" fill="#dcebf3"/><path d="M-9 7 Q0 15 9 7" ${thin(INK, 2.8)}/>${cheek(-19, 1, 5)}${cheek(19, 1, 5)}<circle cx="0" cy="-30" r="4.6" fill="#ffe08a"/><circle cx="-8" cy="27" r="2.6" fill="#ffe08a"/><circle cx="8" cy="27" r="2.6" fill="#ffe08a"/>`),

  // ----------------------------------------------------------- the Golden Koi
  'koi-tail': part([-132, -50, 92, 100], [-52, 0], `<path d="M-46 0 C-62 -10 -76 -44 -124 -42 C-108 -28 -114 -18 -98 -10 C-112 -4 -112 6 -98 10 C-114 18 -106 30 -122 44 C-76 42 -62 10 -46 0Z" fill="#ffd25a" ${pen(2.8)}/><path d="M-62 -8 C-76 -22 -90 -30 -106 -34 M-64 0 L-90 0 M-62 8 C-76 22 -90 30 -104 36" ${thin('#fff3c0', 3.4)}/>`),
  'koi-body': part([-64, -54, 146, 96], [0, 0], `${fade('c', [[0, '#f5a623'], [0.45, '#ffc93f'], [0.7, '#fff0b8'], [1, '#fffdf0']])}
    <path d="M-34 -22 C-30 -46 4 -52 26 -28Z" fill="#ffb52e" ${pen(2.6)}/><path d="M-24 -28 L-18 -24 M-8 -38 L-3 -28 M8 -38 L10 -28" ${thin('#fff3c0', 2.6)}/>
    <path d="M66 4 C58 -20 28 -32 -4 -29 C-32 -26 -48 -10 -58 -4 L-58 5 C-48 12 -30 27 0 28 C32 29 58 22 66 4Z" fill="url(#c)" ${pen(3.2)}/>
    <path d="M-42 -8 q10 -14 26 -10 q4 12 -8 18 q-12 4 -18 -8Z M-4 -24 q16 -4 24 4 q-2 12 -14 12 q-12 -4 -10 -16Z" fill="#f2785c" opacity=".85"/>
    <path d="M-30 12 q6 5 12 1 q6 5 12 1 q6 5 12 0" ${thin('#e59a1c', 2.6, 'opacity=".7"')}/>
    <path d="M22 -20 Q14 0 22 20" ${thin(INK, 2.2, 'opacity=".6"')}/><path d="M63 9 Q56 16 48 12" ${thin(INK, 2.6)}/><path d="M62 10 C70 12 74 18 73 26 M54 15 C58 20 58 26 55 32" ${thin(INK, 2.6)}/>
    <path d="M46 -32 l3 7 l8 1 l-6 5 l2 8 l-7 -4 l-7 4 l2 -8 l-6 -5 l8 -1Z" fill="#fffdf0" ${pen(1.8)}/>${cheek(35, 11)}`),
  'koi-fin': part([-34, 0, 54, 48], [12, 6], `<path d="M16 3 C-4 4 -32 22 -26 40 C-14 34 -6 40 2 32 C12 26 18 16 19 10Z" fill="#ffd25a" ${pen(2.6)}/><path d="M8 11 L-14 30 M12 15 L0 28" ${thin('#fff3c0', 2.8)}/>`),
};

const swim = (id: string, eyes: Doll['eyes'], size: number, frame: Doll['frame'], more: string[] = []): Doll => ({ order: [`${id}-tail`, `${id}-body`, 'eye', ...more, `${id}-fin`], eyes, size, lands: 'dive', frame, rest: -101 });

export const DOLLS: Record<Swimmer, Doll> = {
  anchovy: swim('anchovy', [[40, -3, 0.86]], 0.86, [-90, -40, 164, 78]),
  crab: { order: ['crab-tail', 'crab-left', 'crab-fin', 'crab-body', 'eye'], eyes: [[-16, -45, 0.95], [16, -45, 0.95]], size: 0.9, lands: 'sit', rest: -116, over: true, frame: [-98, -70, 196, 126] },
  clownfish: { order: ['clownfish-tail', 'clownfish-body', 'clownfish-top', 'eye', 'clownfish-fin'], eyes: [[35, -10, 1]], size: 0.92, lands: 'dive', rest: -104, frame: [-90, -60, 160, 112] },
  flyingfish: { order: ['flyingfish-tail', 'flyingfish-top', 'flyingfish-body', 'eye', 'flyingfish-fin'], eyes: [[39, -3, 0.92]], size: 0.98, lands: 'stand', rest: -118, frame: [-96, -108, 168, 150] },
  pufferfish: { order: ['pufferfish-tail', 'pufferfish-body', 'pufferfish-big', 'eye', 'pufferfish-fin'], eyes: [[31, -7, 1.12]], size: 0.95, lands: 'sit', rest: -122, frame: [-84, -56, 156, 108] },
  moonjelly: { order: ['moonjelly-tail', 'moonjelly-body', 'eye'], eyes: [[-14, -12, 0.8], [14, -12, 0.8]], size: 1, lands: 'sit', rest: -112, over: true, frame: [-68, -66, 136, 144] },
  mackerel: swim('mackerel', [[41, -4, 1]], 1, [-94, -48, 168, 86]),
  parrotfish: swim('parrotfish', [[31, -9, 1.05]], 1.06, [-100, -62, 178, 116], ['parrotfish-top']),
  lionfish: { order: ['lionfish-tail', 'lionfish-top', 'lionfish-body', 'eye', 'lionfish-fin'], eyes: [[34, -8, 1.05]], size: 1.02, lands: 'sit', rest: -122, frame: [-94, -84, 160, 146] },
  octopus: { order: ['octopus-top', 'octopus-tail', 'octopus-body', 'eye'], eyes: [[-14, -24, 1.15], [14, -24, 1.15]], size: 1, lands: 'sit', rest: -108, over: true, frame: [-72, -82, 152, 158] },
  turtle: { order: ['turtle-tail', 'turtle-top', 'eye', 'turtle-body', 'turtle-fin'], eyes: [[78, -13, 0.95]], size: 1.08, lands: 'sit', rest: -122, frame: [-80, -52, 182, 118] },
  seahorse: { order: ['seahorse-tail', 'seahorse-body', 'eye', 'seahorse-fin', 'seahorse-top'], eyes: [[9, -37, 0.95]], size: 1.05, lands: 'sit', rest: -120, frame: [-46, -90, 104, 174] },
  snapper: swim('snapper', [[37, -9, 1.02]], 1.12, [-98, -66, 176, 114], ['snapper-top']),
  grouper: { ...swim('grouper', [[36, -10, 1.15]], 1.3, [-114, -74, 206, 134]), rest: -126 },
  anglerfish: { order: ['anglerfish-tail', 'anglerfish-body', 'eye', 'anglerfish-fin', 'anglerfish-top'], eyes: [[18, -15, 1.05]], size: 1.16, lands: 'sit', rest: -126, frame: [-96, -92, 178, 144] },
  hammerhead: { ...swim('hammerhead', [[61, -41, 0.95], [61, 41, 0.95]], 1.26, [-112, -66, 192, 128]), lands: 'stand', rest: -122 },
  swordfish: { ...swim('swordfish', [[33, -4, 0.95]], 1.18, [-116, -70, 258, 124]), lands: 'stand', rest: -122 },
  lanternray: { order: ['lanternray-tail', 'lanternray-left', 'lanternray-fin', 'lanternray-body', 'eye'], eyes: [[-13, -14, 0.95], [13, -14, 0.95]], size: 1.12, lands: 'sit', rest: -124, over: true, frame: [-98, -54, 196, 162] },
  koi: swim('koi', [[42, -5, 1.05]], 1.3, [-134, -58, 216, 112]),
};

/** A whole fish as one picture, for the interface. */
const drawing = (id: Swimmer): string => {
  const { order, eyes, frame } = DOLLS[id];
  const inside = order.filter(k => k !== 'pufferfish-big').map(k => k === 'eye' ? eyes.map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})">${FISH_PARTS['eye'].svg}</g>`).join('') : k === `${id}-left` ? `<g transform="scale(-1 1)">${FISH_PARTS[`${id}-fin`].svg}</g>` : FISH_PARTS[k].svg).join('');
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${frame.join(' ')}" width="${frame[2] * 2}" height="${frame[3] * 2}">${inside}</svg>`)}`;
};
export const FISH_PICTURES = Object.fromEntries((Object.keys(DOLLS) as Swimmer[]).map(id => [id, drawing(id)])) as Record<Swimmer, string>;
