import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { CARD_PICTURES, portrait } from '../art/crew';
import { CHEST_PICTURE, UPGRADE_PICTURES } from '../art/extras';
import { FISH_PICTURES } from '../art/fish';
import { GIANT_PICTURE } from '../art/giant';
import { TEXT } from '../fishing-text';
import type { Results } from './room';
import { Source, TrickLine, storyOf } from './story';

/** How somebody played: where the points came from, every fish on a line of time, and the tricks. */
@Component({
  selector: 'fg-story',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (story(); as s) {
      <ul class="chips sums">@for (x of s.sums; track x.from) { <li class="{{ x.from }}"><img [src]="icons[x.from]" alt="" />{{ t.sums[x.from] }} <b>{{ signed(x.n, x.from) }}</b></li> }</ul>
      @if (s.bars.length) {
        <div class="chart" aria-hidden="true">
          <div class="plot">
            @for (b of s.bands; track $index) { <span class="band {{ b.what }}" [style.left.%]="b.from * 100" [style.width.%]="b.long * 100" [title]="t.bands[b.what]">@switch (b.what) { @case ('hunt') { <img [src]="fish.koi" alt="" /> } @case ('duel') { <img [src]="icons.giant" alt="" /> } @case ('storm') { <svg viewBox="0 0 24 20"><path d="M6 12a4 4 0 0 1 .6-8 6 6 0 0 1 11 1.4A3.6 3.6 0 0 1 18 12ZM8 15l-1.4 3.4M13 15l-1.4 3.4M18 15l-1.4 3.4" /></svg> } @default { <em>×2</em> } }</span> }
            @for (b of s.bars; track $index) { <i class="bar" [style.left.%]="b.at * 100" [style.height.%]="b.high * 100" [title]="t.caught(clock(b.second), text.fish[b.fish], b.points)">@if (b.gone) { <u [style.height.%]="b.gone * 100"></u> } @if (b.best) { <b>{{ b.points }}</b> }</i> }
          </div>
          <div class="marks">@for (m of s.marks; track m.minute) { <small [style.left.%]="m.at * 100">{{ m.minute }}:00</small> }</div>
        </div>
        <ol class="sr">@for (b of s.bars; track $index) { <li>{{ t.caught(clock(b.second), text.fish[b.fish], b.points) }}</li> }</ol>
        <ul class="haul">@for (f of s.fish; track f.fish) { <li><img [src]="fish[f.fish]" [alt]="text.fish[f.fish]" [title]="text.fish[f.fish]" />×{{ f.n }}</li> }</ul>
      }
      <p class="facts">@for (f of facts(); track f) { <span>{{ f }}</span> } @for (u of player().up; track u) { <img [src]="gifts[u]" [alt]="text.upgrades[u][0]" [title]="text.upgrades[u][0]" /> }</p>
      @for (side of [{ name: t.sent, list: s.sent }, { name: t.got, list: s.got }]; track side.name) {
        @if (side.list.length) { <div class="tricks"><b>{{ side.name }}</b><ul class="chips">@for (x of side.list; track $index) { <li [class]="x.end"><img [src]="cards[x.card]" [alt]="net.cards[x.card][0]" [title]="net.cards[x.card][0]" />@if (x.who; as w) { <img class="face" [src]="portrait(w.c)" alt="" />{{ w.name }} } @if (x.n > 1) { ×{{ x.n }} } @if (ended(x); as e) { <b>{{ e }}</b> }</li> }</ul></div> }
      }
    }`,
  styleUrl: './story.component.scss',
})
export class StoryComponent {
  results = input.required<Results>();
  seat = input.required<number>();

  protected readonly text = TEXT;
  protected readonly net = TEXT.online;
  protected readonly t = TEXT.online.story;
  protected readonly fish = FISH_PICTURES;
  protected readonly gifts = UPGRADE_PICTURES;
  protected readonly cards = CARD_PICTURES;
  protected readonly portrait = portrait;
  protected readonly icons: Record<Source, string> = { fish: FISH_PICTURES.mackerel, giant: GIANT_PICTURE, koi: FISH_PICTURES.koi, chest: CHEST_PICTURE, loot: CARD_PICTURES.seagull, robbed: CARD_PICTURES.seagull };

  protected story = computed(() => storyOf(this.results(), this.seat()));
  protected player = computed(() => this.results().players.find(p => p.s === this.seat())!);
  protected facts = computed(() => { const { best, clean, lost, landed } = this.player(), t = this.t; return [...(landed ? [t.clean(Math.round(clean * 100))] : []), ...(best > 1 ? [TEXT.overStreak(best)] : []), ...(lost ? [t.lost(lost)] : [])]; });
  protected clock = (s: number): string => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  protected signed = (n: number, from: Source): string => (from === 'fish' ? `${n}` : n < 0 ? `−${-n}` : `+${n}`);
  protected ended = ({ end, points }: TrickLine): string => (end === 'points' ? (points < 0 ? `−${-points}` : `+${points}`) : end ? this.t.ends[end] : '');
}
