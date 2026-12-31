// Starts, stops and resets the local database of Tiny Tides. See compose.yml.
//   node supabase/local/db.mjs start | stop | reset
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = file => fileURLToPath(new URL(file, import.meta.url));
const MIGRATION = here('../migrations/20261231000000_create_fishing_multiplayer.sql');

function run(program, args, input) {
  const { status, error } = spawnSync(program, args, { input, stdio: [input === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'] });
  if (error || status !== 0) { console.error(`\n${program} ${args.join(' ')}\n${error?.message ?? `stopped with ${status}`}`); process.exit(1); }
}
const compose = (...args) => run('docker', ['compose', '-f', here('compose.yml'), ...args]);
const sql = (user, text) => run('docker', ['exec', '-i', '-e', 'PGPASSWORD=tiny-tides-local', '-e', 'PGOPTIONS=-c client_min_messages=warning', 'tiny-tides-db',
  'psql', '-h', '127.0.0.1', '-U', user, '-d', 'postgres', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '--single-transaction'], text);

function start() {
  compose('up', '-d', '--wait');
  // The migration runs as `postgres`, with the same rights as in the dashboard.
  sql('postgres', readFileSync(MIGRATION, 'utf8'));
  // A self-made Realtime allows far less than a real project. These are the limits of the Pro plan.
  sql('supabase_admin', 'update _realtime.tenants set max_events_per_second = 2500, max_joins_per_second = 2500, max_concurrent_users = 10000;');
  console.log('\nThe local database is ready on http://127.0.0.1:15421. Play on it with: npm run dev:local');
}

switch (process.argv[2]) {
  case 'start': start(); break;
  case 'stop': compose('stop'); break;
  // Only the containers and the data of the project `tiny-tides`.
  case 'reset': compose('down', '-v'); start(); break;
  default: console.error('Say start, stop or reset.'); process.exit(1);
}
