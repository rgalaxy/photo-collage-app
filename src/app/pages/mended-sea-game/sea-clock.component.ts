import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CHAPTERS } from './sea-data';
import { HOUR_SIGNS } from './art/hour-signs';

/** Where the ribs meet (also in the template and the styles), the edges of the paper, and the angles of its sides in degrees. */
const X = 124, Y = 128, OUTER = 118, INNER = 56, LEFT = 156, RIGHT = 24;
const FOLDS = 20;
const SUN_LANE = 105;

const at = (deg: number, r: number): string => { const a = (deg * Math.PI) / 180; return `${(X + Math.cos(a) * r).toFixed(1)} ${(Y - Math.sin(a) * r).toFixed(1)}`; };
const angle = (share: number): number => LEFT + (RIGHT - LEFT) * share;

interface Fold { d: string; hour: number; dark: boolean; from: string }

/** The paper is folded like a real fan: every second fold catches the light, and the edge steps in and out. */
const PAPER: Fold[] = Array.from({ length: FOLDS }, (_, i) => {
  const a = angle(i / FOLDS), b = angle((i + 1) / FOLDS), out = i % 2 ? [OUTER - 2.5, OUTER] : [OUTER, OUTER - 2.5];
  return { d: `M${at(a, INNER)}L${at(a, out[0])}L${at(b, out[1])}L${at(b, INNER)}Z`, hour: Math.floor((i * CHAPTERS.length) / FOLDS), dark: i % 2 === 1, from: `${a - LEFT}deg` };
});
const RIBS = Array.from({ length: FOLDS / 2 - 1 }, (_, i) => { const a = angle((i + 1) / (FOLDS / 2)); return { d: `M${at(a, 0)}L${at(a, INNER + 3)}`, from: `${a - LEFT}deg` }; });
const edge = (r: number): string => `M${at(LEFT, r)}A${r} ${r} 0 0 1 ${at(RIGHT, r)}`;
/** The two lacquered sticks that hold the fan. */
const stick = (deg: number): string => { const a = (deg * Math.PI) / 180, nx = Math.sin(a), ny = Math.cos(a), p = (r: number, w: number): string => `${(X + Math.cos(a) * r + nx * w).toFixed(1)} ${(Y - Math.sin(a) * r + ny * w).toFixed(1)}`; return `M${p(-7, 2)}L${p(OUTER + 1, 3.6)}L${p(OUTER + 1, -3.6)}L${p(-7, -2)}Z`; };

/** Waves along the lower edge: three arcs inside each other, row over row (seigaiha). */
const WAVES = [0, 1].map(row => Array.from({ length: 15 - row }, (_, i) => {
  const a = angle((i + 0.5 + row * 0.5) / 15), r = INNER + 1 + row * 5.5;
  // The time stands in the middle, so the water parts there.
  if (Math.abs(a - 90) < 27) return '';
  return [7, 4.6, 2.2].map(w => { const [px, py] = at(a, r).split(' ').map(Number), t = 90 - a; return `M${px - w * Math.cos((t * Math.PI) / 180)} ${py - w * Math.sin((t * Math.PI) / 180)}A${w} ${w} 0 0 1 ${px + w * Math.cos((t * Math.PI) / 180)} ${py + w * Math.sin((t * Math.PI) / 180)}`; }).join('');
}).join('')).join('');

const ART = {
  outer: edge(OUTER), inner: edge(INNER), sheet: `${edge(OUTER)}L${at(RIGHT, INNER)}A${INNER} ${INNER} 0 0 0 ${at(LEFT, INNER)}Z`,
  left: stick(LEFT), right: stick(RIGHT), span: `${RIGHT - LEFT}deg`, waves: WAVES,
};

/**
 * The clock is a folding fan. Each of its five panels is an hour of the day and
 * takes its colour when that hour comes, while the sun, and at night the moon,
 * crosses the paper from side to side.
 */
@Component({
  selector: 'app-sea-clock',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'timer', '[attr.aria-label]': "clock() + ' left, ' + name()", '[class.hurry]': 'hurry()' },
  template: `
    <svg viewBox="0 0 248 140" aria-hidden="true">
      <defs>
        <radialGradient id="sc-sun" cx=".4" cy=".35"><stop offset="0" stop-color="#f0593a" /><stop offset="1" stop-color="#bf2410" /></radialGradient>
        <linearGradient id="sc-gold" x1="0" x2="1"><stop offset="0" stop-color="#c98318" /><stop offset=".3" stop-color="#ffe49a" /><stop offset=".55" stop-color="#e2a02c" /><stop offset=".8" stop-color="#fff0bd" /><stop offset="1" stop-color="#c98318" /></linearGradient>
        <linearGradient id="sc-wood" x1="0" x2="1"><stop offset="0" stop-color="#7c1a14" /><stop offset=".5" stop-color="#b23323" /><stop offset="1" stop-color="#5f110e" /></linearGradient>
        <clipPath id="sc-paper"><path [attr.d]="art.sheet" /></clipPath>
      </defs>
      @for (r of ribs; track $index) { <path class="rib turn" [attr.d]="r.d" [style.--from]="r.from" /> }
      @for (f of paper; track $index) {
        <g class="turn" [style.--from]="f.from">
          <path class="washi" [attr.d]="f.d" /><path class="tint h{{ f.hour }}" [class.on]="f.hour <= chapter()" [attr.d]="f.d" /><path [class]="f.dark ? 'shade' : 'light'" [attr.d]="f.d" />
        </g>
      }
      <g class="picture" clip-path="url(#sc-paper)">
        <path class="waves" [attr.d]="art.waves" />
        <!-- Bands of golden mist, and gold dust where the night will be. -->
        <g class="mist"><rect x="30" y="76" width="30" height="5.5" rx="2.75" /><rect x="22" y="81.5" width="28" height="5.5" rx="2.75" /><rect x="40" y="87" width="24" height="5.5" rx="2.75" /><rect x="181" y="57" width="27" height="5.5" rx="2.75" /><rect x="189" y="62.5" width="32" height="5.5" rx="2.75" /><rect x="177" y="68" width="24" height="5.5" rx="2.75" /></g>
        <g class="dust"><circle cx="212" cy="66" r="1.5" /><circle cx="222" cy="80" r="1.1" /><circle cx="205" cy="79" r="1" /><circle cx="216" cy="91" r="1.4" /><circle cx="198" cy="89" r="1" /><circle cx="206" cy="99" r="1.2" /></g>
      </g>
      <g class="picture"><path class="rim" [attr.d]="art.outer" /><path class="rim thin" [attr.d]="art.inner" /></g>
      <path class="stick" [attr.d]="art.left" /><path class="stick turn" [style.--from]="art.span" [attr.d]="art.right" />
      <circle class="rivet" cx="124" cy="128" r="4.5" />
      <g class="picture" [attr.transform]="'translate(' + place() + ')'">
        @if (night()) { <circle class="halo" r="12" /><circle class="moon" r="8.5" /><path class="crater" d="M3.5 -7.700A8.5 8.5 0 0 1 3.5 7.700A10 10 0 0 0 3.5 -7.700Z" /> }
        @else { <circle class="halo sunny" r="12" /><circle class="sun" r="8.5" /> }
      </g>
      <text class="time picture" x="124" y="60">{{ clock() }}</text>
    </svg>
    <span class="tag picture" aria-hidden="true">
      @for (c of [{ n: chapter() }]; track c.n) { <svg class="seal" viewBox="0 0 132 132"><rect x="4" y="4" width="124" height="124" rx="22" /><path transform="translate(16 16)" [attr.d]="signs[c.n]" /></svg> }
      <small>{{ name() }}</small>
    </span>
  `,
  styleUrl: './sea-clock.component.scss',
})
export class SeaClockComponent {
  readonly clock = input.required<string>();
  /** How much of the day is over, 0 to 1. */
  readonly share = input.required<number>();
  readonly chapter = input.required<number>();
  readonly hurry = input(false);

  protected readonly name = computed(() => CHAPTERS[this.chapter()]);
  protected readonly night = computed(() => this.chapter() === CHAPTERS.length - 1);
  protected readonly place = computed(() => at(angle(0.045 + 0.91 * this.share()), SUN_LANE));
  protected readonly art = ART;
  protected readonly paper = PAPER;
  protected readonly ribs = RIBS;
  protected readonly signs = HOUR_SIGNS;
}
