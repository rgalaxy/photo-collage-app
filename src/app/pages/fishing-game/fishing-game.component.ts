import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, PLATFORM_ID, computed, inject, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';

import { SupabaseService } from '../../services/supabase.service';
import { GameShellComponent } from '../../shared/game-shell/game-shell.component';
import { JuiceService } from '../../shared/juice/juice.service';
import { BLOT_PICTURE, CARD_PICTURES, Look, portrait } from './art/crew';
import { CHEST_PICTURE, UPGRADE_PICTURES } from './art/extras';
import { GIANT_PICTURE } from './art/giant';
import { DOLLS, FISH_PICTURES, Swimmer } from './art/fish';
import type { BayStage } from './bay-stage';
import { FishingAudio } from './fishing-audio';
import { CardId, DUEL, GAME_TITLE, HUNT, LINE, RodId, Stock, UpgradeId, ZONE_IDS, ZoneId } from './fishing-data';
import { Award, Catch, FishingEvent, FishingSim, Phase, awardFor, countFish } from './fishing-sim';
import type { Piece } from './fishing-music';
import { Lesson, Saved, load, save } from './fishing-store';
import { TEXT } from './fishing-text';
import { duelAt } from './match-plan';
import { LobbyComponent } from './online/lobby.component';
import { OnlineGame } from './online/online-game';
import { OnlineSim } from './online/online-sim';
import { PodiumComponent } from './online/podium.component';
import { RanksComponent } from './online/ranks.component';
import { Mate, RoomEvent, huntOrder, isIdle, ranked } from './online/room';
import { TricksComponent } from './online/tricks.component';
import { Score, WAITING, moodAt, raceScore } from './race-music';
import { RodsComponent } from './rods.component';
import { levelAt, stockAt } from './water';

type Screen = 'home' | 'friends' | 'lobby' | 'playing' | 'over';
type Happening = 'hunt' | 'won' | 'storm' | 'rush' | 'giant' | 'duel';
/** Who did what to whom, with a face. */
interface Prank { n: number; color: number; look: Look; card: CardId | 'giant' | 'koi'; text: string; sub: string; note: string; /** This player is the victim. On a phone the note is left out then: "Tap fast!" says the rest. */ hurt: boolean }
interface Result { score: number; best: boolean; landed: number; streak: number; award: Award; fish: { fish: Swimmer; n: number }[] }

/** A hint goes away once its action has worked this often. */
const LEARNED = 2;
/** Seconds the player may hesitate before a hint they know comes back. */
const HESITATE = 6;
/** Cards that have just appeared under a tapping finger do nothing for this long, in milliseconds. */
const DEAL = 350;
/** The bay is still visible for a moment after the bell. */
const BELL = 1400;
/** Seconds until a note that nobody could see is dropped. */
const NEWS = 10;
/** A trick is on the screen for this long, in milliseconds. On a phone it has to make room sooner. */
const PRANK = 2900, PRANK_SMALL = 2300;
const SMALL = '(max-width: 760px), (max-height: 480px)';
/** This much more pulling than the rival is a clear lead in a duel. */
const LEAD = 5;
/** The loot of a seagull is counted when it arrives, in milliseconds. See FLIGHT in bay-crew. */
const LOOT = 1150;
/** The bay opens this long before the start, in milliseconds. The tune of the lobby ends a little sooner, and the race is written a little before it begins. */
const EARLY = 3000, HUSH = 500, WRITE = 400;
/** "5 behind you" is said for a gap up to this, and not more often than this many seconds. */
const CLOSE = 8, CALL = 20;

@Component({
  selector: 'app-fishing-game',
  standalone: true,
  imports: [GameShellComponent, NgTemplateOutlet, LobbyComponent, RanksComponent, TricksComponent, PodiumComponent, RodsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './fishing-game.component.html',
  styleUrl: './fishing-game.component.scss',
})
export class FishingGameComponent implements AfterViewInit, OnDestroy {
  private zone = inject(NgZone);
  private juice = inject(JuiceService);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));

  private bay = viewChild.required<ElementRef<HTMLElement>>('bay');
  private frame = viewChild.required<ElementRef<HTMLElement>>('frame');
  private gauge = viewChild<ElementRef<HTMLElement>>('gauge');
  private purse = viewChild<ElementRef<HTMLElement>>('purse');
  private flyer = viewChild<ElementRef<HTMLElement>>('flyer');
  private plus = viewChild<ElementRef<HTMLElement>>('plus');
  private rope = viewChild<ElementRef<HTMLElement>>('rope');
  private tricks = viewChild(TricksComponent);

  protected readonly title = GAME_TITLE;
  protected readonly text = TEXT;
  protected readonly net = TEXT.online;
  protected readonly pictures = FISH_PICTURES;
  protected readonly gifts = UPGRADE_PICTURES;
  protected readonly blot = BLOT_PICTURE;
  protected readonly chestPicture = CHEST_PICTURE;
  protected readonly goal = HUNT.goal;
  protected readonly gold = LINE.gold;
  protected readonly tricksOf = { ...CARD_PICTURES, giant: GIANT_PICTURE, koi: FISH_PICTURES.koi };
  protected readonly portrait = portrait;

  protected online = new OnlineGame(inject(SupabaseService).client, { view: () => this.onView(), event: e => this.onEvent(e), gone: () => this.toHome() }, run => this.zone.run(run));

  protected saved = signal<Saved>(load());
  protected mixer = signal(false);
  protected loading = signal(true);
  protected broken = signal(false);
  protected screen = signal<Screen>('home');
  protected phase = signal<Phase>('ready');
  protected soundOff = signal(this.juice.muted);
  protected clock = signal('');
  protected hurry = signal(false);
  protected score = signal(0);
  protected green = signal<[number, number]>([0, 1]);
  protected signs = signal<{ zone: ZoneId; x: number; y: number }[]>([]);
  protected hot = signal<ZoneId>('shallows');
  /** With others: how many fish are left in each zone. */
  protected stock = signal<Record<ZoneId, Stock> | null>(null);
  protected readonly small = [0, 1, 2];
  protected readonly left = { full: 3, fair: 2, low: 1 };
  protected event = signal<Happening | null>(null);
  /** As a list, so that the next happening arrives as a new sign. */
  protected happening = computed(() => { const now = this.event(); return now ? [{ now }] : []; });
  protected hunted = signal(0);
  protected huntShare = computed(() => Math.min(100, (this.hunted() / HUNT.goal) * 100));
  protected offer = signal<UpgradeId[] | null>(null);
  /** The cards wait while both hands are busy. */
  protected cards = computed(() => (['ready', 'casting', 'waiting'].includes(this.phase()) ? this.offer() : null));
  protected card = signal<(Catch & { saved?: boolean }) | null>(null);
  /** Somebody's visitor that can be tapped away, and how far that is. */
  protected bother = signal<{ card: CardId; share: number } | null>(null);
  /** The one at the other end in a duel. */
  protected foe = signal<Mate | null>(null);
  protected self = computed(() => this.online.room()?.players.find(m => m.s === this.online.mine()?.s));
  protected streak = signal(0);
  protected note = signal<{ text: string; n: number } | null>(null);
  /** For screen readers: what has just happened. */
  protected told = signal('');
  protected hint = signal<{ text: string; tone: 'plain' | 'now' | 'gold' | 'stop'; hold: boolean } | null>(null);
  protected result = signal<Result | null>(null);
  /** This match is with others. Practice while waiting for them is not. */
  protected versus = signal(false);
  protected prank = signal<Prank | null>(null);
  /** Three, two, one, go. */
  protected count = signal<string | null>(null);
  protected expanded = signal(false);
  protected tricksOpen = computed(() => !!this.tricks()?.open());
  protected taught = computed(() => this.saved().lessons.sabotage >= LEARNED);
  /** What the hunt and the last minute are about, when there are others. */
  protected rivalry = computed(() => {
    const room = this.online.room(), me = this.online.mine()?.s, now = this.event();
    if (!this.versus() || !room || !me) return '';
    if (now === 'hunt') { const [first] = this.huntNow(), own = this.hunted(); return first ? (first.s === me ? `${TEXT.online.huntLead(this.nameOf(me), first.p)}` : `${TEXT.online.huntLead(this.nameOf(first.s), first.p)} · ${TEXT.online.huntLead(this.nameOf(me), own)}`) : TEXT.online.huntFirst; }
    if (now !== 'rush') return '';
    const order = ranked(room.players), i = order.findIndex(m => m.s === me);
    return i > 0 ? TEXT.online.gap(order[i - 1].name, order[i - 1].score - order[i].score) : order[1] ? TEXT.online.ahead(order[1].name, order[0].score - order[1].score) : '';
  });
  private huntNow = signal<{ s: number; p: number }[]>([]);
  protected action = computed(() => {
    if (this.bother()) return TEXT.act.shoo;
    switch (this.phase()) {
      case 'ready': return TEXT.act.ready;
      case 'bite': return TEXT.act.bite;
      case 'reeling': case 'duel': return TEXT.act.reel;
      case 'reveal': return TEXT.act.reveal;
      default: return TEXT.act.wait;
    }
  });

  private stage: BayStage | null = null;
  private sim: FishingSim | null = null;
  private audio = new FishingAudio(() => this.juice.muted);
  private get lessons(): Record<Lesson, number> { return this.saved().lessons; }
  /** Notes that wait for a quiet moment, and the time after which they are old news. */
  private queue: { text: string; until: number }[] = [];
  /** Zones that were called empty. They have to fill up again before that is said once more. */
  private emptied = new Set<ZoneId>();
  private dealtAt = 0;
  private tightFor = 0;
  private notes = 0;
  private timers = new Set<number>();
  private resizer: ResizeObserver | null = null;
  private gone = false;
  /** The match that is on, or was on last: its room and its number. */
  private match = '';
  private places = new Map<number, number>();
  private calledAt = -CALL;
  /** The music of this match. */
  private race: Score | null = null;
  /** The last second of the countdown that has sounded. */
  private ticked = 0;
  private counting = 0;
  /** The points of the last fish are still in the air. */
  private paying = false;
  private pranks = 0;
  /** Players in the lobby, to hear when somebody comes. */
  private crowd = 0;
  /** Keys and fingers that are down. The line is held while there is at least one. */
  private down = new Set<string>();

  // --------------------------------------------------------------- lifecycle
  ngAfterViewInit(): void { if (this.browser) this.zone.runOutsideAngular(() => void this.setUp()); }

  private async setUp(): Promise<void> {
    try {
      const { BayStage: Stage } = await import('./bay-stage');
      if (this.gone) return;
      this.stage = new Stage(this.bay().nativeElement, { tick: dt => this.tick(dt), ready: () => this.zone.run(() => { this.loading.set(false); void this.arrive(); }), now: () => this.online.net.now() });
    } catch (e) {
      console.error('The bay could not start:', e);
      this.zone.run(() => { this.broken.set(true); this.loading.set(false); });
      return;
    }
    const frame = this.frame().nativeElement, { music, effects, rod } = this.saved();
    this.stage.hold(rod);
    this.audio.volume('music', music);
    this.audio.volume('effects', effects);
    this.resizer = new ResizeObserver(() => { const box = frame.getBoundingClientRect(); this.stage?.resize(box.width, box.height); this.zone.run(() => this.placeSigns()); });
    this.resizer.observe(frame);
    document.addEventListener('keydown', this.onKey);
    document.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('blur', this.letGo);
  }

  ngOnDestroy(): void {
    this.gone = true;
    if (!this.browser) return;
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('blur', this.letGo);
    this.resizer?.disconnect();
    this.online.destroy();
    this.dropTimers();
    this.audio.destroy();
    this.stage?.destroy();
  }

  // ---------------------------------------------------------------- settings
  protected keep(change: Partial<Saved>): void { this.saved.update(s => ({ ...s, ...change })); save(this.saved()); }
  /** For the next match, alone or with others. */
  protected pickRod(rod: RodId): void {
    if (rod === this.saved().rod) return;
    this.audio.wake(); this.audio.pick();
    this.keep({ rod });
    this.stage?.hold(rod);
    this.online.rod(rod);
  }
  protected openMixer(): void { this.audio.wake(); this.mixer.update(on => !on); }
  protected setVolume(bus: 'music' | 'effects', e: Event): void {
    const to = Number((e.target as HTMLInputElement).value);
    this.audio.wake();
    this.audio.volume(bus, to);
    this.keep({ [bus]: to });
    if (bus === 'effects') this.audio.plop();
  }
  protected toggleSound(): void { this.soundOff.set(this.juice.toggleMute()); this.audio.wake(); }

  // --------------------------------------------------------------------- run
  protected play(): void {
    if (this.loading() || this.broken()) return;
    this.audio.wake();
    this.clear();
    this.versus.set(false);
    this.stage!.room(null);
    this.open(new FishingSim({ relaxed: this.saved().relaxed, rod: this.saved().rod }));
  }
  private open(sim: FishingSim): void {
    this.sim = sim;
    this.stage!.setSim(sim);
    this.stage!.hold(sim.rod);
    this.score.set(sim.score);
    this.result.set(null);
    this.mixer.set(false);
    this.screen.set('playing');
    this.showClock();
    this.placeSigns();
    this.toWater();
  }

  /** Out of the match. Somebody who only practised while waiting goes back to the others. */
  protected leave(): void {
    const waiting = this.screen() === 'playing' && !!this.online.room() && !this.versus();
    if (waiting) { this.stop(); this.toLobby(); return; }
    if (this.online.room()) void this.online.leave();
    this.toHome();
  }
  private stop(): void { this.clear(); this.sim = null; this.stage?.setSim(null); this.audio.quiet(); }
  private toHome(): void {
    this.stop();
    this.versus.set(false);
    this.stage?.room(null);
    this.address(null);
    this.screen.set('home');
  }

  // --------------------------------------------------------------- with others
  /** A link to a room, or a match that was going on when the page was closed. */
  private async arrive(): Promise<void> {
    const code = new URLSearchParams(location.search).get('room');
    await this.online.look();
    if (code && !this.online.room() && !this.gone) { await this.online.join(code); if (!this.online.room()) this.address(null); }
  }
  /** With the code in the address, the page can be shared, and opened again. */
  private address(code: string | null): void { history.replaceState(history.state, '', location.pathname + (code ? `?room=${code}` : '')); }

  protected go(way: 'quick' | 'make' | 'comeBack'): void { if (this.broken()) return; this.audio.wake(); void this.online[way](); }
  protected joinRoom(code: string): void { this.audio.wake(); if (code.trim()) void this.online.join(code); }
  protected friends(on: boolean): void { this.online.notice.set(''); this.mixer.set(false); this.screen.set(on ? 'friends' : 'home'); }
  /** From the podium to the next match, or to a lobby where the others are awaited. */
  protected async again(): Promise<void> {
    this.audio.wake();
    const there = await (this.online.results()?.open ? this.online.quick() : this.online.rematch());
    if (there && this.screen() === 'over' && this.online.room()) this.zone.run(() => { this.stop(); this.toLobby(); });
  }

  private toLobby(): void {
    const { room, mine } = this.online, r = room()!;
    this.versus.set(false);
    this.address(r.code);
    this.crowd = r.players.length;
    this.stage!.room(r.players, mine()!.s);
    this.screen.set('lobby');
    setTimeout(() => this.frame().nativeElement.querySelector<HTMLElement>('.lobby h2')?.focus({ preventScroll: true }));
  }
  private get key(): string { const r = this.online.room(); return r ? `${r.id} ${r.round}` : ''; }
  protected nameOf(seat: number): string { return this.online.room()?.players.find(m => m.s === seat)?.name ?? ''; }

  /** The whole room is there: just joined, or after a gap. */
  private onView(): void {
    const { room, mine, net } = this.online, r = room()!, me = mine()!.s, now = net.now();
    if (!this.stage || this.loading()) return;
    this.online.syncMeter();
    // The rod may have been picked before the database knew this player.
    if ((!r.starts || now < r.starts) && r.players.find(m => m.s === me)?.rod !== this.saved().rod) this.online.rod(this.saved().rod);
    if (this.sim instanceof OnlineSim && this.match === this.key) {
      this.sim.sync(net.log!);
      if (this.sim.open !== null && r.plan?.fought[this.sim.open]) this.sim.open = null;
      this.stage.room(r.players, me, r.starts);
      this.offer.set(this.sim.offer);
      this.remember();
      if (this.screen() === 'playing') this.countTo(this.sim.score);
      return;
    }
    if (r.starts && now > r.starts - EARLY && r.ends && now < r.ends) { this.begin(); return; }
    // The end was missed. The results are still there.
    if (r.ends && now >= r.ends && this.match !== this.key) { this.match = this.key; this.versus.set(true); this.stage.room(r.players, me, r.starts); this.toResults(); return; }
    if (this.screen() === 'playing' && !this.versus()) return;
    // Somebody may be typing their name.
    if (this.screen() === 'lobby') { this.stage.room(r.players, me); return; }
    if (this.screen() !== 'over' || !this.online.results()) { this.stop(); this.toLobby(); }
  }

  private begin(): void {
    const { net, room, mine } = this.online, log = net.log!, r = room()!;
    this.clear();
    this.match = this.key;
    this.online.results.set(null); this.online.wanted.set('');
    this.versus.set(true); this.expanded.set(false);
    this.address(r.code);
    this.remember(); this.calledAt = -CALL;
    this.stage!.room(r.players, mine()!.s, r.starts);
    this.open(new OnlineSim(net, log, this.saved().relaxed));
    this.race = raceScore(this.sim!.plan);
    this.ticked = 4;
    this.offer.set(null);
    this.huntNow.set(huntOrder(log.hunt));
  }

  private onEvent(e: RoomEvent): void {
    const { net, room, results, wanted } = this.online, log = net.log!, me = log.me.s, sim = this.sim, a = this.audio;
    if (!this.stage || this.loading()) return;
    if (e.event === 'room') {
      if (e.again && e.again !== me && this.screen() === 'over') wanted.set(this.nameOf(e.again));
      if (this.screen() === 'lobby') { if (e.room.players.length > this.crowd) a.join(); this.stage.room(e.room.players, me); }
      this.crowd = e.room.players.length;
      // Picked in the last moment, when the countdown was on already.
      if (sim instanceof OnlineSim && sim.time < 0 && log.mine) { sim.rod = log.mine.rod; this.stage.hold(sim.rod); }
      this.online.syncMeter();
      return;
    }
    if (!(sim instanceof OnlineSim) || results()) return;
    this.stage.happened(e, log.mine ?? null);
    const own = e.event === 'catch' && e.s === me;
    // What the player has just landed is counted when it is in the boat.
    const loot = e.event === 'gull' && e.by === me ? e.stolen : 0;
    if (loot) this.later(LOOT, () => { this.nudge(); this.settle(); });
    if (!own && log.mine) { sim.score = log.mine.score; if (!loot) this.settle(); }
    if (sim.hunt !== null) { sim.hunt = log.hunt[me] ?? 0; this.huntNow.set(huntOrder(log.hunt)); }

    if (e.event === 'catch') {
      if (e.s !== me && DOLLS[e.f] && ['moonjelly', 'seahorse', 'lanternray'].includes(e.f)) this.tell(TEXT.online.rare(this.nameOf(e.s), TEXT.fish[e.f]));
    } else if (e.event === 'cast' && e.hit && e.by === me) {
      // At the moment it can be seen: when the bobber is in the water, or when the fish is on the hook.
      const { hit, s } = e;
      this.later(hit === 'scare' ? 700 : Math.max(700, e.b - net.now() + 500), () => this.itWorked(hit, s));
    } else if (e.event === 'gull' && e.by === me) {
      const victim = log.mate(e.s);
      if (loot) this.itWorked('seagull', e.s, `+${loot}`); else if (victim) { a.chased(); this.popUp(victim, 'laugh', 'seagull', TEXT.online.chased(victim.name), '', ''); }
    } else if (e.event === 'duel') {
      const [best] = e.won, winner = best && log.mate(best.s), prize = e.won.find(w => w.s === me)?.prize ?? 0, t = TEXT.online;
      sim.open = null;
      if (!winner) this.tell(t.duelNobody);
      else if (best.s === me) { a.koi(); this.popUp(winner, 'laugh', 'giant', t.duelWon, '', `+${prize}`); }
      else { a.escape(); this.popUp(winner, 'laugh', 'giant', t.duelLost(winner.name), prize ? t.forYou(prize) : '', ''); }
    } else if (e.event === 'sab') this.showPrank(e);
    else if (e.event === 'hunt') {
      const [first] = e.won, winner = first && log.mate(first.s), prize = e.won.find(w => w.s === me)?.prize ?? 0, t = TEXT.online;
      sim.tell({ type: first?.s === me ? 'huntWon' : 'huntLost' });
      // At once: soon after it the next thing begins, and nobody would hear of it.
      if (!winner) this.tell(t.huntNobody);
      else if (first.s === me) this.popUp(winner, 'laugh', 'koi', t.huntMine, '', `+${prize}`);
      else this.popUp(winner, 'laugh', 'koi', t.huntWon(winner.name), prize ? t.forYou(prize) : '', '');
    }
    this.compare(room()!.players, me, e.event === 'catch' || e.event === 'hunt' || e.event === 'duel');
  }

  private showPrank(e: Extract<RoomEvent, { event: 'sab' }>): void {
    const { net } = this.online, log = net.log!, me = log.me.s, by = log.mate(e.by), to = log.mate(e.to), t = TEXT.online, a = this.audio;
    if (!by || !to || (e.by !== me && e.to !== me)) return;
    const show = (who: Mate, look: Look, text: string, note = '', sub = ''): void => this.popUp(who, look, e.card, text, note, sub);
    if (e.card === 'shield') { a.prank('shield'); show(by, 'smile', t.sent.shield, t.then.shield); return; }
    if (e.by === me) {
      if (e.blocked) { a.burst(); show(to, 'laugh', t.blockedTheirs(to.name)); return; }
      a.prank(e.card); a.laugh();
      show(to, 'oh', `${t.sent[e.card]} ${to.name}`, t.then[e.card], log.foes.has(e.to) ? t.revenge : '');
      log.foes.delete(e.to);
      return;
    }
    navigator.vibrate?.(60);
    if (e.blocked) { a.burst(); show(by, 'oh', t.blockedMine(by.name)); return; }
    a.prank(e.card); a.laugh();
    this.popUp(by, 'laugh', e.card, `${by.name} ${t.hit[e.card]}`, t.beware[e.card], '', true);
    if (e.card === 'ink') this.sim!.tell({ type: 'hit', card: 'ink', by: e.by, long: e.long });
  }

  private popUp(who: Mate, look: Look, card: Prank['card'], text: string, note: string, sub: string, hurt = false): void {
    const n = ++this.pranks;
    // One thing at a time.
    this.note.set(null);
    this.prank.set({ n, color: who.c, look, card, text, note, sub, hurt });
    this.told.set([sub, text, note].filter(s => s).join('. '));
    this.later(matchMedia(SMALL).matches ? PRANK_SMALL : PRANK, () => { if (this.prank()?.n === n) this.prank.set(null); });
  }
  /** What this player has sent does its work. That is often much later, so it is shown at once and does not wait like other news. */
  private itWorked(card: CardId, seat: number, sub = ''): void {
    const victim = this.online.net.log?.mate(seat), text = TEXT.online.worked[card];
    if (!victim || !text) return;
    this.audio.prank(card); this.audio.laugh();
    this.popUp(victim, 'oh', card, text(victim.name), '', sub);
  }

  private remember(): void { this.places = new Map(ranked(this.online.room()?.players ?? []).map((m, i) => [m.s, i])); }
  /** Somebody was passed, or is very close. */
  private compare(players: Mate[], me: number, say: boolean): void {
    const before = this.places, order = ranked(players), at = order.findIndex(m => m.s === me), was = before.get(me) ?? at, time = this.sim!.time;
    this.remember();
    if (!say || at < 0) return;
    if (at === 0 && was > 0 && order[0].score) this.audio.crown();
    const passed = at < was ? order.slice(at + 1).find(m => (before.get(m.s) ?? 99) < was) : undefined;
    if (passed && order[at].score) { this.tell(TEXT.online.passed(passed.name)); this.calledAt = time; return; }
    const next = order[at + 1], gap = next ? order[at].score - next.score : 99;
    if (next?.score && gap > 0 && gap <= CLOSE && time - this.calledAt > CALL) { this.calledAt = time; this.tell(TEXT.online.behind(next.name, gap)); }
  }

  protected async useTrick({ card, target }: { card: CardId; target: number | null }): Promise<void> {
    this.toWater();
    const r = await this.online.attack(card, target);
    if (r.ok) this.zone.run(() => this.learn('sabotage')); else if (this.versus()) this.zone.run(() => this.say(TEXT.online.refused[r.why] ?? TEXT.online.problem));
  }

  /** The last fish may still be on its way, so the database is asked a second later. */
  private toResults(): void {
    const match = this.match;
    this.screen.set('over');
    void this.online.tally(() => this.match === match && this.screen() === 'over').then(there => {
      if (this.match !== match || this.screen() !== 'over') return;
      if (!there) { if (this.online.room()) { this.stop(); this.toLobby(); } else this.toHome(); return; }
      this.audio.finish();
      setTimeout(() => this.frame().nativeElement.querySelector<HTMLElement>('.podium h2')?.focus({ preventScroll: true }));
    });
  }

  /** Before each picture: whether it is time to begin, and the last three seconds. */
  private watchStart(): void {
    const room = this.online.room();
    if (!room?.starts || !room.ends || this.loading()) return;
    const left = room.starts - this.online.net.now();
    if (this.match !== this.key && left < EARLY && this.online.net.now() < room.ends) this.zone.run(() => this.begin());
    if (!this.versus() || this.screen() !== 'playing') return;
    // The sound is ordered a moment before it is due, so that it comes at the same time everywhere.
    const next = Math.ceil(left / 1000 - 0.2);
    if (next >= 0 && next < this.ticked) { this.ticked = next; this.audio.tick(next === 0, left / 1000 - next); }
    const word = left > 0 ? String(Math.ceil(left / 1000)) : left > -900 ? TEXT.online.go : null;
    if (word !== this.count()) this.zone.run(() => { this.count.set(word); if (word) this.told.set(word); });
  }

  /** Nothing of the last match may show up in the next one. */
  private clear(): void {
    this.dropTimers();
    this.down.clear();
    this.queue = [];
    for (const s of [this.card, this.note, this.hint, this.event, this.offer, this.prank, this.count, this.bother, this.foe, this.stock]) s.set(null);
    this.emptied.clear();
    this.stage?.water(null);
    this.counting++;
    this.paying = false;
    this.told.set('');
    this.hunted.set(0);
    this.phase.set('ready');
  }
  private dropTimers(): void { this.timers.forEach(t => clearTimeout(t)); this.timers.clear(); }
  private toWater(): void { setTimeout(() => this.frame().nativeElement.querySelector<HTMLElement>('.surface')?.focus({ preventScroll: true })); }

  /** Once for every picture, outside Angular. Only real changes go back in. */
  private tick(dt: number): void {
    this.online.tick();
    this.watchStart();
    const sim = this.screen() === 'playing' ? this.sim : null;
    this.audio.play(sim ? moodAt(sim.plan, sim.time) : 'calm', this.piece());
    if (!sim || sim.phase === 'over') return;
    for (let rest = dt; rest > 0; rest -= 0.05) sim.update(Math.min(rest, 0.05));
    const events = sim.flush();
    if (events.length) {
      this.stage!.handle(events);
      this.zone.run(() => { events.forEach(e => this.react(e)); this.phase.set(sim.phase); });
      if ((sim.phase as Phase) === 'over') { this.showClock(); return; }
    }
    const reel = sim.phase === 'reeling' || sim.phase === 'duel' ? sim.reel : null;
    if (reel) {
      this.tightFor = reel.tooTight ? this.tightFor + dt : 0;
      this.audio.reel(dt, sim.holding, reel.tension, reel.tooTight, reel.inGold);
      this.showGauge();
    }
    this.showClock();
    this.showEvent();
    this.showBother();
    this.showWater();
    if (sim instanceof OnlineSim && sim.duel) this.showRope(sim);
    this.teach();
    // Notes wait while the player needs the whole screen: to choose, or to follow the line.
    const busy = sim.phase === 'bite' || !!reel || !!this.prank() || (sim.phase === 'ready' && !!this.cards());
    if (this.queue[0]?.until < sim.time) this.queue.shift();
    else if (this.queue.length && !busy && !this.card() && !this.note()) this.zone.run(() => this.say(this.queue.shift()!.text));
  }

  /**
   * With others the music is a score that everybody hears at the same moment, by
   * the clock of the server: one that waits, silence for "three, two, one", and
   * the race. Practice at home and the start screen make up their own.
   */
  private piece(): Piece {
    const { sim, race } = this, now = this.online.net.now(), room = this.online.room(), starts = room?.starts ?? 0;
    if (this.versus() && this.screen() === 'playing' && sim) return race && now > starts - WRITE && sim.phase !== 'over' ? { score: race, start: starts / 1000, now: now / 1000 } : 'hush';
    if (starts > now && starts - now < EARLY + HUSH) return 'hush';
    return room ? { score: WAITING, start: 0, now: now / 1000 } : null;
  }

  /** The three signs stand in the water where the zones are. */
  private placeSigns(): void {
    if (!this.stage || this.screen() !== 'playing') return;
    this.signs.set(ZONE_IDS.map(zone => ({ zone, ...this.stage!.spot(zone) })));
  }

  private showEvent(): void {
    const sim = this.sim!, now: Happening | null = sim.rush ? 'rush' : sim.duel ? 'duel' : sim.hunt !== null ? (sim.hunt >= HUNT.goal && !this.versus() ? 'won' : 'hunt') : sim.storm ? 'storm' : duelAt(sim.plan, sim.time + DUEL.notice) >= 0 ? 'giant' : null;
    if (now === this.event() && (sim.hunt ?? 0) === this.hunted()) return;
    this.zone.run(() => {
      this.hunted.set(sim.hunt ?? 0);
      if (now === this.event()) return;
      this.event.set(now);
      if (now) this.told.set(`${TEXT.events[now][0]}. ${this.versus() && now === 'hunt' ? TEXT.online.huntFirst : TEXT.events[now][1]}`);
    });
  }

  /** Where many people fish, the water runs empty. Everybody sees it, and whoever fishes there is told. */
  private showWater(): void {
    const plan = this.versus() ? this.online.net.log?.room.plan : null, was = this.stock();
    if (!plan) return;
    const now = this.online.net.now(), all = <T>(of: (z: ZoneId) => T): Record<ZoneId, T> => Object.fromEntries(ZONE_IDS.map(z => [z, of(z)])) as Record<ZoneId, T>;
    const levels = all(z => levelAt(plan.water?.[z], now)), stock = all(z => stockAt(levels[z])), mine = this.sim!.zone;
    this.stage!.water(levels);
    if (was && ZONE_IDS.every(z => was[z] === stock[z])) return;
    ZONE_IDS.forEach(z => { if (stock[z] === 'full') this.emptied.delete(z); });
    if (stock[mine] === 'low' && !this.emptied.has(mine)) { this.emptied.add(mine); this.tell(TEXT.empty(TEXT.zones[mine])); }
    this.zone.run(() => this.stock.set(stock));
  }

  /** The seagull, the knot or the duck, and how many taps it still takes. */
  private showBother(): void {
    const b = this.sim!.bother, was = this.bother(), share = b ? b.taps / b.need : 0;
    if (b?.card === was?.card && share === (was?.share ?? 0)) return;
    this.zone.run(() => this.bother.set(b ? { card: b.card, share } : null));
  }

  /** Who is winning the giant. With more than two, the other end is the best of the others. */
  private showRope(sim: OnlineSim): void {
    const { log } = this.online.net, el = this.rope()?.nativeElement;
    if (!log || !sim.duel) return;
    const now = this.online.net.now(), me = log.me.s, others = ranked(log.room.players).filter(m => m.s !== me), here = others.filter(m => !isIdle(m, log.room.starts, now)), best = log.tug.rival(me, (here.length ? here : others).map(m => m.s), now);
    const share = Math.max(0, Math.min(1, 0.5 + ((sim.fighting ? sim.reel!.pulled : log.tug.of(me, now)) - (best?.pulled ?? 0)) / LEAD / 2));
    this.stage!.tug(share, best?.s ?? 0);
    if (best && best.s !== this.foe()?.s) this.zone.run(() => this.foe.set(log.mate(best.s) ?? null));
    el?.style.setProperty('--share', String(share));
    el?.style.setProperty('--left', String(Math.max(0, (sim.duel.until - sim.time) / DUEL.long)));
  }

  private showClock(): void {
    const left = Math.ceil(this.sim!.left), clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (clock !== this.clock()) this.zone.run(() => { this.clock.set(clock); this.hurry.set(left <= 10); });
  }

  private showGauge(): void {
    const el = this.gauge()?.nativeElement, reel = this.sim?.reel;
    if (!el || !reel) return;
    const box = this.frame().nativeElement.getBoundingClientRect(), at = this.stage!.spot('fish'), wide = el.offsetWidth, high = el.offsetHeight;
    // Beside the fish where there is room, at the edge of the screen on a phone.
    const low = box.height < 480, x = Math.min(box.width - wide - 10, low ? Infinity : Math.max(at.x + 90, box.width * 0.6)), y = low ? 68 : Math.max(108, Math.min(box.height * 0.42 - high / 2, box.height - high - 150));
    el.style.transform = `translate(${x}px, ${y}px)`;
    el.style.setProperty('--tension', String(reel.tension));
    el.style.setProperty('--caught', String(reel.progress));
    el.style.setProperty('--gold', String(reel.goldAt));
    el.classList.toggle('rich', reel.inGold);
    el.classList.toggle('good', reel.inGreen);
    el.classList.toggle('tight', reel.tooTight);
    el.classList.toggle('tug', reel.mood !== 'calm');
    const { spread, left } = this.stage!.ink;
    el.classList.toggle('inked', left > 0);
    if (left > 0) { el.style.setProperty('--spread', String(spread)); el.style.setProperty('--wet', String(left)); }
  }

  // ---------------------------------------------------------------- feedback
  private react(e: FishingEvent): void {
    const a = this.audio, sim = this.sim!;
    switch (e.type) {
      case 'cast': a.cast(); this.learn('cast'); break;
      case 'plop': a.plop(); break;
      case 'nibble': a.nibble(); break;
      case 'bite': a.bite(); navigator.vibrate?.(70); break;
      case 'hooked': a.hook(); this.learn('hook'); this.tricks()?.close(); this.tightFor = 0; this.note.set(null); this.showGreen(); break;
      case 'warn': a.warn(); break;
      case 'tug': a.tug(); navigator.vibrate?.([30, 40, 30]); break;
      case 'tugEnd': if (!sim.reel?.tooTight) this.learn('tug'); break;
      case 'slip': a.slip(); this.say(TEXT.slipped); break;
      case 'landing': a.quiet(); a.leap(e.catch.rare); if (this.lessons.reel) this.learn('gold'); this.learn('reel'); break;
      case 'reveal': {
        const { fish, points, rare, extras, chest } = e.catch;
        if (this.versus()) { const was = this.online.mine()?.ready; this.online.syncMeter(); if (!was && this.online.mine()?.ready) a.charged(); }
        a.land(DOLLS[fish].size, rare);
        if (chest) a.chest();
        if (extras.includes('streak')) a.streak(sim.streak);
        this.streak.set(sim.streak);
        this.note.set(null);
        this.card.set(e.catch);
        this.told.set(`${TEXT.fish[fish]}, ${points} ${TEXT.score}${chest ? `, ${TEXT.chest}` : ''}`);
        this.payOut();
        break;
      }
      case 'duelSoon': a.giant(); break;
      case 'duelStart': a.quiet(); a.duel(); navigator.vibrate?.([60, 50, 90]); this.tricks()?.close(); this.tightFor = 0; this.card.set(null); this.note.set(null); this.showGreen(); break;
      case 'duelEnd': a.quiet(); this.foe.set(null); break;
      case 'back': this.tightFor = 0; this.showGreen(); break;
      case 'tap': a.tap(sim.bother ? sim.bother.taps / sim.bother.need : 1); break;
      case 'chased': a.chased(); navigator.vibrate?.(40); if (e.card === 'seagull') { this.card.update(c => c && { ...c, saved: true }); this.told.set(TEXT.online.saved); } break;
      case 'robbed': a.laugh(); this.card.update(c => c && { ...c, stolen: c.wants }); break;
      case 'escaping': a.quiet(); a.escape(); this.say(e.why === 'missed' ? TEXT.missed : TEXT.escaped); break;
      case 'ready': this.card.set(null); this.dealtAt = performance.now(); break;
      case 'hot': this.hot.set(e.zone); if (sim.time > 1) { a.hot(); this.tell(TEXT.hotNow(TEXT.zones[e.zone])); } break;
      case 'hotSoon': this.tell(TEXT.hotSoon(TEXT.zones[e.zone])); break;
      case 'pick': a.offer(); this.dealtAt = performance.now(); this.offer.set(sim.offer); this.told.set(TEXT.pickNews); break;
      case 'picked': a.pick(); this.offer.set(sim.offer); this.tell(TEXT.onBoard(TEXT.upgrades[e.upgrade][0])); break;
      case 'huntStart': a.hunt(); break;
      case 'huntWon': a.koi(); if (!this.versus()) this.tell(TEXT.koiWon); break;
      case 'huntLost': a.escape(); if (!this.versus()) this.tell(TEXT.koiLost); break;
      case 'hit': if (e.card !== 'ink') a.prank(e.card); break;
      case 'stormStart': a.thunder(); break;
      case 'stormEnd': a.clearing(); break;
      case 'rush': a.rush(); break;
      case 'over': this.end(); break;
    }
  }

  /** The match can end in the same moment as a fish is hooked. Then there is no reel any more. */
  private showGreen(): void { const reel = this.sim?.reel; if (reel) this.green.set(reel.green); }

  private learn(lesson: Lesson): void { this.keep({ lessons: { ...this.lessons, [lesson]: this.lessons[lesson] + 1 } }); }

  private end(): void {
    const sim = this.sim!, { score, landed, bestStreak: streak, koi } = sim, best = score > this.saved().best;
    this.clear();
    this.phase.set('over');
    this.audio.quiet(); this.audio.finish();
    this.score.set(score);
    this.say(TEXT.timeUp);
    if (this.versus()) { this.later(BELL, () => { this.note.set(null); this.toResults(); }); return; }
    if (best) this.keep({ best: score });
    const fish: Result['fish'] = countFish(sim.log);
    if (koi) fish.unshift({ fish: 'koi', n: koi });
    this.later(BELL, () => {
      this.result.set({ score, best, landed, streak, award: awardFor(sim), fish });
      this.screen.set('over');
      this.note.set(null);
      // The heading, not the button: somebody may still be pressing the space bar.
      setTimeout(() => this.frame().nativeElement.querySelector<HTMLElement>('.sheet h2')?.focus({ preventScroll: true }));
    });
  }

  /** For news that can wait a little. */
  private tell(text: string): void { this.queue.push({ text, until: this.sim!.time + NEWS }); }

  protected say(text: string): void {
    const n = ++this.notes;
    this.note.set({ text, n });
    this.told.set(text);
    this.later(1500, () => { if (this.note()?.n === n) this.note.set(null); });
  }

  private later(ms: number, run: () => void): void {
    const t = window.setTimeout(() => { this.timers.delete(t); this.zone.run(run); }, ms);
    this.timers.add(t);
  }

  /** The points fly from the card to the score, which then counts up. */
  private payOut(): void {
    const points = this.sim!.score - this.score();
    this.paying = true;
    this.later(420, () => {
      const el = this.flyer()?.nativeElement, goal = this.purse()?.nativeElement.getBoundingClientRect(), from = this.plus()?.nativeElement.getBoundingClientRect(), box = this.frame().nativeElement.getBoundingClientRect();
      if (!el || !goal || !from) { this.paying = false; this.settle(); return; }
      const x = goal.left + goal.width / 2 - box.left, y = goal.top + goal.height / 2 - box.top, at = { x: from.left + from.width / 2 - box.left, y: from.top + from.height / 2 - box.top };
      el.textContent = `+${points}`;
      el.animate([
        { transform: `translate(${at.x}px, ${at.y}px) translate(-50%, -50%) scale(.9)`, opacity: 0 },
        { transform: `translate(${at.x + 34}px, ${at.y + 18}px) translate(-50%, -50%) scale(1.25)`, opacity: 1, offset: 0.3, easing: 'cubic-bezier(.6, 0, .9, .5)' },
        { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(.7)`, opacity: 1 },
      ], { duration: 640, easing: 'ease-out' });
      this.later(620, () => {
        this.nudge();
        this.paying = false;
        // A seagull may have been quicker.
        this.settle();
      });
    });
  }

  private nudge(): void { this.purse()?.nativeElement.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16, .9)' }, { transform: 'scale(.97, 1.05)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'ease-out' }); }

  /** The counter shows the score of the database, but a fish counts when it is in the boat. */
  private settle(): void {
    const { sim } = this;
    if (sim && !this.paying && sim.phase !== 'landing' && !(sim instanceof OnlineSim && sim.asking)) this.countTo(sim.score);
  }

  /** One by one, but never for longer than most of a second. */
  private countTo(total: number): void {
    const from = this.score(), steps = Math.min(22, total - from), run = ++this.counting;
    if (total < from) { this.score.set(total); return; }
    for (let i = 1; i <= steps; i++) this.later(i * 34, () => { if (run !== this.counting) return; this.score.set(Math.round(from + ((total - from) * i) / steps)); if (i % 3 === 0) this.audio.count(); });
  }

  /** A few words at the moment they are needed, and never again once they are known. */
  private teach(): void {
    const { phase, at, reel, holding, time } = this.sim!, new_ = (l: Lesson): boolean => this.lessons[l] < LEARNED;
    let hint: ReturnType<typeof this.hint> = null;
    if (time < 0) return;
    // "Tap fast!" stands in the same place.
    if (this.sim!.bother) hint = null;
    else if (phase === 'ready' && ((new_('cast') && at > 0.25) || at > HESITATE)) hint = { text: TEXT.hints.cast, tone: 'plain', hold: false };
    else if (phase === 'bite' && (new_('hook') || at > 1)) hint = { text: TEXT.hints.hook, tone: 'now', hold: false };
    else if ((phase === 'reeling' || phase === 'duel') && reel) {
      if (reel.mood !== 'calm' && holding && (new_('tug') || reel.tooTight)) hint = { text: TEXT.hints.tug, tone: 'stop', hold: false };
      else if (this.tightFor > 0.2) hint = { text: TEXT.hints.tight, tone: 'stop', hold: false };
      // The first fish teaches holding. The gold comes with the second one.
      else if (reel.mood === 'calm' && this.lessons.reel && (phase === 'duel' ? this.sim!.at < 2 : new_('gold') && reel.elapsed < 3)) hint = { text: TEXT.hints.gold, tone: 'gold', hold: true };
      else if (reel.mood === 'calm' && !holding && (new_('reel') ? reel.tension < 0.62 : reel.tension < 0.2)) hint = { text: TEXT.hints.reel, tone: 'plain', hold: true };
    }
    if (hint?.text !== this.hint()?.text) this.zone.run(() => this.hint.set(hint));
  }

  // ------------------------------------------------------------------- input
  protected press(e: PointerEvent): void {
    if (e.button > 0 || !this.sim) return;
    e.preventDefault();
    const water = e.currentTarget as HTMLElement, box = this.frame().nativeElement.getBoundingClientRect();
    water.setPointerCapture(e.pointerId);
    water.focus({ preventScroll: true });
    const zone = this.sim.phase === 'ready' ? this.stage!.aim(e.clientX - box.left, e.clientY - box.top) : undefined;
    this.hold(`pointer${e.pointerId}`, zone);
  }
  protected lift(e: PointerEvent): void { this.release(`pointer${e.pointerId}`); }

  /** A sign or a number key: one tap, with nothing left to hold. */
  protected castInto(zone: ZoneId): void {
    if (this.sim?.phase !== 'ready') return;
    this.audio.wake();
    this.stage!.aimAt(zone);
    this.sim.press(zone);
    if (!this.down.size) this.sim.release();
    this.toWater();
  }

  protected choose(upgrade: UpgradeId): void {
    if (performance.now() - this.dealtAt < DEAL || !this.cards()) return;
    this.sim?.choose(upgrade);
    this.toWater();
  }

  private onKey = (e: KeyboardEvent): void => {
    if (this.screen() !== 'playing' || e.ctrlKey || e.metaKey || e.altKey) return;
    const inTricks = /^(Enter|Space)$/.test(e.code) && !!(e.target as HTMLElement | null)?.closest?.('fg-tricks');
    if (this.versus() && !e.repeat && !inTricks && this.zone.run(() => this.tricks()?.key(e.code))) { e.preventDefault(); return; }
    if (e.code === 'Escape') { this.zone.run(() => this.leave()); return; }
    const digit = /^(?:Digit|Numpad)([1-6])$/.exec(e.code);
    if (digit) {
      e.preventDefault();
      const n = Number(digit[1]), card = this.cards()?.[n - 4];
      if (e.repeat) return;
      if (n > 3) { if (card) this.choose(card); } else if (this.sim?.phase === 'ready') this.castInto(ZONE_IDS[n - 1]); else this.hold(e.code);
      return;
    }
    // Other buttons keep their own keys.
    if (!/^(Space|Enter)$/.test(e.code) || (e.target as HTMLElement | null)?.closest?.('button:not(.surface), a, input')) return;
    e.preventDefault();
    if (!e.repeat) this.hold(e.code);
  };
  private onKeyUp = (e: KeyboardEvent): void => this.release(e.code);

  private hold(id: string, zone?: ZoneId): void {
    if (!this.sim) return;
    this.audio.wake();
    this.down.add(id);
    this.sim.press(zone);
  }
  private release(id: string): void { this.down.delete(id); if (!this.down.size) this.sim?.release(); }
  private letGo = (): void => { this.down.clear(); this.sim?.release(); };
  private onHide = (): void => { this.letGo(); this.audio.rest(document.hidden); };
}
