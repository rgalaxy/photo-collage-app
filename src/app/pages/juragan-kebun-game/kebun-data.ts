/**
 * Juragan Kebun — all tunable game data lives here.
 *
 * Money is counted in thousands of rupiah ("k") everywhere in the code:
 * a price of 15 is Rp 15.000. Times are in seconds.
 *
 * If you retune anything that changes how much a run can earn, also check the
 * score cap in supabase/migrations/20261228000000_create_juragan_kebun_scores.sql.
 */

export type CropId = 'padi' | 'bawang' | 'cabai' | 'kelapa' | 'teh' | 'kopi' | 'apel' | 'durian';

/** 0 = coast (lowest), 1 = slope, 2 = highland. */
export type Terrace = 0 | 1 | 2;

export const TERRACE_NAMES: Record<Terrace, string> = { 0: 'Coast', 1: 'Slope', 2: 'Highland' };

export interface Crop {
  id: CropId;
  name: string;
  localName: string;
  /** Where in Indonesia it is famous for growing. */
  origin: string;
  seed: number;
  /** Base market price for one unit. */
  price: number;
  /** Seconds from planting to first harvest. */
  grow: number;
  /** Seconds from one harvest to the next (only when harvests > 1). */
  regrow: number;
  /** How many times one planting can be harvested. */
  harvests: number;
  /** Units per harvest. */
  yield: number;
  /** Seconds a ripe crop stays good before it rots. */
  fresh: number;
  terrace: Terrace;
  /** Buyers only ask for a crop once the player has earned this much. */
  unlockAt: number;
}

export const CROPS: Crop[] = [
  { id: 'bawang', name: 'Shallot', localName: 'Bawang merah', origin: 'Brebes', seed: 3, price: 5, grow: 8, regrow: 0, harvests: 1, yield: 2, fresh: 22, terrace: 0, unlockAt: 0 },
  { id: 'padi', name: 'Rice', localName: 'Padi', origin: 'Cianjur', seed: 5, price: 5, grow: 12, regrow: 0, harvests: 1, yield: 3, fresh: 25, terrace: 0, unlockAt: 0 },
  { id: 'cabai', name: 'Chili', localName: 'Cabai rawit', origin: 'Lombok', seed: 9, price: 9, grow: 14, regrow: 10, harvests: 2, yield: 2, fresh: 24, terrace: 1, unlockAt: 0 },
  { id: 'teh', name: 'Tea', localName: 'Teh', origin: 'Puncak', seed: 20, price: 11, grow: 17, regrow: 13, harvests: 3, yield: 2, fresh: 24, terrace: 2, unlockAt: 80 },
  { id: 'kelapa', name: 'Coconut', localName: 'Kelapa', origin: 'Manado', seed: 28, price: 15, grow: 23, regrow: 17, harvests: 3, yield: 2, fresh: 32, terrace: 0, unlockAt: 160 },
  { id: 'kopi', name: 'Coffee', localName: 'Kopi', origin: 'Gayo', seed: 42, price: 20, grow: 27, regrow: 19, harvests: 3, yield: 2, fresh: 27, terrace: 2, unlockAt: 280 },
  { id: 'apel', name: 'Apple', localName: 'Apel', origin: 'Malang', seed: 58, price: 25, grow: 33, regrow: 22, harvests: 3, yield: 2, fresh: 27, terrace: 2, unlockAt: 450 },
  { id: 'durian', name: 'Durian', localName: 'Durian', origin: 'Medan', seed: 85, price: 62, grow: 43, regrow: 29, harvests: 3, yield: 1, fresh: 27, terrace: 1, unlockAt: 700 },
];

export const CROP: Record<CropId, Crop> = Object.fromEntries(CROPS.map(c => [c.id, c])) as Record<CropId, Crop>;

// ------------------------------------------------------------------- buyers
/** A set a buyer can ask for: the ingredients of a real dish. */
export interface Dish {
  id: string;
  name: string;
  needs: Partial<Record<CropId, number>>;
}

export const DISHES: Dish[] = [
  { id: 'bawang-goreng', name: 'Bawang Goreng', needs: { bawang: 4 } },
  { id: 'nasi-liwet', name: 'Nasi Liwet', needs: { padi: 3, bawang: 1 } },
  { id: 'sambal', name: 'Sambal Bawang', needs: { bawang: 2, cabai: 2 } },
  { id: 'nasi-goreng', name: 'Nasi Goreng', needs: { padi: 3, bawang: 2, cabai: 1 } },
  { id: 'warteg', name: 'Paket Warteg', needs: { padi: 3, cabai: 2, teh: 1 } },
  { id: 'es-teh', name: 'Es Teh Rame', needs: { teh: 4 } },
  { id: 'nasi-uduk', name: 'Nasi Uduk', needs: { padi: 3, kelapa: 1, bawang: 2 } },
  { id: 'rendang', name: 'Bumbu Rendang', needs: { kelapa: 2, cabai: 2, bawang: 2 } },
  { id: 'warkop', name: 'Warkop Pagi', needs: { kopi: 2, teh: 2 } },
  { id: 'es-kopi', name: 'Kopi Kelapa', needs: { kopi: 2, kelapa: 1 } },
  { id: 'rujak', name: 'Rujak Apel', needs: { apel: 2, cabai: 2 } },
  { id: 'teh-apel', name: 'Teh Apel', needs: { apel: 2, teh: 2 } },
  { id: 'kopi-durian', name: 'Kopi Durian', needs: { kopi: 2, durian: 1 } },
  { id: 'ketan-durian', name: 'Ketan Durian', needs: { durian: 1, padi: 3, kelapa: 1 } },
  { id: 'es-durian', name: 'Es Durian', needs: { durian: 2, kelapa: 1 } },
  { id: 'parsel', name: 'Parsel Raya', needs: { apel: 2, kopi: 2, durian: 1 } },
];

export interface Buyer {
  /** Picture in buyers/<id>.svg. */
  id: string;
  /** One is picked at random for each visit. */
  names: string[];
  /** Multiplies the price of the set. */
  pay: number;
  /** Multiplies how long they wait. */
  patience: number;
}

export const BUYERS: Buyer[] = [
  { id: 'bu-sari', names: ['Bu Sari', 'Bu Tini', 'Bu Lilis'], pay: 1, patience: 1.1 },
  { id: 'pak-kumis', names: ['Pak Kumis', 'Pak Darto', 'Pak Asep'], pay: 1.05, patience: 1 },
  { id: 'mas-ojol', names: ['Mas Joko', 'Mas Budi', 'Mas Agus'], pay: 1.25, patience: 0.8 },
  { id: 'mbak-ayu', names: ['Mbak Ayu', 'Mbak Putri', 'Mbak Dewi'], pay: 1.1, patience: 0.95 },
  { id: 'nenek', names: ['Nek Ijah', 'Nek Minah', 'Nek Sumi'], pay: 0.95, patience: 1.4 },
  { id: 'chef', names: ['Chef Bima', 'Chef Rudi'], pay: 1.2, patience: 0.85 },
  { id: 'turis', names: ['Mr. Tom', 'Mr. Ben', 'Mr. Leo'], pay: 1.3, patience: 0.85 },
  { id: 'pak-batik', names: ['Pak Hadi', 'Pak Yusuf', 'Pak Made'], pay: 1.15, patience: 0.9 },
];

export const ORDER_SLOTS = 3;
/** Sets pay this much over the base price of their parts. */
export const SET_PREMIUM = 1.65;
/** Later in the day some buyers want a double set. */
export const BULK_CHANCE = 0.28;
export const BULK_BONUS = 1.05;

/** "Laris manis" (selling like hot cakes): bonus per set served in a row. */
export const STREAK_STEP = 0.08;
export const STREAK_MAX = 5;

/** Buyers tip on top of the price: the most when served at once, then less. */
export const TIP_MAX = 0.2;
export const TIP_MIN = 0.05;
/** A buyer who leaves unserved charges this share of the set's price. */
export const MISS_FINE = 0.15;
/** How long buyers wait: a base, plus time to grow the slowest part. */
export const PATIENCE_BASE = 44;
export const PATIENCE_PER_GROW = 1.25;
export const PATIENCE_BULK = 14;
/** The first buyers come one by one, so new players can find their feet. */
export const FIRST_BUYERS = [0, 24, 55];
export const NEXT_BUYER: [number, number] = [3.5, 6.5];

/** Every unit sold loose pushes that crop's market price down this much… */
export const MARKET_FLOOD = 0.07;
/** …and the price recovers at this rate (share of the gap per second). */
export const MARKET_RECOVERY = 0.05;
/** Seconds between changes of direction. */
export const MARKET_DRIFT: [number, number] = [12, 18];
export const MARKET_FLOOR = 0.25;

// ----------------------------------------------------------------- upgrades
export type UpgradeId = 'gembor' | 'bibit' | 'arit' | 'lumbung' | 'sawah' | 'kompos';

/** Strength of one level of each tool. The shop texts below follow these. */
export const BARN_CAPACITY = [16, 24, 34, 50];
export const GROW_BONUS = 0.2;
export const PRICE_BONUS = 0.1;
export const BONUS_CROP_CHANCE = 0.25;
export const FRESH_BONUS = 0.5;
export const COMPOST_BOOST = 1.5;

export const percent = (part: number): string => `${Math.round(part * 100)}%`;

export interface Upgrade {
  id: UpgradeId;
  name: string;
  localName: string;
  costs: number[];
  /** What a level gives, in full and as a short label for the shop card. */
  effect: (level: number) => string;
  short: (level: number) => string;
}

export const UPGRADES: Upgrade[] = [
  { id: 'gembor', name: 'Watering can', localName: 'Gembor', costs: [45, 140, 340], effect: n => `Crops grow ${percent(GROW_BONUS * n)} faster`, short: n => `Grow +${percent(GROW_BONUS * n)}` },
  { id: 'bibit', name: 'Prime seeds', localName: 'Bibit unggul', costs: [80, 230, 520], effect: n => `Everything sells for ${percent(PRICE_BONUS * n)} more`, short: n => `Price +${percent(PRICE_BONUS * n)}` },
  { id: 'arit', name: 'Sickle', localName: 'Arit', costs: [60, 180, 420], effect: n => `${percent(BONUS_CROP_CHANCE * n)} chance of a bonus crop`, short: n => `Bonus ${percent(BONUS_CROP_CHANCE * n)}` },
  { id: 'lumbung', name: 'Rice barn', localName: 'Lumbung', costs: [30, 90, 220], effect: n => `The barn holds ${BARN_CAPACITY[n]} crops`, short: n => `Holds ${BARN_CAPACITY[n]}` },
  { id: 'sawah', name: 'Scarecrow', localName: 'Orang-orangan sawah', costs: [40, 120], effect: n => `Ripe crops last ${percent(FRESH_BONUS * n)} longer, ${n > 1 ? 'no' : 'fewer'} monkeys`, short: n => `Fresh +${percent(FRESH_BONUS * n)}` },
  { id: 'kompos', name: 'Compost', localName: 'Kompos', costs: [55], effect: () => `Free clean-up, and cleaned soil grows ${percent(COMPOST_BOOST - 1)} faster`, short: () => 'Free clean' },
];

export const UPGRADE: Record<UpgradeId, Upgrade> = Object.fromEntries(UPGRADES.map(u => [u.id, u])) as Record<UpgradeId, Upgrade>;

// --------------------------------------------------------------------- land
export const GRID = 4;
/** Terraces wrap around the back corner of the hill, like contour lines. */
export function terraceAt(c: number, r: number): Terrace {
  const ring = Math.max(c, r);
  return ring <= 1 ? 2 : ring === 2 ? 1 : 0;
}
/** Plots owned at the start, as [column, row]. */
export const STARTING_PLOTS: [number, number][] = [[3, 3], [2, 3], [3, 2], [1, 3], [3, 1]];
/** Price of the next plot on each terrace; buying one moves to the next price. */
export const PLOT_PRICES: Record<Terrace, number[]> = {
  0: [15, 25],
  1: [35, 50, 70, 95, 125],
  2: [60, 90, 130, 180],
};
/** A crop on the terrace it likes grows this much faster. */
export const TERRACE_BOOST = 1.35;

// ----------------------------------------------------------------- the clock
export const GAME_SECONDS = 360;
/**
 * One day and night in the sky. Only for looks: it changes nothing else.
 * At 144 the game ends exactly at sunset on the third day.
 */
export const DAY_NIGHT_SECONDS = 144;
export const START_CASH = 50;
/** Buyers pay more in the last stretch of the game. */
export const RUSH_SECONDS = 60;
export const RUSH_BONUS = 1.3;
/** What is left in the barn at the end sells at this share of the base price. */
export const CLOSING_SALE = 0.6;

export const RAIN_SECONDS = 16;
export const RAIN_BOOST = 1.6;
export const RAIN_TIMES = [110, 235];

export const NEWS_SECONDS = 25;
export const NEWS_TIMES = [75, 140, 205, 270];
export const NEWS_LINES: Record<CropId, string> = {
  bawang: 'Shallot shortage in Brebes!',
  padi: 'Everyone is cooking rice today!',
  cabai: 'Chili prices are on fire again!',
  teh: 'Tea exporters are in town!',
  kelapa: 'Coconut craze at the beach!',
  kopi: 'Coffee festival in town!',
  apel: 'Malang apples are trending!',
  durian: 'Durian party in the village!',
};

export const MONKEY_FROM = 95;
export const MONKEY_EVERY: [number, number] = [32, 48];
export const MONKEY_PATIENCE = 8;
export const MONKEY_TIP = 5;

/** What it costs to clear a rotten crop. */
export function cleanCost(crop: Crop): number {
  return 2 + Math.round(crop.seed * 0.3);
}

// ------------------------------------------------------------------- ranks
export const RANKS: { min: number; title: string; note: string }[] = [
  { min: 9000, title: 'Sultan Kebun', note: 'The whole village talks about your garden.' },
  { min: 5000, title: 'Juragan', note: 'You run the hill now.' },
  { min: 2500, title: 'Mandor', note: 'Solid business. More land next time.' },
  { min: 1000, title: 'Petani', note: 'An honest harvest. The hill likes you.' },
  { min: 0, title: 'Anak Magang', note: 'Every juragan starts as an intern.' },
];

// -------------------------------------------------------------- formatting
/** Full rupiah: 1245 -> "Rp 1.245.000". */
export function rupiah(k: number): string {
  if (k === 0) return 'Rp 0';
  return 'Rp ' + String(Math.round(k)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + '.000';
}
/** Short price: 1245 -> "1.245k". */
export function short(k: number): string {
  return String(Math.round(k)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + 'k';
}
