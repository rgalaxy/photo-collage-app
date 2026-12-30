import { TestBed } from '@angular/core/testing';
import { FinishedRun, SeaStore } from './sea-store.service';

describe('SeaStore', () => {
  const KEYS = ['ms_store_v1', 'jk_player_name', 'ph_player_name', 'ch_player_name', 'br_player_name'];
  let before: (string | null)[];
  beforeEach(() => {
    before = KEYS.map(k => localStorage.getItem(k));
    KEYS.forEach(k => localStorage.removeItem(k));
  });
  afterEach(() => KEYS.forEach((k, i) => (before[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, before[i]!))));

  /** A new visit to the page on the same device. */
  const visit = (): SeaStore => {
    TestBed.resetTestingModule();
    return TestBed.inject(SeaStore);
  };
  const run = (id: string, score: number): FinishedRun => ({ id, playerName: 'Dewi', score, fishCount: 12, mends: 4, dragons: 1, shattered: 2 });

  it('remembers the best score', () => {
    expect(visit().recordScore(900)).toBeTrue();
    const store = visit();
    expect(store.recordScore(900)).toBeFalse();
    expect(store.recordScore(400)).toBeFalse();
    expect(store.best()).toBe(900);
  });

  it('keeps a run until the leaderboard has received it', () => {
    visit().saveRun(run('a', 500));
    const store = visit();
    expect(store.unsent().map(r => r.id)).toEqual(['a']);
    store.delivered('a');
    expect(visit().unsent()).toEqual([]);
    expect(visit().runs().map(r => r.id)).toEqual(['a']);
  });

  it('lists the ten best runs on this device, best first', () => {
    const store = visit();
    for (let i = 1; i <= 12; i++) store.saveRun(run('r' + i, i * 100));
    expect(store.runs().map(r => r.score)).toEqual([1200, 1100, 1000, 900, 800, 700, 600, 500, 400, 300]);
  });

  it('starts with the name used in another game, until this one has its own', () => {
    localStorage.setItem('br_player_name', 'Reef Dewi');
    expect(visit().playerName()).toBe('Reef Dewi');
    visit().saveRun(run('a', 1));
    expect(visit().playerName()).toBe('Dewi');
  });

  it('starts clean when the saved data is damaged', () => {
    localStorage.setItem('ms_store_v1', '{nope');
    expect(visit().best()).toBe(0);
  });
});
