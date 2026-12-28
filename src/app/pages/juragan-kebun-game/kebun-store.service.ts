import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

const KEY = 'jk_store_v1';

interface StoreState {
  best: number;
  runs: number;
  /** Turned on after the first set is served, so hints only show once. */
  learned: boolean;
  /** The guided tour of the screen was shown. */
  toured: boolean;
  /** Explanations that pop up once, the first time they matter. */
  tips: string[];
  musicOn: boolean;
  playerName: string;
}

const DEFAULTS: StoreState = { best: 0, runs: 0, learned: false, toured: false, tips: [], musicOn: true, playerName: '' };

/** What Juragan Kebun remembers on this device. */
@Injectable({ providedIn: 'root' })
export class KebunStore {
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private state = signal<StoreState>(this.load());

  readonly best = computed(() => this.state().best);
  readonly learned = computed(() => this.state().learned);
  readonly toured = computed(() => this.state().toured);
  readonly musicOn = computed(() => this.state().musicOn);
  readonly playerName = computed(() => this.state().playerName);

  /** Returns true when this run beats the player's own best. */
  recordRun(score: number): boolean {
    const isBest = score > this.state().best;
    this.patch({ runs: this.state().runs + 1, best: isBest ? score : this.state().best });
    return isBest;
  }

  setLearned(): void { this.patch({ learned: true }); }
  setToured(): void { this.patch({ toured: true }); }
  /** Returns true only the first time it is asked for this tip. */
  firstTime(tip: string): boolean {
    const { tips } = this.state();
    if (tips.includes(tip)) return false;
    this.patch({ tips: [...tips, tip] });
    return true;
  }
  setMusic(musicOn: boolean): void { this.patch({ musicOn }); }
  setPlayerName(playerName: string): void { this.patch({ playerName }); }

  private patch(change: Partial<StoreState>): void {
    this.state.update(s => ({ ...s, ...change }));
    if (!this.browser) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.state()));
    } catch {
      /* storage full or blocked: keep playing from memory */
    }
  }

  private load(): StoreState {
    if (!this.browser) return { ...DEFAULTS };
    try {
      return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<StoreState>) };
    } catch {
      return { ...DEFAULTS };
    }
  }
}
