import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { EDITION, FinishedRun } from './kebun-board';

const KEY = 'jk_store_v1';
/** Where the site's other games keep the player's name. */
const OTHER_NAMES = ['ph_player_name', 'ch_player_name', 'br_player_name'];

interface StoreState {
  /** Rules the best score was played with: after a big change it starts over. */
  edition: number;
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
  /** Finished runs the leaderboard has not received yet. */
  unsent: FinishedRun[];
}

const DEFAULTS: StoreState = { edition: 0, best: 0, runs: 0, learned: false, toured: false, tips: [], musicOn: true, playerName: '', unsent: [] };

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
  readonly unsent = computed(() => this.state().unsent);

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
  /** Keep a run until the leaderboard has it; the oldest go first if it piles up. */
  queueRun(run: FinishedRun): void { this.patch({ unsent: [...this.state().unsent, run].slice(-20) }); }
  runDelivered(id: string): void { this.patch({ unsent: this.state().unsent.filter(r => r.id !== id) }); }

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
      const state = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<StoreState>) };
      state.playerName ||= OTHER_NAMES.map(k => localStorage.getItem(k)?.trim()).find(Boolean)?.slice(0, 18) ?? '';
      return state.edition === EDITION ? state : { ...state, edition: EDITION, best: 0 };
    } catch {
      return { ...DEFAULTS };
    }
  }
}
