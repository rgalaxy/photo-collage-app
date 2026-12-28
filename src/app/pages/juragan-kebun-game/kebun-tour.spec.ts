import { Box, placeCard } from './kebun-tour';

describe('tour card placement', () => {
  const card = { w: 330, h: 190 };
  const covers = (hole: Box, at: { x: number; y: number }): boolean =>
    at.x < hole.x + hole.w && at.x + card.w > hole.x && at.y < hole.y + hole.h && at.y + card.h > hole.y;

  it('sits beside the lit part without covering it when there is room', () => {
    const phone = { w: 390, h: 844 };
    const desktop = { w: 1366, h: 700 };
    const cases: [Box, { w: number; h: number }][] = [
      [{ x: 2, y: 50, w: 386, h: 130 }, phone],
      [{ x: 2, y: 660, w: 386, h: 180 }, phone],
      [{ x: 10, y: 10, w: 290, h: 680 }, desktop],
      [{ x: 1060, y: 10, w: 296, h: 340 }, desktop],
    ];
    for (const [hole, stage] of cases) {
      const at = placeCard(hole, card, stage);
      expect(covers(hole, at)).toBeFalse();
    }
  });

  it('always stays on the screen, even when nothing is free', () => {
    for (const stage of [{ w: 360, h: 560 }, { w: 740, h: 330 }, { w: 1280, h: 640 }]) {
      const at = placeCard({ x: 2, y: 2, w: stage.w - 4, h: stage.h - 4 }, card, stage);
      expect(at.x).toBeGreaterThanOrEqual(0);
      expect(at.y).toBeGreaterThanOrEqual(0);
      expect(at.x + card.w).toBeLessThanOrEqual(stage.w);
      expect(at.y + card.h).toBeLessThanOrEqual(stage.h);
    }
  });
});
