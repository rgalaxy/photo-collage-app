import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { portrait } from '../art/crew';
import { ROD_PICTURES } from '../art/rods';
import { LENGTHS, LOBBY, Minutes, RodId } from '../fishing-data';
import { TEXT } from '../fishing-text';
import { RodsComponent } from '../rods.component';
import type { Room } from './room';

/** Everybody who waits, and what the match will be like. */
@Component({
  selector: 'fg-lobby',
  standalone: true,
  imports: [RodsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lobby.component.html',
  styleUrl: './lobby.component.scss',
})
export class LobbyComponent {
  room = input.required<Room>();
  me = input.required<number>();
  /** Seconds until the start, or null. */
  count = input<number | null>(null);
  /** Whether it is time to offer something else to do. */
  bored = input(false);
  relaxed = input(false);
  rod = input.required<RodId>();
  /** What was wrong with the new name. */
  problem = input('');
  options = output<{ minutes: Minutes; sabotage: boolean }>();
  start = output<void>();
  leave = output<void>();
  practice = output<void>();
  rename = output<string>();
  relax = output<boolean>();
  pickRod = output<RodId>();

  protected readonly text = TEXT;
  protected readonly t = TEXT.online;
  protected readonly lengths = LENGTHS;
  protected readonly portrait = portrait;
  protected readonly rodPictures = ROD_PICTURES;
  protected editing = signal(false);
  protected copied = signal(false);
  protected hosting = computed(() => !this.room().open && this.room().host === this.me());
  protected hostName = computed(() => this.room().players.find(p => p.s === this.room().host)?.name ?? '');
  protected ready = computed(() => this.room().players.length >= LOBBY.least);
  protected title = computed(() => { const n = this.count(); return n !== null ? this.t.startsIn(n) : this.room().open ? this.t.looking : this.hosting() ? this.t.yourRoom : this.t.hisRoom(this.hostName()); });
  protected link = computed(() => `${location.origin}/fishing-game?room=${this.room().code}`);
  protected readonly canShare = typeof navigator !== 'undefined' && !!navigator.share;

  protected async copy(field: HTMLInputElement): Promise<void> {
    try { await navigator.clipboard.writeText(this.link()); } catch {
      // Without https there is no clipboard, but the old way still works.
      field.select(); document.execCommand('copy'); field.blur();
    }
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1600);
  }
  protected share(): void { void navigator.share({ title: TEXT.online.yourRoom, url: this.link() }).catch(() => { /* They changed their mind. */ }); }
  protected save(name: string): void { this.editing.set(false); if (name.trim() && name.trim() !== this.room().players.find(p => p.s === this.me())?.name) this.rename.emit(name.trim()); }
}
