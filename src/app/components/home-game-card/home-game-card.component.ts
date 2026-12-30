import { Component, EventEmitter, HostListener, Input, Output, ChangeDetectionStrategy } from '@angular/core';

import { GameItem } from '../../types/game.types';
import { TiltDirective } from '../../shared/directives/tilt.directive';

@Component({
  selector: 'app-home-game-card',
  standalone: true,
  imports: [TiltDirective],
  templateUrl: './home-game-card.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./home-game-card.component.scss']
})
export class HomeGameCardComponent {
  @Input() game!: GameItem;
  @Input() tabindex = -1;
  @Output() cardClick = new EventEmitter<GameItem>();
  @Output() cardKeydown = new EventEmitter<{ game: GameItem; event: KeyboardEvent }>();

  /** Card-sized covers made by generate-game-covers.js from the original in `imageUrl`. */
  get coverSrcset(): string {
    const base = this.game.imageUrl.replace(/\.\w+$/, '');
    return `${base}-480.webp 480w, ${base}-760.webp 760w`;
  }

  /** "1P · arcade · action": short enough for the two-column phone grid. */
  get tagLine(): string {
    return this.game.tags
      .map(tag => (tag === 'single-player' ? '1P' : tag === 'two-player' ? '2P' : tag))
      .join(' · ');
  }

  /** No generated sizes for this cover yet: use the original. */
  onCoverError(event: Event): void {
    (event.target as HTMLImageElement).removeAttribute('srcset');
  }

  onCardClick(): void {
    if (!this.game.isComingSoon) {
      this.cardClick.emit(this.game);
    }
  }

  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.game.isComingSoon && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      this.cardClick.emit(this.game);
    } else if (!this.game.isComingSoon) {
      this.cardKeydown.emit({ game: this.game, event });
    }
  }
}
