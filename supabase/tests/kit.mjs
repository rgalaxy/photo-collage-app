// Tools for the database tests. They only ever talk to the local database on
// this computer, and they empty its rooms, so do not play while they run.
import { spawnSync } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { build } from 'esbuild';

export const URL_ = 'http://127.0.0.1:15421';
const part = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ role: 'anon', iss: 'tiny-tides-local', exp: 4102444800 })}`;
/** The public key of the local database. It is worth nothing anywhere else. */
export const ANON = `${body}.${createHmac('sha256', 'tiny-tides-local-only-secret-of-forty-characters').update(body).digest('base64url')}`;

/** The rules of the game as the browser has them. */
export async function gameCode() {
  const dir = fileURLToPath(new URL('../../src/app/pages/fishing-game/', import.meta.url));
  const { outputFiles } = await build({ stdin: { contents: `export * from './fishing-data'; export * from './scoring'; export * from './match-plan'; export * from './water';`, resolveDir: dir }, bundle: true, format: 'esm', write: false });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
}

/** Runs SQL as the owner. The answer is JSON when the query gives JSON. */
export function sql(text, user = 'postgres') {
  const r = spawnSync('docker', ['exec', '-i', '-e', 'PGPASSWORD=tiny-tides-local', '-e', 'PGOPTIONS=-c client_min_messages=warning', 'tiny-tides-db', 'psql', '-h', '127.0.0.1', '-U', user, '-d', 'postgres', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1'], { input: text, encoding: 'utf8', maxBuffer: 1e8 });
  if (r.status !== 0) throw new Error(r.stderr || 'The local database is not running. Start it with: npm run db:start');
  const out = r.stdout.trim();
  try { return JSON.parse(out); } catch { return out; }
}

export async function rpc(name, args = {}, headers = {}) {
  const res = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${ANON}`, 'content-type': 'application/json', ...headers }, body: JSON.stringify(args) });
  const data = await res.json().catch(() => null);
  return res.ok ? data : { status: res.status, ...data };
}

/** Lets the tests move the time of the game forward. `restore` puts the real clock back. */
const REAL = `create or replace function fishing.clock() returns timestamptz language sql volatile set search_path = '' as $f$ select clock_timestamp() $f$;`;
export function fakeClock() {
  sql(`create table if not exists fishing.test_clock (shift interval not null); delete from fishing.test_clock; insert into fishing.test_clock values ('0');
    create or replace function fishing.clock() returns timestamptz language sql volatile set search_path = '' as $f$ select clock_timestamp() + (select shift from fishing.test_clock) $f$;`);
}
export const pass = seconds => sql(`update fishing.test_clock set shift = shift + make_interval(secs => ${Number(seconds)});`);
export const restore = () => sql(`${REAL} drop table if exists fishing.test_clock; delete from fishing.rooms; delete from fishing.people;`);
export const empty = () => sql('delete from fishing.rooms; delete from fishing.people;');

/** Somebody with a browser. */
export class Player {
  key = randomBytes(32).toString('hex');
  constructor(name) { this.name = name; }
  async hello() { const r = await rpc('fishing_hello', { p_key: this.key, p_name: this.name }); if (!r.ok) throw new Error(JSON.stringify(r)); return this; }
  call(name, args = {}) { return rpc(`fishing_${name}`, { p_key: this.key, ...args }); }
  cast(zone = 'shallows', request = randomUUID()) { return this.call('cast', { p_zone: zone, p_request: request }); }
  land(cast, quality = 0.5) { return this.call('land', { p_cast: cast, p_quality: quality }); }
  attack(card, target, request = randomUUID()) { return this.call('sabotage', { p_card: card, p_target: target, p_request: request }); }
  state() { return this.call('state'); }
}
export const people = n => Promise.all(Array.from({ length: n }, (_, i) => new Player(`Player ${i + 1}`).hello()));

/** A private room that has begun, with everybody in it. The first is the host. */
export async function match(n, { minutes = 5, sabotage = true, begun = true } = {}) {
  const all = await people(n), host = all[0], made = await host.call('create_room');
  await host.call('options', { p_minutes: minutes, p_sabotage: sabotage });
  for (const p of all.slice(1)) await p.call('join_code', { p_code: made.room.code });
  for (const p of all) p.seat = (await p.state()).me.s;
  if (begun) { await host.call('start'); pass(5.2); }
  return { all, room: made.room.id, code: made.room.code, channel: made.channel };
}

const open = new Set();
/** Also after a test that failed halfway. */
export const hangUp = () => Promise.all([...open].map(close => close()));
/** A browser that listens. Gives the events it has heard. */
export async function listen(channel, options = {}) {
  const client = createClient(URL_, ANON, { auth: { persistSession: false } }), heard = [];
  const ch = client.channel(channel, { config: { private: true, ...options } }).on('broadcast', { event: '*' }, m => heard.push({ event: m.event, ...m.payload }));
  const status = await new Promise(done => { ch.subscribe((s, e) => { if (s !== 'CLOSED') done(e ? `${s}: ${e.message}` : s); }); });
  const close = async () => { open.delete(close); await client.removeAllChannels(); client.realtime.disconnect(); };
  open.add(close);
  return { status, heard, ch, close };
}
/**
 * After a rest, Realtime needs a moment before it passes on the first event, although it already says SUBSCRIBED.
 * It rests as soon as nobody listens for a while, so with `stay` this keeps listening until the tests are over.
 */
export async function warmUp({ stay = false } = {}) {
  const { all: [a], channel } = await match(2), ear = await listen(channel);
  for (let i = 0; i < 20 && !ear.heard.length; i++) { await a.cast(); await sleep(500); }
  if (stay) open.delete(ear.close); else await ear.close();
  if (!ear.heard.length) throw new Error('Realtime sends nothing');
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
