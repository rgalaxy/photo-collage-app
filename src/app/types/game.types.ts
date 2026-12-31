export type GameTag = 'single-player' | 'two-player' | 'online' | 'arcade' | 'simulation' | 'strategy' | 'action';

export interface GameItem {
  id: string;
  title: string;
  description: string;
  tags: GameTag[];
  imageUrl: string;
  route: string;
  isComingSoon?: boolean;
}

export const GAMES: GameItem[] = [
  {
    id: 'mini-game-blacksmith',
    title: 'The Forge',
    description: 'A fun and interactive blacksmith simulation game where you craft weapons and armor.',
    tags: ['single-player', 'simulation'],
    imageUrl: '/assets/images/game-covers/blacksmith-cover.webp',
    route: '/mini-game-blacksmith'
  },
  {
    id: 'click-the-target-game',
    title: 'Click The Target',
    description: 'Fast-paced target clicking game with combo system. Test your reflexes and accuracy.',
    tags: ['single-player', 'arcade', 'action'],
    imageUrl: '/assets/images/game-covers/target-cover.webp',
    route: '/click-the-target-game'
  },
  {
    id: 'pong-game',
    title: 'Neon Pong',
    description: 'Classic pong game with modern graphics. Play against a friend or AI opponent.',
    tags: ['two-player', 'arcade'],
    imageUrl: '/assets/images/game-covers/pong-cover.webp',
    route: '/pong-game'
  },
  {
    id: 'perfect-harvest-game',
    title: 'Perfect Harvest',
    description: 'A 3D farming arcade game. Tap crops at peak ripeness, chain Perfects for huge combos, and climb the leaderboard.',
    tags: ['single-player', 'arcade', 'action'],
    imageUrl: '/assets/images/game-covers/perfect-harvest.webp',
    route: '/perfect-harvest-game'
  },
  {
    id: 'animal-safari-match',
    title: 'Animal Safari Match',
    description: 'A gentle 3D memory game for little explorers. Open safari tents, match the animals, collect a parade you keep forever, and open Safari Eggs.',
    tags: ['single-player', 'strategy'],
    imageUrl: '/assets/images/game-covers/animal-safari-cover.png',
    route: '/animal-safari-match'
  },
  {
    id: 'color-hide-game',
    title: 'Color Hide',
    description: 'A 3D colour-perception arcade. A colour blooms then hides — spot the odd shade or re-mix it exactly with a wheel or bars. Chain Perfect Matches and climb the leaderboard.',
    tags: ['single-player', 'arcade'],
    imageUrl: '/assets/images/game-covers/color-hide-cover.webp',
    route: '/color-hide-game'
  },
  {
    id: 'bubble-reef-game',
    title: 'Bubble Reef',
    description: 'A cozy underwater bubble-popper for every age (2-year-olds included). Pop bubbles, rescue cute sea friends into your forever reef, and chase relaxed combos in Bubble Rush.',
    tags: ['single-player', 'arcade'],
    imageUrl: '/assets/images/game-covers/bubble-reef-cover.webp',
    route: '/bubble-reef-game'
  },
  {
    id: 'juragan-kebun-game',
    title: 'Juragan Kebun',
    description: 'Run a terraced Indonesian farm for four days, with a calm evening after each one. Grow shallots, tea, coffee and durian, sell them to buyers as sets for real dishes, and get as rich as you can by sunset.',
    tags: ['single-player', 'simulation', 'strategy'],
    imageUrl: '/assets/images/game-covers/juragan-kebun-cover.webp',
    route: '/juragan-kebun-game'
  },
  {
    id: 'mended-sea-game',
    title: 'The Mended Sea',
    description: 'A five-minute aquarium of living porcelain. Hungry fish crack, gold mends them, and every golden scar makes them worth more. Fight off cast-iron intruders and find out what happens to a koi mended three times.',
    tags: ['single-player', 'simulation', 'action'],
    imageUrl: '/assets/images/game-covers/mended-sea-cover.webp',
    route: '/mended-sea-game'
  },
  {
    id: 'fishing-game',
    title: 'Tiny Tides',
    description: 'Cozy fishing with an otter, alone or online with up to ten players. Cast from your little boat, hold the fish in the gold, and reel in giants before the tide turns.',
    tags: ['single-player', 'online', 'arcade'],
    imageUrl: '/assets/images/game-covers/tiny-tides-cover.webp',
    route: '/fishing-game'
  },
  {
    id: 'snake-game',
    title: 'Snake Game',
    description: 'The timeless snake game with smooth controls and increasing difficulty.',
    tags: ['single-player', 'arcade'],
    imageUrl: 'https://via.placeholder.com/640x360?text=Snake+Game',
    route: '/snake-game',
    isComingSoon: true
  },
  {
    id: 'tetris-blocks',
    title: 'Tetris Blocks',
    description: 'Classic block puzzle game. Clear lines and achieve high scores.',
    tags: ['single-player', 'strategy', 'arcade'],
    imageUrl: 'https://via.placeholder.com/640x360?text=Tetris+Blocks',
    route: '/tetris-blocks',
    isComingSoon: true
  }
];