/** The working title. It is written here and nowhere else. */
export const GAME_TITLE = 'Tiny Tides';

/**
 * Every number of the game. Online the database decides, with the same numbers:
 * `serverConfig` below is copied into the migration, and a test fails when the
 * two are not the same (supabase/tests).
 */

// ------------------------------------------------------------------- the bay
export type ZoneId = 'shallows' | 'reef' | 'deep';
export const ZONE_IDS: ZoneId[] = ['shallows', 'reef', 'deep'];

export type FishId =
  | 'anchovy' | 'crab' | 'clownfish' | 'flyingfish' | 'pufferfish' | 'moonjelly'
  | 'mackerel' | 'parrotfish' | 'lionfish' | 'octopus' | 'turtle' | 'seahorse'
  | 'snapper' | 'grouper' | 'anglerfish' | 'hammerhead' | 'swordfish' | 'lanternray';

export interface FishRules { id: FishId; /** Out of 100 in its zone. */ chance: number; points: number }

export interface ZoneRules {
  /** Seconds until the real bite: the shortest and the longest. */
  bite: [number, number];
  /** Seconds a good reel takes, partly in the gold and partly in the green. */
  reel: number;
  /** How often the fish tugs: the least and the most. */
  tugs: [number, number];
  /** From small and common to big and rare. The last one is the rare fish of the zone. */
  fish: FishRules[];
}

/**
 * The common fish of a slow zone pays clearly more than one of a quick zone, so a
 * long wait never feels wasted. The big ones pay a little less in return, which
 * keeps the points per second about the same everywhere.
 */
export const ZONES: Record<ZoneId, ZoneRules> = {
  shallows: {
    bite: [1, 2.5], reel: 3, tugs: [0, 0],
    fish: [
      { id: 'anchovy', chance: 38, points: 7 }, { id: 'crab', chance: 22, points: 10 }, { id: 'clownfish', chance: 18, points: 12 },
      { id: 'flyingfish', chance: 11, points: 15 }, { id: 'pufferfish', chance: 8, points: 19 }, { id: 'moonjelly', chance: 3, points: 40 },
    ],
  },
  reef: {
    bite: [2, 4], reel: 5, tugs: [1, 1],
    fish: [
      { id: 'mackerel', chance: 40, points: 12 }, { id: 'parrotfish', chance: 24, points: 15 }, { id: 'lionfish', chance: 15, points: 18 },
      { id: 'octopus', chance: 10, points: 21 }, { id: 'turtle', chance: 7, points: 25 }, { id: 'seahorse', chance: 4, points: 60 },
    ],
  },
  deep: {
    bite: [3, 6], reel: 8, tugs: [2, 3],
    fish: [
      { id: 'snapper', chance: 38, points: 20 }, { id: 'grouper', chance: 24, points: 24 }, { id: 'anglerfish', chance: 16, points: 27 },
      { id: 'hammerhead', chance: 11, points: 31 }, { id: 'swordfish', chance: 7, points: 36 }, { id: 'lanternray', chance: 4, points: 75 },
    ],
  },
};
export const FISH_IDS: FishId[] = ZONE_IDS.flatMap(z => ZONES[z].fish.map(f => f.id));

// ----------------------------------------------------------------- busy water
/** How many fish are left in a zone: plenty, enough, or hardly any. */
export type Stock = 'full' | 'fair' | 'low';
/**
 * With others, every line that goes in takes fish out of that water, and they
 * come back by themselves, from none to full in `refill` seconds. One zone feeds
 * `feeds` of the room, and at least `least` people, so it runs low when most of
 * them are in the same place, and never because of one person alone.
 */
export const WATER = {
  refill: 25, feeds: 0.5, least: 1.2,
  /** Seconds of a catch that are the same everywhere: the throw, the hook, the leap and the card. */
  handling: 4,
  /** From this level on it is full, and below the other one it is low. */
  full: 0.66, low: 0.33,
  /** What that does to the wait for a bite, and to the chance of the rare fish. In low water only the first `small` kinds of the zone bite. */
  soon: 0.7, late: 1.5, luck: 2, small: 2,
};

// --------------------------------------------------------------------- a cast
/** Seconds. */
export const TIMES = {
  /** No bite comes sooner than this. */
  soonest: 0.4,
  cast: 0.8,
  /** How long the player has to answer a bite. */
  hook: 2,
  /** A reel may take this many times the ideal time before the fish escapes. */
  reelLimit: 3,
  leap: 1,
  /** A rare fish leaps in slow motion. */
  rareLeap: 1.7,
  reveal: 1.5,
  escape: 1.5,
};

/** Tension and the catch both run from 0 to 1. */
export const LINE = {
  start: 0.42,
  /** The green area: its middle and its width. */
  middle: 0.56,
  green: 0.44,
  /**
   * The gold band inside the green. The fish comes in `goldPace` times as fast
   * while the line is in it, and `greenPace` times in the rest of the green. It
   * rests low and then high, once each in `goldEvery` seconds, so it has to be
   * followed. `goldReach` is how far it goes, where 0.5 reaches the edges.
   */
  gold: 0.13,
  goldEvery: 6,
  goldReach: 0.42,
  goldPace: 1.8,
  greenPace: 0.6,
  /** The part of a reel spent in the gold where the clean bonus begins, and where it is full. */
  cleanFrom: 0.15,
  cleanAt: 0.5,
  /** Per second while holding, and while letting go. */
  rise: 0.5,
  fall: 0.52,
  /** How quickly the tension changes direction, in seconds. */
  ease: 0.1,
  /**
   * The fish swims away and back, which tightens and relaxes the line by up to
   * `swim` per second. It is always weaker than the player, but it means that
   * tapping in a steady rhythm without looking makes a messy reel.
   */
  swim: 0.24,
  swimEvery: 4.6,
  /** Seconds at full tension before the line slips, and what a slip costs. */
  slipAfter: 1,
  slipCost: 0.25,
  slipTo: 0.4,
};

export interface TugRules { warning: number; long: number; pull: number; rest: number }
export const TUG: TugRules = {
  /** The fish shows a tug this long before it comes. */
  warning: 0.5,
  long: 0.9,
  /** Holding during a tug tightens the line this many times faster. */
  pull: 2.6,
  /** Letting go during a tug settles the line here, inside the green. */
  rest: 0.56,
};

/** Relaxed Mode gives more room and more time. It never makes a catch faster. */
export const RELAXED = { hook: 3.5, green: 1.4, tug: { ...TUG, warning: 0.9, pull: 1.7 } as TugRules };

// ---------------------------------------------------------------------- rods
/**
 * Everybody picks one before each match, and all of them are free. They change
 * how it feels to fish, not how much it pays: with the same skill they end within
 * a tenth of each other, and none is the best in every zone. Nothing here is
 * about luck, and a giant bends all of them the same.
 */
export type RodId = 'bamboo' | 'oak' | 'needle';
export interface RodRules {
  /** Seconds the bite comes sooner. */
  sooner: number;
  /** Times the width of the green area. */
  room: number;
  /** How fast the fish comes in, in the green and in the gold. */
  green: number; gold: number;
  /** Times the pull of a tug for somebody who keeps holding, and times its length. */
  pull: number; tug: number;
  /** Seconds at full tension before the line slips. */
  slip: number;
}
/** Neither good nor bad at anything. Nobody can pick it, the others are measured against it. */
export const PLAIN_ROD: RodRules = { sooner: 0, room: 1, green: LINE.greenPace, gold: LINE.goldPace, pull: 1, tug: 1, slip: LINE.slipAfter };
export const RODS: Record<RodId, RodRules> = {
  bamboo: { ...PLAIN_ROD, sooner: 0.65, pull: 1.8, tug: 2 },
  oak: { ...PLAIN_ROD, room: 1.3, green: 0.56, gold: 1.68, pull: 0.5, tug: 0.4 },
  needle: { ...PLAIN_ROD, room: 0.75, green: 0.54, gold: 2.1, slip: 0.6 },
};
export const ROD_IDS: RodId[] = ['bamboo', 'oak', 'needle'];
/** The easiest one, for who has not picked yet. */
export const FIRST_ROD: RodId = 'oak';

// -------------------------------------------------------------------- points
/** The most a reel in the gold adds. */
export const CLEAN_BONUS = 0.2;
/** Fish landed in a row, and what they add. The best one that is reached counts. */
export const STREAKS: [number, number][] = [[3, 0.1], [5, 0.2]];
export const HOT_BONUS = 0.25;
export const RUSH_TIMES = 2;
/** A landed fish brings up a treasure chest this often, for this many points. */
export const CHEST = { chance: 0.05, points: 15 };

// ------------------------------------------------------------------ upgrades
export type UpgradeId = 'line' | 'quick' | 'lucky' | 'net' | 'trickster' | 'tough';
/** What each one changes. The last two are about sabotage, so they are not offered without it. */
export const UPGRADES = { line: 1.15, quick: 0.8, lucky: 1.5, net: 0.1 };
export const SOLO_UPGRADES: UpgradeId[] = ['line', 'quick', 'lucky', 'net'];
export const OFFER = 3;

// ------------------------------------------------------------------ timeline
export type Minutes = 3 | 5 | 7 | 10;
export interface Timeline { picks: number[]; hunts: number[]; storms: [number, number][]; duels: number[]; /** Length of the Final Rush. */ rush: number }
/** With others, in seconds from the start. The shortest one is for two or three, and has something new every half minute. */
export const TIMELINES: Record<Minutes, Timeline> = {
  3: { picks: [25, 88], hunts: [95], storms: [[60, 82]], duels: [40, 130], rush: 30 },
  5: { picks: [75, 165], hunts: [105], storms: [[180, 225]], duels: [42, 146], rush: 60 },
  7: { picks: [120, 240], hunts: [150, 300], storms: [[225, 270]], duels: [48, 195, 340], rush: 60 },
  10: { picks: [150, 300, 450], hunts: [180, 360], storms: [[240, 285], [480, 525]], duels: [66, 220, 332, 425], rush: 60 },
};
/** Alone: a calmer day, and nobody to fight with. */
export const SOLO: Timeline = { picks: [45], hunts: [75], storms: [[110, 140]], duels: [], rush: 30 };
export const HOT = { every: 60, notice: 10 };
/** Alone, this many points in the hunt win the Golden Koi. With others, the best three get a prize. */
export const HUNT = { long: 30, goal: 40, prize: 60, prizes: [60, 30, 15] };
/**
 * A giant that everybody hooks at the same moment. It cannot be landed. Whoever
 * pulls the most until the end wins `prize` points, and every bit of pulling
 * shakes `each` points loose, for everybody. A slip of the line costs `slip`.
 */
export const DUEL = { long: 12, notice: 6, each: 1, prize: 30, tugs: [0.24, 0.52, 0.8], slip: 1 };
/** What a storm adds to every fish, and to the chance of a rare one. */
export const STORM = { tugs: 1, luck: 2 };

// ------------------------------------------------------------------ sabotage
export type CardId = 'seagull' | 'tangle' | 'scare' | 'ink' | 'shield';
export const CARDS: CardId[] = ['seagull', 'tangle', 'scare', 'ink', 'shield'];
export const SABOTAGE = {
  /** None in the first seconds. */
  from: 30,
  /** Fish that fill the meter, for the better and the other half of the ranking, and never fewer than `least`. */
  charge: { top: 4, bottom: 3, least: 2 },
  /** What the cards do: a share of the next catch, and seconds. */
  steal: 0.35, tangle: 2.5, scare: 3, ink: 4,
  /** Tapping fast drives a visitor away: so many taps, and fewer in Relaxed Mode. A seagull waits `seconds` before it has its share. Of a knot or a duck, the part `keep` always stays. */
  dodge: { taps: 9, relaxed: 6, seconds: 2.4, keep: 0.3 },
  /** Seconds of rest after an attack. */
  immune: 15,
  /** From this many players on, the last one cannot be attacked. */
  mercy: 4,
  /** The two upgrades: one fish less, and half of every effect. */
  trickster: 1, tough: 0.5,
};

// --------------------------------------------------------------------- rooms
/** Seconds, except `most` and `least`, which are players. */
export const LOBBY = { most: 10, least: 2, wait: 20, full: 5, shut: 3, start: 5, beat: 10, silent: 25, idle: 45, /** A quick match lasts 3 minutes with up to this many players, and 5 with more. */ few: 3 };
export const LENGTHS: Minutes[] = [3, 5, 7, 10];

/** What the database has to know. How the line feels stays in the browser. */
export const serverConfig = () => ({
  zones: ZONES, times: TIMES, line: { goldPace: LINE.goldPace }, relaxed: { hook: RELAXED.hook },
  clean: CLEAN_BONUS, streaks: STREAKS, hot: { ...HOT, bonus: HOT_BONUS }, rushTimes: RUSH_TIMES, chest: CHEST,
  upgrades: UPGRADES, ids: [...SOLO_UPGRADES, 'trickster', 'tough'], offer: OFFER,
  /** Only what decides when a fish bites, and how soon it can be landed. */
  rods: Object.fromEntries(ROD_IDS.map(r => [r, { sooner: RODS[r].sooner, gold: RODS[r].gold }])),
  timelines: Object.fromEntries(LENGTHS.map(m => [m, TIMELINES[m]])), hunt: { long: HUNT.long, prizes: HUNT.prizes }, duel: { long: DUEL.long, each: DUEL.each, prize: DUEL.prize }, storm: STORM, water: WATER,
  cards: CARDS, sabotage: SABOTAGE, lobby: LOBBY,
});
