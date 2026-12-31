import { CardId } from '../fishing-data';
import { mix } from './mix';
import { BOAT, FACES, INK, OTTER, PAINT, Part, pen, svgOf, thin } from './parts';

/** The other players: boats in ten colors, crowns, bubbles, and everything they throw at each other. */
const P = PAINT;

/** One for each player of a room. The first is the coral of the drawings. */
export const COLORS = [P.coral, '#3f9fb0', '#e8ae2f', '#8d74c9', '#5fae6b', '#4a86cc', '#e079a8', '#b9753a', '#7a8c97', '#e3d3ae'];

/** The same drawing with another main color, and its light and dark tones. */
function paint(svg: string, color: string): string {
  if (color === P.coral) return svg;
  const tones: Record<string, string> = { '#f98d6d': mix(color, '#ffffff', 0.22), [P.coral]: color, '#cf4f3c': mix(color, '#16202e', 0.26), '#a83c2f': mix(color, '#16202e', 0.45), '#ffc2a4': mix(color, '#ffffff', 0.55), '#e2674c': mix(color, '#16202e', 0.12), '#ffb48f': mix(color, '#ffffff', 0.4) };
  return svg.replace(/#[0-9a-f]{6}/g, c => tones[c] ?? c);
}
export const hullOf = (color: number): Part => ({ ...BOAT['boat-front'], svg: paint(BOAT['boat-front'].svg, COLORS[color]) });
export const hatOf = (color: number): Part => ({ ...OTTER['hat'], svg: paint(OTTER['hat'].svg, COLORS[color]) });

export type Look = 'smile' | 'laugh' | 'oh';
const LOOKS: Record<Look, [string, string]> = { smile: ['eyes-open', 'mouth-smile'], laugh: ['eyes-happy', 'mouth-grin'], oh: ['eyes-wide', 'mouth-oh'] };
const face = (look: Look, color: number): string => OTTER['head'].svg + LOOKS[look].map(f => FACES[f].svg).join('') + hatOf(color).svg;
const vest = (color: number): string => { const c = COLORS[color]; return color ? OTTER['body'].svg.replaceAll(P.sun, mix(c, '#ffffff', 0.35)).replaceAll('#d3932a', mix(c, '#16202e', 0.2)).replaceAll('#fff0b8', mix(c, '#ffffff', 0.7)).replaceAll(P.coral, P.foam) : OTTER['body'].svg; };

/** A whole angler in one piece, for the small boats. */
export const anglerOf = (color: number, look: Look): Part => ({ box: [-126, -252, 210, 218], pivot: [-20, -48], svg: OTTER['tail'].svg + vest(color) + OTTER['scarf'].svg + face(look, color) });

const uri = (part: Part, scale = 2): string => `data:image/svg+xml,${encodeURIComponent(svgOf(part, scale))}`;
const faces = new Map<string, string>();
/** The head of somebody, for lists and messages. */
export function portrait(color: number, look: Look = 'smile'): string {
  const key = `${color}${look}`;
  let picture = faces.get(key);
  if (!picture) { picture = uri({ box: [-90, -252, 160, 142], pivot: [0, 0], svg: face(look, color) }, 1); faces.set(key, picture); }
  return picture;
}

const gull = `<path d="M-50 4 C-34 -14 8 -20 28 -10 C38 -18 56 -13 57 -2 C57 8 46 12 37 12 C14 24 -22 20 -50 4Z" fill="${P.foam}" ${pen(3)}/><path d="M-50 4 L-68 -5 L-62 6 L-70 14 L-46 11Z" fill="#cfd9dc" ${pen(2.6)}/><path d="M55 -7 L79 0 L54 7Z" fill="${P.sun}" ${pen(2.6)}/><path d="M55 0 L72 0" ${thin(INK, 2)}/><path d="M30 -12 C38 -17 52 -14 55 -6 C50 -1 40 0 31 -3Z" fill="${INK}"/><circle cx="43" cy="-7.5" r="4" fill="#fff"/><circle cx="44.5" cy="-7.5" r="2" fill="${INK}"/><path d="M-6 17 l-3 12 m-6 0 h10 M10 16 l0 12 m-6 0 h10" ${thin('#e89a3c', 3.4)}/>`;
const wing = `<path d="M12 4 C4 -26 -24 -50 -66 -50 C-52 -42 -58 -36 -48 -32 C-54 -26 -46 -20 -36 -18 C-38 -8 -18 2 12 4Z" fill="#b9c8cd" ${pen(3)}/><path d="M-66 -50 C-52 -42 -58 -36 -48 -32 C-50 -38 -40 -44 -34 -44Z" fill="${INK}" opacity=".55"/>`;
const bow = `<path d="M-6 6 C-16 20 -22 26 -30 34 M6 6 C14 20 24 24 28 36" ${thin(INK, 9)}/><path d="M-6 6 C-16 20 -22 26 -30 34 M6 6 C14 20 24 24 28 36" ${thin(P.foam, 4.4)}/><path d="M0 0 C-16 -26 -46 -24 -40 0 C-46 22 -16 22 0 0Z M0 0 C16 -26 46 -24 40 0 C46 22 16 22 0 0Z" fill="#f7b5cf" ${pen(3.2)}/><path d="M-10 -2 C-20 -10 -28 -10 -31 -4 M10 -2 C20 -10 28 -10 31 -4" ${thin('#c96f97', 3)}/><rect x="-9" y="-10" width="18" height="20" rx="7" fill="#ee8fb6" ${pen(3)}/>`;
const duck = `<path d="M-44 4 C-52 -14 -38 -18 -28 -10 C-18 -4 -8 -8 -6 -16 C-18 -44 24 -56 32 -26 C34 -12 26 -8 31 2 C36 26 -34 28 -44 4Z" fill="${P.sun}" ${pen(3.2)}/><path d="M29 -31 C40 -33 50 -28 50 -24 C48 -18 38 -16 30 -19Z" fill="${P.coral}" ${pen(2.8)}/><circle cx="16" cy="-31" r="4.6" fill="${INK}"/><circle cx="17.6" cy="-32.6" r="1.7" fill="#fff"/><path d="M-24 0 C-14 10 6 10 12 -2" ${thin('#d99a2b', 3.4)}/><path d="M0 -40 Q4 -46 10 -46" ${thin('#fff0b8', 4)}/>`;
const blot = `<path d="M-6 -52 C16 -60 30 -42 46 -40 C66 -36 60 -12 58 4 C60 26 42 28 34 42 C24 60 4 48 -10 50 C-34 58 -44 38 -52 24 C-70 14 -58 -10 -50 -22 C-46 -44 -26 -44 -6 -52Z" fill="#2b2a4c"/><circle cx="66" cy="34" r="9" fill="#2b2a4c"/><circle cx="-62" cy="-38" r="7" fill="#2b2a4c"/><path d="M-34 -20 C-26 -34 -10 -36 -2 -38" ${thin('#5d5b8f', 7)}/>`;
const squid = `<path d="M-26 6 C-30 -26 30 -26 26 6 C34 10 32 20 24 16 C22 26 12 24 12 15 C8 26 -4 26 -5 15 C-10 25 -20 22 -19 13 C-30 18 -34 10 -26 6Z" fill="#c56fae" ${pen(3)}/><circle cx="-9" cy="-3" r="5.6" fill="#fff" ${pen(2)}/><circle cx="10" cy="-3" r="5.6" fill="#fff" ${pen(2)}/><circle cx="-8" cy="-2" r="2.6" fill="${INK}"/><circle cx="11" cy="-2" r="2.6" fill="${INK}"/><ellipse cx="1" cy="8" rx="4" ry="3.4" fill="${INK}"/>`;
const round = `<circle r="40" fill="#bdeef0" opacity=".55"/><circle r="40" fill="none" ${pen(3)}/><circle r="35" fill="none" stroke="#fff" stroke-width="4" opacity=".75"/><path d="M-25 -13 C-21 -24 -12 -29 -3 -30" ${thin('#fff', 6)}/><circle cx="20" cy="18" r="4" fill="#fff"/>`;
const smallBoat = `<g transform="translate(0 10)"><path d="M-20 0 Q0 7 20 -2 C19 8 14 13 9 14 L-11 14 C-17 12 -20 7 -20 0Z" fill="${P.coral}" ${pen(2.4)}/><path d="M0 2 L0 -22" ${thin(INK, 2.6)}/><path d="M2 -22 L15 -5 L2 -4Z" fill="${P.sun}" ${pen(2)}/></g>`;
const crown = `<path d="M-25 13 L-30 -14 L-14 -3 L0 -24 L14 -3 L30 -14 L25 13 Q0 20 -25 13Z" fill="${P.sun}" ${pen(3.4)}/><path d="M-23 7 Q0 14 23 7" ${thin('#c98a1f', 2.6)}/><circle cx="-30" cy="-15" r="4" fill="${P.coral}" ${pen(2)}/><circle cy="-25" r="4.4" fill="${P.coral}" ${pen(2)}/><circle cx="30" cy="-15" r="4" fill="${P.coral}" ${pen(2)}/>`;

/** Everything here has its middle at 0, 0. */
const free = (svg: string, w: number, h: number, y = 0): Part => ({ box: [-w / 2, y - h / 2, w, h], pivot: [0, 0], svg });
export const CREW_PARTS: Record<string, Part> = {
  thief: free(gull, 164, 72, 4), 'thief-wing': { box: [-72, -56, 92, 66], pivot: [2, -4], svg: wing },
  bow: free(bow, 104, 80, 8), duck: free(duck, 108, 84, -14), blot: free(blot, 160, 130), crown: free(crown, 76, 60, -4),
  star: free(`<path d="M0 -20L5.8 -6.4 20 -5.2 9.2 4.4 12.4 18.4 0 10.8 -12.4 18.4 -9.2 4.4 -20 -5.2 -5.8 -6.4Z" fill="${P.sun}" ${pen(3.4)}/>`, 48, 48),
  cup: free(`<path d="M-13 -20 H13 C13 0 8 6 0 7 C-8 6 -13 0 -13 -20Z M-13 -16 C-24 -18 -22 -4 -10 -3 M13 -16 C24 -18 22 -4 10 -3 M0 7 V15 M-9 18 H9" fill="${P.sun}" ${pen(3)}/>`, 52, 46),
};

export const CARD_PICTURES: Record<CardId, string> = {
  seagull: uri({ box: [-72, -64, 156, 104], pivot: [0, 0], svg: gull + wing }, 1.3),
  tangle: uri(free(`<path d="M-50 -18 C-34 -30 -20 -4 0 0 C20 4 34 -26 50 -14" ${thin(INK, 6)}/><path d="M-50 -18 C-34 -30 -20 -4 0 0 C20 4 34 -26 50 -14" ${thin(P.foam, 2.6)}/>${bow}`, 110, 84, 6), 1.6),
  scare: uri(CREW_PARTS['duck'], 1.6),
  ink: uri(free(`<g transform="translate(6 8) scale(.8)">${blot}</g><g transform="translate(-16 -14) scale(1.1)">${squid}</g>`, 148, 124, 4), 1.3),
  shield: uri(free(round + smallBoat, 88, 88), 1.8),
};
/** One spot of ink, for the parts of the page that lie above the bay. */
export const BLOT_PICTURE = uri(free(blot, 160, 130), 1.3);
