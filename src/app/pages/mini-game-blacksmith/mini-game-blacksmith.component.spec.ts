import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { MiniGameBlacksmithComponent } from './mini-game-blacksmith.component';
import { SupabaseService } from '../../services/supabase.service';
import { JuiceService } from '../../shared/juice/juice.service';

describe('MiniGameBlacksmithComponent', () => {
  let component: MiniGameBlacksmithComponent;
  let fixture: ComponentFixture<MiniGameBlacksmithComponent>;
  let supabase: { insertHighScore: jasmine.Spy; getHighScores: jasmine.Spy };
  let now: number; // fake clock (ms) shared by Date.now and performance.now
  let roll: number; // what Math.random returns: 0 = every roll succeeds, 0.999 = every roll fails

  const setSpread = (v: number) => ((component as unknown as { GAIN_SPREAD: number }).GAIN_SPREAD = v);
  /** Let real time pass (well past the action cooldown). */
  const wait = (ms = 500) => (now += ms);
  const begin = (weapon = 'hammer') => {
    component.playerName = 'Tester';
    component.startGame();
    component.selectWeapon(weapon);
    wait();
  };

  beforeEach(async () => {
    // never touch the real leaderboard from a test
    supabase = {
      insertHighScore: jasmine.createSpy('insertHighScore').and.resolveTo(null),
      getHighScores: jasmine.createSpy('getHighScores').and.resolveTo([]),
    };
    const juice = jasmine.createSpyObj('JuiceService', ['blip', 'shake', 'burst', 'confetti']);

    await TestBed.configureTestingModule({
      imports: [MiniGameBlacksmithComponent],
      providers: [
        provideRouter([]),
        { provide: SupabaseService, useValue: supabase },
        { provide: JuiceService, useValue: juice },
      ],
    }).compileComponents();

    now = 1_000_000;
    roll = 0;
    spyOn(Date, 'now').and.callFake(() => now);
    spyOn(performance, 'now').and.callFake(() => now);
    spyOn(Math, 'random').and.callFake(() => roll);

    fixture = TestBed.createComponent(MiniGameBlacksmithComponent);
    component = fixture.componentInstance;
    setSpread(0); // exact payouts unless a test opts back in
  });

  afterEach(() => {
    component.ngOnDestroy(); // stop the display interval
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('ends the run when failures burn the clock to zero (no 1-second floor)', () => {
    begin();
    roll = 0.999; // every strike misses
    let strikes = 0;
    while (!component.gameOver && strikes < 1000) {
      component.refine();
      strikes++;
      wait(150);
    }
    // 200s clock, 3s per miss + 0.15s between strikes → over well before 70 misses
    expect(component.gameOver).toBeTrue();
    expect(strikes).toBeLessThan(70);
    expect(component.timeRemaining).toBe(0);
  });

  it('ends the run on the action itself once the deadline has passed, even if the interval never ticked', () => {
    begin();
    wait(component.GAME_TIME * 1000); // the timer callback never ran — only the wall clock moved
    const before = component.score;
    component.refine();
    expect(component.gameOver).toBeTrue();
    expect(component.score).toBe(before);
  });

  it('ignores actions fired faster than the cooldown', () => {
    begin();
    for (let i = 0; i < 50; i++) component.refine(); // one synchronous burst
    expect(component.currentWeapon!.refinement).toBe(1);
    wait(component.ACTION_COOLDOWN_MS);
    component.refine();
    expect(component.currentWeapon!.refinement).toBe(2);
  });

  it('pays each quality tier once per weapon form — re-climbing after a crack earns nothing', () => {
    begin();
    for (let i = 0; i < 3; i++) {
      component.temper(); // common → fine → exquisite → masterwork
      wait();
    }
    expect(component.currentWeapon!.quality).toBe('masterwork');
    const paid = component.score;
    expect(paid).toBe(32 + 32 * (3 + 7 + 14));

    // force a crack: fail the temper roll, pass the drop roll
    const rolls = [0.999, 0];
    (Math.random as jasmine.Spy).and.callFake(() => rolls.shift() ?? 0);
    component.temper();
    wait();
    expect(component.currentWeapon!.quality).toBe('exquisite');
    expect(component.nextQualityGain()).toBe(0);

    component.temper(); // climb back to masterwork
    wait();
    expect(component.currentWeapon!.quality).toBe('masterwork');
    expect(component.score).toBe(paid);

    component.temper(); // legendary is a new high → pays
    expect(component.currentWeapon!.quality).toBe('legendary');
    expect(component.score).toBe(paid + 32 * 28);
  });

  it('pays quality tiers again after evolving into a new form', () => {
    begin();
    const w = () => component.currentWeapon!;
    for (let i = 0; i < 10; i++) {
      component.refine();
      wait();
    }
    for (let i = 0; i < 3; i++) {
      component.temper();
      wait();
    }
    for (const e of ['fire', 'earth', 'water', 'wind']) {
      component.infuse(e);
      wait();
    }
    component.evolve();
    wait();
    expect(w().evolveStage).toBe(1);
    expect(w().bestQuality).toBe(0);
    const before = component.score;
    component.temper();
    expect(component.score).toBe(before + w().weapon.baseScore * 3);
  });

  it('rolls every payout within ±GAIN_SPREAD of its listed value', () => {
    setSpread(0.15);
    const seen = new Set<number>();
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      begin();
      // strike succeeds (roll 0), then the payout roll uses r
      const rolls = [0, r];
      (Math.random as jasmine.Spy).and.callFake(() => rolls.shift() ?? 0);
      component.temper(); // listed: 32 × 3 = 96
      const gain = component.score - 32;
      expect(gain).toBeGreaterThanOrEqual(Math.round(96 * 0.85));
      expect(gain).toBeLessThanOrEqual(Math.round(96 * 1.15));
      seen.add(gain);
      component.ngOnDestroy();
    }
    expect(seen.size).toBe(5);
    expect(seen.has(96)).toBeTrue(); // the middle roll pays the listed value
  });

  describe('base weapon odds', () => {
    /** Rates shown for a freshly picked base: [strike, temper, infuse]. */
    const ratesFor = (weapon: string) => {
      begin(weapon);
      component.currentWeapon!.refinement = component.ELEMENT_UNLOCK;
      const r = [component.nextRefineRate(), component.nextQualityRate(), component.nextElementRate()];
      component.ngOnDestroy();
      return r;
    };

    it('offers the fist and shield bases with a full evolution chain', () => {
      for (const id of ['fist', 'shield']) {
        expect(component.weapons.some(w => w.id === id)).toBeTrue();
        expect(component.evolutionChains[id].length).toBe(4);
      }
    });

    it('derives every chance from the default rate × the base factor', () => {
      expect(component.oddsFactorFor(component.ODDS_REF_BASE)).toBe(1);
      const f = component.oddsFactorFor(20); // sword
      expect(ratesFor('sword')).toEqual([
        Math.round(component.refineRate(component.ELEMENT_UNLOCK) * f),
        Math.round(85 * f),
        Math.round(component.elementRate(0) * f),
      ]);
    });

    it('does not reveal the odds shift on the picker cards', () => {
      component.playerName = 'Tester';
      component.startGame();
      fixture.detectChanges();
      const cards = fixture.nativeElement.querySelectorAll('.weapon-card');
      expect(cards.length).toBe(component.weapons.length);
      expect(fixture.nativeElement.querySelector('.picker').textContent).not.toMatch(/%|success|odds/i);
    });

    it('gives lighter bases better odds and heavier bases worse odds, on every action', () => {
      const [fist, sword, hammer] = ['fist', 'sword', 'hammer'].map(ratesFor);
      for (let i = 0; i < 3; i++) {
        expect(fist[i]).toBeGreaterThan(sword[i]);
        expect(hammer[i]).toBeLessThan(sword[i]);
      }
      // strictly ordered by base across the whole roster
      const byBase = [...component.weapons].sort((a, b) => a.baseScore - b.baseScore);
      const factors = byBase.map(w => component.oddsFactorFor(w.baseScore));
      for (let i = 1; i < factors.length; i++) expect(factors[i]).toBeLessThanOrEqual(factors[i - 1]);
    });

    it('keeps the odds of the picked base after evolving (a bigger form is not a harder one)', () => {
      begin('hammer');
      const w = component.currentWeapon!;
      const before = w.oddsFactor;
      w.refinement = 10;
      w.quality = 'masterwork';
      w.elements = ['fire', 'earth', 'water', 'wind'];
      component.evolve();
      expect(w.weapon.baseScore).toBe(51);
      expect(w.oddsFactor).toBe(before);
    });

    it('rolls against the same rate the button shows', () => {
      begin('hammer');
      const shown = component.nextQualityRate(); // fine: 85 × 0.98 → 83
      expect(shown).toBe(83);
      roll = shown / 100; // a roll exactly at the threshold fails…
      component.temper();
      expect(component.currentWeapon!.quality).toBe('common');
      wait();
      roll = (shown - 0.5) / 100; // …just under it succeeds
      component.temper();
      expect(component.currentWeapon!.quality).toBe('fine');
    });

    it('never shows a sure thing', () => {
      begin('fist');
      expect(component.nextRefineRate()).toBeLessThanOrEqual(component.MAX_RATE);
    });
  });

  describe('leaderboard tabs', () => {
    const smiths = [
      { screen_name: 'Holgrehenn', score: 15856, item_name: 'Exquisite Earthshaker' },
      { screen_name: 'Steve', score: 15426, item_name: 'Masterwork Mjölnir +2' },
    ];
    const cheaters = [{ screen_name: 'Some Bot', score: 111283, item_name: 'Legendary Mjölnir of the Elements +10' }];
    const names = () =>
      Array.from(fixture.nativeElement.querySelectorAll('.start-board .lb-name')).map(e => (e as HTMLElement).textContent!.trim());
    const tab = (i: number) => fixture.nativeElement.querySelectorAll('.start-board .lb-tab')[i] as HTMLButtonElement;

    beforeEach(async () => {
      supabase.getHighScores.and.callFake((flagged: boolean) => Promise.resolve(flagged ? cheaters : smiths));
      fixture.detectChanges(); // ngOnInit → loads both lists
      await fixture.whenStable();
      fixture.detectChanges();
    });

    it('asks for the two lists separately', () => {
      expect(supabase.getHighScores).toHaveBeenCalledWith(false, component.BOARD_SIZE);
      expect(supabase.getHighScores).toHaveBeenCalledWith(true, component.BOARD_SIZE);
    });

    it('shows only real smiths by default', () => {
      expect(component.boardTab).toBe('smiths');
      expect(names()).toEqual(['Holgrehenn', 'Steve']);
      expect(tab(0).classList).toContain('active');
    });

    it('shows the flagged runs only after switching tab, and switches back', () => {
      tab(1).click();
      fixture.detectChanges();
      expect(names()).toEqual(['Some Bot']);
      expect(fixture.nativeElement.querySelector('.start-board .lb-note')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('.start-board .lb-item.gold')).toBeNull();

      tab(0).click();
      fixture.detectChanges();
      expect(names()).toEqual(['Holgrehenn', 'Steve']);
    });

    describe('base weapon badge', () => {
      const rows = [
        { screen_name: 'A', score: 300, item_name: 'Legendary Mjölnir', weapon_id: 'hammer' },
        { screen_name: 'B', score: 200, item_name: 'Aegis', weapon_id: 'shield' },
        { screen_name: 'C', score: 100, item_name: 'Sword', weapon_id: null }, // saved before the column existed
        { screen_name: 'D', score: 50, item_name: 'Mystery', weapon_id: 'trebuchet' }, // id the game does not know
      ];
      const badges = () => Array.from(fixture.nativeElement.querySelectorAll('.start-board .lb-item')).map(li => (li as HTMLElement).querySelector('.lb-weapon') as HTMLElement | null);

      beforeEach(async () => {
        supabase.getHighScores.and.callFake((flagged: boolean) => Promise.resolve(flagged ? [] : rows));
        await component.loadHighScores();
        fixture.detectChanges();
      });

      it('shows the icon of the recorded base, from weapon_id — never from the display name', () => {
        const [a, b] = badges();
        expect(a!.textContent!.trim()).toBe('🔨');
        expect(a!.title).toBe('Warhammer');
        expect(b!.textContent!.trim()).toBe('🛡️');
      });

      it('gives every base its own badge colour', () => {
        const [a, b] = badges();
        expect(a!.style.getPropertyValue('--wc')).toBe(component.weapons.find(w => w.id === 'hammer')!.color);
        expect(a!.style.getPropertyValue('--wc')).not.toBe(b!.style.getPropertyValue('--wc'));
        expect(new Set(component.weapons.map(w => w.color)).size).toBe(component.weapons.length);
      });

      it('shows no badge when the base is not recorded or not a known weapon', () => {
        const [, , c, d] = badges();
        expect(c).toBeNull();
        expect(d).toBeNull();
      });
    });

    describe('weapon filter', () => {
      const all = [
        { screen_name: 'A', score: 300, item_name: 'Mjölnir', weapon_id: 'hammer' },
        { screen_name: 'B', score: 200, item_name: 'Aegis', weapon_id: 'shield' },
      ];
      const hammers = [
        { screen_name: 'A', score: 300, item_name: 'Mjölnir', weapon_id: 'hammer' },
        { screen_name: 'Z', score: 20, item_name: 'Maul', weapon_id: 'hammer' }, // outside the overall top list
      ];
      const chips = () => Array.from(fixture.nativeElement.querySelectorAll('.start-board .lb-filter')) as HTMLButtonElement[];
      const settle = async () => {
        await fixture.whenStable();
        fixture.detectChanges();
      };

      beforeEach(async () => {
        supabase.getHighScores.and.callFake((flagged: boolean, _limit: number, weaponId?: string) =>
          Promise.resolve(flagged ? [] : weaponId === 'hammer' ? hammers : weaponId ? [] : all)
        );
        await component.loadHighScores();
        fixture.detectChanges();
      });

      it('offers "All" plus one chip per base weapon, with All selected', () => {
        expect(chips().length).toBe(component.weapons.length + 1);
        expect(chips()[0].classList).toContain('active');
        expect(names()).toEqual(['A', 'B']);
      });

      it('asks the server for the top scores of that weapon instead of filtering the loaded rows', async () => {
        chips()[component.weapons.findIndex(w => w.id === 'hammer') + 1].click();
        await settle();
        expect(supabase.getHighScores).toHaveBeenCalledWith(false, component.BOARD_SIZE, 'hammer');
        expect(names()).toEqual(['A', 'Z']);
      });

      it('fetches each weapon once and returns to the full list on All', async () => {
        await component.setWeaponFilter('hammer');
        await component.setWeaponFilter(null);
        await component.setWeaponFilter('hammer');
        const hammerFetches = supabase.getHighScores.calls.allArgs().filter(a => a[2] === 'hammer').length;
        expect(hammerFetches).toBe(1);

        chips()[0].click();
        await settle();
        expect(names()).toEqual(['A', 'B']);
      });

      it('says so when a weapon has no scores', async () => {
        await component.setWeaponFilter('fist');
        fixture.detectChanges();
        expect(names()).toEqual([]);
        expect(fixture.nativeElement.querySelector('.start-board .lb-empty').textContent).toContain('No Fist scores yet');
      });

      it('applies the filter to the flagged tab too, with its own fetch', async () => {
        await component.setWeaponFilter('hammer');
        await component.setBoardTab('cheaters');
        expect(supabase.getHighScores).toHaveBeenCalledWith(true, component.BOARD_SIZE, 'hammer');
      });

      it('leaves the game-over panel unfiltered and clears the filter when a run starts', async () => {
        await component.setWeaponFilter('fist');
        expect(component.resultBoardRows().map(r => r.screen_name)).toEqual(['A', 'B']);
        begin();
        expect(component.boardWeaponFilter).toBeNull();
      });
    });

    describe('layout stability', () => {
      const row = (i: number, item = 'Sword') => ({ screen_name: `Smith ${i}`, score: 9000 - i, item_name: item, weapon_id: 'sword' });
      const long = 'Legendary Excalibur Of The Elements And Of Several More Very Long Words Indeed +10';
      const lists: Record<string, any[]> = {
        none: Array.from({ length: 20 }, (_, i) => row(i, i % 2 ? long : 'Sword')), // "All"
        hammer: [row(1)],
        shield: Array.from({ length: 7 }, (_, i) => row(i, long)),
        fist: [],
      };
      const el = (sel: string) => fixture.nativeElement.querySelector(sel) as HTMLElement;
      /** Where the filter chips sit and how big the card is, for the state on screen. */
      const measure = () => {
        fixture.detectChanges();
        const card = el('.start-board').getBoundingClientRect();
        return {
          card: Math.round(card.height * 10) / 10,
          chipsTop: Math.round((el('.start-board .lb-filters').getBoundingClientRect().top - card.top) * 10) / 10,
          list: Math.round(el('.start-board .lb-list').getBoundingClientRect().height * 10) / 10,
        };
      };

      beforeEach(async () => {
        supabase.getHighScores.and.callFake((flagged: boolean, _l: number, weaponId?: string) =>
          Promise.resolve(flagged ? cheaters : lists[weaponId ?? 'none'] ?? [])
        );
        await component.loadHighScores();
      });

      it('keeps the card, the list and the filter chips exactly where they are for 0, 1, 7 or 20 rows', async () => {
        const base = measure();
        expect(base.list).toBeGreaterThan(300); // real styles are applied
        for (const weapon of ['hammer', 'shield', 'fist', null]) {
          await component.setWeaponFilter(weapon);
          expect(measure()).withContext(`filter: ${weapon}`).toEqual(base);
        }
      });

      it('does not move anything when the list is expanded or the tab changes', async () => {
        const base = measure();
        component.toggleBoardExpanded();
        expect(measure()).withContext('expanded').toEqual(base);
        expect(el('.start-board .lb-list').scrollHeight).toBeGreaterThan(el('.start-board .lb-list').clientHeight); // scrolls inside
        component.toggleBoardExpanded();
        await component.setBoardTab('cheaters');
        expect(measure()).withContext('flagged tab').toEqual(base);
      });

      it('shows exactly seven full rows in the fixed list', () => {
        fixture.detectChanges();
        const list = el('.start-board .lb-list').getBoundingClientRect();
        const items = Array.from(fixture.nativeElement.querySelectorAll('.start-board .lb-item')) as HTMLElement[];
        expect(items.length).toBe(7);
        const last = items[6].getBoundingClientRect();
        expect(last.bottom).toBeLessThanOrEqual(list.bottom + 0.5);
        expect(last.bottom).toBeGreaterThan(list.bottom - 2); // no leftover gap either
        // even the longest weapon name stays inside its row
        for (const li of items) expect(li.scrollHeight).toBeLessThanOrEqual(li.clientHeight + 1);
      });
    });

    describe('with 20 scores loaded', () => {
      const twenty = Array.from({ length: 20 }, (_, i) => ({ screen_name: `Smith ${i + 1}`, score: 20000 - i * 100, item_name: 'Sword' }));
      const more = () => fixture.nativeElement.querySelector('.start-board .lb-more') as HTMLButtonElement | null;

      beforeEach(async () => {
        supabase.getHighScores.and.callFake((flagged: boolean) => Promise.resolve(flagged ? cheaters : twenty));
        await component.loadHighScores();
        fixture.detectChanges();
      });

      it('fetches 20 up front but previews 7 on the start screen', () => {
        expect(component.BOARD_SIZE).toBe(20);
        expect(supabase.getHighScores).toHaveBeenCalledWith(false, 20);
        expect(names().length).toBe(7);
        expect(more()!.textContent).toContain('Show top 20');
      });

      it('reveals all 20 on demand without another fetch, and collapses again', () => {
        const fetches = supabase.getHighScores.calls.count();
        more()!.click();
        fixture.detectChanges();
        expect(names().length).toBe(20);
        expect(names()[19]).toBe('Smith 20');
        expect(supabase.getHighScores.calls.count()).toBe(fetches);

        more()!.click();
        fixture.detectChanges();
        expect(names().length).toBe(7);
      });

      it('hides and disables the expand button for a list of 7 or fewer, keeping its space', () => {
        tab(1).click(); // the flagged list has one row
        fixture.detectChanges();
        expect(more()!.disabled).toBeTrue();
        expect(getComputedStyle(more()!).visibility).toBe('hidden');
        expect(more()!.getBoundingClientRect().height).toBeGreaterThan(0);
      });

      it('keeps the game-over panel at 7 even when the start board is expanded', () => {
        component.toggleBoardExpanded();
        expect(component.startBoardRows().length).toBe(20);
        expect(component.resultBoardRows().length).toBe(7);
      });
    });

    it('goes back to the real smiths when a new run starts', () => {
      component.setBoardTab('cheaters');
      begin();
      expect(component.boardTab).toBe('smiths');
    });
  });

  it('submits exactly one score when the run ends', async () => {
    begin();
    component.refine();
    wait();
    component.confirmFinishForging();
    component.confirmFinishForging();
    await fixture.whenStable();
    expect(supabase.insertHighScore).toHaveBeenCalledTimes(1);
    expect(supabase.insertHighScore).toHaveBeenCalledWith('Tester', component.result!.submitted, 'Warhammer +1', 'hammer');
  });
});
