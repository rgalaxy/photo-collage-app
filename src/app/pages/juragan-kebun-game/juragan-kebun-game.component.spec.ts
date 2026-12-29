import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { SupabaseService } from '../../services/supabase.service';
import { JuraganKebunGameComponent } from './juragan-kebun-game.component';
import { KebunRenderer } from './kebun-renderer';
import { KebunSim } from './kebun-sim';

/** The parts of the component these tests look at or press. */
interface Inside {
  sim: KebunSim;
  renderer: KebunRenderer | null;
  ready(): boolean;
  panel(): string;
  play(): void;
  pause(): void;
  resume(): void;
  startTour(): void;
  buy(id: string): void;
  hire(id: string): void;
  serve(ticket: { slot: number }, e: unknown): void;
  startSelling(id: string): void;
  startDay(): void;
  openTab(tab: string): void;
  tab(): string;
  barnFull(): void;
  syncHud(): void;
  onHide(): void;
}

const KEY = 'jk_store_v1';

describe('Juragan Kebun pause', () => {
  let fixture: ComponentFixture<JuraganKebunGameComponent>;
  let game: Inside;
  let saved: string | null;
  const el = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const wait = (ms: number): Promise<void> => new Promise(done => setTimeout(done, ms));
  const show = (): void => { game.syncHud(); fixture.detectChanges(); };
  const press = (): Event => ({ currentTarget: el() }) as unknown as Event;

  beforeEach(async () => {
    saved = localStorage.getItem(KEY);
    localStorage.setItem(KEY, JSON.stringify({ edition: 2, playerName: 'Test', toured: true, learned: true, musicOn: false, tips: ['market', 'evening'] }));
    TestBed.configureTestingModule({
      imports: [JuraganKebunGameComponent],
      providers: [
        provideRouter([]),
        { provide: SupabaseService, useValue: { getJuraganKebunHighScores: async () => [], insertJuraganKebunScore: async () => undefined } },
      ],
    });
    fixture = TestBed.createComponent(JuraganKebunGameComponent);
    game = fixture.componentInstance as unknown as Inside;
    fixture.detectChanges();
    for (let i = 0; i < 100 && !game.ready(); i++) await wait(30);
    game.play();
    game.sim.cash = 2000;
    const order = game.sim.orders[0]!;
    for (const n of order.needs) game.sim.barn[n.crop] = n.qty;
    show();
  });

  afterEach(() => {
    fixture.destroy();
    if (saved === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, saved);
  });

  /** Everything a player could try, as one comparable text. */
  const tryEverything = (): string => {
    const state = (): string => JSON.stringify([game.sim.cash, game.sim.levels, game.sim.helpers, game.sim.barn, game.sim.stats, game.sim.time, game.sim.day, game.tab()]);
    const before = state();
    game.buy('gembor');
    game.hire('cleaner');
    game.serve({ slot: 0 }, press());
    game.startSelling(game.sim.orders[0]!.needs[0].crop);
    game.startDay();
    game.openTab('shop');
    return state() === before ? 'nothing happened' : `${before} -> ${state()}`;
  };

  it('lets nothing happen while paused, and hides the farm', () => {
    game.pause();
    show();
    expect(tryEverything()).toBe('nothing happened');
    expect(el().querySelector('.sheet-wrap.curtain')).not.toBeNull();
    for (const part of ['.topbar', '.orders', '.dock', '.status']) expect(el().querySelector(part)!.hasAttribute('inert')).withContext(part).toBeTrue();
  });

  it('counts down behind the curtain before the game goes on', async () => {
    game.pause();
    const { time } = game.sim;
    game.resume();
    show();
    expect(game.panel()).toBe('ready');
    expect(el().querySelector('.sheet-wrap.curtain .get-ready b')!.textContent).toBe('3');
    expect(tryEverything()).toBe('nothing happened');
    await wait(2000);
    expect(game.panel()).toBe('ready');
    expect(game.sim.time).toBe(time);
    await wait(1400);
    expect(game.panel()).toBe('none');
    expect(game.sim.time).toBeGreaterThan(time);
    game.buy('gembor');
    expect(game.sim.levels.gembor).toBe(1);
  });

  it('shows no crops and no orders in the screen guide during a pause', () => {
    game.pause();
    game.startTour();
    show();
    expect(game.renderer!.veiled).toBeTrue();
    expect(getComputedStyle(el().querySelector('.ticket .needs')!).visibility).toBe('hidden');
    expect(tryEverything()).toBe('nothing happened');
  });

  it('cannot be paused while the volcano gives its warning', () => {
    game.sim.rumble = 3;
    show();
    game.pause();
    expect(game.panel()).toBe('none');
    expect(el().querySelector<HTMLButtonElement>('.round')!.disabled).toBeTrue();
    // A full barn does not stop the clock then either.
    game.barnFull();
    expect(game.panel()).toBe('none');
    expect(game.tab()).toBe('barn');
  });

  it('erupts when the player leaves the page during the warning', () => {
    Object.assign(game.sim.plots[15], { state: 'ripe', crop: 'padi', fresh: 30, freshMax: 38, harvestsLeft: 1 });
    game.sim.rumble = 3;
    spyOnProperty(document, 'hidden').and.returnValue(true);
    game.onHide();
    expect(game.sim.plots[15].crop).toBeNull();
    expect(game.panel()).toBe('pause');
  });

  it('starts the clock again for anything but selling and serving when the barn is full', async () => {
    game.barnFull();
    expect(game.panel()).toBe('full');
    // Right after it opens, a stray tap does nothing at all.
    game.buy('gembor');
    expect([game.panel(), game.sim.levels.gembor]).toEqual(['full', 0]);
    await wait(500);
    const crop = game.sim.orders[0]!.needs[0].crop;
    const had = game.sim.barn[crop];
    game.startSelling(crop);
    expect([game.panel(), game.sim.barn[crop]]).toEqual(['full', had - 1]);
    game.buy('gembor');
    expect([game.panel(), game.sim.levels.gembor]).toEqual(['none', 1]);
  });
});
