import { UpgradeId } from '../fishing-data';
import { INK, PAINT, Part, pen, thin } from './parts';

/** What the match brings: treasure, upgrades, lanterns, and the ground of the other two zones. */
const P = PAINT;

const clover = `<g ${pen(2.4)} fill="#5bb583"><path d="M0 0 C-10 -4 -20 -12 -14 -20 C-9 -25 -2 -21 0 -14 C2 -21 9 -25 14 -20 C20 -12 10 -4 0 0Z"/><path d="M0 0 C-4 10 -12 20 -20 14 C-25 9 -21 2 -14 0 C-21 -2 -25 -9 -20 -14 C-12 -20 -4 -10 0 0Z"/><path d="M0 0 C4 -10 12 -20 20 -14 C25 -9 21 -2 14 0 C21 2 25 9 20 14 C12 20 4 10 0 0Z"/><path d="M0 0 C10 4 20 12 14 20 C9 25 2 21 0 14 C-2 21 -9 25 -14 20 C-20 12 -10 4 0 0Z"/></g><path d="M-9 -13 L-3 -5 M9 -13 L3 -5 M-9 13 L-3 5 M9 13 L3 5" ${thin('#3b8f62', 2)}/>`;
const net = `<path d="M-22 44 L8 -16" ${thin(INK, 9)}/><path d="M-22 44 L8 -16" ${thin('#c08552', 4.8)}/><path d="M-6 -24 C-2 6 30 14 40 -8Z" fill="#fffdf7" opacity=".75"/><path d="M-6 -24 C-2 6 30 14 40 -8 M4 -20 C8 -4 20 4 32 2 M14 -16 C10 -6 8 0 8 4 M26 -12 C20 -2 18 4 18 7 M-3 -12 C10 -6 26 -2 38 -2" ${thin('#8fa7ad', 2)}/><path d="M-6 -24 C-2 6 30 14 40 -8" ${thin(INK, 2.4)}/><ellipse cx="17" cy="-16" rx="25" ry="9" transform="rotate(19 17 -16)" fill="none" stroke="${INK}" stroke-width="7.5"/><ellipse cx="17" cy="-16" rx="25" ry="9" transform="rotate(19 17 -16)" fill="none" stroke="${P.coral}" stroke-width="3.6"/>`;
const bait = `<path d="M-22 -8 L-19 20 Q0 26 19 20 L22 -8Z" fill="#8fc3d8" ${pen(2.8)}/><path d="M-20.5 2 Q0 9 20.5 2 L20 9 Q0 16 -20 9Z" fill="${P.sun}" ${pen(2)}/><ellipse cy="-8" rx="22" ry="7" fill="#5a3825" ${pen(2.6)}/><path d="M-8 -8 C-12 -22 -2 -24 -4 -34" ${thin(INK, 9.4)}/><path d="M-8 -8 C-12 -22 -2 -24 -4 -34" ${thin('#f0968a', 5)}/><path d="M7 -7 C14 -14 6 -20 13 -27" ${thin(INK, 9.4)}/><path d="M7 -7 C14 -14 6 -20 13 -27" ${thin('#f0968a', 5)}/><circle cx="-4.6" cy="-34" r="1.7" fill="${INK}"/><circle cx="12.6" cy="-27" r="1.7" fill="${INK}"/>`;
const spool = `<path d="M-20 -26 h40 v9 h-40Z M-20 17 h40 v9 h-40Z" fill="#c08552" ${pen(2.8)}/><path d="M-13 -17 h26 v34 h-26Z" fill="${P.sun}" ${pen(2.8)}/><path d="M-12 -11 L12 -7 M-12 -4 L12 0 M-12 3 L12 7 M-12 10 L12 14" ${thin('#c98a1f', 2.4)}/><path d="M12 9 C26 12 22 26 34 24" ${thin(INK, 5.4)}/><path d="M12 9 C26 12 22 26 34 24" ${thin(P.sun, 2.6)}/>`;
const mask = `<path d="M-14 -20 C-26 -44 -8 -48 -4 -26 M2 -22 C2 -48 22 -48 14 -22" ${thin(INK, 11)}/><path d="M-14 -20 C-26 -44 -8 -48 -4 -26" ${thin('#5fae6b', 5.4)}/><path d="M2 -22 C2 -48 22 -48 14 -22" ${thin(P.coral, 5.4)}/><path d="M-34 -14 C-18 -24 -6 -18 0 -13 C6 -18 18 -24 34 -14 C38 8 20 20 6 10 C2 7 -2 7 -6 10 C-20 20 -38 8 -34 -14Z" fill="#8d74c9" ${pen(3)}/><path d="M-26 -5 C-20 -12 -10 -10 -7 -2 C-13 5 -23 4 -26 -5Z M26 -5 C20 -12 10 -10 7 -2 C13 5 23 4 26 -5Z" fill="${P.foam}" ${pen(2.2)}/><circle cx="-16" cy="-3" r="3" fill="${INK}"/><circle cx="16" cy="-3" r="3" fill="${INK}"/>`;
const ring = `<path fill-rule="evenodd" d="M0 -34 A34 34 0 1 0 0 34 A34 34 0 1 0 0 -34Z M0 -14 A14 14 0 1 1 0 14 A14 14 0 1 1 0 -14Z" fill="${P.foam}" ${pen(3)}/>${[45, 135, 225, 315].map(a => `<path transform="rotate(${a})" d="M-10 -32.4 A34 34 0 0 1 10 -32.4 L4.4 -13.3 A14 14 0 0 0 -4.4 -13.3Z" fill="${P.coral}" ${pen(2.2)}/>`).join('')}`;
/** Middle at 0, 0. Used on the cards, and smaller on the boat. */
const TOOLS: Record<UpgradeId, string> = { line: spool, quick: bait, lucky: clover, net, trickster: mask, tough: ring };

export const EXTRAS: Record<string, Part> = {
  // On the boat, in boat coordinates.
  'boat-net': { box: [-136, -196, 112, 160], pivot: [-94, -52], svg: `<g transform="translate(-94 -112) scale(1.2)">${net.replace('M-22 44 L8 -16', 'M0 58 L8 -16').replace('M-22 44 L8 -16', 'M0 58 L8 -16')}</g>` },
  'boat-bait': { box: [16, -96, 40, 52], pivot: [36, -52], svg: `<g transform="translate(36 -64) scale(.72)">${bait}</g>` },
  /** On the hat. */
  'hat-clover': { box: [-52, -226, 34, 34], pivot: [-35, -209], svg: `<g transform="translate(-35 -209) scale(.62)">${clover}</g>` },
  'hat-mask': { box: [-18, -238, 50, 46], pivot: [8, -212], svg: `<g transform="translate(8 -212) scale(.6)">${mask}</g>` },
  /** On the outside of the hull. */
  'boat-ring': { box: [-12, -26, 56, 56], pivot: [16, 2], svg: `<g transform="translate(16 2) scale(.68)">${ring}</g>` },
  /** A lantern on the bow, lit in the Final Rush. */
  lantern: { box: [108, -152, 44, 70], pivot: [128, -92], svg: `<path d="M128 -90 L128 -104" ${thin(INK, 7)}/><path d="M128 -90 L128 -104" ${thin('#c08552', 3.4)}/><path d="M116 -106 h24 l-2 -28 h-20Z" fill="#fff0b0" ${pen(2.6)}/><path d="M128 -110 C122 -116 126 -121 128 -127 C131 -121 134 -116 128 -110Z" fill="${P.coral}"/><path d="M114 -134 Q128 -150 142 -134Z M114 -106 h28 v5 h-28Z" fill="${P.coral}" ${pen(2.6)}/>` },
  /** The streak. It burns behind the bow. */
  flame: { box: [-22, -56, 44, 60], pivot: [0, 0], svg: `<path d="M0 0 C-18 0 -20 -16 -13 -26 C-11 -20 -8 -18 -6 -18 C-10 -34 2 -42 0 -52 C14 -42 20 -28 17 -16 C16 -4 8 0 0 0Z" fill="${P.coral}" ${pen(2.8)}/><path d="M0 -3 C-9 -3 -9 -13 -4 -18 C-2 -14 0 -14 1 -14 C0 -22 4 -26 4 -30 C10 -22 12 -14 9 -8 C7 -4 4 -3 0 -3Z" fill="${P.sun}"/>` },

  'chest-back': { box: [-44, -62, 88, 50], pivot: [0, -28], svg: `<path d="M-34 -28 C-36 -54 36 -54 34 -28Z" fill="#a8683d" ${pen(3)}/><path d="M-24 -46 L-24 -30 M24 -46 L24 -30" ${thin(P.sun, 6)}/><path d="M-34 -28 h68" ${thin(INK, 3)}/>` },
  chest: { box: [-44, -44, 88, 52], pivot: [0, 0], svg: `<path d="M-30 -30 C-24 -44 -14 -38 -8 -42 C2 -46 8 -38 16 -42 C26 -42 30 -36 30 -28Z" fill="${P.sun}" ${pen(2.4)}/><circle cx="-12" cy="-34" r="5" fill="#ffe59a" ${pen(1.8)}/><circle cx="9" cy="-35" r="5" fill="#ffe59a" ${pen(1.8)}/><path d="M-34 -28 h68 l-3 30 h-62Z" fill="#b9794a" ${pen(3)}/><path d="M-33 -18 h66" ${thin('#6d4128', 2.4)}/><path d="M-24 -28 v30 M24 -28 v30" ${thin(P.sun, 6)}/><rect x="-7" y="-24" width="14" height="15" rx="3" fill="${P.sun}" ${pen(2.4)}/><circle cy="-18" r="2.4" fill="${INK}"/>` },

  // Seen through the water, so they are pale and have no ink.
  shoal: {
    box: [-230, -44, 460, 110], pivot: [0, 0],
    svg: `<path d="M-214 40 C-190 -4 -110 -24 -40 -16 C20 -34 120 -24 160 0 C196 6 214 24 218 42 C110 62 -120 62 -214 40Z" fill="#f6e3b4" opacity=".72"/><path d="M-150 34 C-120 10 -60 4 -10 12 C40 2 110 8 140 34 C60 48 -80 48 -150 34Z" fill="#fff3cf" opacity=".6"/>
      <path d="M-170 22 q18 -10 36 0 t36 0 M-20 -2 q18 -10 36 0 t36 0 M60 36 q16 -9 32 0 t32 0 M-70 40 q14 -8 28 0 t28 0" ${thin('#dcbf83', 4.4, 'opacity=".8"')}/>
      <path d="M-92 26 l6 -14 l6 14 l15 1 l-12 9 l4 14 l-13 -8 l-13 8 l4 -14 l-12 -9Z" transform="translate(4 -10) scale(.94)" fill="#f2937c"/><path d="M118 18 C112 6 124 -4 134 2 C146 -4 156 8 148 20 C140 26 126 26 118 18Z M126 4 L131 20 M134 2 L134 21 M143 4 L138 20" fill="#fbd3c2" stroke="#e59c86" stroke-width="2.6" stroke-linejoin="round"/>
      <path d="M-184 44 C-186 28 -178 22 -182 10 M-174 46 C-172 32 -166 26 -168 14 M186 46 C184 32 192 24 188 14 M196 46 C198 36 204 30 202 22" ${thin('#5fb98f', 7)}/>`,
  },
  trench: {
    box: [-200, -60, 400, 150], pivot: [0, 0],
    svg: `${[[186, 60, 0.16], [156, 47, 0.2], [118, 33, 0.26], [74, 19, 0.34]].map(([a, b, o]) => `<ellipse cy="14" rx="${a}" ry="${b}" fill="#0b3044" opacity="${o}"/>`).join('')}
      <path d="M-128 34 C-122 12 -112 6 -116 -10 M-116 38 C-108 22 -100 16 -102 2 M128 36 C122 16 112 8 116 -8 M140 32 C138 18 132 10 134 0" ${thin('#164f62', 9)}/>
      <g fill="#9ff0dd"><circle cx="-60" cy="10" r="4.4"/><circle cx="-20" cy="26" r="3.4"/><circle cx="34" cy="4" r="4"/><circle cx="70" cy="24" r="3"/><circle cx="8" cy="-6" r="2.6"/><circle cx="-88" cy="28" r="2.6"/></g><g fill="#9ff0dd" opacity=".25"><circle cx="-60" cy="10" r="11"/><circle cx="-20" cy="26" r="9"/><circle cx="34" cy="4" r="10"/><circle cx="70" cy="24" r="8"/></g>`,
  },
};

const card = (inside: string): string => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-46 -50 92 100" width="184" height="200">${inside}</svg>`)}`;
export const UPGRADE_PICTURES = Object.fromEntries((Object.keys(TOOLS) as UpgradeId[]).map(id => [id, card(id === 'lucky' ? `<g transform="scale(1.45)">${TOOLS[id]}</g>` : id === 'net' ? `<g transform="translate(-10 -8) scale(.95)">${TOOLS[id]}</g>` : id === 'trickster' ? `<g transform="translate(0 16) scale(1.1)">${TOOLS[id]}</g>` : `<g transform="translate(0 4) scale(1.2)">${TOOLS[id]}</g>`)])) as Record<UpgradeId, string>;
export const CHEST_PICTURE = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-46 -66 92 76" width="184" height="152">${EXTRAS['chest-back'].svg}${EXTRAS['chest'].svg}</svg>`)}`;
