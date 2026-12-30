import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, PLATFORM_ID, computed, inject, signal, viewChild } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';

import { GameShellComponent } from '../../shared/game-shell/game-shell.component';
import { JuiceService } from '../../shared/juice/juice.service';
import { SupabaseService } from '../../services/supabase.service';
import type { PotKind } from './art/fish-models';
import { SeaAudio } from './sea-audio';
import {
  CHAPTERS, COINS_PER_POINT, FEED_COST, FULL_PRICE_COUNT, FishKind, GAME_SECONDS, IRON, MAX_DRAGONS, MEND_FROM, RANKS, SHOP_FISH, SPECIES, TANK_LIMIT, TOOLS, TOOL_ORDER, ToolId,
} from './sea-data';
import { SeaClockComponent } from './sea-clock.component';
import { Appraisal, SeaEvent, SeaSim, SeaStats } from './sea-sim';
import type { SeaStage } from './sea-stage';
import { FinishedRun, SeaStore } from './sea-store.service';

type Screen = 'home' | 'playing' | 'end';
type Panel = 'none' | 'how' | 'board' | 'pause' | 'count';
type IconId = PotKind | ToolId | 'drop';

interface Tile { id: PotKind | ToolId; name: string; about: string; cost: number | null; can: boolean; count: number; key: number; tool: boolean }
interface Hud { money: number; clock: string; share: number; chapter: number; hurry: boolean; fish: number; worth: number; tiles: Tile[] }
interface Line { label: string; note: string; value: number; kind?: FishKind; icon?: IconId }
interface Row { id: string; name: string; score: number; dragons: number; mends: number; mine: boolean }

const clockOf = (s: number): string => `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

@Component({
  selector: 'app-mended-sea-game',
  standalone: true,
  imports: [DecimalPipe, FormsModule, GameShellComponent, NgTemplateOutlet, SeaClockComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './mended-sea-game.component.html',
  styleUrl: './mended-sea-game.component.scss',
})
export class MendedSeaGameComponent implements AfterViewInit, OnDestroy {
  private zone = inject(NgZone);
  private juice = inject(JuiceService);
  private supabase = inject(SupabaseService);
  protected store = inject(SeaStore);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));

  private frameEl = viewChild.required<ElementRef<HTMLElement>>('frame');
  private canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private cursor = viewChild.required<ElementRef<HTMLElement>>('cursor');

  protected readonly minutes = GAME_SECONDS / 60;
  protected readonly feedCost = FEED_COST;
  protected readonly fullPrice = FULL_PRICE_COUNT;
  protected readonly maxDragons = MAX_DRAGONS;
  protected readonly coinsPerPoint = COINS_PER_POINT;
  protected readonly tankLimit = TANK_LIMIT;

  protected loading = signal(true);
  protected broken = signal(false);
  protected screen = signal<Screen>('home');
  protected panel = signal<Panel>('none');
  protected hud = signal<Hud | null>(null);
  protected icons = signal<Partial<Record<IconId, string>>>({});
  protected hint = signal('');
  /** Seconds until play goes on after a pause. */
  protected count3 = signal(0);
  protected toast = signal<{ text: string; tone: 'gold' | 'bad' | 'plain'; n: number } | null>(null);
  protected banner = signal<{ title: string; line: string; tone: 'hour' | 'iron' | 'dragon'; n: number } | null>(null);
  protected soundOff = signal(this.juice.muted);
  protected small = signal(false);
  protected overIron = signal(false);
  protected showShell = computed(() => !(this.screen() === 'playing' && this.small()));

  protected lines = signal<Line[]>([]);
  protected shown = signal(0);
  protected total = signal(0);
  protected rank = signal<(typeof RANKS)[number] | null>(null);
  protected isBest = signal(false);
  protected stats = signal<SeaStats | null>(null);
  protected playerName = signal(this.store.playerName());
  protected saving = signal<'idle' | 'busy' | 'done' | 'later'>('idle');
  protected board = signal<'loading' | 'ready' | 'failed'>('loading');
  protected rows = signal<Row[]>([]);
  private lastRun = signal('');

  private stage: SeaStage | null = null;
  private sim = new SeaSim();
  private audio = new SeaAudio(() => this.juice.muted);
  private frame = 0;
  private last = 0;
  private hudAge = 0;
  private homeDay = 0.15;
  private count = 0;
  private timers = new Map<string, number>();
  private resizer: ResizeObserver | null = null;
  private media: MediaQueryList | null = null;
  private gone = false;
  private result: Appraisal | null = null;
  private dragging = false;
  private lastRefusal = 0;
  private picked = { x: 0, y: 0, at: -1e4 };
  /** Fish fed before their ring this run: worth mentioning, but not every time. */
  private tooEarly = 0;
  private siteCursor: HTMLElement | null = null;
  private touch = false;

  // --------------------------------------------------------------- lifecycle
  ngAfterViewInit(): void {
    if (!this.browser) return;
    this.zone.runOutsideAngular(() => void this.setUp());
    void this.loadBoard();
  }

  private async setUp(): Promise<void> {
    this.media = matchMedia('(max-width: 820px), (max-height: 560px)');
    this.media.addEventListener('change', this.onMedia);
    this.zone.run(() => this.onMedia());
    this.touch = matchMedia('(hover: none)').matches;
    try {
      const [{ SeaStage: Stage }] = await Promise.all([import('./sea-stage'), document.fonts.load("700 40px 'Kaisei Decol'", '+0123456789').catch(() => undefined)]);
      if (this.gone) return;
      this.stage = new Stage(this.canvas().nativeElement);
    } catch (e) {
      console.error('The Mended Sea could not start:', e);
      this.zone.run(() => { this.broken.set(true); this.loading.set(false); });
      return;
    }
    const stage = this.stage, frame = this.frameEl().nativeElement;
    stage.onPurse = () => void frame.querySelector('.purse .mon')?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.28)' }, { transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' });
    stage.onLost = () => this.zone.run(() => { if (this.screen() === 'playing' && this.panel() !== 'how') this.pause(); });
    stage.onRestored = () => this.zone.run(() => this.icons.set(stage.icons()));
    this.fit();
    this.showHome();
    await stage.warmUp();
    if (this.gone) return;
    const icons = stage.icons();
    stage.draw(0.016);
    this.resizer = new ResizeObserver(() => this.fit());
    this.resizer.observe(frame);
    const canvas = this.canvas().nativeElement;
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('pointerleave', this.onLeave);
    canvas.addEventListener('contextmenu', this.onMenu);
    document.addEventListener('visibilitychange', this.onHide);
    document.addEventListener('keydown', this.onKey);
    this.siteCursor = document.querySelector('app-cursor');
    this.last = performance.now();
    this.frame = requestAnimationFrame(this.loop);
    this.zone.run(() => { this.icons.set(icons); this.loading.set(false); });
    setTimeout(() => this.fit());
    await stage.warmUpLater();
  }

  ngOnDestroy(): void {
    this.gone = true;
    if (!this.browser) return;
    cancelAnimationFrame(this.frame);
    this.resizer?.disconnect();
    this.media?.removeEventListener('change', this.onMedia);
    document.removeEventListener('visibilitychange', this.onHide);
    document.removeEventListener('keydown', this.onKey);
    for (const t of this.timers.values()) clearTimeout(t);
    this.ownCursor(false);
    this.audio.destroy();
    this.stage?.dispose();
  }

  private onMedia = (): void => this.zone.run(() => this.small.set(!!this.media?.matches));
  private onHide = (): void => { if (document.hidden && this.screen() === 'playing' && (this.panel() === 'none' || this.panel() === 'count')) this.zone.run(() => this.pause()); };
  private onMenu = (e: Event): void => e.preventDefault();

  private onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' || (e.code === 'KeyP' && this.screen() === 'playing')) {
      this.zone.run(() => { if (this.panel() !== 'none') this.closePanel(); else if (this.screen() === 'playing') this.pause(); });
      return;
    }
    // The key's position is used, so it also works where digits need Shift.
    const digit = /^(?:Digit|Numpad)([1-7])$/.exec(e.code)?.[1];
    if (!digit || e.repeat || e.ctrlKey || e.metaKey || e.altKey || this.screen() !== 'playing' || this.panel() !== 'none') return;
    this.zone.run(() => this.buy([...SHOP_FISH, ...TOOL_ORDER][+digit - 1]));
  };

  /** Tell the stage which strips are covered by the interface. */
  private fit(): void {
    const frame = this.frameEl().nativeElement, box = frame.getBoundingClientRect();
    if (!box.width || !this.stage) return;
    const bar = frame.querySelector('.bar')?.getBoundingClientRect(), dock = frame.querySelector('.dock')?.getBoundingClientRect();
    const narrow = this.screen() === 'home' && box.width < 680, tagline = narrow ? frame.querySelector('.tagline')?.getBoundingClientRect().bottom : undefined;
    // The fan hangs a little into the water, so only the plates beside it count.
    const top = bar ? Math.min(bar.bottom, bar.top + 66) - box.top : tagline ? tagline - box.top + 40 : 30;
    const bottom = dock ? box.bottom - dock.top : narrow ? box.height * 0.24 : box.height * 0.1;
    this.stage.resize(box.width, box.height, { top, bottom });
    const purse = frame.querySelector('.purse .mon')?.getBoundingClientRect();
    if (purse) this.stage.setPurse(purse.left + purse.width / 2 - box.left, purse.top + purse.height / 2 - box.top);
  }

  private later(name: string, ms: number, run: () => void): void {
    clearTimeout(this.timers.get(name));
    this.timers.set(name, window.setTimeout(() => this.zone.run(run), ms));
  }

  // --------------------------------------------------------------------- run
  private showHome(): void {
    const sim = new SeaSim(this.stage!.bounds);
    sim.fish = [];
    const { half } = this.stage!.bounds, wide = half > 7;
    const cast: [FishKind, 0 | 1 | 2, number][] = [['goldfish', 2, 1], ['goldfish', 1, 0], ['moonfish', 2, 3], ['puffer', 2, 2], ['koi', 2, 2], ['dragon', 2, 3]];
    if (wide) cast.push(['goldfish', 2, 3], ['koi', 1, 0], ['puffer', 1, 0], ['moonfish', 1, 1]);
    for (const [kind, size, seams] of cast) sim.place(kind, (wide ? 0.05 + Math.random() * 0.75 : (Math.random() - 0.5) * 1.3) * half, (Math.random() - 0.5) * 6, size, seams);
    this.sim = sim;
    this.stage!.setSim(sim);
    this.homeDay = 0.15;
    this.stage!.setDay(this.homeDay, true);
  }

  protected play(): void {
    if (!this.stage) return;
    this.audio.wake();
    this.audio.temple();
    clearTimeout(this.timers.get('reveal'));
    this.sim = new SeaSim(this.stage.bounds);
    this.stage.setSim(this.sim);
    this.result = null;
    this.tooEarly = 0;
    this.panel.set('none');
    this.rank.set(null);
    this.saving.set('idle');
    this.toast.set(null);
    this.hint.set('');
    this.syncHud();
    this.screen.set('playing');
    this.audio.setChapter(0);
    this.audio.setDanger(false);
    if (this.store.musicOn()) this.audio.startMusic();
    this.announce(CHAPTERS[0], 'Five minutes until the appraiser comes', 'hour');
    // Measure once the bar and the shelf are on screen.
    setTimeout(() => this.fit());
    this.last = performance.now();
  }

  private loop = (now: number): void => {
    this.frame = requestAnimationFrame(this.loop);
    // After a slow frame the browser can hand over a time from before `last`.
    const stage = this.stage!, dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    const paused = this.screen() === 'playing' && this.panel() !== 'none';
    if (this.screen() === 'playing' && !paused) {
      this.sim.update(dt);
      const events = this.sim.flush();
      if (events.length) { stage.handle(events); this.zone.run(() => events.forEach(e => this.react(e))); }
      this.hudAge += dt;
      if (events.length || this.hudAge > 0.12) { this.hudAge = 0; this.zone.run(() => this.syncHud()); }
    } else if (this.screen() === 'home') {
      // On a wide screen the words are on the left, so the fish keep to the right.
      const { half } = stage.bounds;
      this.sim.drift(dt, half > 7 ? 0 : -half);
      // The title screen lives through a whole day, slowly.
      this.homeDay = (this.homeDay + dt * 0.035) % 4.9;
      stage.setDay(this.homeDay);
    }
    stage.draw(dt, !paused);
  };

  protected pause(): void { clearTimeout(this.timers.get('count')); this.panel.set('pause'); this.audio.stopMusic(); this.ownCursor(false); }

  protected goHome(): void {
    this.audio.stopMusic();
    clearTimeout(this.timers.get('reveal'));
    this.panel.set('none');
    this.screen.set('home');
    this.hud.set(null);
    this.banner.set(null);
    this.showHome();
    setTimeout(() => this.fit());
  }

  protected openPanel(p: Panel): void { this.panel.set(p); if (p === 'board') void this.loadBoard(); }

  private from: Panel = 'none';
  protected openFromPause(p: Panel): void { this.from = 'pause'; this.openPanel(p); }

  /** The curtain stays shut while it counts, so a pause never buys time to look around. */
  private countDown(n: number): void {
    if (n > 0) {
      this.panel.set('count');
      this.count3.set(n);
      this.audio.tick();
      this.later('count', 1000, () => this.countDown(n - 1));
      return;
    }
    this.panel.set('none');
    this.last = performance.now();
    if (this.store.musicOn()) this.audio.startMusic();
  }

  protected closePanel(): void {
    if (this.panel() === 'count') { this.pause(); return; }
    if (this.panel() === 'pause' && this.screen() === 'playing') { this.countDown(3); return; }
    const back = this.panel() !== 'pause' ? this.from : 'none';
    this.from = 'none';
    this.panel.set(back);
  }

  protected toggleMusic(): void { this.store.setMusic(!this.store.musicOn()); }
  protected toggleSound(): void { this.soundOff.set(this.juice.toggleMute()); }

  protected buy(id: PotKind | ToolId): void {
    if (this.screen() !== 'playing' || this.panel() !== 'none') return;
    if (id in TOOLS) this.sim.buyTool(id as ToolId);
    else this.sim.buyFish(id as PotKind);
  }

  // ------------------------------------------------------------------- touch
  private at(e: PointerEvent): { px: number; py: number; x: number; y: number } {
    const box = this.canvas().nativeElement.getBoundingClientRect(), px = e.clientX - box.left, py = e.clientY - box.top;
    return { px, py, ...this.stage!.toWorld(px, py) };
  }

  private onDown = (e: PointerEvent): void => {
    if (this.screen() !== 'playing' || this.panel() !== 'none' || e.button > 0) return;
    this.touch = e.pointerType !== 'mouse';
    const p = this.at(e), iron = this.sim.ironAt(p.x, p.y, this.touch ? 0.55 : 0.3);
    this.dragging = true;
    this.canvas().nativeElement.setPointerCapture(e.pointerId);
    this.tapCursor();
    if (iron) this.sim.strike(iron, p.x, p.y);
    else if (!this.pickUp(p.x, p.y, this.touch ? 0.95 : 0.7) && !this.justPicked(p.x, p.y)) this.sim.feed(p.x, p.y);
  };

  private onMove = (e: PointerEvent): void => {
    const p = this.at(e);
    this.stage!.lookAt(p.px, p.py);
    if (this.screen() !== 'playing' || this.panel() !== 'none') return;
    const mouse = e.pointerType === 'mouse';
    // A mouse only has to pass over a coin, a finger has to be on the glass.
    if (mouse || this.dragging) this.pickUp(p.x, p.y, mouse ? 0.7 : 0.95);
    if (!mouse) return;
    const iron = !!this.sim.ironAt(p.x, p.y, 0.3);
    if (iron !== this.overIron()) this.zone.run(() => this.overIron.set(iron));
    this.cursor().nativeElement.style.transform = `translate3d(${p.px}px, ${p.py}px, 0)`;
    this.ownCursor(true);
  };

  private pickUp(x: number, y: number, radius: number): boolean {
    if (!this.sim.collect(x, y, radius)) return false;
    this.picked = { x, y, at: performance.now() };
    return true;
  }

  /** The pointer picks a coin up on its way there, so the click that was meant for the coin must not drop food. */
  private justPicked(x: number, y: number): boolean {
    return performance.now() - this.picked.at < 450 && Math.hypot(x - this.picked.x, y - this.picked.y) < 1.2;
  }

  private onUp = (): void => { this.dragging = false; };
  private onLeave = (): void => this.ownCursor(false);

  /** Over the water the pointer is a brush, or a mallet above iron. */
  private ownCursor(on: boolean): void {
    if (this.siteCursor) this.siteCursor.style.visibility = on ? 'hidden' : '';
    if (!this.gone || !on) this.cursor()?.nativeElement.classList.toggle('on', on);
  }

  private tapCursor(): void {
    const img = this.cursor().nativeElement.firstElementChild;
    img?.animate([{ transform: 'rotate(0)' }, { transform: this.overIron() ? 'rotate(-55deg)' : 'rotate(-14deg) translateY(4px)' }, { transform: 'rotate(0)' }], { duration: 190, easing: 'ease-out' });
  }

  // ---------------------------------------------------------------- feedback
  private react(e: SeaEvent): void {
    const a = this.audio;
    switch (e.type) {
      case 'drop': a.drip(); break;
      case 'eat':
        a.eat(e.fish.kind);
        this.store.learn('feed');
        if (e.early && this.tooEarly++ < 3) this.say(`${SPECIES[e.fish.kind].name} ate before its ring showed. No gold this time`, 'plain');
        break;
      case 'grow': a.grow(); break;
      case 'hungry': a.tick(); break;
      case 'mend':
        a.mend(e.master);
        this.store.learn('ring');
        if (e.fish.kind === 'koi') this.store.learn('koi');
        if (e.master) this.say(`Masterpiece! Mended at the last moment +${e.bonus}`, 'gold');
        else if (e.fish.seams < 3) this.say(`${SPECIES[e.fish.kind].name} mended. Now worth ${SeaSim.valueOf(e.fish)}`, 'gold');
        else if (e.fish.kind !== 'koi' || !e.fish.rising) this.say(`${SPECIES[e.fish.kind].name} is fully mended. Worth ${SeaSim.valueOf(e.fish)}`, 'gold');
        break;
      case 'shatter': a.shatter(); this.say(e.by === 'hunger' ? `${SPECIES[e.fish.kind].name} starved and shattered` : `${SPECIES[e.fish.kind].name} was smashed`, 'bad'); break;
      case 'collect': if (e.by === 'hand') this.store.learn('coin'); a.coin(e.coin.kind); break;
      case 'buy': a.buy(); this.store.learn('buy'); break;
      case 'tool': a.tool(); this.say(TOOLS[e.tool].about, 'gold'); break;
      case 'refuse': this.refused(e.why, e.what); break;
      case 'warn': a.warn(); this.announce(e.who.includes('bell') ? 'The bell tolls' : 'Iron in the water', e.who.includes('bell') ? 'Something huge is coming with a lantern' : [...new Set(e.who)].map(k => IRON[k].name).join(' and '), 'iron'); break;
      case 'arrive': a.setDanger(true); if (e.iron.kind === 'bell') a.temple(); break;
      case 'aim': a.tick(); break;
      case 'hit': a.clang(e.iron.kind === 'bell'); break;
      case 'bite': a.bite(); break;
      case 'slain': a.slain(); this.store.learn('iron'); this.say(`${IRON[e.iron.kind].name} beaten +${e.iron.bounty + e.iron.loot}`, 'gold'); a.setDanger(this.sim.iron.length > 0); break;
      case 'left': a.setDanger(this.sim.iron.length > 0); if (e.iron.loot) this.say(`The kettle crab got away with ${e.iron.loot}`, 'bad'); break;
      case 'rise': a.rise(); break;
      case 'dragon': a.dragon(); this.announce('The koi is a dragon', 'It never hungers, and it hunts iron', 'dragon'); break;
      case 'chapter': a.setChapter(e.index); this.announce(CHAPTERS[e.index], ['', '', 'Half the day is gone', 'The lantern is lit', 'One minute left'][e.index], 'hour'); break;
      case 'end': this.finish(); break;
      default: break;
    }
  }

  private refused(why: 'money' | 'full' | 'drops' | 'max', what?: FishKind | ToolId): void {
    const now = performance.now();
    if (now - this.lastRefusal < 500) return;
    this.lastRefusal = now;
    this.audio.refuse();
    if (why === 'full') this.say(`The sea is full: ${TANK_LIMIT} is the limit`, 'bad');
    else if (why === 'money' && what) this.say('Not enough coins yet', 'bad');
    else if (why === 'money') this.say(`A drop of gold costs ${FEED_COST}. Collect some coins`, 'bad');
    else if (why === 'max') this.say('Already the best there is', 'plain');
  }

  private say(text: string, tone: 'gold' | 'bad' | 'plain'): void {
    this.toast.set({ text, tone, n: ++this.count });
    this.later('toast', 2400, () => this.toast.set(null));
  }

  private announce(title: string, line: string, tone: 'hour' | 'iron' | 'dragon'): void {
    this.banner.set({ title, line, tone, n: ++this.count });
    this.later('banner', tone === 'dragon' ? 3800 : 2900, () => this.banner.set(null));
  }

  /** One hint at a time, and only until the player has done it once. */
  private coach(): string {
    const { sim, store } = this;
    if (!store.knows('iron') && sim.iron.length) return this.touch ? 'Iron breaks porcelain. Tap it until it falls apart.' : 'Iron breaks porcelain. Click it until it falls apart.';
    if (!store.knows('ring') && sim.fish.some(f => f.crack > MEND_FROM + 0.04)) return 'There is the ring! Give it gold before the ring closes, and the crack turns to gold.';
    if (!store.knows('ring') && sim.fish.some(f => f.crack > 0.04)) return 'It is cracking. Wait for a ring to appear around it.';
    if (!store.knows('feed')) return 'Tap the water to drip gold. Hungry fish come for it.';
    if (!store.knows('coin') && sim.coins.length) return this.touch ? 'Touch the coins to pick them up.' : 'Move over the coins to pick them up.';
    if (!store.knows('buy') && sim.money >= SPECIES.goldfish.cost + 20) return 'You can afford another goldfish. Pick one from the shelf.';
    if (!store.knows('koi') && sim.fish.some(f => f.kind === 'koi')) return 'They say a koi that is mended three times will rise.';
    return '';
  }

  private syncHud(): void {
    const { sim } = this, count = (k: string): number => sim.fish.filter(f => f.kind === k).length;
    const tiles: Tile[] = [
      ...SHOP_FISH.map((id, i) => ({ id, name: SPECIES[id].name, about: SPECIES[id].about, cost: SPECIES[id].cost, can: sim.money >= SPECIES[id].cost && sim.fish.length < TANK_LIMIT, count: count(id), key: i + 1, tool: false })),
      ...TOOL_ORDER.map((id, i) => { const cost = sim.toolCost(id); return { id, name: TOOLS[id].name, about: TOOLS[id].about, cost, can: cost !== null && sim.money >= cost, count: sim.tools[id], key: i + 5, tool: true }; }),
    ];
    this.hud.set({
      money: sim.money, clock: clockOf(sim.left), share: sim.time / GAME_SECONDS, chapter: sim.chapter, hurry: sim.left <= 20, fish: sim.fish.length,
      worth: sim.appraise().score, tiles,
    });
    const hint = this.coach();
    if (hint !== this.hint()) this.hint.set(hint);
  }

  // --------------------------------------------------------------- appraisal
  private finish(): void {
    const { sim } = this;
    for (const f of sim.fish) f.crack = 0;
    sim.drops = [];
    sim.iron = [];
    this.stage!.gather();
    this.audio.setDanger(false);
    this.audio.stopMusic();
    this.audio.temple();
    this.ownCursor(false);
    const result = (this.result = sim.appraise());
    this.stats.set({ ...sim.stats });
    const plural = (k: FishKind, n: number): string => (n === 1 ? SPECIES[k].name : k === 'dragon' ? 'Dragons' : k === 'puffer' ? 'Puffers' : SPECIES[k].name);
    const lines: Line[] = result.fish.map(l => ({ label: `${l.count} ${plural(l.kind, l.count)}`, note: l.kind === 'dragon' ? 'mended into legend' : l.seams ? `${l.seams} gold ${l.seams === 1 ? 'seam' : 'seams'}` : 'unbroken', value: l.value, kind: l.kind, icon: l.kind === 'dragon' ? undefined : l.kind }));
    if (result.collection) lines.push({ label: 'Complete collection', note: 'one of every kind', value: result.collection });
    lines.push({ label: 'Coins left', note: `1 point for every ${COINS_PER_POINT}`, value: result.coins });
    this.lines.set(lines);
    this.shown.set(0);
    this.total.set(0);
    this.isBest.set(this.store.recordScore(result.score));
    this.toast.set(null);
    this.banner.set(null);
    this.hint.set('');
    this.screen.set('end');
    setTimeout(() => this.fit());
    this.later('reveal', 1500, () => this.reveal());
  }

  private reveal(): void {
    const i = this.shown(), line = this.lines()[i];
    if (!line) { this.stamp(); return; }
    this.shown.set(i + 1);
    this.audio.count(i);
    if (line.kind) this.stage!.honour(line.kind);
    const from = this.total(), start = performance.now();
    const roll = (): void => {
      const t = Math.min(1, (performance.now() - start) / 520);
      this.total.set(Math.round(from + line.value * (1 - (1 - t) ** 3)));
      if (t < 1) this.later('roll', 30, roll);
    };
    roll();
    this.later('reveal', 900, () => this.reveal());
  }

  protected skip(): void {
    // Players are still tapping when the clock runs out; that is not a wish to skip.
    if (this.rank() || !this.result || !this.shown()) return;
    clearTimeout(this.timers.get('roll'));
    this.shown.set(this.lines().length);
    this.stamp();
  }

  private stamp(): void {
    if (this.rank() || !this.result) return;
    clearTimeout(this.timers.get('reveal'));
    clearTimeout(this.timers.get('roll'));
    const { score } = this.result;
    this.total.set(score);
    this.rank.set(RANKS.find(r => score >= r.min)!);
    this.audio.stamp();
    if (this.isBest()) this.later('cheer', 350, () => this.audio.mend(true));
    // On a low screen the form would be below the edge.
    setTimeout(() => this.frameEl().nativeElement.querySelector('.end .sheet')?.scrollTo({ top: 9999, behavior: 'smooth' }), 700);
  }

  // ------------------------------------------------------------- leaderboard
  protected async save(): Promise<void> {
    const name = this.playerName().trim().slice(0, 18);
    if (!name || !this.result || this.saving() !== 'idle') return;
    const s = this.sim.stats;
    const run: FinishedRun = { id: crypto.randomUUID(), playerName: name, score: this.result.score, fishCount: this.sim.fish.length, mends: s.mends, dragons: s.dragons, shattered: s.lost };
    this.store.saveRun(run);
    this.lastRun.set(run.id);
    this.saving.set('busy');
    await this.loadBoard();
    this.saving.set(this.store.unsent().some(r => r.id === run.id) ? 'later' : 'done');
    setTimeout(() => this.frameEl().nativeElement.querySelector('.verdict .mine')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
  }

  /** Send anything still waiting, then fetch the list. */
  protected async loadBoard(): Promise<void> {
    this.board.set('loading');
    for (const run of this.store.unsent()) {
      try { await this.supabase.insertMendedSeaScore(run); this.store.delivered(run.id); } catch { break; }
    }
    try {
      const data = await this.supabase.getMendedSeaHighScores(10);
      this.rows.set((data ?? []).map(r => ({ id: r.id, name: r.player_name, score: r.score, dragons: r.dragons, mends: r.mends, mine: r.id === this.lastRun() })));
      this.board.set('ready');
    } catch {
      this.rows.set(this.store.runs().map(r => ({ id: r.id, name: r.playerName, score: r.score, dragons: r.dragons, mends: r.mends, mine: r.id === this.lastRun() })));
      this.board.set('failed');
    }
  }
}
