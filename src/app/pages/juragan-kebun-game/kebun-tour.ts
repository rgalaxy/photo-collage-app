/**
 * The guided tour: a spotlight on each part of the real screen, with one card
 * that says what it is for. Shown before the first game and from the pause menu.
 */
export interface TourStop {
  /** Every visible match is lit up together. */
  targets: string[];
  /** On phones this tab has to be open for the target to be on screen. */
  tab?: 'seeds' | 'barn' | 'shop';
  title: string;
  text: string;
  /** Mention the number keys, where there is a keyboard. */
  keys?: boolean;
}

export const TOUR: TourStop[] = [
  {
    targets: ['.orders'], title: 'Buyers',
    text: 'Each buyer wants a full set of crops. When you have it all, tap the ticket. The faster you serve, the bigger the tip. Past the mark on the bar there is no tip, and when the bar runs out they leave and you pay a fine.',
  },
  {
    targets: ['.panel.seeds', '.tabs'], tab: 'seeds', title: 'Seeds', keys: true,
    text: 'Pick what to plant. The price is for one seed. The label says where it grows fastest: look for the same name and colour on the hill.',
  },
  {
    targets: ['.field'], title: 'Your farm',
    text: 'The Coast is the sandy bottom, then the Slope, then the Highland on top. Tap or swipe the soil to plant. When the ring is full, harvest before the crop goes bad. Price signs sell more land.',
  },
  {
    targets: ['.panel.barn', '.tabs'], tab: 'barn', title: 'Barn: sell anytime',
    text: 'Harvests land here. Tap a crop to sell it right away, no buyer needed. Prices move all the time: ▲ is a good moment, ▼ is a bad one, and every sale lowers the price for a while.',
  },
  {
    targets: ['.panel.shop', '.tabs'], tab: 'shop', title: 'Shop: tools and helpers',
    text: 'Tools make the farm better. Tap Helpers to hire people who clean up, chase monkeys, save old crops or serve buyers. All of them stay for the whole game, so buy early.',
  },
  {
    targets: ['.clock'], title: 'The clock',
    text: 'You have four days of two minutes. Each evening the clock stops: harvest, plant and shop without hurry. The next day starts when you say so. This guide is also in the pause menu.',
  },
];

export interface Box { x: number; y: number; w: number; h: number }
export interface Spotlight { hole: Box; card: { x: number; y: number } }

const GAP = 14;
const EDGE = 8;

/** Where the spotlight goes, and the best free spot for the card next to it. */
export function placeCard(hole: Box, card: { w: number; h: number }, stage: { w: number; h: number }): { x: number; y: number } {
  const clampX = (x: number): number => Math.max(EDGE, Math.min(stage.w - EDGE - card.w, x));
  const clampY = (y: number): number => Math.max(EDGE, Math.min(stage.h - EDGE - card.h, y));
  const midX = clampX(hole.x + hole.w / 2 - card.w / 2);
  const midY = clampY(hole.y + hole.h / 2 - card.h / 2);
  const spots = [
    { x: midX, y: clampY(hole.y + hole.h + GAP) },
    { x: midX, y: clampY(hole.y - GAP - card.h) },
    { x: clampX(hole.x + hole.w + GAP), y: midY },
    { x: clampX(hole.x - GAP - card.w), y: midY },
  ];
  // Beside it when there is room, otherwise wherever it hides the least.
  const covered = (s: { x: number; y: number }): number =>
    Math.max(0, Math.min(s.x + card.w, hole.x + hole.w) - Math.max(s.x, hole.x))
    * Math.max(0, Math.min(s.y + card.h, hole.y + hole.h) - Math.max(s.y, hole.y));
  return spots.reduce((best, s) => (covered(s) < covered(best) ? s : best));
}

export function placeSpotlight(stage: HTMLElement, targets: string[]): Spotlight | null {
  const base = stage.getBoundingClientRect();
  const boxes = targets
    .flatMap(t => [...stage.querySelectorAll(t)])
    .map(el => el.getBoundingClientRect())
    .filter(b => b.width > 0 && b.height > 0);
  const card = stage.querySelector<HTMLElement>('.tour-card');
  if (!boxes.length || !card) return null;
  const left = Math.max(2, Math.min(...boxes.map(b => b.left)) - base.left - 6);
  const top = Math.max(2, Math.min(...boxes.map(b => b.top)) - base.top - 6);
  const right = Math.min(base.width - 2, Math.max(...boxes.map(b => b.right)) - base.left + 6);
  const bottom = Math.min(base.height - 2, Math.max(...boxes.map(b => b.bottom)) - base.top + 6);
  const hole = { x: Math.round(left), y: Math.round(top), w: Math.round(right - left), h: Math.round(bottom - top) };
  return { hole, card: placeCard(hole, { w: card.offsetWidth, h: card.offsetHeight }, { w: base.width, h: base.height }) };
}
