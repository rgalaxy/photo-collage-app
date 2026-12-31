import { CHEST, CardId, FishId, HOT_BONUS, HUNT, LOBBY, RUSH_TIMES, SABOTAGE, RodId, Stock, UpgradeId, ZoneId } from './fishing-data';
import type { Award, Extra } from './fishing-sim';
import type { OnlineAward } from './online/awards';
import type { Source } from './online/story';

const percent = (part: number): string => `+${Math.round(part * 100)}%`;

/** Every word the player can read or hear. One file, so another language is one more file. */
export const TEXT = {
  tagline: 'Cast, hook, reel. Alone or with nine others.',
  play: 'Practice',
  playNote: '3 min',
  again: 'Fish again',
  leave: 'Home',
  loading: 'Filling the bay',
  broken: 'The bay could not be drawn in this browser. Try a recent version of Chrome, Edge, Firefox or Safari.',
  best: 'Your best',
  relaxed: 'Relaxed Mode',
  relaxedNote: 'more time, same points',
  sound: 'Sound',
  music: 'Music',
  effects: 'Effects',
  score: 'Points',
  timeLeft: 'Time left',
  soundOn: 'Turn sound on',
  soundOff: 'Turn sound off',
  quit: 'Stop fishing',

  /** At most five words each, shown where and when they are needed. */
  hints: { cast: 'Tap the water', hook: 'Tap now!', reel: 'Hold to reel', gold: 'Follow the gold!', tug: 'Let go!', tight: 'Too tight! Let go', sabotage: 'Sabotage a rival!', shoo: 'Tap fast!' },

  /** What the bay does when it is pressed, for screen readers. */
  act: { ready: 'Cast. Keys 1, 2 and 3 choose the water', wait: 'Waiting for a bite', bite: 'Bite! Hook the fish', reel: 'Hold to reel in, let go when the fish tugs', reveal: 'Continue', shoo: 'Tap fast to drive it away' },

  zones: { shallows: 'Shallows', reef: 'Reef', deep: 'Deep' } as Record<ZoneId, string>,
  zoneNotes: { shallows: 'small fish, quick bites', reef: 'medium fish', deep: 'big fish, long waits' } as Record<ZoneId, string>,
  /** In a match with others. */
  stock: { full: 'full of fish', fair: 'fewer fish', low: 'nearly empty, only small fish' } as Record<Stock, string>,
  /** On a phone this takes two lines, and the second one begins with "Try". */
  empty: (zone: string): string => `${zone} is nearly empty! Try\u00a0quiet\u00a0water`,
  hotBadge: percent(HOT_BONUS),
  hotNow: (zone: string): string => `${zone} is hot! ${percent(HOT_BONUS)}`,
  hotSoon: (zone: string): string => `${zone} gets hot next`,

  fish: {
    anchovy: 'Anchovy', crab: 'Crab', clownfish: 'Clownfish', flyingfish: 'Flying Fish', pufferfish: 'Pufferfish', moonjelly: 'Moon Jelly',
    mackerel: 'Mackerel', parrotfish: 'Parrotfish', lionfish: 'Lionfish', octopus: 'Octopus', turtle: 'Sea Turtle', seahorse: 'Crown Seahorse',
    snapper: 'Snapper', grouper: 'Grouper', anglerfish: 'Anglerfish', hammerhead: 'Hammerhead', swordfish: 'Swordfish', lanternray: 'Lantern Ray',
    koi: 'Golden Koi',
  } as Record<FishId | 'koi', string>,
  rare: 'Rare!',
  extras: { gold: 'Golden reel', streak: 'in a row', net: 'Big Net', hot: 'Hot water', rush: `×${RUSH_TIMES}` } as Record<Extra, string>,
  chest: `Treasure +${CHEST.points}`,

  /** Before the match. What a rod is good at, and what it is not. */
  rods: {
    names: { bamboo: ['Bamboo', 'Quick bites', 'Wild tugs'], oak: ['Oak', 'Wide green', 'A bit slow'], needle: ['Needle', 'Fast in gold', 'Thin green'] } as Record<RodId, [string, string, string]>,
    title: 'Pick your rod', change: 'Change', full: (name: string): string => `${name} Rod`, now: (name: string): string => `${name} Rod. Change your rod`,
    say: ([name, good, bad]: [string, string, string]): string => `${name} Rod. Strong: ${good}. Weak: ${bad}`,
  },
  pick: 'Pick one!',
  pickNews: 'Pick an upgrade. Keys 4, 5 and 6 choose.',
  upgrades: {
    line: ['Strong Line', 'Wider green'], quick: ['Quick Bait', 'Faster bites'], lucky: ['Lucky Bait', 'Rarer fish'], net: ['Big Net', '+10% points'],
    trickster: ['Trickster', 'Sabotage sooner'], tough: ['Tough Boat', 'Pranks hurt half'],
  } as Record<UpgradeId, [string, string]>,
  onBoard: (name: string): string => `${name} is on board`,

  events: {
    hunt: ['Golden Hunt', `Land ${HUNT.goal} points to win the Koi`],
    won: ['The Koi is yours!', ''],
    storm: ['Storm', 'More tugs, more rare fish'],
    rush: [`Final Rush ×${RUSH_TIMES}`, 'Every catch counts double'],
    giant: ['A giant is coming!', 'It takes every hook'],
    duel: ['Pull the giant!', ''],
  } as Record<'hunt' | 'won' | 'storm' | 'rush' | 'giant' | 'duel', [string, string]>,
  koiWon: `Golden Koi! +${HUNT.prize}`,
  koiLost: 'The Koi swims on',

  missed: 'It got away!',
  escaped: 'It wriggled free!',
  slipped: 'The line slipped!',
  timeUp: 'Time to row home',

  overTitle: 'What a trip!',
  newBest: 'New best!',
  overCount: (n: number): string => (n === 1 ? '1 fish landed' : `${n} fish landed`),
  overNone: 'The fish were clever today',
  overStreak: (n: number): string => `${n} in a row`,
  awards: { koi: 'Koi Champion', rare: 'Rarest Catch', smooth: 'Smoothest Reeler', explorer: 'Deep Sea Explorer', streak: 'Lucky Streak', patient: 'Patient Angler' } as Record<Award, string>,

  online: {
    quick: 'Quick Play', quickNote: 'online, 3 to 5 min', friends: 'With friends',
    back: 'Back to your match', busy: 'One moment',
    closed: 'Online play is not open yet. Practice is!',
    offline: 'No connection. Practice works without one.',
    problem: 'That did not work. Please try again.',
    full: 'The harbour is full. Please try again in a minute.',
    away: 'You were away for a while, so your seat was given away.',

    // Rooms.
    make: 'Make a room', or: 'Do you have a code?', code: 'Room code', join: 'Join',
    wrongCode: 'No room has that code.', roomFull: `That room has ${LOBBY.most} players already.`, roomEnded: 'That match is over.', noName: 'Please pick another name.',
    roomBusy: (minutes: number): string => `They are fishing now. Try again in ${minutes} min.`,
    looking: 'Looking for players', yourRoom: 'Your room', hisRoom: (name: string): string => `The room of ${name}`,
    startsIn: (s: number): string => (s > 0 ? `Starts in ${s}` : 'Here we go!'), seats: (n: number): string => `${n} of ${LOBBY.most} players`,
    copy: 'Copy link', copied: 'Copied!', share: 'Share', you: 'you', host: 'host', rename: 'Change your name', keep: 'OK',
    minutes: (n: number): string => `${n} min`, sabotage: 'Sabotage', sabotageOn: 'with sabotage', sabotageOff: 'without sabotage',
    start: 'Start', needTwo: 'Waiting for a second player', hostStarts: (name: string): string => `${name} starts the match`,
    meanwhile: 'Practice while you wait', leave: 'Leave', waiting: 'Still looking for players', soon: (s: number): string => `Your match starts in ${s}`,
    go: 'Fish!',

    // In the match.
    ranking: 'Ranking', more: 'Show everybody', less: 'Show the best',
    streak: 'on a streak', star: 'protected for a moment', shield: 'has a shield', away_: 'away',
    passed: (name: string): string => `You passed ${name}!`, behind: (name: string, n: number): string => `${name} is ${n} behind you`,
    ahead: (name: string, n: number): string => `${n} ahead of ${name}`, gap: (name: string, n: number): string => (n ? `${n} behind ${name}` : `Level with ${name}`),
    rare: (name: string, fish: string): string => `${name} landed a ${fish}!`,
    huntFirst: 'Most points win the Koi', huntLead: (name: string, n: number): string => `${name} ${n}`,
    huntMine: 'The Koi is yours!', huntWon: (name: string): string => `The Koi picks ${name}!`, huntNobody: 'The Koi swims on',
    meter: (n: number, of: number): string => `Sabotage: ${n} of ${of} fish`, meterFull: 'Sabotage is ready. Key Q', chestFull: 'Treasure: sabotage ready', stolen: (name: string, n: number): string => `${name} took ${n}`,

    // Sabotage.
    pickCard: 'Pick a trick', pickTarget: 'On whom?', close: 'Close', send: (name: string): string => `Send it to ${name}`, protect: 'Protect my boat', nobody: 'Nobody can be reached right now',
    cards: {
      seagull: ['Seagull Thief', `Steals ${SABOTAGE.steal * 100}% of their next fish, if they let it`], tangle: ['Tangled Line', `Their next fish takes up to ${SABOTAGE.tangle} s longer`], scare: ['Scare the Fish', `Their next bite comes up to ${SABOTAGE.scare} s later`],
      ink: ['Ink Splash', `Ink on their view and reel for ${SABOTAGE.ink} s`], shield: ['Bubble Shield', 'Blocks the next trick on you'],
    } as Record<CardId, [string, string]>,
    hit: { seagull: 'sent a seagull!', tangle: 'tangled your line!', scare: 'scares your fish!', ink: 'splashed you with ink!', shield: '' } as Record<CardId, string>,
    /** What that means for the one who is hit. Most tricks wait for their moment, so it has to be said. */
    beware: { seagull: 'It wants your next fish', tangle: 'Your next fish takes longer', scare: 'Your next bite comes later', ink: '', shield: '' } as Record<CardId, string>,
    sent: { seagull: 'Seagull sent to', tangle: 'Knot sent to', scare: 'Duck sent to', ink: 'Splash! You inked', shield: 'You have a shield' } as Record<CardId, string>,
    then: { seagull: 'It waits for their next fish', tangle: 'It waits for their next fish', scare: 'It waits for their next cast', ink: `They hardly see for ${SABOTAGE.ink} s`, shield: 'It stops the next trick' } as Record<CardId, string>,
    /** And later, when it works. */
    worked: { seagull: (name: string): string => `Your seagull robbed ${name}!`, tangle: (name: string): string => `${name} fights your knot!`, scare: (name: string): string => `Your duck scared the fish of ${name}!` } as Partial<Record<CardId, (name: string) => string>>,
    /** The visitor is driven away. */
    shoo: 'Shoo!', saved: 'You kept it all!', chased: (name: string): string => `${name} chased your seagull away!`,
    /** A fight over a giant. */
    duelWon: 'The giant is yours!', duelLost: (name: string): string => `${name} wins the giant!`, duelNobody: 'The giant got away', forYou: (n: number): string => `+${n} for you`,
    pulling: (a: string, b: string): string => `${a} against ${b}`,
    shout: { tangle: 'Knot!', scare: 'Quack!' } as Partial<Record<CardId, string>>,
    blockedMine: (name: string): string => `Your bubble stopped ${name}!`, blockedTheirs: (name: string): string => `${name} had a shield!`, revenge: 'Revenge!',
    refused: { early: `No tricks in the first ${SABOTAGE.from} seconds`, immune: 'They are protected for a moment', last: 'The last one is protected', target: 'They are not fishing now', shield: 'You have a shield already' } as Record<string, string>,

    // The line.
    reconnecting: 'Reconnecting', lost: 'No connection', lostNote: 'Your points are safe. The game keeps trying.',
    tab: 'You are playing in another tab', tabNote: 'Only one of them can fish at a time.', here: 'Play here',

    // Results.
    counting: 'Counting the fish', winner: (name: string): string => `${name} wins!`, youWin: 'You win!', place: (n: number): string => `You are number ${n}`,
    rematch: 'Rematch', next: 'Play again', wants: (name: string): string => `${name} wants a rematch!`, wins: (n: number): string => (n === 1 ? '1 win' : `${n} wins`),
    fish: (n: number): string => (n === 1 ? '1 fish' : `${n} fish`), rivalry: 'Biggest rivalry', rivals: (a: string, n: number, b: string, m: number): string => `${a} ${n} : ${m} ${b}`,
    /** The match of one player, after a tap on their name. */
    story: {
      sums: { fish: 'Fish', giant: 'Giants', koi: 'Koi', chest: 'Treasure', loot: 'Stolen', robbed: 'Robbed' } as Record<Source, string>,
      bands: { hunt: 'Golden Hunt', duel: 'Giant', storm: 'Storm', rush: 'Final Rush' }, caught: (at: string, fish: string, n: number): string => `${at} ${fish}, ${n}`,
      clean: (n: number): string => `${n}% golden reels`, lost: (n: number): string => `${n} got away`, sent: 'Sent', got: 'Got', ends: { blocked: 'blocked', chased: 'chased away' },
    },
    awards: {
      rare: 'Rarest Catch', koi: 'Koi Champion', smooth: 'Smoothest Reeler', explorer: 'Deep Sea Explorer', most: 'Most Fish', streak: 'Lucky Streak', sneaky: 'Sneakiest Saboteur', revenge: 'Best Revenge',
      patient: 'Patient Angler', sport: 'Good Sport', company: 'Best Company', calm: 'Calm Captain',
    } as Record<OnlineAward, string>,
  },
};
