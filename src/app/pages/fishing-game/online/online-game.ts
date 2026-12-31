import type { SupabaseClient } from '@supabase/supabase-js';
import { computed, signal } from '@angular/core';
import { CardId, Minutes, RodId } from '../fishing-data';
import { TEXT } from '../fishing-text';
import { FishingNet } from './net';
import { Answer, AttackAnswer, Mine, No, Results, Room, RoomEvent, View } from './room';

export interface OnlineHooks {
  /** In a room: for the first time, or again after a gap. */
  view(): void;
  event(e: RoomEvent): void;
  /** Not in the room any more. */
  gone(): void;
}

/** Seconds without the server until the page says so in big letters, and until it says so at all. */
const LOST = 10, SLOW = 0.7;
/** Somebody who waits this long alone gets something else to do, in seconds. */
const BORED = 15;

/** What the page has to know about playing with others. The match itself is an OnlineSim. */
export class OnlineGame {
  readonly room = signal<Room | null>(null);
  readonly mine = signal<Mine | null>(null);
  /** The time of the server, twice a second. */
  readonly now = signal(0);
  readonly busy = signal(false);
  readonly notice = signal('');
  readonly nameProblem = signal('');
  /** There is a match that this player has left, and that is still going on. */
  readonly back = signal(false);
  readonly link = signal<'on' | 'slow' | 'lost'>('on');
  readonly elsewhere = signal(false);
  readonly results = signal<Results | null>(null);
  readonly wanted = signal('');
  readonly count = computed(() => { const starts = this.room()?.starts; return starts ? Math.max(0, Math.ceil((starts - this.now()) / 1000)) : null; });
  readonly alone = computed(() => this.room()?.players.length === 1);
  readonly bored = signal(false);

  readonly net: FishingNet;
  private offAt = 0;
  private aloneAt = 0;
  private greeted = false;

  constructor(db: SupabaseClient, private hooks: OnlineHooks, private inZone: <T>(run: () => T) => T) {
    this.net = new FishingNet(db, {
      view: () => inZone(() => { this.sync(); this.hooks.view(); }),
      event: e => inZone(() => { this.sync(); this.hooks.event(e); }),
      link: state => { this.offAt = state === 'off' ? Date.now() : 0; if (state === 'on') inZone(() => this.link.set('on')); },
      gone: why => inZone(() => { this.forget(); if (why === 'tab') this.elsewhere.set(true); else this.notice.set(TEXT.online.away); this.hooks.gone(); }),
    });
  }
  /** A seat in a lobby is free again at once. In a match it is kept, for the way back. */
  destroy(): void { const room = this.room(); if (room && !room.starts) void this.net.leave(); this.net.destroy(); }

  /** Takes over what the network knows. The meter waits until the fish is in the boat. */
  sync(): void {
    const { log } = this.net;
    this.room.set(log?.room ?? null);
    if (!this.mine() || this.mine()!.s !== log?.me.s || !log) this.mine.set(log?.me ?? null);
    this.now.set(this.net.now());
  }
  syncMeter(): void { this.mine.set(this.net.log?.me ?? null); }
  private forget(): void { this.room.set(null); this.mine.set(null); this.results.set(null); this.wanted.set(''); this.link.set('on'); this.offAt = 0; this.busy.set(false); }

  /** With every picture. It only wakes Angular when something changes. */
  tick(): void {
    const now = this.net.now(), room = this.room();
    if (room && Math.floor(now / 500) !== Math.floor(this.now() / 500)) this.inZone(() => this.now.set(now));
    const off = this.offAt ? (Date.now() - this.offAt) / 1000 : 0, link = off > LOST ? 'lost' : off > SLOW ? 'slow' : 'on';
    if (link !== this.link() && room) this.inZone(() => this.link.set(link));
    if (!room || room.players.length > 1) this.aloneAt = 0; else this.aloneAt ||= now;
    const bored = !!this.aloneAt && now - this.aloneAt > BORED * 1000;
    if (bored !== this.bored()) this.inZone(() => this.bored.set(bored));
  }

  // ----------------------------------------------------------- in and out
  /** Looks whether this browser has a match to go back to. Does nothing for somebody who has never played online. */
  async look(): Promise<void> {
    if (!this.net.known) return;
    const r = await this.net.hello();
    if (!r.ok) return;
    this.greeted = true;
    if (r.state) await this.net.resume(r.state); else this.back.set(!!r.back);
  }
  quick(): Promise<boolean> { return this.enter(() => this.net.quick()); }
  make(): Promise<boolean> { return this.enter(() => this.net.create()); }
  join(code: string): Promise<boolean> { return this.enter(() => this.net.join(code)); }
  comeBack(): Promise<boolean> { return this.enter(async () => { const r = await this.net.hello(); return r.ok && r.state ? this.net.resume(r.state) : this.net.back(); }); }
  rematch(): Promise<boolean> { return this.enter(() => this.net.rematch()); }

  private async enter(way: () => Promise<Answer<View>>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true); this.notice.set(''); this.elsewhere.set(false);
    let r: Answer<unknown> = { ok: true };
    if (!this.greeted) { r = await this.net.hello(); this.greeted = r.ok; }
    if (r.ok) r = await way();
    this.inZone(() => {
      this.busy.set(false); this.back.set(false);
      if (r.ok) { this.results.set(null); this.wanted.set(''); this.syncMeter(); } else this.notice.set(this.explain(r));
    });
    return r.ok;
  }
  private explain({ why, ends, now }: No): string {
    const t = TEXT.online;
    switch (why) {
      case 'missing': return t.closed;
      case 'offline': return t.offline;
      case 'busy': return t.full;
      case 'code': return t.wrongCode;
      case 'full': return t.roomFull;
      case 'ended': case 'over': case 'out': return t.roomEnded;
      case 'running': return t.roomBusy(Math.max(1, Math.ceil(((ends ?? 0) - (now ?? 0)) / 60_000)));
      default: return t.problem;
    }
  }

  async leave(): Promise<void> {
    const room = this.room(), running = !!room?.starts && !!room.ends && this.net.now() > room.starts && this.net.now() < room.ends;
    this.forget();
    this.back.set(running);
    await this.net.leave();
  }

  // ------------------------------------------------------------- the lobby
  async rename(name: string): Promise<void> { const r = await this.net.hello(name); this.nameProblem.set(r.ok ? '' : r.why === 'name' ? TEXT.online.noName : TEXT.online.problem); }
  options({ minutes, sabotage }: { minutes: Minutes; sabotage: boolean }): void { void this.net.options(minutes, sabotage); }
  start(): void { void this.net.start(); }
  /** The database remembers it, also for the next room. Somebody who has never been online is asked when they enter one. */
  rod(rod: RodId): void { if (this.greeted) void this.net.rod(rod); }

  // ------------------------------------------------------------- the match
  async attack(card: CardId, target: number | null): Promise<AttackAnswer> { const r = await this.net.attack(card, target); this.inZone(() => this.syncMeter()); return r; }

  /** Asks until the last fish is counted. False when the others have started again in the meantime. */
  async tally(still: () => boolean): Promise<boolean> {
    while (still()) {
      const r = await this.net.results();
      if (r.ok) { this.inZone(() => this.results.set(r)); return true; }
      if (r.why === 'again' || r.why === 'out') return false;
      await new Promise(done => setTimeout(done, Math.min(3000, r.wait ?? 1200) + 60));
    }
    return true;
  }
}
