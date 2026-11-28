import { Component, OnInit, OnDestroy, ChangeDetectionStrategy, ElementRef, NgZone, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../services/supabase.service';
import { GameShellComponent } from '../../shared/game-shell/game-shell.component';
import { JuiceService } from '../../shared/juice/juice.service';
import { WeaponViewer, STAGE_THEMES } from './weapon-viewer';

interface Weapon {
  id: string;
  name: string;
  baseScore: number;
  icon: string;
  blurb: string;
  color: string; // leaderboard badge border / tint
}

interface WeaponInstance {
  weapon: Weapon;
  refinement: number; // 0..MAX_REFINE
  quality: string; // quality tier key
  bestQuality: number; // highest quality index already paid out at this evolve stage
  elements: string[]; // element keys
  evolveStage: number; // index into the weapon's evolution chain
  oddsFactor: number; // success-chance multiplier from the base that was picked (fixed for the run)
}

interface QualityTier {
  key: string;
  label: string;
  mult: number;
}

interface ElementDef {
  key: string;
  label: string;
  icon: string;
}

interface ForgeResult {
  name: string;
  score: number;
  submitted: number;
  shattered: boolean;
  breakdown: { base: number; refine: number; quality: number; element: number; synergy: number; evolve: number };
}

@Component({
  selector: 'app-mini-game-blacksmith',
  standalone: true,
  imports: [CommonModule, FormsModule, GameShellComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './mini-game-blacksmith.component.html',
  styleUrl: './mini-game-blacksmith.component.scss',
})
export class MiniGameBlacksmithComponent implements OnInit, OnDestroy {
  // ----- tunables -----
  readonly GAME_TIME = 200;
  readonly MAX_REFINE = 15;
  readonly DANGER_FROM = 10; // strikes past +10 can SHATTER; +10 and below only cost time
  readonly ELEMENT_UNLOCK = 4; // refinement needed before infusing elements
  readonly FAIL_TIME_PENALTY = 3; // seconds lost when the forge "cools" on a miss
  readonly SALVAGE = 0.5; // fraction of score kept on a shatter
  // The base you pick trades points for odds (a hidden mechanic — the picker does
  // not spell it out): every success chance (strike, temper, infuse) is the
  // default rate × a factor that falls as the base rises —
  //   factor = 1 + (ODDS_REF_BASE − base) × ODDS_PER_BASE_POINT
  // Tuned by simulation (steady human pace, 2,000 runs per base) so that the
  // share of runs reaching the final evolution spans ~99% (Fist) to ~75%
  // (Warhammer): Fist 99 · Dagger 99 · Bow 97 · Spear 97 · Sword 96 · Staff 93 ·
  // Battle Axe 89 · Shield 84 · Warhammer 76. Re-run a simulation if you add a
  // base outside 10–32 or change these two numbers.
  readonly ODDS_REF_BASE = 30; // a base of 30 would forge at exactly the default rates
  readonly ODDS_PER_BASE_POINT = 0.01; // Fist ×1.20 … Sword ×1.10 … Warhammer ×0.98
  readonly MAX_RATE = 97; // nothing is ever a sure thing
  /** Every payout is rolled within ±this fraction of its listed value, so two smiths
   *  who forge the same weapon still bank different scores. 0 = fixed payouts. */
  readonly GAIN_SPREAD = 0.15;
  readonly ACTION_COOLDOWN_MS = 120; // min gap between forge actions (~8/sec — faster than any human)

  // ----- state -----
  playerName = '';
  gameActive = false;
  gameOver = false;
  score = 0;
  timeRemaining = this.GAME_TIME;
  currentWeapon: WeaponInstance | null = null;
  selectedElement = '';

  showFinishConfirmation = false;
  showGameOverModal = false;
  showHowToPlayModal = false;

  result: ForgeResult | null = null;
  private breakdown = { base: 0, refine: 0, quality: 0, element: 0, synergy: 0, evolve: 0 };

  readonly BOARD_SIZE = 20; // rows fetched per list, up front
  readonly BOARD_PREVIEW = 7; // rows shown until the start-screen board is expanded
  /** Start-screen board only: show all fetched rows instead of the preview. */
  boardExpanded = false;
  /** Start-screen board only: weapon id the list is filtered to (null = all weapons). */
  boardWeaponFilter: string | null = null;
  /** Top scores per "<tab>:<weapon id>", fetched the first time a filter is used. */
  private filteredScores = new Map<string, any[]>();
  boardLoading = false;
  highScores: any[] = []; // main board — real smiths
  cheaterScores: any[] = []; // flagged runs (bots, exploits, forged scores)
  /** Which leaderboard list is showing. Always opens on the real smiths. */
  boardTab: 'smiths' | 'cheaters' = 'smiths';
  toasts: { id: number; message: string; success: boolean }[] = [];
  private toastIdCounter = 0;
  private gameTimer: any;
  /** Wall-clock end of the run (ms epoch). The clock is derived from this, never
   *  from counting interval ticks — so it keeps running no matter how the page is driven. */
  private deadline = 0;
  private lastActionAt = -Infinity;

  // ----- 3D weapon display -----
  modelReady = false; // real glTF rendered → hide the emoji fallback
  evolveFx = false; // drives the DOM flash/ring overlay during evolution
  private viewer: WeaponViewer | null = null;
  private evolveFxTimer: any;

  /** The anvil's 3D mount — exists only while a weapon is being forged. */
  @ViewChild('weaponStage') set weaponStageRef(ref: ElementRef<HTMLDivElement> | undefined) {
    if (ref && !this.viewer) {
      this.viewer = this.zone.runOutsideAngular(() => {
        const v = new WeaponViewer(ref.nativeElement);
        v.start();
        return v;
      });
      this.loadViewerWeapon();
    } else if (!ref && this.viewer) {
      this.viewer.dispose();
      this.viewer = null;
      this.modelReady = false;
    }
  }

  // ----- data -----
  weapons: Weapon[] = [
    { id: 'fist', name: 'Fist', baseScore: 10, icon: '👊', blurb: 'Light & quick', color: '#f472b6' },
    { id: 'dagger', name: 'Dagger', baseScore: 12, icon: '🗡️', blurb: 'Fast & forgiving', color: '#94a3b8' },
    { id: 'sword', name: 'Sword', baseScore: 20, icon: '⚔️', blurb: 'Balanced classic', color: '#60a5fa' },
    { id: 'bow', name: 'Bow', baseScore: 16, icon: '🏹', blurb: 'Steady aim', color: '#4ade80' },
    { id: 'spear', name: 'Spear', baseScore: 18, icon: '🔱', blurb: 'Long reach', color: '#2dd4bf' },
    { id: 'axe', name: 'Battle Axe', baseScore: 26, icon: '🪓', blurb: 'Heavy hitter', color: '#f87171' },
    { id: 'staff', name: 'Staff', baseScore: 22, icon: '🪄', blurb: 'Arcane conduit', color: '#c084fc' },
    { id: 'shield', name: 'Shield', baseScore: 29, icon: '🛡️', blurb: 'Sturdy & stubborn', color: '#facc15' },
    { id: 'hammer', name: 'Warhammer', baseScore: 32, icon: '🔨', blurb: 'High risk, high base', color: '#fb923c' },
  ];

  qualityTiers: QualityTier[] = [
    { key: 'common', label: 'Common', mult: 0 },
    { key: 'fine', label: 'Fine', mult: 3 },
    { key: 'exquisite', label: 'Exquisite', mult: 7 },
    { key: 'masterwork', label: 'Masterwork', mult: 14 },
    { key: 'legendary', label: 'Legendary', mult: 28 },
  ];
  private qualitySuccess: Record<string, number> = {
    fine: 85,
    exquisite: 58,
    masterwork: 30,
    legendary: 12,
  };
  // extra punishment when a high-tier temper fails: seconds lost + chance to drop a tier
  private temperFail: Record<string, { time: number; drop: number }> = {
    fine: { time: 2, drop: 0 },
    exquisite: { time: 3, drop: 0 },
    masterwork: { time: 5, drop: 30 },
    legendary: { time: 7, drop: 45 },
  };

  elements: ElementDef[] = [
    { key: 'fire', label: 'Fire', icon: '🔥' },
    { key: 'earth', label: 'Earth', icon: '🪨' },
    { key: 'water', label: 'Water', icon: '💧' },
    { key: 'wind', label: 'Wind', icon: '🌪️' },
  ];

  // Evolution lifts the weapon to a grander form (new name + bigger base) but
  // resets refinement / quality / elements — a high-skill detour to a higher ceiling.
  evolutionChains: Record<string, string[]> = {
    fist: ['Fist', 'Cestus', 'War Claws', 'Járngreipr'],
    shield: ['Shield', 'Kite Shield', 'Tower Shield', 'Aegis'],
    dagger: ['Dagger', 'Kris', 'Rondel', 'Stiletto'],
    sword: ['Sword', 'Longsword', 'Claymore', 'Excalibur'],
    bow: ['Bow', 'Crossbow', 'Arbalest', 'Ballista'],
    axe: ['Battle Axe', 'Greataxe', 'War Cleaver', 'Ragnarök'],
    hammer: ['Warhammer', 'Maul', 'Earthshaker', 'Mjölnir'],
    spear: ['Spear', 'Partisan', 'Halberd', 'Gungnir'],
    staff: ['Staff', 'Battlestaff', 'Runestaff', 'Worldtree'],
  };
  readonly EVOLVE_REFINE_REQ = 10;
  readonly EVOLVE_QUALITY_REQ = 3; // masterwork index

  constructor(private supabaseService: SupabaseService, private juice: JuiceService, private zone: NgZone) {}

  ngOnInit(): void {
    this.loadHighScores();
  }

  ngOnDestroy(): void {
    if (this.gameTimer) clearInterval(this.gameTimer);
    if (this.evolveFxTimer) clearTimeout(this.evolveFxTimer);
    this.viewer?.dispose();
    this.viewer = null;
  }

  async loadHighScores(): Promise<void> {
    const [smiths, cheaters] = await Promise.all([
      this.supabaseService.getHighScores(false, this.BOARD_SIZE),
      this.supabaseService.getHighScores(true, this.BOARD_SIZE),
    ]);
    this.highScores = smiths || [];
    this.cheaterScores = cheaters || [];
    // per-weapon lists are stale now — drop them and refetch the one on screen
    this.filteredScores.clear();
    await this.loadFilteredScores();
  }

  /** Fetch the top scores for the active tab + weapon filter, once. */
  private async loadFilteredScores(): Promise<void> {
    const weaponId = this.boardWeaponFilter;
    if (!weaponId) return;
    const cheaters = this.boardTab === 'cheaters';
    const key = `${this.boardTab}:${weaponId}`;
    if (this.filteredScores.has(key)) return;
    this.boardLoading = true;
    try {
      const rows = await this.supabaseService.getHighScores(cheaters, this.BOARD_SIZE, weaponId);
      this.filteredScores.set(key, rows || []);
    } finally {
      this.boardLoading = false;
    }
  }

  setBoardTab(tab: 'smiths' | 'cheaters'): Promise<void> {
    this.boardTab = tab;
    return this.loadFilteredScores();
  }
  /** Filter the start-screen board to one base weapon (null = all weapons). */
  setWeaponFilter(weaponId: string | null): Promise<void> {
    this.boardWeaponFilter = weaponId;
    return this.loadFilteredScores();
  }
  filterWeapon(): Weapon | null {
    return this.weapons.find(w => w.id === this.boardWeaponFilter) ?? null;
  }
  toggleBoardExpanded(): void {
    this.boardExpanded = !this.boardExpanded;
  }
  /** Every fetched row (up to BOARD_SIZE) of the list selected by the tabs, all weapons. */
  private tabRows(): any[] {
    return this.boardTab === 'cheaters' ? this.cheaterScores : this.highScores;
  }
  /** Start screen: the tab's rows, narrowed to the weapon filter when one is active. */
  boardRows(): any[] {
    if (!this.boardWeaponFilter) return this.tabRows();
    return this.filteredScores.get(`${this.boardTab}:${this.boardWeaponFilter}`) ?? [];
  }
  /** The base weapon recorded on a leaderboard row (its weapon_id column), if any. */
  boardWeapon(row: { weapon_id?: string | null }): Weapon | null {
    return (row?.weapon_id && this.weapons.find(w => w.id === row.weapon_id)) || null;
  }
  /** Start screen: the preview, or everything once expanded. */
  startBoardRows(): any[] {
    return this.boardExpanded ? this.boardRows() : this.boardRows().slice(0, this.BOARD_PREVIEW);
  }
  /** Game-over panel: always the all-weapons preview. */
  resultBoardRows(): any[] {
    return this.tabRows().slice(0, this.BOARD_PREVIEW);
  }

  // ===================== flow =====================
  startGame(): void {
    if (!this.playerName.trim()) {
      this.showToast('Enter your blacksmith name first!', false);
      return;
    }
    this.gameActive = true;
    this.gameOver = false;
    this.score = 0;
    this.breakdown = { base: 0, refine: 0, quality: 0, element: 0, synergy: 0, evolve: 0 };
    this.timeRemaining = this.GAME_TIME;
    this.deadline = 0;
    this.lastActionAt = -Infinity;
    this.currentWeapon = null;
    this.selectedElement = '';
    this.result = null;
    this.toasts = [];
    this.showFinishConfirmation = false;
    this.showGameOverModal = false;
    this.boardTab = 'smiths';
    this.boardExpanded = false;
    this.boardWeaponFilter = null;

    // the clock only starts once a weapon is chosen (selectWeapon)
    if (this.gameTimer) clearInterval(this.gameTimer);
    this.gameTimer = null;
  }

  private startTimer(): void {
    if (this.gameTimer) clearInterval(this.gameTimer);
    this.deadline = Date.now() + this.GAME_TIME * 1000;
    this.timeRemaining = this.GAME_TIME;
    // The interval only refreshes the display; the deadline is the source of truth.
    this.gameTimer = setInterval(() => {
      const left = this.timeLeft();
      if (left !== this.timeRemaining) {
        this.timeRemaining = left;
        if (left <= 8 && left > 0) {
          this.juice.blip(660, { type: 'sine', duration: 0.05, gain: 0.025 });
        }
      }
      if (left <= 0) this.endGame('Time up!');
    }, 250);
  }

  /** Whole seconds left on the clock. */
  private timeLeft(): number {
    return Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000));
  }

  /** A failure burns clock time — and can end the run outright (no 1-second floor). */
  private penalize(seconds: number): void {
    this.deadline -= seconds * 1000;
    this.timeRemaining = this.timeLeft();
    if (this.timeRemaining <= 0) this.endGame('Time up!');
  }

  /** Gate for every forge action: the run must be live, the clock must not have
   *  expired (checked here, not only on the interval tick), and the previous
   *  action must be at least ACTION_COOLDOWN_MS old. */
  private canAct(): boolean {
    if (!this.gameActive || this.gameOver || !this.currentWeapon) return false;
    if (Date.now() >= this.deadline) {
      this.timeRemaining = 0;
      this.endGame('Time up!');
      return false;
    }
    const now = performance.now();
    if (now - this.lastActionAt < this.ACTION_COOLDOWN_MS) return false;
    this.lastActionAt = now;
    return true;
  }

  selectWeapon(id: string): void {
    if (!this.gameActive || this.currentWeapon) return;
    const weapon = this.weapons.find(w => w.id === id);
    if (!weapon) return;
    // clone — Evolve mutates baseScore, and we must not corrupt the master list
    this.currentWeapon = {
      weapon: { ...weapon },
      refinement: 0,
      quality: 'common',
      bestQuality: 0,
      elements: [],
      evolveStage: 0,
      // taken from the base as picked — evolving raises baseScore but never worsens the odds
      oddsFactor: this.oddsFactorFor(weapon.baseScore),
    };
    this.score = weapon.baseScore;
    this.breakdown.base = weapon.baseScore;
    this.loadViewerWeapon(); // usually a no-op — the viewer mounts via @ViewChild after this render
    this.startTimer();
    this.juice.blip(520, { type: 'triangle', duration: 0.08, gain: 0.04 });
  }

  finishForging(): void {
    if (this.currentWeapon) this.showFinishConfirmation = true;
  }
  confirmFinishForging(): void {
    this.showFinishConfirmation = false;
    this.endGame('Masterpiece banked!');
  }
  cancelFinishForging(): void {
    this.showFinishConfirmation = false;
  }

  private async endGame(reason: string, shattered = false): Promise<void> {
    if (this.gameOver) return;
    this.gameActive = false;
    this.gameOver = true;
    if (this.gameTimer) clearInterval(this.gameTimer);

    const submitted = shattered ? Math.floor(this.score * this.SALVAGE) : this.score;
    this.result = {
      name: this.currentWeapon ? this.getWeaponDisplayName() : 'No weapon forged',
      score: this.score,
      submitted,
      shattered,
      breakdown: { ...this.breakdown },
    };

    if (!shattered && submitted > 0) {
      this.juice.confetti(90);
      [523, 659, 784, 1047].forEach((f, i) =>
        setTimeout(() => this.juice.blip(f, { type: 'triangle', duration: 0.2, gain: 0.05 }), i * 120)
      );
    }

    if (submitted > 0 && this.currentWeapon) {
      try {
        await this.supabaseService.insertHighScore(this.playerName, submitted, this.result.name, this.currentWeapon.weapon.id);
        await this.loadHighScores();
      } catch (e) {
        console.error('high score submit failed', e);
      }
    }

    this.showGameOverModal = true;
  }

  startNewGame(): void {
    this.showGameOverModal = false;
    this.gameOver = false;
    this.startGame();
  }

  closeGameOverModal(): void {
    this.showGameOverModal = false;
    this.gameOver = false;
    this.gameActive = false;
    this.currentWeapon = null;
  }

  // ===================== actions =====================
  /** Roll an actual payout around its listed value (uniform within ±GAIN_SPREAD). */
  private rollGain(listed: number): number {
    const factor = 1 + (Math.random() * 2 - 1) * this.GAIN_SPREAD;
    return Math.max(1, Math.round(listed * factor));
  }

  refine(): void {
    if (!this.canRefine() || !this.canAct()) return;
    const lvl = this.currentWeapon!.refinement;
    const rate = this.nextRefineRate();
    if (Math.random() * 100 < rate) {
      this.currentWeapon!.refinement++;
      const gain = this.rollGain(this.refineGain(this.currentWeapon!.refinement));
      this.score += gain;
      this.breakdown.refine += gain;
      this.showToast(`Refined to +${this.currentWeapon!.refinement}!  +${gain}`, true);
      this.juiceForge(true);
    } else if (lvl >= this.DANGER_FROM) {
      this.showToast('The blade SHATTERED!', false);
      this.juiceForge(false);
      this.endGame('Your weapon shattered!', true);
    } else {
      this.showToast(`Missed — the forge cooled  −${this.FAIL_TIME_PENALTY}s`, false);
      this.juice.shake(document.querySelector('.weapon-display'), 5, 200);
      this.juice.blip(180, { type: 'sawtooth', duration: 0.12, gain: 0.04 });
      this.penalize(this.FAIL_TIME_PENALTY);
    }
  }

  temper(): void {
    if (!this.canTemper() || !this.canAct()) return;
    const w = this.currentWeapon!;
    const next = this.nextQuality()!;
    const rate = this.nextQualityRate();
    if (Math.random() * 100 < rate) {
      w.quality = next.key;
      const idx = this.qualityIndex();
      if (idx > w.bestQuality) {
        // each tier pays once per evolve stage — re-climbing after a crack restores
        // the quality (and the path to Legendary / Evolve) but earns nothing again
        w.bestQuality = idx;
        const gain = this.rollGain(w.weapon.baseScore * next.mult);
        this.score += gain;
        this.breakdown.quality += gain;
        this.showToast(`Tempered to ${next.label}!  +${gain}`, true);
      } else {
        this.showToast(`Restored to ${next.label}`, true);
      }
      this.juiceForge(true);
    } else {
      // higher tiers: more time lost + a chance the temper cracks the current quality down a tier
      const pen = this.temperFail[next.key] ?? { time: this.FAIL_TIME_PENALTY, drop: 0 };
      const idx = this.qualityIndex();
      if (pen.drop > 0 && idx > 0 && Math.random() * 100 < pen.drop) {
        const dropped = this.qualityTiers[idx - 1];
        this.currentWeapon!.quality = dropped.key;
        this.showToast(`Temper cracked — dropped to ${dropped.label}!  −${pen.time}s`, false);
        this.juiceForge(false);
      } else {
        this.showToast(`Temper failed  −${pen.time}s`, false);
        this.juice.shake(document.querySelector('.weapon-display'), 5, 200);
        this.juice.blip(180, { type: 'sawtooth', duration: 0.12, gain: 0.04 });
      }
      // after the crack roll, so a run that ends here banks the weapon as it really is
      this.penalize(pen.time);
    }
  }

  infuse(element: string): void {
    if (!this.currentWeapon || !this.gameActive) return;
    this.selectedElement = element;
    if (!this.canInfuse() || !this.canAct()) return;
    const rate = this.nextElementRate();
    if (Math.random() * 100 < rate) {
      this.currentWeapon.elements.push(element);
      const gain = this.rollGain(40 * this.currentWeapon.elements.length);
      this.score += gain;
      this.breakdown.element += gain;
      let msg = `Infused ${this.elementLabel(element)}!  +${gain}`;
      if (this.currentWeapon.elements.length === 4) {
        const synergy = this.rollGain(200);
        this.score += synergy;
        this.breakdown.synergy += synergy;
        msg = `Elementalist synergy!  +${gain} +${synergy}`;
      }
      this.showToast(msg, true);
      this.selectedElement = '';
      this.juiceForge(true);
    } else {
      this.showToast(`${this.elementLabel(element)} fizzled  −${this.FAIL_TIME_PENALTY}s`, false);
      this.juice.shake(document.querySelector('.weapon-display'), 5, 200);
      this.juice.blip(180, { type: 'sawtooth', duration: 0.12, gain: 0.04 });
      this.penalize(this.FAIL_TIME_PENALTY);
    }
  }

  evolve(): void {
    if (!this.canEvolve() || !this.canAct()) return;
    const w = this.currentWeapon!;
    w.evolveStage++;
    w.weapon.baseScore = Math.round(w.weapon.baseScore * 1.6);
    const bonus = this.rollGain(150 + w.weapon.baseScore * 4);
    this.score += bonus;
    this.breakdown.evolve += bonus;
    // a grander weapon — but the work resets
    w.refinement = 0;
    w.quality = 'common';
    w.bestQuality = 0; // new form, new base — its tiers pay fresh
    w.elements = [];
    this.showToast(`Evolved into the ${this.weaponBaseName()}!  +${bonus}`, true);
    this.playEvolveFx();
    this.juice.confetti(40);
    this.juice.blip(1047, { type: 'triangle', duration: 0.22, gain: 0.055 });
  }

  /** Evolution spectacle: 3D spin-up/white-out/reveal + DOM flash-ring overlay. */
  private playEvolveFx(): void {
    const w = this.currentWeapon!;
    this.viewer?.evolve(w.weapon.id, w.evolveStage);
    this.viewer?.setHeat(this.heat());
    this.evolveFx = false; // retrigger the CSS animation even on back-to-back evolves
    if (this.evolveFxTimer) clearTimeout(this.evolveFxTimer);
    setTimeout(() => (this.evolveFx = true));
    this.evolveFxTimer = setTimeout(() => (this.evolveFx = false), 1600);
    const el = document.querySelector('.weapon-display') as HTMLElement | null;
    this.juice.shake(el, 9, 500);
    if (el) {
      const r = el.getBoundingClientRect();
      this.juice.burst(r.left + r.width / 2, r.top + r.height * 0.45, {
        count: 34,
        power: 10,
        gravity: 0.25,
        colors: [this.stageGlow(), '#ffffff', '#ffd63a'],
      });
    }
  }

  // ===================== rules =====================
  /** Success-chance multiplier for a base: >1 for light bases, <1 for heavy ones. */
  oddsFactorFor(baseScore: number): number {
    return 1 + (this.ODDS_REF_BASE - baseScore) * this.ODDS_PER_BASE_POINT;
  }
  /** A default rate adjusted for the base being forged — the number shown AND rolled. */
  private withBaseOdds(rate: number): number {
    const factor = this.currentWeapon?.oddsFactor ?? 1;
    return Math.min(this.MAX_RATE, Math.max(1, Math.round(rate * factor)));
  }

  /** Default strike success chance at a refinement level (before the base adjustment). */
  refineRate(level: number): number {
    let r: number;
    if (level < 5) r = 92 - level * 4; // 0-4: 92,88,84,80,76
    else if (level < this.DANGER_FROM) r = 72 - (level - 5) * 6; // 5-9: 72,66,60,54,48 (safe — fail only costs time)
    else r = Math.max(12, 44 - (level - this.DANGER_FROM) * 8); // 10-14: 44,36,28,20,12 (shatter on fail)
    return Math.round(r);
  }
  /** Reward for reaching `newLevel`. Danger-zone strikes pay a premium so a
   *  push to +15 legendary is genuinely worth the shatter risk. */
  refineGain(newLevel: number): number {
    const danger = newLevel > this.DANGER_FROM ? (newLevel - this.DANGER_FROM) * 25 : 0;
    return 12 * newLevel + danger;
  }
  /** Default infuse success chance with `count` elements already bound (before the base adjustment). */
  elementRate(count: number): number {
    return Math.max(15, 78 - count * 16);
  }

  canRefine(): boolean {
    return !!this.currentWeapon && this.gameActive && !this.gameOver && this.currentWeapon.refinement < this.MAX_REFINE;
  }
  canTemper(): boolean {
    return !!this.currentWeapon && this.gameActive && !this.gameOver && this.qualityIndex() < this.qualityTiers.length - 1;
  }
  canInfuse(): boolean {
    return (
      !!this.currentWeapon &&
      this.gameActive &&
      !this.gameOver &&
      this.currentWeapon.refinement >= this.ELEMENT_UNLOCK &&
      this.currentWeapon.elements.length < 4 &&
      !!this.selectedElement &&
      !this.currentWeapon.elements.includes(this.selectedElement)
    );
  }
  canEvolve(): boolean {
    const w = this.currentWeapon;
    if (!w || !this.gameActive || this.gameOver || this.evolveMaxed()) return false;
    return w.refinement >= this.EVOLVE_REFINE_REQ && this.qualityIndex() >= this.EVOLVE_QUALITY_REQ && w.elements.length === 4;
  }
  evolveMaxed(): boolean {
    const w = this.currentWeapon;
    if (!w) return true;
    const chain = this.evolutionChains[w.weapon.id];
    return !chain || w.evolveStage >= chain.length - 1;
  }
  weaponBaseName(): string {
    const w = this.currentWeapon;
    if (!w) return '';
    return this.evolutionChains[w.weapon.id]?.[w.evolveStage] ?? w.weapon.name;
  }
  evolveTargetName(): string {
    const w = this.currentWeapon;
    if (!w) return '';
    return this.evolutionChains[w.weapon.id]?.[w.evolveStage + 1] ?? '';
  }

  // ===================== view helpers =====================
  isDanger(): boolean {
    return !!this.currentWeapon && this.currentWeapon.refinement >= this.DANGER_FROM;
  }
  nextRefineRate(): number {
    return this.currentWeapon ? this.withBaseOdds(this.refineRate(this.currentWeapon.refinement)) : 0;
  }
  nextRefineGain(): number {
    return this.currentWeapon ? this.refineGain(this.currentWeapon.refinement + 1) : 0;
  }
  heat(): number {
    return this.currentWeapon ? this.currentWeapon.refinement / this.MAX_REFINE : 0;
  }

  qualityIndex(): number {
    return this.currentWeapon ? this.qualityTiers.findIndex(q => q.key === this.currentWeapon!.quality) : 0;
  }
  qualityTier(key: string): QualityTier {
    return this.qualityTiers.find(q => q.key === key) ?? this.qualityTiers[0];
  }
  currentQualityLabel(): string {
    return this.currentWeapon ? this.qualityTier(this.currentWeapon.quality).label : '';
  }
  nextQuality(): QualityTier | null {
    const i = this.qualityIndex();
    return i < this.qualityTiers.length - 1 ? this.qualityTiers[i + 1] : null;
  }
  nextQualityRate(): number {
    const n = this.nextQuality();
    return n ? this.withBaseOdds(this.qualitySuccess[n.key]) : 0;
  }
  nextQualityGain(): number {
    const n = this.nextQuality();
    if (!n || !this.currentWeapon) return 0;
    // a tier already paid at this stage (re-climb after a crack) is worth nothing more
    if (this.qualityIndex() + 1 <= this.currentWeapon.bestQuality) return 0;
    return this.currentWeapon.weapon.baseScore * n.mult;
  }

  elementLabel(key: string): string {
    return this.elements.find(e => e.key === key)?.label ?? key;
  }
  elementIcon(key: string): string {
    return this.elements.find(e => e.key === key)?.icon ?? '';
  }
  hasElement(key: string): boolean {
    return !!this.currentWeapon?.elements.includes(key);
  }
  nextElementRate(): number {
    return this.currentWeapon ? this.withBaseOdds(this.elementRate(this.currentWeapon.elements.length)) : 0;
  }

  /** DOM accent color for the current evolution stage (matches the 3D tint). */
  stageGlow(): string {
    const stage = this.currentWeapon?.evolveStage ?? 0;
    return STAGE_THEMES[Math.min(stage, STAGE_THEMES.length - 1)].glow;
  }

  private loadViewerWeapon(): void {
    const w = this.currentWeapon;
    if (!w || !this.viewer) return;
    this.modelReady = false;
    this.viewer.setHeat(this.heat());
    this.viewer.setWeapon(w.weapon.id, w.evolveStage).then(ok => {
      // loader resolves outside Angular's zone — bring the flag back in
      this.zone.run(() => (this.modelReady = ok));
    });
  }

  getWeaponDisplayName(): string {
    if (!this.currentWeapon) return '';
    const w = this.currentWeapon;
    const q = this.qualityTier(w.quality);
    let name = '';
    if (q.key !== 'common') name += q.label + ' ';
    name += this.weaponBaseName();
    if (w.elements.length === 4) name += ' of the Elements';
    else if (w.elements.length) name += ' of ' + w.elements.map(e => this.elementLabel(e)).join(' & ');
    if (w.refinement > 0) name += ` +${w.refinement}`;
    return name;
  }

  // ===================== ui plumbing =====================
  openHowToPlayModal(): void {
    this.showHowToPlayModal = true;
  }
  closeHowToPlayModal(): void {
    this.showHowToPlayModal = false;
  }

  showToast(message: string, success: boolean): void {
    const toast = { id: this.toastIdCounter++, message, success };
    this.toasts.push(toast);
    // keep the feedback stack small so it never obstructs play (esp. on mobile)
    if (this.toasts.length > 3) this.toasts = this.toasts.slice(-3);
    setTimeout(() => this.removeToast(toast.id), 1900);
  }
  removeToast(id: number): void {
    this.toasts = this.toasts.filter(t => t.id !== id);
  }

  private juiceForge(success: boolean): void {
    this.viewer?.strike(success);
    this.viewer?.setHeat(this.heat());
    const el = document.querySelector('.weapon-display') as HTMLElement | null;
    if (success) {
      this.juice.shake(el, 6, 220);
      this.juice.blip(720, { type: 'square', duration: 0.05, gain: 0.04 });
      if (el) {
        const r = el.getBoundingClientRect();
        this.juice.burst(r.left + r.width / 2, r.top + r.height * 0.42, {
          count: 22,
          power: 8,
          gravity: 0.3,
          colors: ['#ffd63a', '#ffa955', '#ff8c00', '#22d3ee'],
        });
      }
    } else {
      this.juice.shake(el, 12, 360);
      this.juice.blip(120, { type: 'sawtooth', duration: 0.22, gain: 0.06 });
      if (el) {
        const r = el.getBoundingClientRect();
        this.juice.burst(r.left + r.width / 2, r.top + r.height / 2, {
          count: 26,
          power: 9,
          colors: ['#6b6b6b', '#fb7185', '#9a9a9a'],
        });
      }
    }
  }
}
