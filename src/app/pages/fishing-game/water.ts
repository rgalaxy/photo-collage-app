import { Stock, WATER, ZONES, ZoneId } from './fishing-data';

/** How full the water of a zone was, from 0 to 1, and when, in milliseconds of the server. The database counts, and tells it with every cast. */
export type Level = [level: number, at: number];
export type Waters = Partial<Record<ZoneId, Level>>;

/** The fish come back by themselves. A zone where nobody has been is full. */
export const levelAt = (was: Level | undefined, now: number): number => (was ? Math.min(1, was[0] + Math.max(0, now - was[1]) / 1000 / WATER.refill) : 1);
export const stockAt = (level: number): Stock => (level >= WATER.full ? 'full' : level < WATER.low ? 'low' : 'fair');

/** What one line takes out, with so many people in the room. A zone where a catch takes longer loses more at once. */
export function takes(zone: ZoneId, people: number): number {
  const { bite: [soon, late], reel } = ZONES[zone];
  return ((soon + late) / 2 + reel + WATER.handling) / (WATER.refill * Math.max(WATER.least, people * WATER.feeds));
}
