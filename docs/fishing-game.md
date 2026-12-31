# Build "Tiny Tides": a multiplayer fishing game for 1-10 players

You are working in my existing website. The stack is Angular, Supabase and Netlify, and the site already has other games. Add this game to it. "Tiny Tides" is a working title, so keep the name in one constant.

## 1. Goal

A competitive fishing party game with matches of 5 to 10 minutes, played as Free-for-All or in Teams. Up to 10 people share one bay, race to catch the best fish, sabotage each other, and the highest score wins. It should feel easy to start, but tense and funny to the last second. Players should shout, laugh, and want a rematch.

**The player to design for:** someone who does not call themselves a gamer, opens a link on their phone, and has never seen the game. They should catch their first fish within 20 seconds, without reading instructions.

The game must appeal to a broad mix of ages and genders. Achieve that through easy controls, choices that matter more than reflexes, playful rivalry, and charming animation. Do not do it through stereotypes: no "girl mode", no gendered characters, no assumptions about who likes which color.

## 2. Before you write code

1. Read the repo: Angular version, routing, styling, auth, existing Supabase migrations, and how the current games are built and listed.
2. Reuse what exists. Follow the current conventions for files, components and naming.
3. Check the current official docs for Supabase Realtime (Broadcast from the database, Realtime Authorization) and for the rendering library. Do not rely on memory for API names.
4. Give me a short plan with the files you will add or change, and wait for my OK.

Never apply migrations to the production database, change Supabase dashboard settings, or deploy without asking me first. Use local Supabase for development.

## 3. Architecture

- **Angular:** pages, menus, lobby, HUD, results and settings. These are real HTML, so they are accessible and easy to translate.
- **Phaser (latest stable version that works with this Angular version):** the bay, boats, water, fish and effects. Lazy-load it only on the game route, and run its loop outside Angular's change detection.
- **Supabase Postgres functions (RPC):** all game rules. Each action is one atomic transaction.
- **Supabase Realtime Broadcast:** one private channel per room, `room:<room_id>`. The database sends events after a successful action.
- **Netlify:** hosts the front end, as it does today.

Do not add a separate game server. Do not use Edge Functions for casting or catching, because Postgres functions avoid an extra network hop and cold starts.

Keep game constants (fish, points, timings) in one place on the server and expose them to the client through a config RPC, so the numbers never drift apart.

## 4. Rooms and modes

### Game modes

| Mode | Players | Who wins |
|---|---|---|
| Free-for-All (FFA) | 2-10 | Highest personal score |
| Two Teams | 4-10, up to 5 on each side | Highest team score |
| Duos | 4-10, even number, up to 5 pairs | Highest pair score |

**Match length:** 5, 7 or 10 minutes. Quick Play is always 5 minutes, and offers FFA and Two Teams only, so waiting players are not split into too many groups. The host of a private room picks any mode and length. FFA for 5 minutes is the default.

### Team rules

- Quick Play fills the smaller team first. In private rooms, players pick a team, and the host has a Shuffle button.
- Team sizes may differ by one player at most when the match starts. Duos must all be full.
- **Fair scoring for uneven teams:** each catch is multiplied by `largest active team size / own active team size`, limited to 1.5. Calculate it when the fish is landed, and never change past points. This covers both odd player counts and people who leave.
- A player counts as inactive after 45 seconds without casting, and as active again on their next cast.
- If a whole team leaves, the other team wins right away and keeps its rewards.
- Teams have a color, a symbol and a name, such as Coral with a shell and Lagoon with a star. Never show teams by color alone.

### Room types

**Maximum 10 players per room.** Enforce this in the database with a lock, not in the browser.

| Mode | How it works |
|---|---|
| Quick Play | Joins an open public room for the chosen mode, or creates one |
| Play with Friends | Creates a private room with a 6-character code and a share link. The host picks the mode and length, then starts the match |
| Practice | One player, 3 minutes, starts immediately, no waiting |

**Lobby rules**

- FFA needs at least 2 players. Team modes need at least 4.
- Public room: when the minimum is reached, set `starts_at` to 20 seconds from now. When the 10th joins, shorten it to 5 seconds from now if that is sooner.
- Public rooms stop accepting players 3 seconds before `starts_at`.
- If a public room drops below its minimum before the start, clear `starts_at`.
- If a Two Teams lobby has not reached 4 players after 30 seconds, offer everyone in it a switch to FFA.
- Private room: the host presses Start, which sets `starts_at` to 5 seconds from now. If the host leaves, the longest-waiting player becomes host.
- If someone waits alone for 15 seconds, offer Practice while they keep waiting. Never show fake players as real people.
- Lobby clients send a heartbeat every 10 seconds. Remove players who have been silent for 25 seconds.
- Codes must not contain confusing characters (0, O, 1, I, L).

`ends_at` is always `starts_at` plus the chosen length. Work out the phase (waiting, countdown, playing, finished) and all match events in section 5 from these timestamps, so no timer or cron job has to start anything.

**Leaving and reconnecting:** a player who disconnects during a match keeps their score and can rejoin the same match at any time before it ends. This matters more in a 10-minute match, so make rejoining one tap from the site's home page. Their boat stays visible but dimmed.

**Guests:** use Supabase anonymous sign-in so nobody needs an account to play. Give each guest a friendly random nickname they can change. Limit nicknames to 16 characters and filter offensive words. Tell me which dashboard setting I must turn on.

## 5. Core gameplay

One finger, one mouse button, or one key is enough for everything.

### Step 1: Choose where to cast

The bay has three large, clearly different zones. Tap one to cast there. This choice is the main strategy.

| Zone | Wait for bite | Ideal reel time | Feel |
|---|---|---|---|
| Shallows | 1-2.5 s | 3 s | Quick, easy, small points |
| Reef | 2-4 s | 5 s | Balanced |
| Deep | 3-6 s | 8 s | Slow, harder, big points |

### Step 2: Hook

- The bobber makes small nibbles first. These are only for suspense, and tapping during them has no penalty.
- On the real bite, the bobber plunges, with a splash, a large "!" icon, a sound and a short vibration.
- The player has **2 seconds** to tap. If they miss, the fish swims away with a funny animation and they can cast again at once.

### Step 3: Reel

- **Hold** to reel in. **Release** to let the line relax.
- A tension bar has a wide green area. Holding raises tension and releasing lowers it.
- The catch bar fills while tension is in the green.
- Sometimes the fish tugs. Show it 0.5 seconds early by making the fish turn and shake. The player should release during the tug.
- If tension stays at maximum for 1 second, the line slips and the player loses 25% of the catch bar. This is never an instant failure.
- The fish escapes only if it is not caught within 3 times the ideal reel time.
- Shallows fish never tug, Reef fish tug once, and Deep fish tug two or three times.

### Step 4: Reveal

The fish leaps out of the water into the boat, and a card shows its name and points for about 1.5 seconds. Tapping skips it. Clean reeling gives up to **20% bonus points**.

### Fish

| Zone | Fish (chance, points) |
|---|---|
| Shallows | Anchovy (50%, 6), Clownfish (30%, 10), Pufferfish (17%, 16), Moon Jelly (3%, 40) |
| Reef | Mackerel (45%, 10), Parrotfish (33%, 16), Octopus (18%, 24), Crown Seahorse (4%, 60) |
| Deep | Snapper (45%, 14), Grouper (33%, 24), Swordfish (18%, 36), Lantern Ray (4%, 90) |

Write a small simulation of 10,000 rounds per zone, assuming failure rates of 5% for Shallows, 12% for Reef and 20% for Deep. Average points per second should be within 15% across the three zones. Adjust the points if not, and show me the result.

### Match timeline

A long match must not feel like the same minute repeated. Something new happens at least every 60-75 seconds, and each part of the match has its own light, weather and music.

| Event | Practice (3 min) | 5 min | 7 min | 10 min |
|---|---|---|---|---|
| Upgrade pick | 0:45 | 1:15, 2:45 | 2:00, 4:00 | 2:30, 5:00, 7:30 |
| Golden Hunt (30 s) | 1:15 | 1:45 | 2:30, 5:00 | 3:00, 6:00 |
| Storm | 1:50-2:20 | 3:00-3:45 | 3:45-4:30 | 4:00-4:45, 8:00-8:45 |
| Final Rush | last 30 s | last 60 s | last 60 s | last 60 s |

**Hot zone.** Every 60 seconds a different zone becomes hot and gives +25% points. Show jumping fish there, and announce the next hot zone 10 seconds early so players can plan.

**Upgrade pick.** Everyone in the room is offered the same 3 random upgrades and keeps one for the rest of the match. The cards slide in without pausing the game, stay available until chosen, and can be opened between catches. If a player already owns one of the three, swap it for one they do not own.

| Upgrade | Effect |
|---|---|
| Strong Line | Green tension area is 15% wider |
| Quick Bait | Bites come 20% sooner |
| Lucky Bait | The rarest fish in each zone is 1.5 times as likely |
| Big Net | +10% points |
| Trickster | Sabotage needs 1 fish less, but never fewer than 2 |
| Tough Boat | Timed sabotage effects against you last half as long, and seagulls steal half as much |

Upgrades reset after every match. In the simulation, no single upgrade should raise a typical score by more than about 12%.

**Golden Hunt (FFA).** The bay turns golden and a Golden Koi circles in the middle. Whoever lands the most points in the 30 seconds wins it: +60 for first, +30 for second, +15 for third. Break ties by who reached the total first. A player with no catch in the hunt gets no bonus. In Practice, landing 40 points wins the Koi.

**Tug of War (team modes).** This replaces the Golden Hunt at the same times. In Two Teams, both teams are hooked to the same giant fish, and every point landed pulls it toward that team. Show it as a big rope across the top of the bay. The team ahead after 30 seconds wins +40 per active member. A tie gives +20 per active member to both. In Duos, the pair with the most points in the 30 seconds wins +40 each.

**Storm.** Waves grow and rain falls. Every fish tugs one extra time, including in the Shallows, but rare fish are twice as likely. Keep the water and controls easy to see.

**Treasure chest.** A landed fish has a 5% chance to bring up a chest, which instantly fills the sabotage charge. If the charge is already full, it gives +15 points instead.

**Final Rush.** All catch points are doubled, including the clean-reel and streak bonuses. The sky turns to sunset and the music gets faster. Announce it clearly so new players understand.

### Team play

- **High Five:** when two teammates land fish within 3 seconds of each other, both get +5 points and their characters high-five across the boats.
- Sabotage can only target opponents. A Bubble Shield can go to yourself or a teammate.
- Quick team signals: "Attack the leader!", "Protect me!", "Go to the hot zone!", "Nice!". They are visible only to teammates and share the emote limit.
- Show the team score largest, then the player's own contribution. Never publicly shame the lowest scorer.

### Streaks

Landing 3 fish in a row without a miss gives +10% points, and 5 in a row gives +20%. A missed or escaped fish resets the streak. Show the streak as a small flame on the player's boat, so rivals can see who is dangerous.

### Sabotage

Sabotage is a main feature. It should be easy to use, funny to watch, and annoying for a few seconds, but never decide the whole match.

**Earning it:** landing fish fills a charge meter. In FFA, players in the top half of the ranking need 4 fish, and players in the bottom half need 3. In team modes, the leading team's players need 4 and everyone else needs 3. This means people who are behind can fight back. A player can store only one charge.

**Using it:** tap the glowing sabotage button, pick one of the cards, then tap a rival. The current leader is preselected, so two taps and a confirm are enough. It can be used while waiting for a bite, and choosing never pauses the game. On a keyboard: Q opens the cards, number keys choose, Enter confirms.

| Card | Effect | Animation |
|---|---|---|
| Seagull Thief | Steals 30% of the target's next catch and gives those points to the attacker | A cheeky seagull swoops down and flies off with part of the fish |
| Tangled Line | The target's next reel takes 2 seconds longer | Line knots into a silly bow and the character struggles with it |
| Scare the Fish | The target's next bite takes 2.5 seconds longer | A rubber duck drops in and the fish shadows scatter |
| Ink Splash | Ink covers part of the target's view for 4 seconds | An octopus pops up and squirts ink that drips away |
| Bubble Shield | Not an attack: blocks the next sabotage against you | A shiny bubble surrounds the boat, and attacks bounce off |

**Fairness rules**

- No sabotage in the first 30 seconds.
- A player can have only one sabotage waiting or active at a time.
- After an effect ends or is blocked, that player is immune for 15 seconds. Show this with a small star icon, clearly different from the shield bubble.
- In FFA rooms of 4 or more, the player in last place cannot be targeted.
- Seagull Thief, Tangled Line and Scare the Fish apply to the target's next cast or catch, and never cancel a fish already being reeled.
- Ink must never cover the "!" icon, the tension bar, the timer or the buttons. In reduced-motion mode, it fades in and out without moving.
- The target always sees who did it, with the attacker's character laughing for one second. The attacker sees a short replay-style pop-up of the hit.
- One sabotage should cost a typical target no more than about 15 points, and all sabotage together no more than about 12% of a typical match score. Check this in the simulation and adjust.
- Sabotage is always on in Quick Play. The host can turn it off in private rooms. It is not used in Practice.

### Rivalry moments

- The leader's boat wears a crown that visibly jumps to the new leader. In team modes, every boat in the leading team flies a gold flag instead.
- Short callouts: "You passed Rina!", "Budi is 5 points behind you", "Revenge!" when you hit someone who sabotaged you.
- During the Final Rush, show the exact gap to the player or team directly above you.
- Private groups keep a win count across rematches, and the last winner or winning team starts the next match with a gold trophy on the boat. It is cosmetic only.

### Results

- FFA: a podium for the top 3, then the full list.
- Team modes: the winning team celebrates together on one podium, then both teams' scores, then each player's contribution and one MVP from each team.
- **Every player gets one positive award**, such as Rarest Catch, Smoothest Reeler, Deep Sea Explorer, Most Fish, Koi Champion, Patient Angler, Sneakiest Saboteur or Best Revenge. Avoid duplicates while unused awards remain.
- Break ties by the rarest fish caught, then by who reached the score first. The same rule applies to teams.
- Show who sabotaged whom the most, as a "Biggest rivalry" card.
- Large "Rematch" button that keeps a private group together, with "Same teams" and "Shuffle teams" for team modes.
- New species go into a personal **fish album**, so every match gives a reason to return even without winning.

### Social

No text chat. Give players 6 friendly emotes (wave, cheer, wow, laugh, heart, "nice catch"), limited to one every 5 seconds. Add a button to mute emotes.

## 6. Easy for everyone

**Teaching:** no tutorial wall. In the first match, a hand icon and at most 5 words appear at the moment each action is needed: "Tap the water", "Tap now!", "Hold to reel", "Let go!", "Sabotage a rival!". Hide each hint after two successes.

**Relaxed Mode:** a visible toggle in the lobby, not hidden in settings. It gives a 3.5-second hook window, a 40% wider green area, and slower tugs. It has no point penalty and no label that others can see. It must not make a catch faster than normal.

**Accessibility requirements**

- Works in portrait on a 360 px wide phone, and on tablet and desktop. No horizontal scrolling.
- Touch targets are at least 48 px. Main controls sit within thumb reach.
- Full keyboard play: 1, 2, 3 choose a zone, Space hooks and reels.
- Setting to replace holding with tap-on, tap-off.
- Never use color alone. The green area also has a fish icon, and "too tight" also has a shape and a shake.
- Every sound cue has a visual cue, and every important visual cue has a sound.
- Text meets WCAG AA contrast and is at least 16 px.
- Respect `prefers-reduced-motion`: no camera shake, no flashing, fewer particles.
- Nothing flashes more than 3 times per second.
- Separate music and effects volume. No sound before the first tap.
- Put all text in one translation file, and match the languages my site already uses.

## 7. Look and animation

**Style:** soft, rounded, hand-drawn storybook look. A sunny island bay with gentle colors, neither babyish nor dark. All characters, fish and names must be original, and must not resemble existing games or films.

**Starting palette:** deep water `#1F6F8B`, shallow water `#7FD1C7`, sand `#F6E3B4`, coral accent `#F2785C`, sun `#FFC94D`, ink `#22333B`, foam `#FFFDF7`. Adjust it to pass contrast checks.

**Characters:** 10 original animal anglers (for example otter, frog, red panda, duck, hedgehog, capybara, cat, seal, tanuki, penguin) with several boat colors and hats. All are free and purely cosmetic. Two players in a room may pick the same animal, but give them different boat colors.

**10 boats on a small screen:** on phones, draw the player's own boat large at the bottom and the other nine small across the background. Show names and scores in a compact list: top 3 plus the player's own rank, expandable to all 10.

**Required animations**

| Moment | Animation |
|---|---|
| Idle | Boats bob at different speeds, characters blink and breathe, water shimmers |
| Cast | Lean back, swing, line follows a curve, bobber lands with a ripple (0.8 s) |
| Waiting | Fish shadow circles, bobber nibbles, character leans forward |
| Bite | Bobber plunges, splash, character is startled, "!" pops with a bounce |
| Reeling | Rod bends with tension, line vibrates, boat tilts toward the fish |
| Tug | Fish turns and shakes first, then water sprays |
| Catch | Fish leaps in an arc and spins, droplets fly, character celebrates |
| Rare catch | Brief slow motion, light rays, unique sound, small celebration visible to all |
| Escape | Fish winks or waves goodbye and the character shrugs. Funny, never humiliating |
| Points | Numbers fly to the score, which counts up. Rank changes slide smoothly |
| Golden Hunt | Golden wave sweeps across, the Koi circles and leaps, then jumps into the winner's boat |
| Tug of War | A giant fish strains between two teams, the rope slides with every catch, and the losing side gets splashed |
| Upgrade pick | Three cards wash up on the shore, and the chosen part visibly appears on the boat or rod |
| Hot zone | Fish jump and warm sparkles rise from the water, then drift to the next zone |
| Storm | Clouds roll in, boats rock harder, rain rings on the water, then a rainbow at the end |
| High Five | Both characters lean out and high-five with a star burst |
| Sabotage | Each card's animation from section 5: a clear 0.5-second warning, a funny hit, and a comic reaction from both characters |
| New leader | Crown hops from one boat to the other with a sparkle and a sound |
| Final Rush | Sky shifts to sunset, lanterns light up, boats leave glowing trails |
| Results | Boats sail in, podium rises, awards flip over one by one |

**Quality rules**

- Start visual and sound feedback within 100 ms of every tap, before the server replies.
- Use easing, anticipation, squash and stretch, and overshoot. Avoid linear movement except for timers.
- Each fish species has its own silhouette and one personality animation, such as the pufferfish inflating.
- Create the art as original SVG or code-drawn shapes. Do not leave gray boxes or emoji as final art. If sound files are not available, generate simple sounds with Web Audio and list which ones I should replace.
- Target 60 fps on a mid-range phone, and never drop below 30. Pool particles, and reduce effects automatically if the frame rate falls.
- The first load of the game route should be under 2 MB compressed.

## 8. Server rules and data

Suggested tables: `game_rooms`, `game_room_players`, `game_casts`, `game_sabotages`, `game_upgrades`, `game_event_results`, `game_player_stats`, `game_fish_album`. If similar room tables already exist, extend them instead of creating duplicates.

Suggested RPC functions: `get_config`, `server_time`, `quick_match(mode)`, `create_private_room`, `set_room_options(mode, minutes)`, `choose_team`, `shuffle_teams`, `join_by_code`, `leave_room`, `heartbeat`, `start_private_room`, `start_practice`, `cast_line(zone)`, `land_fish(cast_id, quality)`, `use_sabotage(card, target_id)`, `choose_upgrade(pick_number, upgrade)`, `settle_event(event_id)`, `send_emote`, `get_room_state`, `get_results`.

**`cast_line`** checks that the caller is in the room, the match is running, and they have no other active cast. It then secretly picks and stores the fish and the bite time. It applies the caster's upgrades, any storm, and any waiting Tangled Line or Scare the Fish to this cast. It returns only the cast ID, bite time, reel time and tug pattern. The client must not learn the species before landing it. Give fish an unguessable cast ID.

**`land_fish`** checks all of these:

- The cast belongs to the caller and has not been used.
- At least 80% of the ideal reel time, including any Tangled Line delay, has passed since the bite.
- The cast has not expired. Allow for the hook window, the maximum reel time and Relaxed Mode.
- The time is before `ends_at`, with a 1-second allowance for network delay.
- `quality` is limited to 0-1, and only affects the 20% bonus.

It then calculates points in this order: base points, clean-reel bonus, streak bonus, Big Net, hot zone, Final Rush doubling, team-size multiplier, then any Seagull Thief share. The hot zone is the one active when the line was cast, and Final Rush depends on when the fish was landed. Round once at the end. High Five, chest and event bonuses are flat and never multiplied. In one transaction, save all players' points, the team score, streak, charge meter and event total, then broadcast the result.

**`use_sabotage`** checks on the server that the attacker has a charge, both players are in the same running match, and every fairness rule in section 5 is met. It spends the charge and applies the effect in one transaction, so two attackers can never hit the same player at once. If the target has a shield, the shield is used up and the attack fails. If the attack is not allowed, the charge is not spent. A Bubble Shield can target only the player or, in team modes, a teammate. Attacks can never target a teammate.

**`settle_event`** can be called by any client in the room once a Golden Hunt or Tug of War ends. It checks the time on the server and pays each event exactly once. `get_results` also settles any event that was missed, before it returns the final score.

**`choose_upgrade`** checks that the pick has opened, that the upgrade was one of the three offered, and that this player has not already used this pick. The server decides the three offers when the match starts and does not reveal them early.

The team, mode and match length are locked once the countdown starts.

A missed or escaped fish must release the active cast so that the player can cast again. It also resets the streak, and the server must detect this itself when a new cast starts without the last fish landed.

**Clock:** measure the offset from server time with 5 samples when joining, and use it for every countdown. Never trust the device clock.

**Security**

- Turn on RLS for every table. Clients can read only their own data and rooms they belong to. All writes go through the functions.
- Use private channels. Add RLS policies on `realtime.messages` so that only members of a room can receive its events. Clients must not be able to broadcast directly.
- `security definer` functions must set an empty `search_path`, check `auth.uid()`, and have execute permission revoked from roles that do not need it.
- Never expose the service role key in the front end.
- Never send the secret fish data in any table or event a client can read.

The reel minigame runs in the browser, so a bot could play it perfectly. That is acceptable for this version. Inventing fish, points or impossible speed is not.

## 9. Scale and online experience

### Expected scale

Up to 10 players per room, and **at most 50 players online at once** (about 5 full rooms). Build for that. Do not add extra servers, queues, caching layers, sharding or other infrastructure for a bigger audience. If you have to choose, spend the effort on smoothness, not on scale.

### Smooth online play

A player should never feel the network during normal play.

- **React first, confirm later:** cast, hook and reel animations start on tap. If the server is slow, stretch the animation naturally, for example by letting the bobber float a little longer. Never freeze the game or show a spinner over the bay.
- **Timing is fair on slow connections:** start the bite wait when the server's reply arrives, or at the server's bite time, whichever is later. A slow connection must never shorten the hook window.
- **Safe retries:** if a request fails, retry it up to 3 times with short pauses. Sending the same action twice must have the same result as sending it once, so nobody loses a fish or gets double points.
- **Events in order:** give every room event an increasing number. Ignore duplicates and old events. If a number is missing, call `get_room_state` to catch up.
- **Smooth corrections:** if the server disagrees with what the screen shows, slide the score or rank to the right value. Never jump or flash.
- **Short disconnects:** keep the game running on screen, show a small "Reconnecting..." label, reconnect automatically, and catch up quietly. Show a full-screen message only after 10 seconds.
- **Phone habits:** locking the screen, switching apps, or moving between Wi-Fi and mobile data must bring the player back to the correct match state within 3 seconds of returning online.
- **One tab:** if the same player opens the match twice, keep the newest one active and explain it politely in the other.
- **Other players' problems stay theirs:** one person's bad connection must never slow down or pause the room.

**Targets with 50 players:** 95% of actions are confirmed within 400 ms, and 95% of events reach other players within 600 ms, measured from the region where most of my players are. Check which region my Supabase project uses and tell me if it is far from them. Do not move it yourself.

### Message budget

Supabase counts one send plus one delivery per receiver, so one event in a full room costs about 11 messages. My project is on the Pro plan. With the spend cap on, it allows 500 messages per second and 500 simultaneous connections across the whole project, including my other games. With the spend cap off, it allows 2,500 messages per second and 10,000 connections. Assume the spend cap is on unless I tell you otherwise, and confirm the current numbers in the Supabase docs.

- Broadcast only: room changes, casts, landed fish, sabotage, chosen upgrades, event results, and emotes. Send team signals on a separate private channel for each team, with its own access policy, so opponents cannot read them.
- The timeline, hot zones and storms come from the start time and the config, so they need no messages.
- Do not broadcast nibbles, tension, reel progress, pointer positions, or timers. Other players' boats play generic local animations between events.
- Include the new player score and team score in each catch event, so nobody has to refetch.
- After reconnecting, call `get_room_state` once to catch up.
- Pro includes 5 million Realtime messages per month, and longer matches use more of it.
- Measure the real number of messages in full 10-player matches of 5 and 10 minutes. Confirm that 5 full rooms stay below half of the per-second limit, and tell me how many matches per month fit in my plan.

## 10. Build order

Stop after each stage, show me how to try it, and wait for my feedback.

1. **Feel:** Practice mode with one zone, one fish, and finished-quality cast, bite, reel and catch animations. The rest of the game depends on this being fun.
2. **Full solo game:** all zones and fish, scoring, the full match timeline, upgrades, results, Relaxed Mode, and hints.
3. **Multiplayer FFA:** database, rooms, matchmaking, private codes, sync, reconnecting, and sabotage. Let me playtest sabotage with real people before you polish it.
4. **Team modes:** team lobby, scoring, Tug of War, High Five, and team results.
5. **Polish:** all characters, sounds, awards, fish album, accessibility, and performance.
6. **Testing:** everything in section 11, then prepare for launch.

## 11. Done means

- [ ] 11 players joining at the same moment never put more than 10 in a room. Prove it with an automated test.
- [ ] A script with 10 simulated players completes a full match in each mode, and all clients show identical final scores. Use a short test-only match length for most runs, but run at least one real 10-minute match.
- [ ] Tests cover uneven teams, a player leaving a team, a whole team leaving, and every event being paid exactly once even when all clients ask at the same time.
- [ ] A 10-minute match on a phone shows no growing memory use, no falling frame rate, and timers within 0.5 seconds of the server.
- [ ] A load test with 50 simulated players in 5 rooms runs a full 5-minute match with no lost or duplicated catches and no rate-limit errors, and meets the targets in section 9. Ask me before running it against the production project.
- [ ] Turning the network off for 5 seconds, locking the phone for 20 seconds, and switching from Wi-Fi to mobile data all return the player to the right state.
- [ ] Two rooms running together never receive each other's events.
- [ ] Automated tests show the server rejects landing too early, landing twice, landing another player's fish, casting twice, and landing after the end.
- [ ] Automated tests cover every sabotage fairness rule, including two attackers hitting the same player at the same moment, attacking without a charge, and attacking someone in another room.
- [ ] A user outside the room cannot read its data or join its channel.
- [ ] Refreshing in the middle of a match returns the player to it with the correct score and time.
- [ ] A match can be completed using only touch, only a mouse, and only a keyboard.
- [ ] The game is usable at 360 x 640, 768 x 1024 and 1440 x 900. Include a screenshot of each with 10 players.
- [ ] It works with sound off, and with reduced motion on.
- [ ] With 300 ms of added network delay, controls still react immediately and valid catches are not rejected.
- [ ] No console errors, and the existing games and pages still work.

Also give me a short script for testing with 5 people who rarely play games. Success means at least 4 of them land a fish within 20 seconds without help, and choose to play again. Also ask each person whether being sabotaged felt funny or unfair. If 2 or more say unfair, soften the effects. Ask when, if ever, they got bored, and change the timeline around that moment.

Do not claim anything on this list is done unless you ran it. Tell me plainly what you could not test.

## 12. Not in this version

Real-money purchases, text chat, RPG levels, permanent equipment that gives an advantage, ranked play, and a global leaderboard. Keep player stats and the fish album separate from match data, so an RPG can build on them later.
