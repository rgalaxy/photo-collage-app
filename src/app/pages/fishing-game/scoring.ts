import { CLEAN_BONUS, FishRules, HOT_BONUS, RUSH_TIMES, STREAKS, UPGRADES, UpgradeId, ZONES, ZoneId } from './fishing-data';

export interface PointsFor {
  base: number;
  /** 0 to 1, from the reel. */
  quality: number;
  /** Fish in a row, with this one. */
  streak: number;
  upgrades: UpgradeId[];
  /** Whether the zone was hot when the line was cast. */
  hot: boolean;
  /** Whether the fish was landed in the Final Rush. */
  rush: boolean;
}

export const streakBonus = (streak: number): number => STREAKS.reduce((best, [from, bonus]) => (streak >= from ? bonus : best), 0);

/** In this order, and rounded once at the end. The database will do exactly the same. */
export function pointsOf({ base, quality, streak, upgrades, hot, rush }: PointsFor): number {
  let points = base * (1 + CLEAN_BONUS * Math.max(0, Math.min(1, quality)));
  points *= 1 + streakBonus(streak);
  if (upgrades.includes('net')) points *= 1 + UPGRADES.net;
  if (hot) points *= 1 + HOT_BONUS;
  if (rush) points *= RUSH_TIMES;
  // 16.5 can arrive as 16.499999, so a hair is added before rounding.
  return Math.round(points + 1e-9);
}

/** Picks a fish. `luck` multiplies the chance of the rare one, and the others share what is left. */
export function drawFish(zone: ZoneId, luck: number, roll: number): FishRules {
  const { fish } = ZONES[zone], rare = fish[fish.length - 1], lucky = Math.min(1, (rare.chance / 100) * luck);
  if (roll >= 1 - lucky) return rare;
  let left = (roll / (1 - lucky)) * (100 - rare.chance);
  return fish.find(f => (left -= f.chance) < 0) ?? fish[0];
}
export const isRare = (zone: ZoneId, id: string): boolean => ZONES[zone].fish[ZONES[zone].fish.length - 1].id === id;
