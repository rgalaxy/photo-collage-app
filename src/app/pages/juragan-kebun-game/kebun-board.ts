import { CROP, CROPS, CropId, GAME_SECONDS, HELPERS, UPGRADES, short } from './kebun-data';
import { KebunSim } from './kebun-sim';

/** What the leaderboard remembers about how a run was played. */
export interface RunDetails {
  /** Goes up when the rules change so much that scores stop being comparable. */
  edition: number;
  minutes: number;
  /** Crops sold in all, and how many of those went straight from the barn. */
  sold: number;
  fromBarn: number;
  missed: number;
  rotted: number;
  upgrades: number;
  helpers: number;
  plots: number;
  tips: number;
  fines: number;
  topCrop: CropId | null;
}

/** A finished run, on its way to the leaderboard. */
export interface FinishedRun {
  /** Made on this device, so sending the same run twice cannot add it twice. */
  id: string;
  playerName: string;
  score: number;
  setsServed: number;
  bestStreak: number;
  cropsHarvested: number;
  details: RunDetails;
}

/** A row as the database returns it. Older rows have no details. */
export interface ScoreRow {
  id: string;
  player_name: string;
  score: number;
  sets_served: number;
  best_streak: number;
  crops_harvested: number;
  created_at: string;
  details?: Partial<Record<keyof RunDetails, unknown>> | null;
}

export interface BoardEntry {
  place: number;
  id: string;
  name: string;
  score: number;
  mine: boolean;
  /** The short line under the name, and everything that opens on a tap. */
  line: string;
  facts: { label: string; value: string }[];
  topCrop: CropId | null;
  playedAt: string;
}

/**
 * 1: six minutes without a break. 2: four days with calm evenings, and helpers.
 * The leaderboard only compares runs of the same edition.
 */
export const EDITION = 2;
const ALL_UPGRADES = UPGRADES.reduce((n, u) => n + u.costs.length, 0);

function newId(): string {
  // randomUUID only exists on secure pages; the dev server on a phone is not one.
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

export function finishedRun(sim: KebunSim, playerName: string): FinishedRun {
  const s = sim.stats;
  const top = CROPS.reduce((best, c) => (sim.sold[c.id] > sim.sold[best.id] ? c : best));
  return {
    id: newId(), playerName, score: sim.cash,
    setsServed: s.setsServed, bestStreak: s.bestStreak, cropsHarvested: s.harvested,
    details: {
      edition: EDITION, minutes: GAME_SECONDS / 60,
      sold: s.soldInSets + s.soldFromBarn, fromBarn: s.soldFromBarn, missed: s.setsMissed, rotted: s.rotted,
      upgrades: UPGRADES.reduce((n, u) => n + sim.levels[u.id], 0),
      helpers: HELPERS.filter(h => sim.helpers[h.id]).length,
      plots: sim.plots.filter(p => p.state !== 'locked').length,
      tips: s.tipIncome, fines: s.fines, topCrop: sim.sold[top.id] ? top.id : null,
    },
  };
}

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The board: every player's best run, richest first. Runs are saved by
 * themselves, so without this one keen player would fill the whole list.
 */
export function buildBoard(rows: ScoreRow[], me: string): BoardEntry[] {
  const seen = new Set<string>();
  const best = [...rows].sort((a, b) => b.score - a.score).filter(r => {
    const key = r.player_name.trim().toLowerCase();
    return !seen.has(key) && !!seen.add(key);
  });
  return best.map((r, i) => entry(r, i + 1, !!me && sameName(r.player_name, me)));
}

/** The first `size` places, plus the player's own row when it is further down. */
export function boardToShow(board: BoardEntry[], size: number): BoardEntry[] {
  return board.filter(e => e.place <= size || e.mine);
}

function entry(r: ScoreRow, place: number, mine: boolean): BoardEntry {
  // Anyone can write to the table, so only use what looks right.
  const num = (key: keyof RunDetails): number | null => {
    const v = r.details?.[key];
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
  };
  const count = (n: number): string => n.toLocaleString('en-US');
  const facts: { label: string; value: string }[] = [];
  const add = (label: string, value: number | null, show: (n: number) => string = count): void => {
    if (value !== null) facts.push({ label, value: show(value) });
  };
  add('Harvested', r.crops_harvested);
  add('Sold', num('sold'));
  add('From the barn', num('fromBarn'));
  add('Gone bad', num('rotted'));
  add('Buyers served', r.sets_served);
  add('Buyers missed', num('missed'));
  add('Best streak', r.best_streak);
  add('Upgrades', num('upgrades'), n => `${n} of ${ALL_UPGRADES}`);
  add('Helpers', num('helpers'), n => `${n} of ${HELPERS.length}`);
  add('Plots', num('plots'), n => `${n} of 16`);
  const money = (n: number): string => (n ? short(n) : '0');
  add('Tips', num('tips'), money);
  add('Fines', num('fines'), money);

  const sold = num('sold');
  const upgrades = num('upgrades');
  const line = [`${count(r.sets_served)} sets`];
  line.push(sold === null ? `${count(r.crops_harvested)} crops` : `${count(sold)} sold`);
  if (upgrades !== null) line.push(`${upgrades} upgrades`);
  const crop = r.details?.topCrop;
  return {
    place, id: r.id, name: r.player_name, score: r.score, mine, line: line.join(' · '), facts,
    topCrop: typeof crop === 'string' && Object.hasOwn(CROP, crop) ? (crop as CropId) : null, playedAt: r.created_at,
  };
}
