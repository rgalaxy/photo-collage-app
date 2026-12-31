/**
 * The cut-outs of the paper theatre, drawn as SVG. Everything in the boat
 * shares one set of coordinates: x = 0 is the middle of the boat, y = 0 the
 * water, and up is negative. Put every part at its pivot and the picture is
 * whole, turn a part and it moves around its pivot like a paper doll.
 */
export interface Part {
  /** Left, top, width, height. */
  box: [number, number, number, number];
  pivot: [number, number];
  svg: string;
}

export const INK = '#22333b';
export const PAINT = {
  deep: '#1f6f8b', shallow: '#7fd1c7', sand: '#f6e3b4', coral: '#f2785c', sun: '#ffc94d', foam: '#fffdf7',
  fur: '#94623f', furDark: '#744a30', cream: '#fbe9cb', wood: '#8a5a3b', woodDark: '#5a3825', leaf: '#4f9d84',
};
const P = PAINT;
/** The ink line around everything, a little uneven like a pen. */
export const pen = (w = 3.2): string => `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
export const thin = (color: string, w: number, more = ''): string => `fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}`;

export const BOAT: Record<string, Part> = {
  'boat-back': {
    box: [-126, -96, 252, 66], pivot: [0, 0],
    svg: `<path d="M-115 -57 Q-4 -88 119 -67 Q4 -26 -115 -57Z" fill="${P.wood}" ${pen()}/>
      <path d="M-100 -58 Q-4 -80 104 -66 Q4 -44 -100 -58Z" fill="${P.woodDark}" opacity=".75"/>
      <path d="M-70 -57 Q-30 -66 12 -64 L16 -54 Q-26 -52 -66 -51Z" fill="#b57c50" ${pen(2.4)}/>
      <path d="M-110 -59 Q-4 -87 112 -68" ${thin('#ecc08d', 2.6, 'opacity=".9"')}/>`,
  },
  'boat-front': {
    box: [-126, -106, 276, 142], pivot: [0, 0],
    svg: `<defs><linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f98d6d"/><stop offset=".55" stop-color="${P.coral}"/><stop offset="1" stop-color="#cf4f3c"/></linearGradient>
      <clipPath id="c"><path d="M-116 -57 Q0 -27 121 -68 C119 -24 98 20 62 30 L-66 30 C-100 22 -115 -16 -116 -57Z"/></clipPath></defs>
      <path d="M104 -52 C113 -66 111 -82 122 -93 C132 -102 145 -92 138 -83 C133 -77 131 -66 122 -46Z" fill="#e2674c" ${pen()}/>
      <path d="M-116 -57 Q0 -27 121 -68 C119 -24 98 20 62 30 L-66 30 C-100 22 -115 -16 -116 -57Z" fill="url(#h)" ${pen(3.6)}/>
      <g clip-path="url(#c)">
        <path d="M-120 -59 Q0 -29 125 -70 L125 -49 Q0 -7 -120 -38Z" fill="${P.foam}"/>
        <path d="M-120 -39 Q0 -8 125 -50" ${thin(INK, 2.4, 'opacity=".85"')}/>
        <path d="M-112 -16 Q0 14 116 -26 M-100 6 Q0 32 104 -2" ${thin('#a83c2f', 2.6, 'opacity=".55"')}/>
        <path d="M-108 -24 C-104 -6 -96 8 -86 16" ${thin('#ffc2a4', 5, 'opacity=".8"')}/>
        <path d="M-60 -22 l0 11 M8 -13 l0 11 M66 -20 l1 11 M-24 5 l0 10 M40 4 l0 10" ${thin('#a83c2f', 2.2, 'opacity=".5"')}/>
      </g>
      <g transform="translate(-50 -8) rotate(4)"><path d="M-15 -8 Q0 -11 15 -8 L14 7 Q0 10 -14 7Z" fill="#ffb48f" ${pen(2)}/><circle cx="-10" cy="-4" r="1.5" fill="${INK}"/><circle cx="10" cy="-4" r="1.5" fill="${INK}"/><circle cx="-9" cy="4" r="1.5" fill="${INK}"/><circle cx="9" cy="4" r="1.5" fill="${INK}"/></g>
      <path d="M60 2 C66 -8 80 -9 87 -1 L96 -8 L94 8 L86 4 C78 12 66 11 60 2Z" fill="${P.sun}" ${pen(2)}/><circle cx="68" cy="0" r="1.8" fill="${INK}"/>
      <path d="M-116 -57 Q0 -27 121 -68" ${thin(INK, 3.6)}/>
      <path d="M-98 -45 q2 9 9 4 M-34 -34 q3 9 10 4 M34 -36 q4 9 11 2 M92 -52 q4 8 11 1" ${thin('#c98f56', 4.4)}/>`,
  },
  'bucket-back': {
    box: [44, -104, 60, 26], pivot: [74, -92],
    svg: `<ellipse cx="74" cy="-91" rx="24.5" ry="8" fill="${P.woodDark}" ${pen(2.8)}/><path d="M52 -91 C54 -103 94 -103 96 -91" ${thin('#8fa7ad', 2.6)}/>`,
  },
  'bucket-front': {
    box: [44, -98, 60, 62], pivot: [74, -66],
    svg: `<path d="M49.5 -91 C54 -80 94 -80 98.5 -91 L92 -42 Q74 -36 56 -42Z" fill="#c08552" ${pen(2.8)}/>
      <path d="M62 -82 L65 -42 M75 -81 L75 -40 M87 -83 L84 -42" ${thin(P.woodDark, 1.9, 'opacity=".55"')}/>
      <path d="M52 -73 Q74 -62 96 -73 L95 -66 Q74 -55 53 -66Z" fill="#8fa7ad" ${pen(2)}/>
      <path d="M56 -83 L59 -76" ${thin('#f0c496', 3, 'opacity=".8"')}/>`,
  },
};

export const OTTER: Record<string, Part> = {
  tail: {
    box: [-124, -132, 92, 96], pivot: [-48, -58],
    svg: `<path d="M-40 -46 C-74 -46 -106 -68 -112 -104 C-114 -124 -96 -127 -91 -110 C-86 -88 -68 -80 -42 -78Z" fill="${P.fur}" ${pen()}/><path d="M-106 -106 C-102 -84 -84 -64 -62 -57" ${thin('#b98459', 4.5, 'opacity=".7"')}/>`,
  },
  body: {
    box: [-72, -138, 104, 106], pivot: [-20, -48],
    svg: `<path d="M-60 -38 C-70 -84 -52 -130 -18 -131 C16 -130 30 -84 20 -38Z" fill="${P.fur}" ${pen()}/>
      <path d="M-22 -38 C-26 -84 -6 -116 8 -112 C24 -84 22 -58 16 -38Z" fill="${P.cream}"/>
      <clipPath id="v"><path d="M-62 -58 C-69 -96 -48 -131 -18 -131 C14 -130 30 -98 23 -60 C10 -51 -46 -49 -62 -58Z"/></clipPath>
      <path d="M-62 -58 C-69 -96 -48 -131 -18 -131 C14 -130 30 -98 23 -60 C10 -51 -46 -49 -62 -58Z" fill="${P.sun}"/>
      <path d="M-63 -84 Q-22 -70 25 -87 M-55 -107 Q-20 -96 19 -109" clip-path="url(#v)" ${thin('#d3932a', 3)}/>
      <path d="M-62 -58 C-69 -96 -48 -131 -18 -131 C14 -130 30 -98 23 -60 C10 -51 -46 -49 -62 -58Z" fill="none" ${pen()}/>
      <path d="M-56 -72 Q-58 -66 -55 -61 M-54 -96 Q-59 -90 -58 -86" ${thin('#fff0b8', 4.5)}/>
      <path d="M4 -129 Q17 -94 10 -54" ${thin(INK, 2.6)}/>
      <rect x="1" y="-90" width="21" height="11" rx="4" fill="${P.coral}" ${pen(2.3)}/>`,
  },
  'scarf-tail': {
    box: [-88, -134, 60, 48], pivot: [-36, -122],
    svg: `<path d="M-32 -129 C-48 -130 -62 -122 -80 -126 L-76 -106 C-60 -102 -48 -112 -31 -114Z" fill="${P.deep}" ${pen(2.8)}/><path d="M-63 -125 L-59 -106 M-49 -127 L-46 -111" ${thin(P.foam, 3.8)}/><path d="M-78 -120 l-6 1 M-77 -114 l-6 2" ${thin(INK, 2.2)}/>`,
  },
  scarf: {
    box: [-52, -140, 80, 34], pivot: [-14, -124],
    svg: `<path d="M-46 -127 C-40 -139 14 -139 21 -127 C23 -114 6 -109 -12 -109 C-32 -109 -48 -114 -46 -127Z" fill="${P.deep}" ${pen(2.8)}/><path d="M-32 -133 Q-34 -121 -29 -112 M-12 -136 Q-13 -122 -11 -110 M8 -133 Q10 -122 6 -112" ${thin(P.foam, 4)}/>`,
  },
  head: {
    box: [-80, -214, 144, 104], pivot: [-12, -126],
    svg: `<circle cx="-59" cy="-172" r="12" fill="${P.fur}" ${pen()}/><circle cx="-59" cy="-171" r="5.5" fill="#d59d78"/>
      <circle cx="46" cy="-175" r="11" fill="${P.fur}" ${pen()}/><circle cx="47" cy="-174" r="5" fill="#d59d78"/>
      <path d="M-63 -157 C-65 -191 -38 -208 -8 -208 C28 -208 49 -188 49 -157 C49 -131 24 -117 -7 -117 C-41 -117 -62 -131 -63 -157Z" fill="${P.fur}" ${pen(3.4)}/>
      <path d="M-55 -166 C-52 -186 -36 -198 -18 -201" ${thin('#b98459', 5, 'opacity=".75"')}/>
      <path d="M-37 -143 C-35 -164 -9 -167 9 -157 C22 -167 46 -163 47.3 -147 C44 -128 20 -118.7 -4 -118.7 C-26 -118.7 -40 -127 -37 -143Z" fill="${P.cream}"/>
      <ellipse cx="-36" cy="-149" rx="9" ry="5.6" fill="${P.coral}" opacity=".5"/><ellipse cx="40" cy="-151" rx="7" ry="5" fill="${P.coral}" opacity=".5"/>
      <path d="M-24 -142 l-29 -6 M-24 -136 l-27 3 M36 -144 l22 -6 M36 -138 l21 2" ${thin(INK, 1.8, 'opacity=".75"')}/>
      <path d="M0 -161 Q10 -168 20 -161 Q21 -152 10.5 -149 Q-1 -152 0 -161Z" fill="#3a2a2a" ${pen(1.6)}/><path d="M5 -161 Q9 -164 13 -162" ${thin(P.foam, 2.4, 'opacity=".85"')}/>`,
  },
  hat: {
    box: [-86, -250, 156, 76], pivot: [-8, -192],
    svg: `<path d="M-48 -196 C-52 -232 -30 -244 -8 -244 C16 -244 36 -232 32 -196 Q-8 -184 -48 -196Z" fill="#f3d48e" ${pen()}/>
      <path d="M-30 -236 Q-36 -218 -34 -204 M-10 -241 Q-14 -220 -12 -202 M12 -240 Q12 -220 12 -203 M-42 -224 Q-8 -214 28 -226" ${thin('#d7a955', 2.2, 'opacity=".8"')}/>
      <path d="M-49.5 -210 Q-8 -198 33.5 -211 L33 -196 Q-8 -183 -48.5 -195Z" fill="${P.coral}" ${pen(2.6)}/>
      <path d="M-80 -190 C-74 -205 -50 -199 -48 -196 Q-8 -183 32 -197 C40 -201 62 -204 64 -192 C62 -179 -72 -174 -80 -190Z" fill="#f7dfa4" ${pen()}/>
      <path d="M-68 -189 Q-8 -174 54 -190" ${thin('#d7a955', 2.2, 'opacity=".75"')}/>
      <path d="M20 -209 C24 -224 38 -230 46 -226 C44 -214 34 -206 22 -205Z" fill="${P.leaf}" ${pen(2.2)}/>`,
  },
};

const eye = (x: number, y: number, inside: string): string => `<g transform="translate(${x} ${y})">${inside}</g>`;
const both = (inside: string): string => eye(-15, -168, inside) + eye(33, -170, inside);
const EYES = { box: [-34, -188, 86, 38] as Part['box'], pivot: [9, -169] as Part['pivot'] };
const MOUTH = { box: [-14, -154, 50, 34] as Part['box'], pivot: [10, -145] as Part['pivot'] };

export const FACES: Record<string, Part> = {
  'eyes-open': { ...EYES, svg: both(`<ellipse rx="6.2" ry="8" fill="${INK}"/><circle cx="2" cy="-3" r="2.5" fill="#fff"/><circle cx="-2" cy="3.5" r="1.2" fill="#fff" opacity=".7"/>`) },
  'eyes-shut': { ...EYES, svg: both(`<path d="M-8 0 Q0 6 8 0" ${thin(INK, 3.6)}/>`) },
  'eyes-happy': { ...EYES, svg: both(`<path d="M-9 4 Q0 -9 9 4" ${thin(INK, 4.2)}/>`) },
  'eyes-wide': { ...EYES, svg: both(`<circle r="11.5" fill="#fff" ${pen(2.8)}/><circle r="4.6" fill="${INK}"/><circle cx="1.5" cy="-1.5" r="1.5" fill="#fff"/>`) },
  'eyes-squint': { ...EYES, svg: eye(-15, -168, `<path d="M-8 -6 L6 0 L-8 6" ${thin(INK, 3.8)}/>`) + eye(33, -170, `<path d="M8 -6 L-6 0 L8 6" ${thin(INK, 3.8)}/>`) },
  'eyes-side': { ...EYES, svg: both(`<ellipse rx="6.2" ry="8" fill="${INK}"/><circle cx="3.5" cy="-3" r="2.5" fill="#fff"/>`) + `<path d="M-26 -183 Q-16 -189 -7 -184 M26 -186 Q34 -190 42 -184" ${thin(INK, 3)}/>` },
  'mouth-smile': { ...MOUTH, svg: `<path d="M-3 -146 Q4 -137 10.5 -146 Q17 -137 24 -147" ${thin(INK, 2.8)}/>` },
  'mouth-oh': { ...MOUTH, svg: `<ellipse cx="11" cy="-137" rx="7" ry="8.5" fill="#5c2328" ${pen(2.6)}/><path d="M6.5 -132 Q11 -137 15.5 -132 Q11 -128 6.5 -132Z" fill="${P.coral}"/>` },
  'mouth-grin': { ...MOUTH, svg: `<path d="M-5 -147 Q10 -141 26 -148 C25 -132 18 -124 10 -124 C2 -124 -4 -132 -5 -147Z" fill="#5c2328" ${pen(2.6)}/><path d="M0 -144 Q10 -140 21 -145 L20 -140 Q10 -136 1 -139.5Z" fill="#fff"/><path d="M3 -129 Q10 -136 18 -130 Q10 -122.5 3 -129Z" fill="${P.coral}"/>` },
  'mouth-grit': { ...MOUTH, svg: `<rect x="-3" y="-146" width="27" height="13" rx="6" fill="#fff" ${pen(2.6)}/><path d="M4 -145.5 v12 M10.5 -145.5 v12 M17 -145.5 v12 M-2.5 -139.5 h26" ${thin(INK, 1.7)}/>` },
  'mouth-flat': { ...MOUTH, svg: `<path d="M0 -140 Q5 -145 10 -140.5 T21 -141" ${thin(INK, 2.8)}/>` },
};

export const TACKLE: Record<string, Part> = {
  bobber: {
    box: [-16, -34, 32, 52], pivot: [0, 0],
    svg: `<path d="M0 -30 L0 -12" ${thin(INK, 4.6)}/><path d="M0 -29 L0 -13" ${thin(P.sun, 2)}/><path d="M-12 1 C-12 -9 -7 -15 0 -15 C7 -15 12 -9 12 1Z" fill="${P.coral}" ${pen(2.6)}/><path d="M-12 1 L12 1 C12 9 7 15 0 15 C-7 15 -12 9 -12 1Z" fill="${P.foam}" ${pen(2.6)}/><path d="M-6.5 -3 Q-6 -8 -2.5 -10" ${thin('#ffd3c2', 2.8)}/>`,
  },
  bang: {
    box: [-46, -104, 92, 108], pivot: [0, 0],
    svg: `<path d="M0 -2 C-4 -16 -40 -24 -40 -60 C-40 -86 -20 -98 0 -98 C20 -98 40 -86 40 -60 C40 -24 4 -16 0 -2Z" fill="${P.coral}" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M0 -2 C-4 -16 -40 -24 -40 -60 C-40 -86 -20 -98 0 -98 C20 -98 40 -86 40 -60 C40 -24 4 -16 0 -2Z" fill="${P.coral}" stroke="${P.foam}" stroke-width="4.5" stroke-linejoin="round"/><path d="M-9 -82 Q0 -87 9 -82 L5.5 -51 Q0 -47 -5.5 -51Z" fill="${P.foam}"/><circle cx="0" cy="-37" r="7" fill="${P.foam}"/>`,
  },
  jolt: { box: [-44, -34, 88, 38], pivot: [0, 0], svg: `<path d="M-19 -9 L-31 -19 M0 -14 L0 -28 M19 -9 L31 -19" ${thin(INK, 11)}/><path d="M-19 -9 L-31 -19 M0 -14 L0 -28 M19 -9 L31 -19" ${thin(P.sun, 6)}/>` },
  shadow: {
    box: [-80, -30, 160, 60], pivot: [0, 0],
    svg: [18, 12, 6, 0].map(w => `<path d="M56 0 C44 -15 14 -19 -14 -15 C-32 -12 -42 -5 -48 -2 L-68 -14 L-64 0 L-68 14 L-48 2 C-42 6 -32 12 -14 15 C14 19 44 15 56 0Z" fill="#0d4356" stroke="#0d4356" stroke-width="${w}" stroke-linejoin="round" opacity=".3"/>`).join(''),
  },
  collar: { box: [-34, -16, 68, 26], pivot: [0, 0], svg: `<path d="M-29 2 C-31 -6 -20 -9 -16 -4 C-13 -12 -3 -12 0 -5 C4 -13 14 -11 16 -4 C21 -9 31 -5 29 2 C20 8 -20 8 -29 2Z" fill="${P.foam}"/><path d="M-22 3 Q0 8 22 3" ${thin('#bfe8e2', 2.4)}/>` },
};

export const SCENERY: Record<string, Part> = {
  cloud1: { box: [-90, -52, 180, 72], pivot: [0, 0], svg: `<path d="M-78 10 C-92 -8 -66 -24 -50 -14 C-46 -42 -4 -52 10 -28 C30 -44 62 -30 56 -8 C80 -12 88 8 72 12 C30 18 -40 18 -78 10Z" fill="${P.foam}"/><path d="M-70 9 C-30 2 30 4 74 9 C40 18 -40 18 -70 9Z" fill="#cfe9e6"/><path d="M-36 -14 q8 -12 20 -8 M14 -20 q12 -8 22 0" ${thin('#dff1ec', 3.5)}/>` },
  cloud2: { box: [-62, -34, 124, 50], pivot: [0, 0], svg: `<path d="M-52 8 C-62 -6 -40 -16 -28 -8 C-20 -32 16 -32 20 -10 C38 -20 60 -4 46 8 C20 14 -30 14 -52 8Z" fill="${P.foam}"/><path d="M-46 7 C-16 2 20 3 46 7 C20 14 -26 13 -46 7Z" fill="#cfe9e6"/>` },
  gull: { box: [-22, -12, 44, 20], pivot: [0, 0], svg: `<path d="M-19 -3 Q-9 -10 0 1 Q9 -10 19 -3" ${thin(INK, 3)}/>` },
  /** The bottom of the island is the water line. */
  island: {
    box: [-300, -186, 640, 196], pivot: [0, 0],
    svg: `<path d="M-300 6 C-250 -60 -190 -92 -120 -86 C-70 -140 20 -150 70 -100 C130 -120 210 -80 330 6Z" fill="#a9d9c4"/>
      <path d="M-280 6 C-230 -40 -170 -66 -110 -52 C-60 -96 20 -100 66 -58 C120 -76 200 -44 296 6Z" fill="#7cc0a6"/>
      <path d="M-196 6 C-150 -34 -90 -44 -40 -30 C10 -52 70 -48 110 -24 C160 -30 210 -14 250 6Z" fill="${P.leaf}"/>
      <path d="M-150 -26 q8 -9 18 -7 M-96 -36 q8 -8 18 -5 M-20 -36 q10 -8 20 -4 M44 -44 q8 -7 18 -3 M124 -22 q9 -7 18 -2 M-70 -18 q8 -7 16 -4 M12 -20 q8 -7 16 -4" ${thin('#3b8370', 3.2)}/>
      <path d="M-236 8 C-190 -10 -110 -12 -30 -8 C70 -14 190 -10 284 8Z" fill="${P.sand}"/><path d="M-228 8 C-120 0 160 0 276 8Z" fill="#e6c98b"/>
      <g ${pen(2.2)}><path d="M-128 -10 L-122 -98 L-100 -98 L-94 -10Z" fill="${P.foam}"/><path d="M-126.3 -34 L-95.7 -34 L-97.2 -54 L-124.8 -54Z M-123.4 -76 L-98.6 -76 L-100 -96 L-122 -96Z" fill="${P.coral}"/><rect x="-121" y="-116" width="20" height="18" rx="3" fill="${P.sun}"/><path d="M-126 -115 Q-111 -136 -96 -115Z" fill="${P.coral}"/><path d="M-115 -10 L-115 -22 Q-111 -28 -107 -22 L-107 -10Z" fill="${INK}"/></g>
      <g ${pen(2.2)}><path d="M-18 -8 L-18 -32 L18 -32 L18 -8Z" fill="#fff3d6"/><path d="M-25 -30 L0 -54 L25 -30Z" fill="#e2674c"/><rect x="-11" y="-26" width="9" height="9" rx="1.5" fill="${P.sun}"/><path d="M4 -8 L4 -24 L13 -24 L13 -8Z" fill="${P.wood}"/><path d="M34 -8 L34 -26 L62 -26 L62 -8Z" fill="#cfe9e6"/><path d="M28 -25 L48 -42 L68 -25Z" fill="${P.sun}"/><rect x="43" y="-21" width="9" height="9" rx="1.5" fill="${INK}"/></g>
      <g><path d="M112 -8 C114 -40 122 -62 134 -80" ${thin(INK, 9)}/><path d="M112 -8 C114 -40 122 -62 134 -80" ${thin('#b98459', 5)}/><path d="M134 -80 C118 -98 96 -94 88 -78 C104 -84 120 -82 134 -80 C126 -104 142 -120 160 -118 C148 -104 142 -92 134 -80 C152 -94 176 -88 180 -70 C164 -78 148 -80 134 -80 C140 -70 142 -58 134 -48 C128 -58 128 -70 134 -80Z" fill="#3f8f79" ${pen(2.2)}/><circle cx="131" cy="-76" r="4" fill="${P.wood}"/><circle cx="139" cy="-75" r="4" fill="${P.wood}"/></g>
      <g transform="translate(-196 3) scale(-.7 .7)"><path d="M0 -8 C2 -40 10 -62 22 -80" ${thin(INK, 9)}/><path d="M0 -8 C2 -40 10 -62 22 -80" ${thin('#b98459', 5)}/><path d="M22 -80 C6 -98 -16 -94 -24 -78 C-8 -84 8 -82 22 -80 C14 -104 30 -120 48 -118 C36 -104 30 -92 22 -80 C40 -94 64 -88 68 -70 C52 -78 36 -80 22 -80 C28 -70 30 -58 22 -48 C16 -58 16 -70 22 -80Z" fill="#3f8f79" ${pen(2.2)}/></g>
      <path d="M182 -6 L182 -20 L232 -20 L232 4 M194 -20 L194 0 M220 -20 L220 3" ${thin(P.woodDark, 4)}/><path d="M174 -20 L242 -20" ${thin(P.wood, 6)}/>`,
  },
  rocks: { box: [-70, -58, 140, 68], pivot: [0, 0], svg: `<path d="M-60 8 C-58 -14 -40 -18 -30 -34 C-18 -52 8 -50 14 -30 C24 -34 34 -24 36 -14 C50 -12 58 -2 60 8Z" fill="#7c98a0" ${pen(2.6)}/><path d="M-24 -30 C-14 -42 0 -40 6 -30 M-44 -8 q6 -8 14 -8 M20 -18 q8 -2 10 6" ${thin('#b7cdd0', 4)}/><path d="M-18 -44 C-14 -56 4 -56 10 -40 C2 -34 -12 -36 -18 -44Z" fill="${P.leaf}" ${pen(2.2)}/>` },
  /** Seen through the water, so it is pale and has no ink. */
  reef: {
    box: [-230, -70, 460, 150], pivot: [0, 0],
    svg: `<g opacity=".95"><path d="M-210 50 C-180 6 -120 -14 -60 -6 C0 -30 80 -26 120 -2 C170 -8 206 20 220 52 C120 78 -120 78 -210 50Z" fill="#e8d9a6" opacity=".34"/>
      <g fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M-130 44 C-132 20 -140 8 -154 -4 M-133 22 C-128 8 -118 0 -112 -12 M-131 32 C-146 28 -158 22 -168 12 M-128 34 C-116 26 -106 20 -98 8" stroke="#f08a78" stroke-width="13"/><path d="M96 46 C96 22 88 6 76 -8 M97 26 C104 8 116 0 122 -16 M96 36 C110 30 126 22 136 8 M95 34 C82 28 72 22 64 12" stroke="#f3a65f" stroke-width="13"/><path d="M-20 52 C-24 32 -16 18 -22 0 M0 54 C4 32 -2 22 6 6 M18 52 C22 38 18 28 26 16" stroke="#8f7fc0" stroke-width="12"/></g>
      <path d="M-84 50 C-92 22 -70 6 -52 8 C-32 10 -28 34 -38 52Z" fill="#f5b7a4"/><path d="M-74 40 C-72 26 -62 18 -52 18 M-60 46 C-58 34 -52 28 -44 26" fill="none" stroke="#e88a7c" stroke-width="5" stroke-linecap="round"/>
      <path d="M150 52 C140 30 156 14 172 18 C190 20 194 42 184 54Z" fill="#f5cf7c"/><path d="M40 54 C40 42 54 36 62 44 C70 38 80 44 78 56Z" fill="#6cc3a8"/><path d="M-186 52 C-182 40 -170 38 -164 46 C-156 40 -146 46 -148 56Z" fill="#6cc3a8"/></g>`,
  },
};

export const PARTS: Record<string, Part> = { ...BOAT, ...OTTER, ...FACES, ...TACKLE, ...SCENERY };

export const svgOf = (part: Part, scale = 1): string => {
  const [x, y, w, h] = part.box;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${Math.ceil(w * scale)}" height="${Math.ceil(h * scale)}">${part.svg}</svg>`;
};
