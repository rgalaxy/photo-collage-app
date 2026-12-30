import { Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

const KEY = 'ms_store_v1';
/** Where the site's other games keep the player's name. */
const OTHER_NAMES = ['jk_player_name', 'ph_player_name', 'ch_player_name', 'br_player_name'];

export interface FinishedRun {
  /** Made here, so sending the same run twice cannot add it twice. */
  id: string;
  playerName: string;
  score: number;
  fishCount: number;
  mends: number;
  dragons: number;
  shattered: number;
}

interface StoreState {
  best: number;
  /** Things the player has already done once, so their hint is no longer needed. */
  learned: string[];
  musicOn: boolean;
  playerName: string;
  /** Best runs on this device. */
  runs: FinishedRun[];
  /** Saved runs the leaderboard has not received yet. */
  unsent: FinishedRun[];
}

const DEFAULTS: StoreState = { best: 0, learned: [], musicOn: true, playerName: '', runs: [], unsent: [] };

/** What The Mended Sea remembers on this device. */
@Injectable({ providedIn: 'root' })
export class SeaStore {
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private state = signal<StoreState>(this.load());

  readonly best = computed(() => this.state().best);
  readonly musicOn = computed(() => this.state().musicOn);
  readonly playerName = computed(() => this.state().playerName);
  readonly runs = computed(() => this.state().runs);
  readonly unsent = computed(() => this.state().unsent);

  /** Returns true when this beats the player's own best. */
  recordScore(score: number): boolean {
    const isBest = score > this.state().best;
    if (isBest) this.patch({ best: score });
    return isBest;
  }

  knows(lesson: string): boolean { return this.state().learned.includes(lesson); }
  learn(lesson: string): void { if (!this.knows(lesson)) this.patch({ learned: [...this.state().learned, lesson] }); }
  setMusic(musicOn: boolean): void { this.patch({ musicOn }); }

  saveRun(run: FinishedRun): void {
    this.patch({
      playerName: run.playerName,
      runs: [...this.state().runs, run].sort((a, b) => b.score - a.score).slice(0, 10),
      unsent: [...this.state().unsent, run].slice(-20),
    });
  }
  delivered(id: string): void { this.patch({ unsent: this.state().unsent.filter(r => r.id !== id) }); }

  private patch(change: Partial<StoreState>): void {
    this.state.update(s => ({ ...s, ...change }));
    if (!this.browser) return;
    try { localStorage.setItem(KEY, JSON.stringify(this.state())); } catch { /* storage full or blocked: keep playing from memory */ }
  }

  private load(): StoreState {
    if (!this.browser) return { ...DEFAULTS };
    try {
      const state = { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<StoreState>) };
      state.playerName ||= OTHER_NAMES.map(k => localStorage.getItem(k)?.trim()).find(Boolean)?.slice(0, 18) ?? '';
      return state;
    } catch { return { ...DEFAULTS }; }
  }
}
