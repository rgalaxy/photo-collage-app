import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, PLATFORM_ID, computed, inject,
  signal, viewChild,
} from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { GameShellComponent } from '../../shared/game-shell/game-shell.component';
import { JuiceService } from '../../shared/juice/juice.service';
import { SupabaseService } from '../../services/supabase.service';
import { ART_BASE, TERRACE_COLORS, buyerIcon, helperIcon, itemIcon, loadSprites, upgradeIcon } from './kebun-assets';
import { KebunAudio } from './kebun-audio';
import { EDITION, ScoreRow, boardToShow, buildBoard, finishedRun } from './kebun-board';
import {
  BIG_CHANCE, CLEANER_SHARE, CROP, CROPS, CropId, DAYS, DAY_SECONDS, GAME_SECONDS, HELPER, HELPERS, HelperId, MISS_FINE,
  NEWS_LINES, NEWS_SECONDS, PICKER_SHARE, RANKS, RUSH_BONUS, TERRACE_BOOST, TERRACE_NAMES, TIP_MAX, TIP_UNTIL, Terrace,
  UPGRADE, UPGRADES, UpgradeId, VOLCANO_DAY, VOLCANO_WARNING, percent, rupiah, short,
} from './kebun-data';
import { KebunRenderer, showcaseSim } from './kebun-renderer';
import { DayStats, KebunEvent, KebunSim, Refusal, RunStats } from './kebun-sim';
import { KebunStore } from './kebun-store.service';
import { Spotlight, TOUR, placeSpotlight } from './kebun-tour';

type Screen = 'home' | 'playing' | 'end';
/**
 * 'full': the game waits, with the barn lit up, while the player makes room.
 * 'ready': the short countdown between the pause menu and the game.
 */
type Panel = 'none' | 'howto' | 'board' | 'pause' | 'ready' | 'tour' | 'lesson' | 'full';
type Tab = 'seeds' | 'barn' | 'shop';
/** The two halves of the shop: things for the farm, and people. */
type Shelf = 'tools' | 'helpers';
/** Explained in a pop-up the first time it happens. */
type Lesson = 'market' | 'evening';

interface Ticket {
  id: number; slot: number; buyer: string; face: string; dish: string; bulk: boolean; big: boolean; price: number;
  tip: number; fine: number; ready: boolean; left: number; urgent: boolean;
  needs: { crop: CropId; icon: string; name: string; have: number; qty: number }[];
}

/** Everything the interface shows, copied from the rules ten times a second. */
interface Hud {
  cash: number;
  /** Time left today, as text and as a share of the day. */
  clock: string; left: number; day: number; evening: boolean; today: DayStats; rush: boolean; ending: boolean; streak: number; streakBonus: number;
  stored: number; capacity: number; full: boolean; raining: boolean;
  news: { icon: string; name: string; mult: number; left: number } | null;
  tickets: (Ticket | null)[];
  readyCount: number;
  /** Whether the player owns a plot on each terrace. */
  land: Record<Terrace, boolean>;
  stock: { id: CropId; name: string; icon: string; qty: number; price: number; trend: number; change: string; wanted: boolean; hot: boolean }[];
  tools: { id: UpgradeId; name: string; icon: string; level: number; max: number; price: number | null; effect: string; short: string; can: boolean }[];
  helpers: { id: HelperId; name: string; icon: string; price: number; hired: boolean; effect: string; short: string; does: string; catch: string; can: boolean }[];
  /** How many helpers are hired. */
  crew: number;
  /** While the volcano gives its warning: seconds to go, and as a share of it. */
  rumble: { seconds: number; left: number } | null;
}

interface Summary { score: number; rank: { title: string; note: string }; isBest: boolean; stats: RunStats }
/** What a buyer says on the way out, shown where their ticket was. */
interface Farewell { happy: boolean; name: string; amount: string; extra: string }
interface Notice { text: string; icon: string; tone: 'info' | 'warn' | 'good' }

/** Seconds counted down before a paused game goes on. */
const GET_READY = 3;

const REFUSALS: Partial<Record<Refusal, string>> = {
  cash: 'Not enough money for that',
  missing: 'That set is not complete yet',
};

@Component({
  selector: 'app-juragan-kebun-game',
  standalone: true,
  imports: [DatePipe, FormsModule, GameShellComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './juragan-kebun-game.component.html',
  styleUrl: './juragan-kebun-game.component.scss',
})
export class JuraganKebunGameComponent implements AfterViewInit, OnDestroy {
  private zone = inject(NgZone);
  private juice = inject(JuiceService);
  private supabase = inject(SupabaseService);
  protected store = inject(KebunStore);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));

  private stage = viewChild.required<ElementRef<HTMLElement>>('stage');
  private field = viewChild.required<ElementRef<HTMLElement>>('field');
  private nameBox = viewChild<ElementRef<HTMLInputElement>>('nameBox');
  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private skyCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('sky');

  // ---- fixed data for the template
  protected readonly crops = CROPS.map(c => ({ ...c, icon: itemIcon(c.id), terraceName: TERRACE_NAMES[c.terrace], terraceColor: TERRACE_COLORS[c.terrace] }));
  protected readonly rupiah = rupiah;
  protected readonly short = short;
  protected readonly signed = (k: number, sign: '+' | '-'): string => (k ? sign + short(k) : '0');
  protected readonly minutes = GAME_SECONDS / 60;
  protected readonly days = DAYS;
  protected readonly rushBonus = percent(RUSH_BONUS - 1);
  protected readonly topTip = percent(TIP_MAX);
  /** Where on the patience bar the tip stops, in percent. */
  protected readonly tipLine = TIP_UNTIL * 100;
  protected readonly volcanoDay = VOLCANO_DAY;
  protected readonly volcanoWarning = VOLCANO_WARNING;
  protected readonly pickerShare = percent(PICKER_SHARE);
  protected readonly fineShare = percent(MISS_FINE);
  protected readonly bigFrom = Math.min(...Object.keys(BIG_CHANCE).map(Number));
  protected readonly cleanerShare = percent(CLEANER_SHARE);
  protected readonly tour = TOUR;
  protected readonly terraceBonus = percent(TERRACE_BOOST - 1);
  protected readonly art = { barn: upgradeIcon('lumbung'), seeds: upgradeIcon('bibit'), shop: upgradeIcon('gembor'), crew: helperIcon('picker'), volcano: `${ART_BASE}props/volcano.svg` };

  // ---- interface state
  protected ready = signal(false);
  protected screen = signal<Screen>('home');
  protected panel = signal<Panel>('none');
  protected tab = signal<Tab>('seeds');
  protected shelf = signal<Shelf>('tools');
  protected seed = signal<CropId>('bawang');
  protected hud = signal<Hud | null>(null);
  /** The clock stands still and nothing behind the panel may be used, by mouse or by keyboard. */
  protected asleep = computed(() => this.panel() !== 'none' && this.panel() !== 'full');
  /** A pause closes the curtain, so it gives no extra time to study the farm and the buyers. */
  protected curtain = computed(() => this.screen() === 'playing' && ['pause', 'ready', 'howto', 'board'].includes(this.panel()));
  /** The screen guide, opened from the pause menu, shows the farm without crops and orders. */
  protected veiled = signal(false);
  protected countdown = signal(0);
  protected notice = signal<Notice | null>(null);
  protected hint = signal('');
  /** Which tour stop is showing, and where its spotlight and card go. */
  protected stop = signal(0);
  protected spot = signal<Spotlight | null>(null);
  protected lesson = signal<Lesson>('market');
  protected farewells = signal<(Farewell | null)[]>([null, null, null]);
  /** The last loose sale: replays the little "+8k" over that crop. */
  protected sold = signal<{ id: CropId; amount: number; n: number } | null>(null);
  protected glow = signal(false);
  protected summary = signal<Summary | null>(null);
  protected shownScore = signal(0);
  protected playerName = signal(this.store.playerName());
  protected nameMissing = signal(false);
  protected saving = signal<'busy' | 'done' | 'failed'>('busy');
  protected board = signal<'loading' | 'ready' | 'failed'>('loading');
  private scores = signal<ScoreRow[]>([]);
  private fullBoard = computed(() => buildBoard(this.scores(), this.store.playerName()));
  protected topBoard = computed(() => boardToShow(this.fullBoard(), 10));
  /** Place of the run that just ended, if it is this player's best. */
  protected place = computed(() => this.fullBoard().find(e => e.id === this.lastRun())?.place ?? null);
  private lastRun = signal('');
  private sending: Promise<void> = Promise.resolve();
  protected soundOff = signal(this.juice.muted);
  /** Small screens hide the site's top bar during a run to give the farm room. */
  protected smallScreen = signal(false);
  protected showShell = computed(() => !(this.screen() === 'playing' && this.smallScreen()));
  protected seedInfo = computed(() => this.crops.find(c => c.id === this.seed())!);

  private sim = new KebunSim();
  private renderer: KebunRenderer | null = null;
  private audio = new KebunAudio(() => this.juice.muted);
  private frame = 0;
  private lastFrame = 0;
  private hudAge = 0;
  private resizer: ResizeObserver | null = null;
  private media: MediaQueryList | null = null;
  private timers = new Map<string, number>();
  private swipe: { mode: 'plant' | 'harvest'; done: Set<number>; stopped: boolean } | null = null;
  private combo = 0;
  private lastHarvest = 0;
  private lastRefusal = 0;
  private lessonAt = 0;
  private eveningAt = 0;
  private fullAt = 0;
  private bigDay = 0;
  /** Where closing a panel leads: back to the pause menu if it was opened there. */
  private returnTo: Panel = 'none';
  private destroyed = false;

  // --------------------------------------------------------------- lifecycle
  ngAfterViewInit(): void {
    if (!this.browser) return;
    this.zone.runOutsideAngular(() => void this.setUp());
    window.addEventListener('online', this.onOnline);
    // Runs that could not be sent on an earlier visit go first.
    void this.sendRuns().then(() => this.loadBoard());
  }

  private async setUp(): Promise<void> {
    this.media = matchMedia('(max-width: 899px), (max-height: 620px)');
    this.media.addEventListener('change', this.onMedia);
    this.zone.run(() => this.onMedia());

    const [sprites] = await Promise.all([
      loadSprites(),
      document.fonts.load("20px 'Lemon'").catch(() => undefined),
    ]);
    if (this.destroyed) return;
    this.renderer = new KebunRenderer(this.canvas().nativeElement, this.skyCanvas().nativeElement, sprites);
    this.showBackdrop();
    this.fit();
    this.resizer = new ResizeObserver(() => this.fit());
    this.resizer.observe(this.stage().nativeElement);
    this.resizer.observe(this.field().nativeElement);

    const field = this.field().nativeElement;
    field.addEventListener('pointerdown', this.onDown);
    field.addEventListener('pointermove', this.onMove);
    field.addEventListener('pointerup', this.onUp);
    field.addEventListener('pointercancel', this.onUp);
    document.addEventListener('visibilitychange', this.onHide);
    document.addEventListener('keydown', this.onKey);
    this.lastFrame = performance.now();
    this.frame = requestAnimationFrame(this.loop);
    this.zone.run(() => this.ready.set(true));
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (!this.browser) return;
    cancelAnimationFrame(this.frame);
    this.resizer?.disconnect();
    this.media?.removeEventListener('change', this.onMedia);
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onHide);
    document.removeEventListener('keydown', this.onKey);
    for (const t of this.timers.values()) clearTimeout(t);
    this.stopSelling();
    this.audio.destroy();
  }

  private onMedia = (): void => this.zone.run(() => this.smallScreen.set(!!this.media?.matches));
  private onOnline = (): void => void this.sendRuns();
  private onHide = (): void => {
    if (!document.hidden || this.screen() !== 'playing') return;
    this.zone.run(() => {
      if (this.panel() === 'ready') this.panel.set('pause');
      if (this.panel() !== 'none') return;
      // Leaving the page does not hold the volcano back.
      if (this.sim.rumble) {
        this.sim.update(this.sim.rumble + 0.1);
        this.flush();
      }
      this.pause();
    });
  };
  private onKey = (e: KeyboardEvent): void => {
    // Keys 1 to 8 pick a seed. The key's position is used, so it also works on
    // keyboards that need Shift for digits.
    const digit = /^(?:Digit|Numpad)([1-8])$/.exec(e.code)?.[1];
    if (digit && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && this.screen() === 'playing' && this.panel() === 'none') {
      this.zone.run(() => {
        this.openTab('seeds', true);
        this.pickSeed(CROPS[+digit - 1].id);
      });
      return;
    }
    if (e.key !== 'Escape') return;
    this.zone.run(() => {
      if (this.panel() === 'pause') this.resume();
      else if (this.panel() === 'ready') this.panel.set('pause');
      else if (this.panel() === 'tour') this.endTour();
      else if (this.panel() !== 'none') this.closePanel();
      else if (this.screen() === 'playing') this.pause();
    });
  };

  private fit(): void {
    const stage = this.stage().nativeElement.getBoundingClientRect();
    const field = this.field().nativeElement.getBoundingClientRect();
    if (!stage.width || !field.width) return;
    this.renderer?.resize(stage.width, stage.height, {
      x: field.left - stage.left, y: field.top - stage.top, w: field.width, h: field.height,
    });
  }

  private showBackdrop(): void {
    if (!this.renderer) return;
    this.renderer.showMarkers = false;
    this.renderer.setSim(showcaseSim());
    this.renderer.refreshGround();
  }

  // --------------------------------------------------------------------- run
  /** From the title screen: a name first, then play. */
  protected start(): void {
    const name = this.playerName().trim();
    this.nameMissing.set(!name);
    if (!name) {
      this.nameBox()?.nativeElement.focus();
      return;
    }
    this.store.setPlayerName(name);
    this.play();
  }

  protected play(): void {
    if (!this.renderer) return;
    this.sim = new KebunSim();
    this.renderer.setSim(this.sim);
    this.renderer.showMarkers = true;
    this.renderer.refreshGround();
    this.pickSeed('bawang');
    this.tab.set('seeds');
    this.shelf.set('tools');
    this.summary.set(null);
    this.notice.set(null);
    this.panel.set('none');
    this.farewells.set([null, null, null]);
    this.sold.set(null);
    this.combo = 0;
    this.bigDay = 0;
    this.screen.set('playing');
    // The first buyer is there from the start, also behind the tour.
    this.sim.update(0.05);
    this.flush();
    this.audio.gong();
    if (this.store.musicOn()) this.audio.startMusic();
    if (this.store.toured()) this.say({ text: 'The market is open!', icon: this.art.barn, tone: 'good' });
    else this.startTour();
    this.lastFrame = performance.now();
  }

  private loop = (now: number): void => {
    this.frame = requestAnimationFrame(this.loop);
    const dt = Math.min(0.25, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    if (this.screen() === 'playing' && this.panel() === 'none') {
      this.sim.update(dt);
      const had = this.sim.events.length > 0;
      if (had) this.zone.run(() => this.react());
      this.hudAge += dt;
      if (had || this.hudAge > 0.1) {
        this.hudAge = 0;
        this.zone.run(() => this.syncHud());
      }
    }
    if (this.panel() === 'tour') this.aimSpotlight();
    if (this.panel() === 'full') this.aimSpotlight();
    const still = this.screen() === 'playing' && this.panel() !== 'none' && this.panel() !== 'full';
    this.renderer?.draw(still ? 0 : dt);
  };

  protected pause(): void {
    // Not while the volcano gives its warning: those seconds are all there is.
    if (this.asleep() || this.sim.rumble) return;
    this.stopSelling();
    this.swipe = null;
    this.panel.set('pause');
    this.audio.stopMusic();
  }

  /** Count down behind the curtain, then go on. In the evening there is no rush to prepare for. */
  protected resume(): void {
    if (this.sim.evening) return this.goOn();
    this.countdown.set(GET_READY);
    this.panel.set('ready');
    const tick = (): void => {
      if (this.panel() !== 'ready') return;
      this.audio.pluck(this.countdown() > 1 ? 2 : 5, 0, 0.05);
      this.countdown.update(n => n - 1);
      if (this.countdown()) this.later('ready', 1000, tick);
      else this.goOn();
    };
    this.later('ready', 1000, tick);
  }

  private goOn(): void {
    this.panel.set('none');
    this.lastFrame = performance.now();
    if (this.store.musicOn() && !this.sim.evening) this.audio.startMusic();
  }

  protected goHome(): void {
    this.audio.stopMusic();
    this.stopSelling();
    this.panel.set('none');
    this.notice.set(null);
    this.screen.set('home');
    this.showBackdrop();
  }

  // ------------------------------------------------------------------- guidance
  protected startTour(): void {
    this.returnTo = this.panel() === 'pause' ? 'pause' : 'none';
    this.veil(this.returnTo === 'pause');
    this.stopSelling();
    this.spot.set(null);
    this.panel.set('tour');
    this.goToStop(0);
  }

  protected goToStop(index: number): void {
    if (index >= TOUR.length) return this.endTour();
    this.stop.set(index);
    const { tab } = TOUR[index];
    if (tab) this.openTab(tab, true);
  }

  private veil(on: boolean): void {
    this.veiled.set(on);
    if (this.renderer) this.renderer.veiled = on;
  }

  protected endTour(): void {
    this.store.setToured();
    this.openTab('seeds', true);
    this.panel.set(this.returnTo);
    this.veil(false);
    this.spot.set(null);
    if (this.returnTo === 'none') this.say({ text: 'The market is open!', icon: this.art.barn, tone: 'good' });
  }

  /** Follow the highlighted part of the screen, also while the layout changes. */
  private aimSpotlight(): void {
    const targets = this.panel() === 'full' ? ['.panel.barn', '.tabs button.on'] : TOUR[this.stop()].targets;
    const next = placeSpotlight(this.stage().nativeElement, targets);
    if (next && JSON.stringify(next) !== JSON.stringify(this.spot())) this.zone.run(() => this.spot.set(next));
  }

  /** Stop the game once to explain something, the first time it matters. */
  private teach(lesson: Lesson): boolean {
    if (this.panel() !== 'none' || !this.store.firstTime(lesson)) return false;
    this.stopSelling();
    this.notice.set(null);
    this.lesson.set(lesson);
    this.lessonAt = performance.now();
    this.openPanel('lesson');
    return true;
  }

  protected closeLesson(): void {
    // The pop-up appears in the middle of quick tapping: ignore a stray tap.
    if (performance.now() - this.lessonAt < 500) return;
    this.closePanel();
    if (this.lesson() === 'evening') return this.openTab('shop', true);
    this.openTab('barn', true);
    this.glow.set(true);
    this.later('glow', 3600, () => this.glow.set(false));
  }

  /** No room: stop the game and light up the barn, so the player can sell right there. */
  private barnFull(): void {
    this.renderer?.alarmBarn();
    if (this.panel() !== 'none') return;
    this.stopSelling();
    if (this.swipe) this.swipe.stopped = true;
    this.openTab('barn', true);
    // The volcano waits for nobody: sell quickly, with the clock running.
    if (this.sim.rumble) return;
    this.notice.set(null);
    this.spot.set(null);
    this.returnTo = 'none';
    this.fullAt = performance.now();
    this.panel.set('full');
  }

  /** Back to the farm: by the button, a tap on the field, or serving a buyer. */
  protected leaveBarn(): void {
    // It opens in the middle of quick tapping: ignore a stray tap.
    if (performance.now() - this.fullAt < 450) return;
    this.stopSelling();
    this.panel.set('none');
  }

  /**
   * May the player do this now? Never behind a panel. When the barn is full only
   * selling and serving go with the clock stopped: anything else starts it again.
   */
  private awake(): boolean {
    if (this.panel() === 'full') this.leaveBarn();
    return this.screen() === 'playing' && this.panel() === 'none';
  }

  /** The market closes for the night: time to farm and shop without a clock. */
  private nightfall(): void {
    this.stopSelling();
    this.audio.stopMusic();
    this.audio.gong();
    this.eveningAt = performance.now();
    this.farewells.set([null, null, null]);
    this.notice.set(null);
    // The dock stays as it is: a quick tap on a seed must not hit a tool instead.
    this.teach('evening');
  }

  /** Only the player starts the next day. */
  protected startDay(): void {
    if (!this.awake()) return;
    // The button appears where the tickets were: ignore a tap meant for those.
    if (performance.now() - this.eveningAt < 900) return;
    if (this.sim.startDay().ok) this.flush();
  }

  private finish(): void {
    this.stopSelling();
    this.audio.stopMusic();
    this.audio.gong();
    this.renderer!.showMarkers = false;
    const score = this.sim.cash;
    const isBest = this.store.recordRun(score);
    const rank = RANKS.find(r => score >= r.min)!;
    this.notice.set(null);
    this.summary.set({ score, rank, isBest, stats: this.sim.stats });
    const run = finishedRun(this.sim, this.store.playerName());
    this.lastRun.set(run.id);
    this.store.queueRun(run);
    void this.sendRuns();
    this.screen.set('end');
    this.countUp(score);
    this.later('cheer', 900, () => {
      this.audio.run([0, 2, 4, 5, 7], 0.11);
      if (isBest) this.juice.confetti(110);
    });
  }

  /** Roll the final amount up like a cash register. */
  private countUp(score: number): void {
    const start = performance.now();
    const tick = (): void => {
      const t = Math.min(1, (performance.now() - start) / 1300);
      this.shownScore.set(Math.round(score * (1 - (1 - t) ** 3)));
      if (t < 1 && this.screen() === 'end') this.later('count', 33, tick);
    };
    tick();
  }

  // ------------------------------------------------------------- field input
  private onDown = (e: PointerEvent): void => {
    if (this.panel() === 'full') {
      // With room again, a tap on the farm goes straight on.
      this.zone.run(() => (this.sim.stored < this.sim.capacity ? this.leaveBarn() : this.renderer?.alarmBarn()));
    }
    if (this.screen() !== 'playing' || this.panel() !== 'none' || !this.renderer) return;
    const [x, y] = this.local(e);
    const id = this.renderer.plotAt(x, y);
    this.field().nativeElement.setPointerCapture(e.pointerId);
    this.zone.run(() => {
      if (id === null) {
        const place = this.renderer!.landmarkAt(x, y);
        if (place) this.openTab(place);
        return;
      }
      this.tapPlot(id);
    });
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.swipe || this.swipe.stopped || !this.renderer || this.panel() !== 'none') return;
    const points = e.getCoalescedEvents?.() ?? [];
    for (const p of points.length ? points : [e]) {
      if (this.swipe.stopped) return;
      const id = this.renderer.plotAt(...this.local(p));
      if (id === null || this.swipe.done.has(id)) continue;
      const wanted = this.swipe.mode === 'plant' ? 'empty' : 'ripe';
      if (this.sim.plots[id].state === wanted) this.zone.run(() => this.swipeOver(id));
    }
  };

  private onUp = (): void => { this.swipe = null; };

  private local(e: PointerEvent): [number, number] {
    const box = this.stage().nativeElement.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  }

  private tapPlot(id: number): void {
    const p = this.sim.plots[id];
    if (this.sim.monkeys.some(m => m.plot === id)) {
      this.sim.shoo(id);
    } else if (p.state === 'empty' || p.state === 'ripe') {
      // A tap can turn into a swipe that keeps planting or harvesting.
      this.swipe = { mode: p.state === 'empty' ? 'plant' : 'harvest', done: new Set(), stopped: false };
      this.swipeOver(id);
    } else if (p.state === 'rotten') {
      this.check(this.sim.clean(id));
    } else if (p.state === 'locked') {
      this.check(this.sim.unlock(id));
    } else if (p.crop) {
      const wait = Math.ceil((p.need - p.grown) / this.sim.growSpeed(p.crop, p));
      this.renderer?.float(id, `${wait}s`, '#fff16b', 15);
      this.renderer?.pop(id);
    }
  }

  private swipeOver(id: number): void {
    const swipe = this.swipe!;
    swipe.done.add(id);
    const result = swipe.mode === 'plant' ? this.sim.plant(id, this.seed()) : this.sim.harvest(id);
    if (!this.check(result)) swipe.stopped = true;
  }

  /** Explain a refused action, without repeating it on every tap. */
  private check(result: { ok: true } | { ok: false; why: Refusal }): boolean {
    if (result.ok) return true;
    if (result.why === 'full') {
      this.audio.thud();
      this.barnFull();
      return false;
    }
    const text = REFUSALS[result.why];
    const now = performance.now();
    if (text && now - this.lastRefusal > 700) {
      this.lastRefusal = now;
      this.audio.thud();
      this.say({ text, icon: '', tone: 'warn' }, 2600);
    }
    return false;
  }

  // ----------------------------------------------------------------- actions
  /** `quiet` is for the game itself; a player's tap needs the game to be awake. */
  protected openTab(tab: Tab, quiet = false): void {
    if (!quiet && !(this.panel() === 'full' && tab === 'barn') && !this.awake()) return;
    if (this.tab() !== tab && !quiet) this.audio.pluck(3, 0, 0.04);
    this.tab.set(tab);
  }

  protected openShelf(shelf: Shelf): void {
    if (!this.awake()) return;
    if (this.shelf() !== shelf) this.audio.pluck(3, 0, 0.04);
    this.shelf.set(shelf);
  }

  protected tapSeed(id: CropId): void {
    if (this.awake()) this.pickSeed(id);
  }

  private pickSeed(id: CropId): void {
    this.seed.set(id);
    this.renderer?.select(id);
    if (this.screen() === 'playing') this.audio.pluck(CROPS.findIndex(c => c.id === id), 0, 0.045);
  }

  protected serve(ticket: Ticket, e: Event): void {
    if (this.asleep()) return;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!this.check(this.sim.serve(ticket.slot))) return;
    this.juice.burst(box.left + box.width / 2, box.top + box.height / 2, {
      count: 26, colors: ['#ffd21f', '#ffffff', '#ff8a1f', '#12a150'], power: 8,
    });
    if (this.panel() === 'full') this.leaveBarn();
    this.flush();
  }

  protected buy(id: UpgradeId): void {
    if (this.awake() && this.check(this.sim.buy(id))) this.flush();
  }

  protected hire(id: HelperId): void {
    if (this.awake() && this.check(this.sim.hire(id))) this.flush();
  }

  /** Tap sells one; holding keeps selling. */
  protected startSelling(id: CropId, e?: PointerEvent): void {
    if (e && e.button !== 0) return;
    this.stopSelling();
    const sellOne = (): boolean => {
      if (this.screen() !== 'playing' || this.asleep()) return false;
      const sold = this.sim.sell(id, 1).ok;
      if (sold) this.flush();
      return sold;
    };
    if (!sellOne()) return;
    const again = (): void => {
      if (sellOne()) this.later('sell', 95, again);
    };
    if (e) this.later('sell', 380, again);
  }

  protected stopSelling(): void {
    clearTimeout(this.timers.get('sell'));
  }

  private flush(): void {
    this.react();
    this.syncHud();
  }

  // ------------------------------------------------------------- reactions
  /** Turn what just happened in the rules into sound, motion and messages. */
  private react(): void {
    const events = this.sim.events.splice(0);
    for (const e of events) this.reactTo(e);
  }

  private reactTo(e: KebunEvent): void {
    const r = this.renderer!;
    switch (e.type) {
      case 'plant':
        r.pop(e.plot);
        this.audio.pluck(0, 0, 0.05);
        break;
      case 'ripe':
        r.pop(e.plot);
        break;
      case 'harvest': {
        if (e.helper) {
          // Only the barn's sign warns: a helper must not stop the player's game.
          this.audio.pluck(1, 0, 0.04);
          r.pop(e.plot);
          r.fly(e.plot, e.crop, e.amount);
          r.float(e.plot, `+${e.amount}`);
          if (e.fee) r.float(e.plot, `-${short(e.fee)}`, '#ffb0a8', 15, 24);
          if (this.sim.stored >= this.sim.capacity) r.alarmBarn();
          break;
        }
        const now = performance.now();
        this.combo = now - this.lastHarvest < 900 ? Math.min(this.combo + 1, 10) : 0;
        this.lastHarvest = now;
        this.audio.pluck(2 + this.combo);
        r.pop(e.plot);
        r.fly(e.plot, e.crop, e.amount);
        r.float(e.plot, `+${e.amount}${e.bonus ? ' bonus!' : ''}`, e.bonus ? '#ffd21f' : '#ffffff');
        if (e.lost) r.float(e.plot, `${e.lost} did not fit!`, '#ffb0a8', 15, 26);
        if (this.sim.stored >= this.sim.capacity) this.barnFull();
        break;
      }
      case 'rot':
        r.pop(e.plot);
        this.audio.thud();
        r.float(e.plot, 'Gone bad!', '#ffb0a8', 14);
        break;
      case 'clean':
        this.audio.pluck(1);
        r.float(e.plot, e.amount ? `-${short(e.amount)}` : 'Composted!', e.amount ? '#ffb0a8' : '#d9ff8a');
        break;
      case 'unlock':
        r.refreshGround();
        r.pop(e.plot);
        r.float(e.plot, 'New land!', '#fff16b');
        this.audio.run([0, 2, 4]);
        break;
      case 'monkeys':
        this.audio.run([6, 3, 6], 0.07);
        if (this.sim.helpers.guard) break;
        this.say({
          text: e.count > 1 ? `${e.count} monkeys are after your crops!` : 'A monkey is after your crops!',
          icon: 'assets/images/juragan-kebun/props/monkey.svg', tone: 'warn',
        }, 3200);
        break;
      case 'shoo':
        this.audio.run([4, 7], 0.06);
        r.float(e.plot, e.helper ? 'Shoo!' : `+${short(e.amount)}`, '#ffd21f');
        break;
      case 'stolen':
        this.audio.thud();
        r.float(e.plot, 'Stolen!', '#ffb0a8');
        break;
      case 'sell':
        this.audio.pluck(5, 0, 0.05);
        this.sold.set({ id: e.crop, amount: e.amount, n: (this.sold()?.n ?? 0) + 1 });
        break;
      case 'serve':
        this.audio.run([2, 4, 5, 7].map(s => s + Math.min(e.streak - 1, 3)), 0.07);
        if (!this.store.learned()) this.store.setLearned();
        if (e.helper) r.cheerSeller();
        this.sayGoodbye(e.slot, {
          happy: true, name: e.order.name, amount: `+${short(e.amount)}`,
          extra: e.helper ? `by ${HELPER.seller.name}` : e.tip ? `tip +${short(e.tip)}` : 'too slow for a tip',
        });
        break;
      case 'order': {
        this.audio.pluck(4, 0, 0.03);
        const order = this.sim.orders[e.slot];
        if (!e.big || !order || this.bigDay === this.sim.day) break;
        this.bigDay = this.sim.day;
        this.say({ text: `${order.name} wants a big set, and pays well for it`, icon: buyerIcon(order.buyer.id), tone: 'info' });
        break;
      }
      case 'expired':
        this.audio.thud();
        this.sayGoodbye(e.slot, { happy: false, name: e.order.name, amount: e.fine ? `-${short(e.fine)}` : '', extra: 'left angry' });
        this.say({
          text: `${e.order.name} waited too long. ${e.fine ? `Fine: ${short(e.fine)}` : 'Your streak is gone'}`,
          icon: buyerIcon(e.order.buyer.id), tone: 'warn',
        });
        break;
      case 'upgrade':
        this.audio.run([0, 2, 4, 5], 0.07);
        this.say({ text: UPGRADE[e.id].effect(e.level), icon: upgradeIcon(e.id), tone: 'good' }, 3200);
        break;
      case 'hire':
        this.audio.run([0, 2, 4, 5], 0.07);
        this.say({ text: `${HELPER[e.id].name} ${HELPER[e.id].effect}`, icon: helperIcon(e.id), tone: 'good' });
        break;
      case 'dusk':
        this.say({ text: 'The sun is going down. Last chance to serve today\'s buyers', icon: this.art.barn, tone: 'info' });
        break;
      case 'evening':
        this.nightfall();
        break;
      case 'morning':
        this.audio.gong();
        if (this.store.musicOn()) this.audio.startMusic();
        this.openTab('seeds', true);
        this.say({ text: this.morningLine(e.day), icon: this.art.barn, tone: 'good' });
        break;
      case 'news':
        this.audio.run([7, 5, 7], 0.1);
        if (!this.teach('market')) this.say({ text: `${NEWS_LINES[e.crop]} Price x${e.mult}`, icon: itemIcon(e.crop), tone: 'info' });
        break;
      case 'rumble':
        // The pop-up itself follows the clock: see `rumble` in the hud.
        this.notice.set(null);
        this.audio.rumble(VOLCANO_WARNING);
        this.audio.run([9, 7, 9, 7], 0.12);
        break;
      case 'erupt':
        r.erupt(e.plots);
        this.audio.boom();
        this.say({
          text: e.plots.length
            ? `The volcano buried ${e.plots.length} ${e.plots.length === 1 ? 'crop' : 'crops'}. The barn is safe, so plant again!`
            : 'The volcano found nothing to bury. Plant again!',
          icon: this.art.volcano, tone: 'warn',
        }, 5500);
        break;
      case 'gift':
        this.audio.run([0, 2, 4], 0.1);
        this.say({ text: `The neighbours help you start again: +${short(e.amount)}`, icon: buyerIcon('bu-sari'), tone: 'good' }, 5000);
        break;
      case 'rain':
        this.say({ text: 'Rain! Everything grows faster', icon: upgradeIcon('gembor'), tone: 'info' });
        break;
      case 'rush':
        this.audio.hurry();
        this.audio.run([5, 7, 9], 0.12);
        this.say({ text: `Last minute! Buyers pay ${this.rushBonus} more`, icon: this.art.barn, tone: 'good' });
        break;
      case 'end':
        this.finish();
        break;
    }
  }

  private morningLine(day: number): string {
    if (day === DAYS) return 'The last day! Everything counts now';
    if (day === VOLCANO_DAY) return `Day ${day}. The volcano looks restless today`;
    return BIG_CHANCE[day] ? `Day ${day}. Big buyers are in town, and so are the monkeys` : `Day ${day}. New buyers are on the way`;
  }

  private sayGoodbye(slot: number, farewell: Farewell): void {
    const put = (f: Farewell | null): void => this.farewells.update(all => all.map((old, i) => (i === slot ? f : old)));
    put(farewell);
    this.later(`bye-${slot}`, 3000, () => put(null));
  }

  private say(notice: Notice, ms = 4500): void {
    this.notice.set(notice);
    this.later('notice', ms, () => this.notice.set(null));
  }

  private later(name: string, ms: number, run: () => void): void {
    clearTimeout(this.timers.get(name));
    this.timers.set(name, window.setTimeout(() => {
      if (!this.destroyed) this.zone.run(run);
    }, ms));
  }

  // --------------------------------------------------------------------- hud
  private syncHud(): void {
    const s = this.sim;
    const left = Math.ceil(s.dayLeft);
    const wanted = new Set(s.orders.flatMap(o => o?.needs.map(n => n.crop) ?? []));
    const tickets = s.orders.map((o, slot): Ticket | null => o && {
      id: o.id, slot, buyer: o.name, face: buyerIcon(o.buyer.id), dish: o.dish.name, bulk: o.bulk, big: o.big,
      price: s.orderPrice(o), tip: s.tipFor(o), fine: s.fineFor(o), ready: s.canServe(o), left: o.left / o.patience, urgent: o.left < 12,
      needs: o.needs.map(n => ({ ...n, icon: itemIcon(n.crop), name: CROP[n.crop].name, have: Math.min(n.qty, s.barn[n.crop]) })),
    });
    this.hud.set({
      cash: s.cash, clock: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`,
      left: s.dayLeft / DAY_SECONDS, day: s.day, evening: s.evening, today: { ...s.today },
      rush: s.rush, ending: s.timeLeft <= 10, streak: s.streak, streakBonus: Math.round((s.streakBonus - 1) * 100),
      stored: s.stored, capacity: s.capacity, full: s.stored >= s.capacity, raining: s.rainLeft > 0,
      news: s.news && { icon: itemIcon(s.news.crop), name: CROP[s.news.crop].name, mult: s.news.mult, left: s.news.left / NEWS_SECONDS },
      land: ([0, 1, 2] as const).reduce((own, t) => ({ ...own, [t]: s.plots.some(p => p.terrace === t && p.state !== 'locked') }), {} as Record<Terrace, boolean>),
      tickets, readyCount: tickets.filter(t => t?.ready).length,
      stock: CROPS.map(c => {
        const price = s.marketPrice(c.id);
        // Compared with this crop's normal price.
        const level = price / (c.price * s.priceBonus);
        return {
          id: c.id, name: c.name, icon: itemIcon(c.id), qty: s.barn[c.id], price,
          trend: level >= 1.08 ? 1 : level <= 0.88 ? -1 : 0,
          change: `${level < 1 ? '▼' : '▲'}${level >= 2 ? `x${level.toFixed(1)}` : percent(Math.abs(level - 1))}`,
          wanted: wanted.has(c.id), hot: s.news?.crop === c.id,
        };
      }),
      tools: UPGRADES.map(u => {
        const level = s.levels[u.id];
        const price = s.upgradePrice(u.id);
        const next = Math.min(level + 1, u.costs.length);
        return {
          id: u.id, name: u.name, icon: upgradeIcon(u.id), level, max: u.costs.length, price,
          effect: u.effect(next), short: u.short(next), can: price !== null && s.cash >= price,
        };
      }),
      helpers: HELPERS.map(h => ({
        id: h.id, name: h.name, icon: helperIcon(h.id), price: h.cost, hired: s.helpers[h.id],
        effect: h.effect, short: h.short, does: h.does, catch: h.catch, can: s.cash >= h.cost,
      })),
      crew: HELPERS.filter(h => s.helpers[h.id]).length,
      rumble: s.rumble ? { seconds: Math.ceil(s.rumble), left: s.rumble / VOLCANO_WARNING } : null,
    });
    this.hint.set(this.store.learned() || this.panel() === 'full' ? '' : this.nextHint());
  }

  /** First-run coaching: one line about the next useful thing to do. */
  private nextHint(): string {
    const s = this.sim;
    if (s.evening) return '';
    if (s.orders.some(o => o && s.canServe(o))) return 'A set is ready! Tap the green ticket to serve it.';
    if (s.stored >= s.capacity) return 'The barn is full. Tap a crop in the barn to sell it.';
    if (s.plots.some(p => p.state === 'rotten')) return 'That crop went bad. Tap it to pay for the clean-up.';
    if (s.plots.some(p => p.state === 'ripe')) return 'Ready! Tap or swipe to harvest before the ring runs out.';
    if (s.plots.some(p => p.state === 'empty')) {
      return s.stats.harvested ? 'Check what the buyers want, then plant that.' : 'Pick a seed below, then swipe across the brown soil.';
    }
    return 'Each seed shows its favourite part of the hill. It grows faster there.';
  }

  // ------------------------------------------------------- panels, sound, board
  protected cropInfo(id: CropId | null) { return this.crops.find(c => c.id === id); }

  protected openPanel(panel: Panel): void {
    this.returnTo = this.panel() === 'pause' ? 'pause' : 'none';
    this.panel.set(panel);
    if (panel === 'board') void this.loadBoard();
  }

  protected closePanel(): void { this.panel.set(this.returnTo); }

  protected toggleMusic(): void {
    const on = !this.store.musicOn();
    this.store.setMusic(on);
    if (!on) this.audio.stopMusic();
  }

  protected toggleSound(): void { this.soundOff.set(this.juice.toggleMute()); }

  protected async loadBoard(): Promise<void> {
    this.board.set('loading');
    try {
      // More than are shown, because each player counts only once.
      this.scores.set(((await this.supabase.getJuraganKebunHighScores(EDITION, 200)) as unknown as ScoreRow[] | null) ?? []);
      this.board.set('ready');
    } catch {
      this.board.set('failed');
    }
  }

  /** Send every finished run that is still waiting, one batch at a time. */
  protected sendRuns(): Promise<void> {
    if (!this.store.unsent().length) return this.sending;
    this.saving.set('busy');
    return (this.sending = this.sending.then(async () => {
      for (const run of this.store.unsent()) {
        try {
          await this.supabase.insertJuraganKebunScore(run);
        } catch (e) {
          // Codes 22 and 23 are final: the run is already there, or not allowed.
          if (!/^2[23]/.test((e as { code?: string }).code ?? '')) {
            this.saving.set('failed');
            return;
          }
        }
        this.store.runDelivered(run.id);
      }
      this.saving.set('done');
      if (this.screen() === 'end') await this.loadBoard();
    }));
  }
}
