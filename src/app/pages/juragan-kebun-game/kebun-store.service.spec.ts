import { TestBed } from '@angular/core/testing';
import { finishedRun } from './kebun-board';
import { KebunSim } from './kebun-sim';
import { KebunStore } from './kebun-store.service';

describe('KebunStore', () => {
  const KEYS = ['jk_store_v1', 'ph_player_name', 'ch_player_name', 'br_player_name'];
  let before: (string | null)[];
  beforeEach(() => {
    before = KEYS.map(k => localStorage.getItem(k));
    KEYS.forEach(k => localStorage.removeItem(k));
  });
  afterEach(() => KEYS.forEach((k, i) => (before[i] === null ? localStorage.removeItem(k) : localStorage.setItem(k, before[i]!))));

  /** A new visit to the page on the same device. */
  const visit = (): KebunStore => {
    TestBed.resetTestingModule();
    return TestBed.inject(KebunStore);
  };

  it('remembers the name on this device', () => {
    expect(visit().playerName()).toBe('');
    visit().setPlayerName('Dewi');
    expect(visit().playerName()).toBe('Dewi');
  });

  it('starts with the name used in another game, until this one has its own', () => {
    localStorage.setItem('br_player_name', 'Reef Dewi');
    const store = visit();
    expect(store.playerName()).toBe('Reef Dewi');
    store.setPlayerName('Juragan Dewi');
    expect(visit().playerName()).toBe('Juragan Dewi');
  });

  it('starts the best score over when the rules have changed, and keeps the rest', () => {
    localStorage.setItem('jk_store_v1', JSON.stringify({ best: 6000, runs: 4, playerName: 'Dewi', toured: true }));
    const store = visit();
    expect([store.best(), store.playerName(), store.toured()]).toEqual([0, 'Dewi', true]);
    expect(store.recordRun(900)).toBeTrue();
    expect(visit().best()).toBe(900);
  });

  it('keeps unsent runs until they are delivered', () => {
    const a = finishedRun(new KebunSim(1), 'Dewi');
    const b = finishedRun(new KebunSim(2), 'Dewi');
    visit().queueRun(a);
    visit().queueRun(b);
    expect(visit().unsent().map(r => r.id)).toEqual([a.id, b.id]);
    visit().runDelivered(a.id);
    expect(visit().unsent()).toEqual([b]);
  });
});
