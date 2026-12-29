/**
 * Juragan Kebun — all tunable game data lives here.
 *
 * Money is counted in thousands of rupiah ("k") everywhere in the code:
 * a price of 15 is Rp 15.000. Times are in seconds.
 *
 * There is no limit on scores, so earnings can be retuned freely.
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
  { id: 'bawang', name: 'Shallot', localName: 'Bawang merah', origin: 'Brebes', seed: 3, price: 5, grow: 12, regrow: 0, harvests: 1, yield: 2, fresh: 34, terrace: 0, unlockAt: 0 },
  { id: 'padi', name: 'Rice', localName: 'Padi', origin: 'Cianjur', seed: 5, price: 5, grow: 19, regrow: 0, harvests: 1, yield: 3, fresh: 38, terrace: 0, unlockAt: 0 },
  { id: 'cabai', name: 'Chili', localName: 'Cabai rawit', origin: 'Lombok', seed: 9, price: 9, grow: 22, regrow: 16, harvests: 2, yield: 2, fresh: 36, terrace: 1, unlockAt: 0 },
  { id: 'teh', name: 'Tea', localName: 'Teh', origin: 'Puncak', seed: 20, price: 11, grow: 26, regrow: 20, harvests: 3, yield: 2, fresh: 36, terrace: 2, unlockAt: 80 },
  { id: 'kelapa', name: 'Coconut', localName: 'Kelapa', origin: 'Manado', seed: 28, price: 15, grow: 36, regrow: 26, harvests: 3, yield: 2, fresh: 48, terrace: 0, unlockAt: 160 },
  { id: 'kopi', name: 'Coffee', localName: 'Kopi', origin: 'Gayo', seed: 42, price: 20, grow: 42, regrow: 30, harvests: 3, yield: 2, fresh: 40, terrace: 2, unlockAt: 280 },
  { id: 'apel', name: 'Apple', localName: 'Apel', origin: 'Malang', seed: 58, price: 25, grow: 51, regrow: 34, harvests: 3, yield: 2, fresh: 40, terrace: 2, unlockAt: 450 },
  { id: 'durian', name: 'Durian', localName: 'Durian', origin: 'Medan', seed: 85, price: 62, grow: 68, regrow: 45, harvests: 3, yield: 1, fresh: 40, terrace: 1, unlockAt: 700 },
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

/** What big buyers order: four to six kinds of crops in one set. */
export const FEASTS: Dish[] = [
  { id: 'tumpeng', name: 'Nasi Tumpeng', needs: { padi: 4, bawang: 2, cabai: 2, kelapa: 1 } },
  { id: 'selamatan', name: 'Selamatan', needs: { padi: 3, bawang: 2, kelapa: 1, teh: 2, kopi: 1 } },
  { id: 'prasmanan', name: 'Prasmanan', needs: { padi: 3, bawang: 2, cabai: 2, teh: 2, apel: 1 } },
  { id: 'oleh-oleh', name: 'Oleh-Oleh', needs: { teh: 2, kopi: 2, kelapa: 2, apel: 1 } },
  { id: 'kapal', name: 'Bekal Kapal', needs: { padi: 3, cabai: 2, kelapa: 2, kopi: 1, durian: 1 } },
  { id: 'pesta', name: 'Pesta Kebun', needs: { padi: 3, bawang: 2, cabai: 2, teh: 1, kopi: 1, apel: 1 } },
  { id: 'hajatan', name: 'Hajatan', needs: { padi: 3, bawang: 2, kelapa: 1, teh: 1, apel: 1, durian: 1 } },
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
  /** Big buyers only: the first day they come. They order from FEASTS. */
  fromDay?: number;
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
  { id: 'katering', names: ['Bu Retno', 'Bu Yuli', 'Bu Endah'], pay: 1.15, patience: 1.1, fromDay: 3 },
  { id: 'lurah', names: ['Pak Lurah'], pay: 1.2, patience: 1.2, fromDay: 3 },
  { id: 'kapten', names: ['Kapt. Adi', 'Kapt. Riko'], pay: 1.3, patience: 1, fromDay: 4 },
  { id: 'pengantin', names: ['Mbak Sri', 'Mbak Rini'], pay: 1.35, patience: 1, fromDay: 4 },
];

export const ORDER_SLOTS = 3;
/** Everyone haggles: each buyer pays up to this much more or less than usual. */
export const HAGGLE = 0.15;
/** Sets pay this much over the base price of their parts. */
export const SET_PREMIUM = 1.65;
/** Later in the day some buyers want a double set. */
export const BULK_CHANCE = 0.28;
export const BULK_BONUS = 1.05;

/** Big buyers pay this much extra on top of the premium, and wait longer. */
export const FEAST_BONUS = 1.2;
export const PATIENCE_FEAST = 40;
/** From day 3: the chance that a new buyer is a big one, by day. The first is certain. */
export const BIG_CHANCE: Record<number, number> = { 3: 0.4, 4: 0.55 };
/** One ticket always stays free for smaller orders. */
export const BIG_AT_ONCE = 2;
/** A big set takes time, so no big buyers come later than this before nightfall. */
export const BIG_LAST_CALL = 45;

/** "Laris manis" (selling like hot cakes): bonus per set served in a row. */
export const STREAK_STEP = 0.08;
export const STREAK_MAX = 5;

/**
 * Tips follow the buyer's patience. Served at once they add TIP_MAX to the price,
 * which falls to TIP_MIN at TIP_UNTIL. With less patience left than that: no tip.
 */
export const TIP_MAX = 0.3;
export const TIP_MIN = 0.05;
export const TIP_UNTIL = 0.5;
/** A buyer who leaves unserved charges this share of the set's price. */
export const MISS_FINE = 0.15;
/** How long buyers wait: a base, plus time to grow the slowest part. */
export const PATIENCE_BASE = 55;
export const PATIENCE_PER_GROW = 1.25;
export const PATIENCE_BULK = 18;
/** The first buyers come one by one, so new players can find their feet. */
export const FIRST_BUYERS = [0, 28, 60];
/** On later mornings they come a little quicker. */
export const MORNING_BUYERS = [1, 10, 22];
export const NEXT_BUYER: [number, number] = [5, 9];
/** No new buyers this close to nightfall: there would be no time to serve them. */
export const LAST_CALL = 15;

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
  { id: 'sawah', name: 'Scarecrow', localName: 'Orang-orangan sawah', costs: [40, 120], effect: n => `Ripe crops last ${percent(FRESH_BONUS * n)} longer, ${n > 1 ? 'half as many' : 'fewer'} monkeys`, short: n => `Fresh +${percent(FRESH_BONUS * n)}` },
  { id: 'kompos', name: 'Compost', localName: 'Kompos', costs: [55], effect: () => `Free clean-up, and cleaned soil grows ${percent(COMPOST_BOOST - 1)} faster`, short: () => 'Free clean' },
];

export const UPGRADE: Record<UpgradeId, Upgrade> = Object.fromEntries(UPGRADES.map(u => [u.id, u])) as Record<UpgradeId, Upgrade>;

// ------------------------------------------------------------------ helpers
export type HelperId = 'cleaner' | 'guard' | 'picker' | 'seller';

/** The cleaner clears a bad crop for this share of the usual cost. */
export const CLEANER_SHARE = 0.5;
/** The harvester takes this share of what the crop sells for at that moment. */
export const PICKER_SHARE = 0.15;
/** They only pick crops with less than this share of their fresh time left. */
export const PICKER_FROM = 0.5;

/** Hired once, they stay for the rest of the game. */
export interface Helper {
  id: HelperId;
  name: string;
  cost: number;
  /** Seconds a job waits before they do it, so a quick player can be first. */
  pause: number;
  /** The shop card: the job, what they do, and the catch. */
  short: string;
  does: string;
  catch: string;
  /** Follows the name in a sentence. */
  effect: string;
}

export const HELPERS: Helper[] = [
  { id: 'cleaner', name: 'Mang Ujang', cost: 30, pause: 2.5, short: 'Cleaner', does: 'Clears bad crops', catch: `at ${percent(CLEANER_SHARE)} of the cost`, effect: `clears crops that go bad, for ${percent(CLEANER_SHARE)} of the cost` },
  { id: 'guard', name: 'Kang Dadang', cost: 80, pause: 1.5, short: 'Guard', does: 'Chases monkeys', catch: 'keeps their coins', effect: 'chases monkeys away, but keeps the coins they drop' },
  { id: 'picker', name: 'Lik Paijo', cost: 120, pause: 5, short: 'Harvester', does: 'Saves old crops', catch: `slow, takes ${percent(PICKER_SHARE)}`, effect: `slowly harvests crops that are about to go bad, for ${percent(PICKER_SHARE)} of their price` },
  { id: 'seller', name: 'Mbok Yem', cost: 500, pause: 1.25, short: 'Server', does: 'Serves buyers', catch: 'keeps the tips', effect: 'serves buyers when their set is complete, but keeps the tip' },
];

export const HELPER: Record<HelperId, Helper> = Object.fromEntries(HELPERS.map(h => [h.id, h])) as Record<HelperId, Helper>;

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
/**
 * The clock runs by day only. Each evening it stops until the player starts the
 * next day; the last day ends at sunset and closes the market.
 */
export const DAYS = 4;
export const DAY_SECONDS = 120;
export const GAME_SECONDS = DAYS * DAY_SECONDS;
export const START_CASH = 50;
/** Buyers pay more in the last stretch of the last day. */
export const RUSH_SECONDS = 60;
export const RUSH_BONUS = 1.3;
/** What is left in the barn at the end sells at this share of the base price. */
export const CLOSING_SALE = 0.6;

export const RAIN_SECONDS = 16;
export const RAIN_BOOST = 1.6;
/** No two games are the same: how often it rains each day (from, to), at any time. */
export const RAINS_A_DAY: [number, number] = [0, 2];

export const NEWS_SECONDS = 25;
export const NEWS_A_DAY: [number, number] = [1, 2];
/** The first day starts quietly: no rain or news before this. */
export const QUIET_START = 50;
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

/** The volcano erupts once, on this day, at any time but the first and last seconds. */
export const VOLCANO_DAY = 2;
export const VOLCANO_MARGIN = 15;
/** Seconds between the warning and the ash that buries every crop on the farm. */
export const VOLCANO_WARNING = 3.5;

/** The first monkey comes this long after the start, plus up to MONKEY_LATE. */
export const MONKEY_FROM = 125;
export const MONKEY_LATE = 40;
/** Each scarecrow level makes the time between visits this much longer. */
export const SCARECROW_DELAY = 0.5;
/** Seconds between visits, and how many come at once at most, by day. */
export const MONKEY_EVERY: Record<number, [number, number]> = { 1: [42, 62], 2: [42, 62], 3: [22, 34], 4: [16, 26] };
export const MONKEY_GROUP: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 3 };
export const MONKEY_PATIENCE = 8;
export const MONKEY_TIP = 5;

/** A player with no money, no stock and nothing growing gets this much to start again. */
export const RESTART_CASH = 15;

/** What it costs to clear a rotten crop. */
export function cleanCost(crop: Crop): number {
  return 2 + Math.round(crop.seed * 0.3);
}

// ------------------------------------------------------------------- ranks
export const RANKS: { min: number; title: string; note: string }[] = [
  { min: 15000, title: 'Sultan Kebun', note: 'The whole village talks about your garden.' },
  { min: 12000, title: 'Tuan Tanah', note: 'Half the hill carries your name.' },
  { min: 9000, title: 'Juragan', note: 'You run the hill now.' },
  { min: 6500, title: 'Saudagar', note: 'Buyers come from the next island for you.' },
  { min: 4500, title: 'Mandor', note: 'Solid business. More land next time.' },
  { min: 3000, title: 'Bakul Pasar', note: 'Everyone at the market knows your stall.' },
  { min: 1500, title: 'Petani', note: 'An honest harvest. The hill likes you.' },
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
