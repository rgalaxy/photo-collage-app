import { FIRST_ROD, ROD_IDS, RodId } from './fishing-data';

/** What this browser remembers. No name and no account, and the game also works when nothing can be saved. */
export type Lesson = 'cast' | 'hook' | 'reel' | 'gold' | 'tug' | 'sabotage';
export interface Saved { best: number; relaxed: boolean; rod: RodId; music: number; effects: number; lessons: Record<Lesson, number> }

const KEY = 'tiny-tides';
const fresh = (): Saved => ({ best: 0, relaxed: false, rod: FIRST_ROD, music: 0.6, effects: 0.8, lessons: { cast: 0, hook: 0, reel: 0, gold: 0, tug: 0, sabotage: 0 } });

const number = (value: unknown, or: number, most = Infinity): number => (typeof value === 'number' && value >= 0 && value <= most ? value : or);

export function load(): Saved {
  const saved = fresh();
  try {
    const old = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved> | null;
    saved.best = number(old?.best, 0);
    saved.relaxed = old?.relaxed === true;
    if (ROD_IDS.includes(old?.rod as RodId)) saved.rod = old!.rod!;
    saved.music = number(old?.music, saved.music, 1);
    saved.effects = number(old?.effects, saved.effects, 1);
    for (const l of Object.keys(saved.lessons) as Lesson[]) saved.lessons[l] = number(old?.lessons?.[l], 0);
  } catch { /* Private windows, or something else under this name. */ }
  return saved;
}

export function save(saved: Saved): void { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* It just will not be remembered. */ } }
