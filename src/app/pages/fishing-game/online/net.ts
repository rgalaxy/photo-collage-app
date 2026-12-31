import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { CardId, LOBBY, Minutes, RodId, UpgradeId, ZoneId } from '../fishing-data';
import { Answer, AttackAnswer, CastAnswer, ChooseAnswer, Hello, LandAnswer, Log, No, Offer, Results, RoomEvent, ShooAnswer, View } from './room';

/** 'on' is normal, 'off' means that it is trying again. */
export type LinkState = 'on' | 'off';
export interface NetHooks {
  /** The whole room is known again: at the start, and after a gap. */
  view(view: View): void;
  /** One thing has happened, in the right order. */
  event(e: RoomEvent): void;
  link(state: LinkState): void;
  /** This player is no longer in the room, or plays in another tab. */
  gone(why: 'out' | 'tab'): void;
}

const KEY = 'tiny-tides-key';
/** Pauses before a failed call is tried again, in milliseconds. */
const AGAIN = [250, 700, 1500];
/** A call that takes longer than this has failed. */
const PATIENCE = 6000;
/** Clock samples when joining. */
const SAMPLES = 5;
/** An event that has not arrived so long after its answer is lost, in milliseconds. */
const LATE = 1500;

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms));
const bytes = (n: number): string => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
/** `crypto.randomUUID` does not exist on a page without https, such as a phone that tests on the home network. */
export const uuid = (): string => { const h = bytes(16); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20)}`; };

/** The secret of this browser. With it, a player finds their seat again. It is never shown, and nobody else gets it. */
function secret(): { key: string; old: boolean } {
  try {
    const old = localStorage.getItem(KEY);
    if (old && /^[0-9a-f]{64}$/.test(old)) return { key: old, old: true };
    const key = bytes(32);
    localStorage.setItem(KEY, key);
    return { key, old: false };
  } catch { return { key: bytes(32), old: false }; }
}

/**
 * The line to the database: calls that are safe to repeat, the events of the
 * room in the right order, the clock of the server, and coming back after a
 * lost connection. It uses the one Supabase client of the site.
 */
export class FishingNet {
  log: Log | null = null;
  /** Whether this browser has played online before. */
  readonly known: boolean;
  private key: string;
  private channel: RealtimeChannel | null = null;
  private joined = false;
  private early: RoomEvent[] = [];
  private offset = 0;
  private link: LinkState = 'on';
  private pulse = 0;
  private beats = 0;
  private catching: Promise<void> | null = null;
  private recovering = false;
  private hiddenAt = 0;
  private tab = uuid();
  private tabs: BroadcastChannel | null = null;
  private timers = new Set<number>();

  constructor(private db: SupabaseClient, private hooks: NetHooks) {
    ({ key: this.key, old: this.known } = secret());
    window.addEventListener('online', this.onLine);
    window.addEventListener('offline', this.offLine);
    document.addEventListener('visibilitychange', this.onShow);
    if ('BroadcastChannel' in window) {
      this.tabs = new BroadcastChannel(KEY);
      this.tabs.onmessage = ({ data }) => { if (this.log && data !== this.tab) { this.close(); this.hooks.gone('tab'); } };
    }
  }

  destroy(): void {
    this.close();
    window.removeEventListener('online', this.onLine);
    window.removeEventListener('offline', this.offLine);
    document.removeEventListener('visibilitychange', this.onShow);
    this.tabs?.close();
  }

  /** The time of the server, in milliseconds. */
  now(): number { return Date.now() + this.offset; }

  // ------------------------------------------------------------------- calls
  /** Every action can be sent twice with the same result as once, so all of them may be repeated. */
  private async call<T>(name: string, args: object = {}, tries = AGAIN.length): Promise<Answer<T>> {
    for (let i = 0; ; i++) {
      const { data, error, status } = await this.db.rpc(`fishing_${name}`, { p_key: this.key, ...args }).abortSignal(AbortSignal.timeout(PATIENCE)).then(r => r, e => ({ data: null, error: { message: String(e), code: '' }, status: 0 }));
      if (!error) { const answer = data as Answer<T>; if (answer.ok && answer.n) this.expect(answer.n); return answer; }
      // The functions are not in this database (yet).
      if (error.code === 'PGRST202' || status === 404) return { ok: false, why: 'missing' };
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) { console.error(`Tiny Tides, ${name}:`, error.message); return { ok: false, why: 'error' }; }
      if (this.log) this.lost();
      if (i >= tries) return { ok: false, why: 'offline' };
      await sleep(AGAIN[i]);
    }
  }

  hello(name?: string): Promise<Hello> { return this.call('hello', name === undefined ? {} : { p_name: name }); }
  quick(): Promise<Answer<View>> { return this.enter(this.call<View>('quick_match')); }
  create(): Promise<Answer<View>> { return this.enter(this.call<View>('create_room')); }
  join(code: string): Promise<Answer<View>> { return this.enter(this.call<View>('join_code', { p_code: code })); }
  back(): Promise<Answer<View>> { return this.enter(this.call<View>('back')); }
  rematch(): Promise<Answer<View>> { return this.enter(this.call<View>('rematch')); }
  /** A room that is already known, from `hello`. */
  resume(view: View): Promise<Answer<View>> { return this.enter(Promise.resolve(view)); }
  options(minutes: Minutes, sabotage: boolean): Promise<Answer<object>> { return this.call('options', { p_minutes: minutes, p_sabotage: sabotage }); }
  start(): Promise<Answer<object>> { return this.call('start'); }
  /** For the next match. */
  rod(rod: RodId): Promise<Answer<object>> { return this.call('rod', { p_rod: rod }); }
  async leave(): Promise<void> { this.close(); await this.call('leave', {}, 1); }

  cast(zone: ZoneId): Promise<CastAnswer> { return this.call('cast', { p_zone: zone, p_request: uuid() }); }
  async land(cast: string, quality: number): Promise<LandAnswer> { const r: LandAnswer = await this.call('land', { p_cast: cast, p_quality: quality }); if (r.ok) this.fill(r); return r; }
  async attack(card: CardId, target: number | null): Promise<AttackAnswer> { const r: AttackAnswer = await this.call('sabotage', { p_card: card, p_target: target, p_request: uuid() }); if (r.ok) this.fill(r); return r; }
  private fill({ charge, ready, need }: { charge: number; ready: boolean; need: number }): void { if (this.log) this.log.me = { ...this.log.me, charge, ready, need }; }
  offers(): Promise<Answer<{ offers: Offer[] }>> { return this.call('offers'); }
  choose(pick: number, upgrade: UpgradeId): Promise<ChooseAnswer> { return this.call('choose', { p_pick: pick, p_upgrade: upgrade }); }
  /** What happened to the seagull that wanted this fish. */
  shoo(cast: string, away: boolean): Promise<ShooAnswer> { return this.call('shoo', { p_cast: cast, p_away: away }); }
  /** How much was pulled so far in the duel. The next report is on its way soon, so only the last one is worth repeating. */
  pull(pulled: number, done: boolean): Promise<Answer<object>> { return this.call('pull', { p_pulled: Math.round(pulled * 100) / 100, p_done: done }, done ? AGAIN.length : 0); }
  results(): Promise<Answer<Results>> { return this.call('results'); }

  // -------------------------------------------------------------------- room
  private async enter(asked: Promise<Answer<View>> | Answer<View>): Promise<Answer<View>> {
    const view = await asked;
    if (!view.ok) return view;
    // The answer is on its way for half of the time, so this is only a first guess.
    if (!this.log) { this.offset = view.now - Date.now(); void this.setClock(SAMPLES); }
    const same = this.log && this.channel?.topic === `realtime:${view.channel}`;
    if (same) this.log!.load(view); else { this.close(); this.log = new Log(view); this.tabs?.postMessage(this.tab); }
    this.hooks.view(view);
    if (!same) { this.listen(view.channel); this.pulse = window.setInterval(() => void this.beat(), LOBBY.beat * 1000); }
    return view;
  }

  /** Stops listening. The player keeps their seat. */
  close(): void {
    clearInterval(this.pulse);
    this.timers.forEach(t => clearTimeout(t)); this.timers.clear();
    this.hangUp();
    this.log = null; this.early = []; this.recovering = false; this.link = 'on';
  }
  private hangUp(): void { const old = this.channel; this.channel = null; this.joined = false; if (old) void this.db.removeChannel(old); }

  private listen(topic: string): void {
    this.hangUp();
    const channel = this.db.channel(topic, { config: { private: true } });
    this.channel = channel;
    channel.on('broadcast', { event: '*' }, ({ event, payload }) => { if (channel === this.channel) this.receive({ event, ...payload } as RoomEvent); });
    channel.subscribe(status => {
      if (channel !== this.channel) return;
      this.joined = status === 'SUBSCRIBED';
      // Something may have happened before we could hear it.
      if (this.joined) { void this.catchUp(); this.later(LATE, () => void this.catchUp()); } else this.lost();
    });
  }

  private receive(e: RoomEvent): void {
    const { log } = this;
    if (!log || e.n <= log.n || this.early.some(o => o.n === e.n)) return;
    this.early.push(e);
    this.early.sort((a, b) => a.n - b.n);
    this.drain();
    // One is missing. It may only be late.
    if (this.early.length) this.later(400, () => { if (this.early.length) void this.catchUp(); });
  }
  private drain(): void {
    while (this.log && this.early.length && this.early[0].n <= this.log.n + 1) {
      const e = this.early.shift()!;
      if (e.n <= this.log.n) continue;
      this.log.add(e);
      this.hooks.event(e);
    }
  }
  /** Our own action has this number. When its event stays away, the line is broken without saying so. */
  private expect(n: number): void { this.later(LATE, () => { if (this.log && this.log.n < n) void this.catchUp(); }); }

  /** Asks for the whole room once. Several reasons at the same time are one question. */
  private catchUp(): Promise<void> { return (this.catching ??= this.ask().finally(() => { this.catching = null; })); }
  private async ask(): Promise<void> {
    const before = this.log;
    if (!before) return;
    const view = await this.call<View>('state');
    if (this.log !== before) return;
    if (!view.ok) { if (view.why === 'out') { this.close(); this.hooks.gone('out'); } return; }
    if (view.n > before.n || view.room.round !== before.room.round) { before.load(view); this.hooks.view(view); }
    this.early = this.early.filter(e => e.n > before.n);
    this.drain();
    if (this.early.length) { this.early.forEach(e => { before.add(e); this.hooks.event(e); }); this.early = []; }
    if (this.joined) this.found();
  }

  private async beat(): Promise<void> {
    const { log } = this;
    if (!log || document.hidden) return;
    const playing = log.room.starts !== null && this.now() > log.room.starts;
    if (playing && this.beats++ % 2) return;
    const r = await this.call<{ now: number }>('beat', {}, 1);
    if (this.log !== log) return;
    if (r.ok) { if (r.n! > log.n) this.later(LATE, () => { if (this.log === log && r.n! > log.n) void this.catchUp(); }); }
    else if ((r as No).why === 'out') { this.close(); this.hooks.gone('out'); }
  }

  // -------------------------------------------------------- lost and found
  private onLine = (): void => { if (this.log) void this.recover(); };
  private offLine = (): void => { if (this.log) this.lost(); };
  /** A phone that wakes up has often lost its line without knowing it. */
  private onShow = (): void => {
    if (document.hidden) { this.hiddenAt = Date.now(); return; }
    if (this.log && Date.now() - this.hiddenAt > 4000) { this.joined = false; void this.recover(); }
  };

  private lost(): void { if (this.link === 'on') { this.link = 'off'; this.hooks.link('off'); } void this.recover(); }
  private found(): void { if (this.link === 'off') { this.link = 'on'; this.hooks.link('on'); } }

  /** Tries until the room is back. */
  private async recover(): Promise<void> {
    if (this.recovering) return;
    this.recovering = true;
    const { log } = this;
    for (let i = 0; log && this.log === log; i++) {
      // The state comes first, because it is there at once. The channel needs a moment longer.
      if (navigator.onLine !== false) {
        if (!this.joined && this.channel) this.listen(this.channel.topic.replace(/^realtime:/, ''));
        await this.catchUp();
        for (let w = 0; w < 25 && !this.joined && this.log === log; w++) await sleep(100);
        if (this.joined) { void this.setClock(3); await this.catchUp(); break; }
      }
      await sleep(Math.min(3000, 500 + i * 500));
    }
    this.recovering = false;
  }

  /** The sample with the shortest way is the best one. */
  private async setClock(samples: number): Promise<void> {
    let best = Infinity;
    for (let i = 0; i < samples; i++) {
      const from = Date.now(), { data } = await this.db.rpc('fishing_time').then(r => r, () => ({ data: null })), way = Date.now() - from;
      if (typeof data === 'number' && way < best) { best = way; this.offset = data - (from + way / 2); }
    }
  }

  private later(ms: number, run: () => void): void { const t = window.setTimeout(() => { this.timers.delete(t); run(); }, ms); this.timers.add(t); }
}
