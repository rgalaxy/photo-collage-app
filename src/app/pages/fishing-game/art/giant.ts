import { INK, PAINT, Part, pen, thin } from './parts';

/**
 * Old Whiskers, the giant that everybody hooks at once. Only what is above the
 * water is drawn: y = 0 is the surface, and the foam in front hides the cut.
 */
const P = PAINT;
const skin = `<defs><linearGradient id="gi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4d4a8c"/><stop offset=".55" stop-color="#7673bd"/><stop offset="1" stop-color="#b9b2e0"/></linearGradient></defs>`;
/** What earlier fishers have lost to it. */
const souvenir = `<path d="M-34 -58 C-40 -76 -28 -84 -30 -96" ${thin(INK, 2.6)}/><g transform="rotate(-16 -30 -102)"><circle cx="-30" cy="-103" r="9" fill="${P.foam}" ${pen(2.4)}/><path d="M-39 -103 a9 9 0 0 1 18 0Z" fill="${P.coral}" ${pen(2.4)}/><path d="M-30 -112 v-7" ${thin(INK, 3)}/></g>`;

export const GIANT_PARTS: Record<string, Part> = {
  'giant-tail': { box: [-60, -96, 104, 112], pivot: [0, 0], svg: `<path d="M-12 10 C-10 -20 -20 -34 -50 -52 C-28 -60 -10 -52 -2 -40 C2 -60 14 -80 38 -88 C34 -62 26 -34 16 10Z" fill="#5c59a3" ${pen(3.6)}/><path d="M-32 -48 C-18 -44 -8 -34 -4 -18 M28 -72 C16 -58 8 -40 6 -18" ${thin('#a7a1d8', 3)}/>` },
  'giant-body': { box: [-152, -126, 316, 144], pivot: [0, 0], svg: `${skin}${souvenir}
    <path d="M-86 -40 L-84 -72 L-62 -60 L-50 -84 L-28 -66 L-10 -86 L8 -64 L26 -78 L34 -56Z" fill="#5c59a3" ${pen(3.4)}/><path d="M-76 -58 L-72 -46 M-50 -72 L-46 -54 M-10 -74 L-8 -58 M22 -68 L22 -58" ${thin('#a7a1d8', 3)}/>
    <path d="M-142 12 C-132 -22 -92 -50 -36 -58 C26 -66 92 -62 126 -38 C146 -24 152 -8 150 12 Q112 6 76 12 T0 12 T-76 12 T-142 12Z" fill="url(#gi)" ${pen(4)}/>
    <g fill="#ffd873" opacity=".9"><circle cx="-84" cy="-24" r="5"/><circle cx="-62" cy="-36" r="6.4"/><circle cx="-44" cy="-20" r="4.4"/><circle cx="-22" cy="-42" r="5.4"/><circle cx="-4" cy="-26" r="6"/><circle cx="20" cy="-46" r="4.4"/><circle cx="-108" cy="-12" r="4"/></g>
    <path d="M44 -52 Q28 -22 40 8" ${thin(INK, 3, 'opacity=".55"')}/>
    <path d="M148 -8 C136 4 108 6 84 -4 C88 12 96 14 112 13 L150 12Z" fill="#efe6fb" ${pen(3.4)}/><path d="M112 2 l4 8 l7 -6" fill="${P.sun}" ${pen(2.4)}/>
    <ellipse cx="70" cy="-10" rx="10" ry="6" fill="${P.coral}" opacity=".6"/>
    <circle cx="92" cy="-30" r="13" fill="#fff" ${pen(3.2)}/><circle cx="96" cy="-29" r="7" fill="${INK}"/><circle cx="98.6" cy="-32" r="2.6" fill="#fff"/><path d="M74 -46 Q92 -58 110 -42" ${thin(INK, 6)}/><circle cx="142" cy="-22" r="2.6" fill="${INK}"/>` },
  /** In front, so they hang over the water. */
  'giant-beard': { box: [96, -40, 84, 64], pivot: [132, -12], svg: `<path d="M136 -12 C158 -16 168 -30 172 -34 M132 -8 C154 -2 164 8 168 16 M124 -4 C132 8 128 16 134 20" ${thin(INK, 7.6)}/><path d="M136 -12 C158 -16 168 -30 172 -34 M132 -8 C154 -2 164 8 168 16 M124 -4 C132 8 128 16 134 20" ${thin('#cfc7ef', 3.4)}/>` },
  'giant-foam': { box: [-172, -8, 344, 34], pivot: [0, 6], svg: `<path d="M-164 12 Q-150 -6 -128 6 Q-110 -6 -88 6 Q-66 -6 -44 6 Q-22 -6 0 6 Q22 -6 44 6 Q66 -6 88 6 Q110 -6 128 6 Q150 -6 164 12 Q80 24 0 21 Q-80 24 -164 12Z" fill="#fffdf7" opacity=".94"/><path d="M-120 12 Q-80 18 -40 13 M20 14 Q70 18 124 11" ${thin('#8fd3d0', 3)}/>` },
};
const all = `<g transform="translate(-118 0)">${GIANT_PARTS['giant-tail'].svg}</g>${GIANT_PARTS['giant-body'].svg}${GIANT_PARTS['giant-beard'].svg}${GIANT_PARTS['giant-foam'].svg}`;
export const GIANT_PICTURE = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-184 -128 368 160" width="368" height="160">${all}</svg>`)}`;
