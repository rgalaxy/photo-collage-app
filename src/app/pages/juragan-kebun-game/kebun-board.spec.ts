import { EDITION, ScoreRow, boardToShow, buildBoard, finishedRun } from './kebun-board';
import { DAYS, DAY_SECONDS } from './kebun-data';
import { KebunSim } from './kebun-sim';

const row = (player_name: string, score: number, more: Partial<ScoreRow> = {}): ScoreRow => ({
  id: `${player_name}-${score}`, player_name, score, sets_served: 10, best_streak: 4, crops_harvested: 90,
  created_at: '2026-12-28T09:00:00Z', ...more,
});

describe('Juragan Kebun leaderboard', () => {
  it('shows one row per player, with their best run', () => {
    const board = buildBoard([row('Dewi', 900), row('Budi', 1200), row('dewi ', 1500), row('Budi', 300)], '');
    expect(board.map(e => [e.place, e.name.trim(), e.score])).toEqual([[1, 'dewi', 1500], [2, 'Budi', 1200]]);
  });

  it('keeps the player on the board when they are below the top', () => {
    const rows = Array.from({ length: 14 }, (_, i) => row(`P${i}`, 2000 - i));
    const shown = boardToShow(buildBoard(rows, 'p12'), 10);
    expect(shown.length).toBe(11);
    expect(shown[10]).toEqual(jasmine.objectContaining({ place: 13, name: 'P12', mine: true }));
    expect(boardToShow(buildBoard(rows, 'P3'), 10).length).toBe(10);
  });

  it('describes a run from its details', () => {
    const [e] = buildBoard([row('Dewi', 900, { details: { sold: 210, upgrades: 7, plots: 12, topCrop: 'kopi', tips: 320 } })], '');
    expect(e.line).toBe('10 sets · 210 sold · 7 upgrades');
    expect(e.topCrop).toBe('kopi');
    expect(e.facts).toContain({ label: 'Upgrades', value: '7 of 15' });
    expect(e.facts).toContain({ label: 'Tips', value: '320k' });
  });

  it('copes with older rows and with nonsense in the details', () => {
    const [old] = buildBoard([row('Dewi', 900)], '');
    expect(old.line).toBe('10 sets · 90 crops');
    expect(old.facts.map(f => f.label)).toEqual(['Harvested', 'Buyers served', 'Best streak']);
    const [odd] = buildBoard([row('X', 1, { details: { sold: 'many', upgrades: -4, plots: Infinity, topCrop: 'constructor' } })], '');
    expect(odd.topCrop).toBeNull();
    expect(odd.facts.length).toBe(3);
  });

  it('records what happened in a run', () => {
    const sim = new KebunSim(42);
    sim.update(1);
    const order = sim.orders[0]!;
    for (const n of order.needs) sim.barn[n.crop] = n.qty;
    const inSet = order.needs.reduce((n, x) => n + x.qty, 0);
    sim.serve(0);
    sim.barn.durian = 9;
    sim.sell('durian', 9);
    sim.cash = 500;
    sim.buy('gembor');
    sim.buy('lumbung');
    sim.unlock(0);
    sim.hire('cleaner');
    for (let day = 1; day <= DAYS; day++) { sim.update(DAY_SECONDS); sim.startDay(); }
    const run = finishedRun(sim, 'Dewi');
    expect(run.score).toBe(sim.cash);
    expect(run.setsServed).toBe(1);
    expect(run.details).toEqual(jasmine.objectContaining({
      edition: EDITION, minutes: 8, sold: inSet + 9, fromBarn: 9, upgrades: 2, helpers: 1, plots: 6, topCrop: 'durian', missed: sim.stats.setsMissed,
    }));
    expect(run.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(finishedRun(sim, 'Dewi').id).not.toBe(run.id);
  });
});
