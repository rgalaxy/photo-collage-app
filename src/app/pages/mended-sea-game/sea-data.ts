import type { IronKind } from './art/iron';
import type { PotKind } from './art/fish-models';

/** Every number that shapes the game lives here. */

export const GAME_SECONDS = 300;
export const CHAPTERS = ['Dawn', 'Morning', 'Noon', 'Dusk', 'Night'] as const;
export const CHAPTER_SECONDS = GAME_SECONDS / CHAPTERS.length;

export type FishKind = PotKind | 'dragon';
export type CoinKind = 'copper' | 'silver' | 'gold' | 'pearl';

export interface Species {
  kind: FishKind;
  name: string;
  glaze: string;
  about: string;
  cost: number;
  /** What the appraiser pays for a full-grown one without seams. */
  value: number;
  /** Coin value for small, medium and large, and seconds between coins. */
  coins: [number, number, number];
  every: number;
  /** Seconds between "just fed" and the first crack. */
  fed: number;
  speed: number;
  /** Half the body length in world units when full grown. */
  reach: number;
}

export const SPECIES: Record<FishKind, Species> = {
  goldfish: { kind: 'goldfish', name: 'Goldfish', glaze: 'Blue and white', about: 'Cheap, cheerful, lovely in gold.', cost: 100, value: 200, coins: [10, 24, 45], every: 7, fed: 27, speed: 1.5, reach: 0.95 },
  puffer: { kind: 'puffer', name: 'Puffer', glaze: 'Celadon', about: 'Its spines hurt any shark that bites.', cost: 250, value: 600, coins: [20, 55, 100], every: 8, fed: 32, speed: 1.05, reach: 0.95 },
  moonfish: { kind: 'moonfish', name: 'Moonfish', glaze: 'Kutani colours', about: 'Drops gold. The best earner.', cost: 600, value: 800, coins: [45, 120, 220], every: 9, fed: 29, speed: 1.3, reach: 1.05 },
  koi: { kind: 'koi', name: 'Koi', glaze: 'Iron red', about: 'Mend it three times and see.', cost: 800, value: 1000, coins: [30, 75, 140], every: 9, fed: 19, speed: 1.75, reach: 1.2 },
  dragon: { kind: 'dragon', name: 'Dragon', glaze: 'Mended', about: 'Never hungry. Hunts iron.', cost: 0, value: 5000, coins: [300, 300, 300], every: 7, fed: Infinity, speed: 2.9, reach: 1.4 },
};
export const SHOP_FISH: PotKind[] = ['goldfish', 'puffer', 'moonfish', 'koi'];

export type ToolId = 'brush' | 'mallet' | 'hermit';
export interface Tool { id: ToolId; name: string; about: string; costs: number[] }
export const TOOLS: Record<ToolId, Tool> = {
  hermit: { id: 'hermit', name: 'Teacup crab', about: 'Collects coins from the sand.', costs: [300, 700] },
  brush: { id: 'brush', name: 'Wider brush', about: 'One more drop of gold per tap.', costs: [200, 550] },
  mallet: { id: 'mallet', name: 'Mallet', about: 'Hits iron harder.', costs: [200, 550] },
};
export const TOOL_ORDER: ToolId[] = ['hermit', 'brush', 'mallet'];

export const START_MONEY = 200;
export const START_FISH = 2;
export const TANK_LIMIT = 20;
export const FEED_COST = 5;
export const MAX_DROPS = 14;
/** A growing fish looks for food once its meal is down to this share. A grown one waits until nothing is left. */
export const PECKISH = 0.55;
/** How far a grown fish goes for food before its ring shows. */
export const NIBBLE_REACH = 2;
/** Seconds from the first crack until it shatters. */
export const CRACK_SECONDS = 14;
/** Cracked at least this far, gold leaves a seam. Below it the crack just closes. */
export const MEND_FROM = 0.3;
/** A mend this late is a masterpiece and pays at once. */
export const MASTER_FROM = 0.75;
export const MAX_SEAMS = 3;
/** Meals needed for medium and large. */
export const GROW_AT = [2, 5];
export const SIZE_VALUE = [0.5, 0.8, 1.2];
/** Every seam adds half the price again. */
export const SEAM_BONUS = 0.5;
/** Collectors want variety: after this many of one kind, the rest fetch half. */
export const FULL_PRICE_COUNT = 5;
export const MAX_DRAGONS = 3;
export const COLLECTION_BONUS = 0.15;
/** Coins left over count, but far less than what they could have bought. */
export const COINS_PER_POINT = 5;
export const COIN_REST = 9;

/** A bite, in seconds after the food is taken: the mouth shuts, then it munches. Shared by what you see and what you hear. */
export const GULP = 0.12;
export const CHOMPS = [0.3, 0.49, 0.68];

export interface IronSpec { name: string; hp: number; bounty: number; stay: number; bite: number; reach: number }
export const IRON: Record<IronKind, IronSpec> = {
  kettle: { name: 'Kettle crab', hp: 7, bounty: 60, stay: 20, bite: 0, reach: 1.05 },
  hammerhead: { name: 'Hammerhead', hp: 14, bounty: 160, stay: 30, bite: 0.55, reach: 1.5 },
  bell: { name: 'Bell angler', hp: 85, bounty: 1200, stay: 42, bite: 0.7, reach: 2.1 },
};
/** Who comes when, in seconds. Later visitors are tougher. */
export const WAVES: { at: number; who: IronKind[]; tough: number }[] = [
  { at: 48, who: ['kettle'], tough: 0.8 },
  { at: 84, who: ['hammerhead'], tough: 0.8 },
  { at: 126, who: ['kettle', 'kettle'], tough: 1.1 },
  { at: 158, who: ['hammerhead', 'hammerhead'], tough: 1.2 },
  { at: 206, who: ['hammerhead', 'kettle', 'kettle'], tough: 1.7 },
  { at: 246, who: ['bell'], tough: 1 },
];
export const WARN_SECONDS = 4;

export const RANKS = [
  { min: 40000, title: 'Living Treasure', line: 'Museums will argue over this sea for a century.' },
  { min: 26000, title: 'Keeper of the Mended Sea', line: 'Every scar in here is worth more than the pot.' },
  { min: 14000, title: 'Kiln Master', line: 'You know exactly how long to wait.' },
  { min: 5000, title: 'Village Potter', line: 'Honest work, a little gold on your fingers.' },
  { min: 0, title: 'Apprentice', line: 'Broken pots are how everyone starts.' },
];

export const coinKind = (value: number): CoinKind => (value >= 250 ? 'pearl' : value >= 90 ? 'gold' : value >= 30 ? 'silver' : 'copper');
export const money = (n: number): string => Math.round(n).toLocaleString('en-US');
