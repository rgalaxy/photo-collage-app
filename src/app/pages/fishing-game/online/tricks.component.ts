import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { CARD_PICTURES, portrait } from '../art/crew';
import { CARDS, CardId, SABOTAGE } from '../fishing-data';
import { TEXT } from '../fishing-text';
import { Mine, Room, bestTarget, ranked, safeFrom } from './room';

/** The sabotage button with its meter, and the cards. The leader is picked already, so three taps are enough. */
@Component({
  selector: 'fg-tricks',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tricks.component.html',
  styleUrl: './tricks.component.scss',
})
export class TricksComponent {
  room = input.required<Room>();
  mine = input.required<Mine>();
  now = input.required<number>();
  /** The hint, the first times. */
  taught = input(true);
  use = output<{ card: CardId; target: number | null }>();
  /** A tap on a full meter in the first seconds of the match. */
  early = output<void>();

  protected readonly t = TEXT.online;
  protected readonly hintText = TEXT.hints.sabotage;
  protected readonly list = CARDS;
  protected readonly pictures = CARD_PICTURES;
  protected readonly portrait = portrait;
  readonly open = signal(false);
  protected card = signal<CardId | null>(null);
  private chosen = signal<number | null>(null);

  protected may = computed(() => this.mine().ready && this.now() >= (this.room().starts ?? 0) + SABOTAGE.from * 1000);
  protected pips = computed(() => Array.from({ length: this.mine().need }, (_, i) => this.mine().ready || i < this.mine().charge));
  protected targets = computed(() => ranked(this.room().players).filter(m => m.s !== this.mine().s && !m.gone).map(m => ({ m, safe: safeFrom(m, this.room(), this.now()) })));
  /** The chosen one, for as long as they can be reached. */
  protected target = computed(() => this.targets().find(t => t.m.s === this.chosen() && !t.safe)?.m ?? bestTarget(this.mine().s, this.room(), this.now()));
  protected mayShield = computed(() => !this.room().players.find(m => m.s === this.mine().s)?.sh);

  toggle(): void { if (this.open()) this.close(); else if (this.may()) { this.open.set(true); this.card.set(null); this.chosen.set(null); } else if (this.mine().ready) this.early.emit(); }
  close(): void { this.open.set(false); this.card.set(null); }
  protected pick(card: CardId): void { if (card !== 'shield' || this.mayShield()) this.card.set(card); }
  protected aim(seat: number): void { this.chosen.set(seat); }
  protected send(): void {
    const card = this.card(), target = card === 'shield' ? null : this.target()?.s;
    if (!card || target === undefined) return;
    this.use.emit({ card, target });
    this.close();
  }

  /** Q opens and closes, numbers pick, the arrows change the target, Enter sends. True when the key was for this. */
  key(code: string): boolean {
    if (code === 'KeyQ') { this.toggle(); return true; }
    if (!this.open()) return false;
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (digit) { const card = this.list[Number(digit[1]) - 1]; if (card) this.pick(card); return true; }
    if (code === 'Escape') { this.close(); return true; }
    if (code === 'Enter' || code === 'NumpadEnter') { this.send(); return true; }
    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      const free = this.targets().filter(t => !t.safe), i = free.findIndex(t => t.m.s === this.target()?.s);
      if (free.length) this.chosen.set(free[(i + (code === 'ArrowRight' ? 1 : free.length - 1)) % free.length].m.s);
      return true;
    }
    return false;
  }
}
