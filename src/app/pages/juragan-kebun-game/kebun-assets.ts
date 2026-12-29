import { CROPS, CropId, HelperId, Terrace } from './kebun-data';

/**
 * Every picture in the game is listed here. To change one, replace the file in
 * src/assets/images/juragan-kebun/ (or point `src` at a new file — SVG, PNG and
 * WebP all work, at any resolution). See the README in that folder.
 *
 * w/h  = drawn size in art units, where one ground tile is 128 units wide.
 * x/y  = the point of the picture that sits on the centre of the tile.
 *
 * A file that is missing or broken shows up as a labelled placeholder box, so
 * the game stays playable while art is being replaced.
 */
export const ART_BASE = 'assets/images/juragan-kebun/';

export interface SpriteDef { src: string; w: number; h: number; x: number; y: number }

const plant = (file: string): SpriteDef => ({ src: `crops/${file}.svg`, w: 128, h: 176, x: 64, y: 140 });
const tile = (file: string, h: number): SpriteDef => ({ src: `terrain/${file}.svg`, w: 128, h, x: 64, y: 32 });
const patch = (file: string): SpriteDef => ({ src: `terrain/${file}.svg`, w: 128, h: 88, x: 64, y: 44 });
const tool = (file: string): SpriteDef => ({ src: `upgrades/${file}.svg`, w: 80, h: 80, x: 40, y: 70 });

export const SPRITES = {
  // ground
  'ground-0': tile('coast', 168),
  'ground-1': tile('slope', 136),
  'ground-2': tile('highland', 136),
  soil: patch('soil'),
  'soil-rich': patch('soil-rich'),
  paddy: patch('paddy'),
  locked: patch('locked'),
  sign: { src: 'terrain/sign.svg', w: 96, h: 64, x: 48, y: 60 },
  // first growth stage: field crops and trees
  sprout: plant('sprout'),
  sapling: plant('sapling'),
  // things on the hill
  volcano: { src: 'props/volcano.svg', w: 282, h: 220, x: 141, y: 214 },
  warung: { src: 'props/warung.svg', w: 138, h: 129, x: 69, y: 112 },
  penjor: { src: 'props/penjor.svg', w: 92, h: 169, x: 30, y: 163 },
  pisang: { src: 'props/pisang.svg', w: 106, h: 121, x: 53, y: 113 },
  bunga: { src: 'props/bunga.svg', w: 84, h: 56, x: 42, y: 40 },
  monkey: { src: 'props/monkey.svg', w: 84, h: 84, x: 42, y: 78 },
  // hired helpers
  cleaner: { src: 'props/helper-cleaner.svg', w: 72, h: 96, x: 36, y: 90 },
  seller: { src: 'props/helper-seller.svg', w: 72, h: 96, x: 36, y: 90 },
  guard: { src: 'props/helper-guard.svg', w: 72, h: 96, x: 36, y: 90 },
  picker: { src: 'props/helper-picker.svg', w: 72, h: 96, x: 36, y: 90 },
  // thrown by the volcano
  lava: { src: 'props/lava.svg', w: 48, h: 48, x: 24, y: 24 },
  stink: { src: 'props/stink.svg', w: 64, h: 48, x: 32, y: 44 },
  'lumbung-0': { src: 'props/lumbung-0.svg', w: 128, h: 128, x: 64, y: 112 },
  'lumbung-1': { src: 'props/lumbung-1.svg', w: 128, h: 128, x: 64, y: 112 },
  'lumbung-2': { src: 'props/lumbung-2.svg', w: 128, h: 128, x: 64, y: 112 },
  'lumbung-3': { src: 'props/lumbung-3.svg', w: 128, h: 128, x: 64, y: 112 },
  // bought tools standing on the hill (same files as the shop icons)
  gembor: tool('gembor'),
  bibit: tool('bibit'),
  arit: tool('arit'),
  kompos: tool('kompos'),
  sawah: { src: 'upgrades/sawah.svg', w: 104, h: 104, x: 52, y: 94 },
} satisfies Record<string, SpriteDef>;

export type CropStage = 'young' | 'ripe' | 'rotten';
export type SpriteKey = keyof typeof SPRITES | `${CropId}-${CropStage}` | `item-${CropId}`;

/**
 * Crops that have their own rotten picture. The others show the ripe picture,
 * browned and wilted by code. Add an id here after dropping in
 * crops/<id>-rotten.svg.
 */
export const OWN_ROTTEN_ART: CropId[] = [];

/** Crops that start as a sapling instead of a patch of sprouts. */
export const TREE_CROPS: CropId[] = ['kelapa', 'apel', 'durian'];

export const itemIcon = (id: CropId): string => `${ART_BASE}items/${id}.svg`;
export const buyerIcon = (id: string): string => `${ART_BASE}buyers/${id}.svg`;
export const helperIcon = (id: HelperId): string => ART_BASE + SPRITES[id].src;
export const upgradeIcon = (id: string): string => `${ART_BASE}upgrades/${id}.svg`;

/** Key colour of each part of the hill: its walls, name banners and seed labels. */
export const TERRACE_COLORS: Record<Terrace, string> = { 0: '#c94f14', 1: '#087f8c', 2: '#7638c4' };
/** Brighter versions, for lighting up the ground of a terrace. */
export const TERRACE_GLOW: Record<Terrace, string> = { 0: '#ff9a3d', 1: '#1fd3e0', 2: '#b985ff' };

function allSprites(): Map<SpriteKey, SpriteDef> {
  const all = new Map<SpriteKey, SpriteDef>(Object.entries(SPRITES) as [SpriteKey, SpriteDef][]);
  for (const { id } of CROPS) {
    all.set(`${id}-young`, plant(`${id}-young`));
    all.set(`${id}-ripe`, plant(`${id}-ripe`));
    if (OWN_ROTTEN_ART.includes(id)) all.set(`${id}-rotten`, plant(`${id}-rotten`));
    all.set(`item-${id}`, { src: `items/${id}.svg`, w: 60, h: 60, x: 30, y: 30 });
  }
  return all;
}

export interface Sprite { def: SpriteDef; image: CanvasImageSource }
export type SpriteSet = Map<SpriteKey, Sprite>;

let loading: Promise<SpriteSet> | null = null;

/** Load every sprite once; later calls share the same result. */
export function loadSprites(): Promise<SpriteSet> {
  loading ??= Promise.all(
    [...allSprites()].map(async ([key, def]): Promise<[SpriteKey, Sprite]> => {
      try {
        return [key, { def, image: await loadImage(ART_BASE + def.src) }];
      } catch {
        return [key, { def, image: placeholder(key, def) }];
      }
    }),
  ).then(list => new Map(list));
  return loading;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

/** Stand-in for a missing file: a dashed box with the sprite's name. */
function placeholder(key: string, def: SpriteDef): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = def.w * 2;
  canvas.height = def.h * 2;
  const g = canvas.getContext('2d')!;
  g.scale(2, 2);
  g.fillStyle = 'rgba(255, 95, 162, 0.55)';
  g.strokeStyle = '#1d1b4a';
  g.lineWidth = 2;
  g.setLineDash([6, 4]);
  g.fillRect(4, 4, def.w - 8, def.h - 8);
  g.strokeRect(4, 4, def.w - 8, def.h - 8);
  g.fillStyle = '#1d1b4a';
  g.font = '700 12px sans-serif';
  g.textAlign = 'center';
  g.fillText(key, def.w / 2, def.h / 2, def.w - 12);
  return canvas;
}
