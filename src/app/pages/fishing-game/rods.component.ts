import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, inject, input, output, signal } from '@angular/core';
import { ROD_PICTURES } from './art/rods';
import { ROD_IDS, RodId } from './fishing-data';
import { TEXT } from './fishing-text';

/** The three rods, each with one thing it is good at and one it is not. Where there is little room, they stay folded until they are asked for. */
@Component({
  selector: 'fg-rods',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (folded() && !open()) {
      <button class="pill" type="button" aria-expanded="false" [attr.aria-label]="t.now(t.names[rod()][0])" (click)="unfold()"><img [src]="pictures[rod()]" alt="" /><b>{{ t.full(t.names[rod()][0]) }}</b><small>{{ t.change }}</small></button>
    } @else {
      <div class="rods" role="radiogroup" [attr.aria-label]="t.title" (keydown.escape)="fold($event)">
        @for (r of ids; track r) {
          <button class="rod" type="button" role="radio" [attr.aria-checked]="r === rod()" [attr.aria-label]="t.say(t.names[r])" (click)="choose(r)">
            <img [src]="pictures[r]" alt="" /><strong>{{ t.names[r][0] }}</strong><span class="good">{{ t.names[r][1] }}</span><span class="bad">{{ t.names[r][2] }}</span>
          </button>
        }
      </div>
    }
  `,
  styleUrl: './rods.component.scss',
})
export class RodsComponent {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private injector = inject(Injector);
  rod = input.required<RodId>();
  folded = input(false);
  pick = output<RodId>();
  protected readonly t = TEXT.rods;
  protected readonly ids = ROD_IDS;
  protected readonly pictures = ROD_PICTURES;
  protected open = signal(false);

  protected unfold(): void { this.open.set(true); this.focus('[aria-checked="true"]'); }
  protected fold(e: Event): void { if (!this.folded()) return; e.stopPropagation(); this.open.set(false); this.focus('.pill'); }
  protected choose(rod: RodId): void { this.pick.emit(rod); if (this.folded()) { this.open.set(false); this.focus('.pill'); } }
  /** After the next picture, because until then the cards or the button are not there. */
  private focus(what: string): void { afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(what)?.focus({ preventScroll: true }), { injector: this.injector }); }
}
