import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { STREAKS } from '../fishing-data';
import { TEXT } from '../fishing-text';
import { Mate, isIdle, ranked } from './room';

/** The best three and the player, or everybody after a tap. Places slide when they change. */
@Component({
  selector: 'fg-ranks',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="ranks" [class.open]="open()" [style.--rows]="shown()" (click)="open.set(!open())" [attr.aria-expanded]="open()" [attr.aria-label]="spoken()">
      @for (r of rows(); track r.m.s) {
        <span class="row" [class.me]="r.m.s === me()" [class.away]="r.away" [class.out]="r.at < 0" [style.--at]="r.at < 0 ? shown() : r.at" [style.--c]="r.m.c" aria-hidden="true">
          <i>{{ r.place }}</i><span>{{ r.m.name }}</span>
          @if (r.fire) { <svg class="fire" viewBox="-20 -54 40 56"><path d="M0 0C-18 0-20-16-13-26-11-20-8-18-6-18-10-34 2-42 0-52 14-42 20-28 17-16 16-4 8 0 0 0Z" /></svg> }
          @if (r.m.sh) { <svg class="shield" viewBox="-12 -12 24 24"><circle r="9" /><path d="M-5-3Q-3-7 1-7" /></svg> }
          @else if (r.star) { <svg class="star" viewBox="-12 -12 24 24"><path d="M0-10L2.9-3.2 10-2.6 4.6 2.2 6.2 9.2 0 5.4-6.2 9.2-4.6 2.2-10-2.6-2.9-3.2Z" /></svg> }
          <b>{{ r.m.score }}</b>
        </span>
      }
    </button>`,
  styleUrl: './ranks.component.scss',
})
export class RanksComponent {
  mates = input.required<Mate[]>();
  me = input.required<number>();
  starts = input<number | null>(null);
  /** The time of the server, about once a second. */
  now = input.required<number>();
  open = model(false);

  private order = computed(() => ranked(this.mates()));
  protected rows = computed(() => {
    const order = this.order(), all = this.open() || order.length <= 4, now = this.now(), mine = order.findIndex(m => m.s === this.me());
    // In the order of the seats, so that a row keeps its element and can slide.
    return order.map((m, i) => ({ m, place: i + 1, at: all ? i : i < 3 ? i : i === mine ? 3 : -1, away: isIdle(m, this.starts(), now), fire: m.k >= STREAKS[0][0], star: (m.im ?? 0) > now })).sort((a, b) => a.m.s - b.m.s);
  });
  protected shown = computed(() => { const n = this.order().length; return this.open() ? n : Math.min(n, n <= 4 ? n : this.order().findIndex(m => m.s === this.me()) < 3 ? 3 : 4); });
  protected spoken = computed(() => `${TEXT.online.ranking}. ${this.rows().filter(r => r.at >= 0).sort((a, b) => a.at - b.at).map(r => `${r.place} ${r.m.name} ${r.m.score}`).join(', ')}. ${this.open() ? TEXT.online.less : TEXT.online.more}`);
}
