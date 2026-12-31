import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () =>
      import('./pages/home-new/home-new.component').then(m => m.HomeNewComponent),
  },
  {
    path: 'old-portfolio',
    loadComponent: () =>
      import('./portfolio/portfolio.component').then(m => m.PortfolioComponent),
  },
  { path: 'blog', loadComponent: () => import('./pages/blog-list/blog-list.component').then(m => m.BlogListComponent) },
  {
    path: 'og-image',
    loadComponent: () =>
      import('./pages/og-image/og-image.component').then(m => m.OgImageComponent),
  },
  {
    path: 'blog/:slug',
    loadComponent: () =>
      import('./pages/blog-detail/blog-detail.component').then(m => m.BlogDetailComponent),
  },
  {
    path: 'mini-game-blacksmith',
    loadComponent: () =>
      import('./pages/mini-game-blacksmith/mini-game-blacksmith.component').then(m => m.MiniGameBlacksmithComponent),
  },
  {
    path: 'click-the-target-game',
    loadComponent: () =>
      import('./pages/click-the-target-game/click-the-target-game.component').then(m => m.ClickTheTargetGameComponent),
  },
  {
    path: 'pong-game',
    loadComponent: () =>
      import('./pages/pong-game/pong-game.component').then(m => m.PongGameComponent),
  },
  {
    path: 'perfect-harvest-game',
    loadComponent: () =>
      import('./pages/perfect-harvest-game/perfect-harvest-game.component').then(m => m.PerfectHarvestGameComponent),
  },
  {
    path: 'animal-safari-match',
    loadComponent: () =>
      import('./pages/animal-safari-match/animal-safari-match.component').then(m => m.AnimalSafariMatchComponent),
  },
  {
    path: 'color-hide-game',
    loadComponent: () =>
      import('./pages/color-hide-game/color-hide-game.component').then(m => m.ColorHideGameComponent),
  },
  {
    path: 'bubble-reef-game',
    loadComponent: () =>
      import('./pages/bubble-reef-game/bubble-reef-game.component').then(m => m.BubbleReefGameComponent),
  },
  {
    path: 'juragan-kebun-game',
    loadComponent: () =>
      import('./pages/juragan-kebun-game/juragan-kebun-game.component').then(m => m.JuraganKebunGameComponent),
  },
  {
    path: 'mended-sea-game',
    loadComponent: () =>
      import('./pages/mended-sea-game/mended-sea-game.component').then(m => m.MendedSeaGameComponent),
  },
  {
    path: 'fishing-game',
    loadComponent: () =>
      import('./pages/fishing-game/fishing-game.component').then(m => m.FishingGameComponent),
  },
  {
    path: 'event/chloe-1st-birthday',
    loadComponent: () =>
      import('./pages/chloe-birthday/chloe-birthday.component').then(m => m.ChloeBirthdayComponent),
    data: { variant: 'friends' },
  },
  {
    path: 'event/chloe-1st-birthday/family',
    loadComponent: () =>
      import('./pages/chloe-birthday/chloe-birthday.component').then(m => m.ChloeBirthdayComponent),
    data: { variant: 'family' },
  },
];
