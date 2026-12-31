// Robots to play Tiny Tides with, on the local database only. They wait until
// one person is in a room, join them, and play until they are stopped.
//   npm run bot:tiny-tides              one, as good as a typical player, and it adapts
//   npm run bot:tiny-tides -- 3         three, up to nine
//   npm run bot:tiny-tides -- 3 easy    or normal, or hard: always the same
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { build } from 'esbuild';
import { ANON, URL_ } from '../tests/kit.mjs';

const LEVELS = { easy: 0.1, normal: 0.5, hard: 1 }, MOST = 9, words = process.argv.slice(2);
const level = words.find(w => w in LEVELS), number = words.find(w => /^\d+$/.test(w)), count = Number(number ?? 1);
if (words.some(w => w !== level && w !== number) || count < 1 || count > MOST) { console.error(`Say how many robots, from 1 to ${MOST}, and how good they are: ${Object.keys(LEVELS).join(', ')}. For example: npm run bot:tiny-tides -- 3 easy`); process.exit(1); }

const say = text => console.log(new Date().toTimeString().slice(0, 8), text);
const sleep = ms => new Promise(done => setTimeout(done, ms));
/** One value from the local database, or null when it does not answer. */
const ask = query => new Promise(done => execFile('docker', ['exec', '-e', 'PGPASSWORD=tiny-tides-local', 'tiny-tides-db', 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'postgres', '-X', '-q', '-At', '-c', query],
  { encoding: 'utf8', timeout: 8000 }, (error, out) => done(error ? null : out.trim())));

if ((await ask('select 1')) !== '1') { console.error('The local database is not running. Start the game first, in another terminal: npm run dev:local'); process.exit(1); }

// The network code of the game expects a browser.
globalThis.window = { addEventListener() {}, removeEventListener() {}, setTimeout: (...a) => setTimeout(...a), setInterval: (...a) => setInterval(...a) };
globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null, setItem() {} } });
const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL('robot.ts', import.meta.url))], bundle: true, format: 'esm', write: false });
const { NAMES, Robot } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

/** Without a level, they are not all equally good. */
const skill = i => LEVELS[level] ?? LEVELS.normal + [0, -0.15, 0.15][i % 3];
const robots = NAMES.slice(0, count).map((name, i) => new Robot(createClient(URL_, ANON, { auth: { persistSession: false, storageKey: name } }), name, skill(i), !level, text => say(count > 1 ? `${name}: ${text}` : text)));
// They say goodbye, so that nobody waits for them.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { say('Goodbye.'); void Promise.race([Promise.all(robots.map(r => r.leave())), sleep(2000)]).then(() => process.exit(0)); });

say(`${count > 1 ? `${count} robots are` : `${NAMES[0]} is`} ready${level ? `, level ${level}` : ''}. Make a room in the game, and ${count > 1 ? 'they join' : 'it joins'} you. Stop with Ctrl + C.`);
const names = `array['${NAMES.join("', '")}']`;
for (let down = false; ; await sleep(1500)) {
  const free = robots.filter(r => r.free);
  if (!free.length) continue;
  // One person who is there for a few seconds, in a room that has not begun. Other robots do not count. The code is empty in Quick Play.
  const room = await ask(`select coalesce(r.code, '-') from fishing.rooms r join fishing.players p on p.room_id = r.id and not p.gone
    where r.starts_at is null group by r.id having count(*) filter (where p.name <> all(${names})) = 1 and count(*) < 10
    and bool_and(p.name = any(${names}) or (p.seen_at > fishing.clock() - interval '25 seconds' and p.joined_at < fishing.clock() - interval '4 seconds'))
    order by r.created_at desc limit 1`);
  if (room === null && !down) say('The local database does not answer. Waiting for it.');
  down = room === null;
  // One after another, like people.
  if (room) for (const robot of free) { await robot.join(room === '-' ? null : room); await sleep(300 + Math.random() * 600); }
}
