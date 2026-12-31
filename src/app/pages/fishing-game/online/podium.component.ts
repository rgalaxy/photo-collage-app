import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { portrait } from '../art/crew';
import { TEXT } from '../fishing-text';
import { awardsFor, rivalry } from './awards';
import type { Results } from './room';
import { StoryComponent } from './story.component';

/** The end: three on the podium, a good word for everybody, and who was after whom. */
@Component({
  selector: 'fg-podium',
  standalone: true,
  imports: [StoryComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="sheet podium" [class.many]="list().length > 5" [style.--half]="half()">
      <h2 tabindex="-1">{{ mine()?.place === 1 ? t.youWin : t.winner(list()[0].name) }}</h2>
      <ol class="top" aria-hidden="true">
        @for (p of top(); track p.s) { <li [class]="'p' + p.place" [style.--n]="3 - p.place"><img [src]="portrait(p.c, p.place === 1 ? 'laugh' : 'smile')" alt="" /><b>{{ p.name }}</b><span>{{ p.score }}</span></li> }
      </ol>
      <ol class="all">
        @for (p of list(); track p.s; let i = $index) {
          <li [class.me]="p.s === results().me" [class.open]="open() === p.s" [style.--n]="i"><button type="button" [attr.aria-expanded]="open() === p.s" (click)="toggle(p.s, $event)"><i>{{ p.place }}</i><img [src]="portrait(p.c)" alt="" /><span class="who"><b>{{ p.name }}</b><em>{{ t.awards[awards().get(p.s)!] }}</em></span><span class="what"><b>{{ p.score }}</b><small>{{ t.fish(p.landed) }}@if (p.w > 1) {, {{ t.wins(p.w) }} }</small></span><svg class="more" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 7.5l5 5 5-5" /></svg></button>
            @if (open() === p.s) { <fg-story [results]="results()" [seat]="p.s" /> }
          </li>
        }
      </ol>
      @if (feud(); as f) { <p class="feud"><b>{{ t.rivalry }}</b><img [src]="portrait(f.a.c, 'laugh')" alt="" /><span>{{ t.rivals(f.a.name, f.n, f.b.name, f.back) }}</span><img [src]="portrait(f.b.c, 'oh')" alt="" /></p> }
      <div class="on">
      @if (wanted()) { <p class="wanted" role="status">{{ t.wants(wanted()) }}</p> }
      <div class="actions"><button class="btn main" type="button" [disabled]="busy()" (click)="again.emit()">{{ results().open ? t.next : t.rematch }}</button><button class="btn" type="button" (click)="leave.emit()">{{ text.leave }}</button></div>
      </div>
    </div>`,
  styleUrl: './podium.component.scss',
})
export class PodiumComponent {
  results = input.required<Results>();
  /** Who has opened the lobby again. */
  wanted = input('');
  busy = input(false);
  again = output<void>();
  leave = output<void>();

  protected readonly text = TEXT;
  protected readonly t = TEXT.online;
  protected readonly portrait = portrait;
  /** Whose match is shown. */
  protected open = signal(0);
  protected toggle(seat: number, e: Event): void {
    this.open.update(s => (s === seat ? 0 : seat));
    // The story may begin below the edge of the screen.
    const row = (e.currentTarget as HTMLElement).parentElement;
    if (this.open()) setTimeout(() => { if (row) row.scrollIntoView({ block: row.offsetHeight > innerHeight * 0.5 ? 'start' : 'nearest', behavior: 'smooth' }); });
  }
  protected half = computed(() => Math.ceil(this.results().players.length / 2));
  protected list = computed(() => this.results().players);
  protected mine = computed(() => this.list().find(p => p.s === this.results().me));
  /** Second, first, third: as they stand. */
  protected top = computed(() => [1, 0, 2].map(i => this.list()[i]).filter(p => !!p));
  protected awards = computed(() => awardsFor(this.list(), this.results().hits));
  protected feud = computed(() => { const r = rivalry(this.results().hits), who = (s: number) => this.list().find(p => p.s === s); if (!r) return null; const a = who(r.by), b = who(r.to); return a && b ? { ...r, a, b } : null; });
}
