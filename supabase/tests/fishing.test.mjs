// The rules and the safety of the online game, on the local database.
//   npm run db:start && npm run test:db
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { ANON, Player, URL_, empty, fakeClock, gameCode, hangUp, listen, match, pass, people, restore, rpc, sleep, sql, warmUp } from './kit.mjs';

const game = await gameCode();
before(async () => { fakeClock(); await warmUp({ stay: true }); fakeClock(); });
after(restore);
beforeEach(empty);
afterEach(hangUp);

const seatRow = (room, seat) => sql(`select to_jsonb(p) - 'person' from fishing.players p where room_id = '${room}' and seat = ${seat}`);
const set = (room, seat, change) => sql(`update fishing.players set ${change} where room_id = '${room}' and seat = ${seat}`);
/** Moves the match, so that this many seconds of it are over now. */
const to = (room, second) => sql(`update fishing.rooms set starts_at = fishing.clock() - make_interval(secs => ${second}), ends_at = fishing.clock() - make_interval(secs => ${second}) + make_interval(mins => minutes) where id = '${room}'`);
/** Casts, waits long enough and lands. */
async function fish(p, zone = 'shallows', quality = 0.5) { const c = await p.cast(zone); pass(15); return p.land(c.cast, quality); }

// ------------------------------------------------------------------- numbers
test('the database has the same numbers as the game', async () => {
  const { now, ...config } = await rpc('fishing_config');
  assert.ok(Math.abs(now - Date.now()) < 5000);
  assert.deepEqual(config, JSON.parse(JSON.stringify(game.serverConfig())));
});

test('the odds of the fish are those of the game, also with luck, and in full and low water', async () => {
  const { all: [who], room } = await match(2), { WATER: w } = game;
  // 3,000 casts, in which nothing is sent, and which are then thrown away. The water is put back before each of them.
  const draw = (zone, up, level) => sql(`begin;
    create or replace function fishing.tell(p_room uuid, p_event text, p_payload jsonb) returns bigint language sql as 'select 1::bigint';
    update fishing.players set upgrades = '${up}';
    do $$ begin for i in 1..3000 loop
      update fishing.rooms set plan = jsonb_set(plan, '{water}', jsonb_build_object('${zone}', jsonb_build_array(${level}, fishing.ms(fishing.clock())))) where id = '${room}';
      perform public.fishing_cast('${who.key}', '${zone}', gen_random_uuid());
    end loop; end $$;
    select jsonb_object_agg(fish, n) from (select fish, count(*) n from fishing.casts group by fish) x;
    rollback;`);
  for (const [zone, up, level, luck] of [['shallows', '{}', 0.5, 1], ['deep', '{lucky}', 0.5, game.UPGRADES.lucky], ['reef', '{}', 1, w.luck], ['deep', '{lucky}', 0.1, null]]) {
    const got = draw(zone, up, level), { fish: list } = game.ZONES[zone], last = list.length - 1, rare = list[last].chance * luck, few = list.slice(0, w.small).reduce((n, f) => n + f.chance, 0);
    list.forEach((f, i) => {
      const want = luck === null ? (i < w.small ? (f.chance / few) * 100 : 0) : i === last ? rare : (f.chance / (100 - list[last].chance)) * (100 - rare);
      const is = (got[f.id] ?? 0) / 30, room = 4 * Math.sqrt((want * (100 - want)) / 3000);
      assert.ok(Math.abs(is - want) <= room, `${f.id} in the ${zone} at ${level}: ${is.toFixed(1)}% instead of ${want.toFixed(1)}%`);
    });
  }
});

// -------------------------------------------------------------------- safety
test('nobody can read or change a table, or call an inner function', async () => {
  await match(2);
  const get = (path, headers = {}) => fetch(`${URL_}/rest/v1/${path}`, { headers: { apikey: ANON, authorization: `Bearer ${ANON}`, ...headers } }).then(r => r.status);
  for (const t of ['people', 'rooms', 'players', 'casts', 'sabotages']) {
    assert.equal(await get(t), 404, t);
    assert.equal(await get(t, { 'accept-profile': 'fishing' }), 406, t);
    for (const role of ['anon', 'authenticated']) assert.throws(() => sql(`set role ${role}; select * from fishing.${t};`), /permission denied/);
  }
  for (const f of ['view', 'cards', 'settle', 'part', 'set_start', 'tell']) assert.equal((await rpc(f, { p_room: randomUUID() })).status, 404, f);
  // Sending fails with a warning only, so count what has arrived.
  for (const role of ['anon', 'authenticated']) sql(`set role ${role}; select realtime.send('{}'::jsonb, 'x', 'fishing:x', true);`);
  assert.equal(sql(`select count(*) from realtime.messages where topic = 'fishing:x'`), 0);
});

test('only the functions of the game are open, and each of them has a fixed search path', () => {
  const open = sql(`select jsonb_agg(p.proname order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where p.proname like 'fishing\\_%' and n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`);
  assert.deepEqual(open, ['back', 'beat', 'cast', 'choose', 'config', 'create_room', 'hello', 'join_code', 'land', 'leave', 'offers', 'options', 'pull', 'quick_match', 'rematch', 'results', 'rod', 'sabotage', 'settle', 'shoo', 'start', 'state', 'time'].map(n => `fishing_${n}`));
  assert.equal(sql(`select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where (n.nspname = 'fishing' or p.proname like 'fishing\\_%') and not coalesce(p.proconfig @> array['search_path=""'], false)`), 0);
  // Read, not tried: this version of Postgres crashes when a guest calls a function that is refused.
  assert.deepEqual(sql(`select coalesce(jsonb_agg(p.proname), '[]') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'fishing' and has_function_privilege('anon', p.oid, 'execute')`), ['may_listen']);
  assert.equal(sql(`select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'fishing' and c.relkind = 'r' and c.relname <> 'test_clock' and not c.relrowsecurity`), 0);
});

test('a made-up key opens nothing, and a stored key cannot be read back', async () => {
  for (const key of ['', 'abc', 'Z'.repeat(64), "' or 1=1 --", null]) assert.ok((await rpc('fishing_state', { p_key: key })).code, String(key));
  assert.deepEqual(await new Player('x').state(), { ok: false, why: 'out' });
  const p = await new Player('Mia').hello();
  assert.ok(!JSON.stringify(sql('select jsonb_agg(to_jsonb(p)) from fishing.people p')).includes(p.key));
});

test('no answer or event tells which fish it is before it is landed', async () => {
  const { all: [a], channel } = await match(2), ear = await listen(channel), secret = new RegExp(game.FISH_IDS.join('|'));
  const c = await a.cast('deep');
  await sleep(600);
  assert.equal(ear.heard.filter(e => e.event === 'cast').length, 1);
  assert.doesNotMatch(JSON.stringify([c, ear.heard, await a.state()]), secret);
  pass(20);
  const landed = await a.land(c.cast);
  await sleep(400);
  assert.match(landed.fish, secret);
  assert.equal(ear.heard.find(e => e.event === 'catch').f, landed.fish);
  await ear.close();
});

test('an outsider cannot listen, and a listener cannot send', async () => {
  const { all: [a], channel } = await match(2);
  const guess = await listen(`fishing:${'0'.repeat(64)}`), open = await listen(channel, { private: false }), inside = await listen(channel), other = await listen(channel);
  assert.match(guess.status, /Unauthorized|ERROR/);
  assert.equal(inside.status, 'SUBSCRIBED');
  await inside.ch.send({ type: 'broadcast', event: 'catch', payload: { s: 1, pts: 999 } });
  await fetch(`${URL_}/realtime/v1/api/broadcast`, { method: 'POST', headers: { apikey: ANON, authorization: `Bearer ${ANON}`, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ topic: channel, event: 'catch', payload: { pts: 999 }, private: true }] }) });
  await a.cast();
  await sleep(700);
  assert.deepEqual(other.heard.map(e => e.event), ['cast']);
  assert.deepEqual(open.heard, []);
  for (const e of [guess, open, inside, other]) await e.close();
});

test('names are cleaned, and rude ones are refused', async () => {
  const p = new Player(), name = async n => { const r = await rpc('fishing_hello', { p_key: p.key, p_name: n }); return r.ok ? r.name : r.why; };
  assert.equal(await name('  Kapten   Budi  '), 'Kapten Budi');
  assert.equal(await name('<b>Zoë</b>'), 'bZoëb');
  assert.equal(await name('A name that is much too long'), 'A name that is m');
  for (const bad of ['', '   ', '!!!', 'sh1t', 'F u c k', 'k0ntol', 'b4ngsat']) assert.equal(await name(bad), 'name', bad);
  assert.equal((await rpc('fishing_hello', { p_key: p.key })).name, 'A name that is m');
  assert.match((await rpc('fishing_hello', { p_key: new Player().key })).name, /^\w+ \w+$/);
});

// --------------------------------------------------------------------- rooms
test('eleven people at the same moment make one full room and one of one', async () => {
  const all = await people(11), got = await Promise.all(all.map(p => p.call('quick_match')));
  assert.ok(got.every(g => g.ok));
  assert.deepEqual(sql('select jsonb_agg(n order by n) from (select count(*) n from fishing.players group by room_id) x'), [1, 10]);
  assert.equal(sql('select count(*) from (select 1 from fishing.players group by room_id, color having count(*) > 1) x'), 0);
  const full = (await all[0].state()).room.players.length === 10 ? all[0] : all[1], { room, now } = await full.state();
  assert.ok(room.starts - now <= 5000 && room.starts > now);
});

test('a quick match counts down from two players, and stops when one leaves', async () => {
  const [a, b, c] = await people(3);
  assert.equal((await a.call('quick_match')).room.starts, null);
  let s = await b.call('quick_match');
  assert.ok(Math.abs(s.room.starts - s.now - 20000) < 500);
  await b.call('leave');
  s = await a.state();
  assert.deepEqual([s.room.starts, s.room.plan, s.room.players.length], [null, null, 1]);
  await b.call('quick_match');
  pass(17.5);
  const late = await c.call('quick_match');
  assert.notEqual(late.room.id, s.room.id);
  assert.equal((await a.call('quick_match')).room.id, s.room.id, 'asking twice changes nothing');
});

test('somebody who has gone silent makes room in the lobby', async () => {
  const [a, b] = await people(2);
  await a.call('quick_match'); await b.call('quick_match');
  pass(15); await a.call('beat'); pass(4); assert.equal((await a.state()).room.players.length, 2);
  await b.call('leave'); await b.call('quick_match'); pass(15); await a.call('beat'); pass(1);
  sql(`update fishing.players set seen_at = seen_at - interval '40 seconds' where seat = 2`);
  await a.call('beat');
  const s = await a.state();
  assert.deepEqual([s.room.players.length, s.room.starts], [1, null]);
  assert.equal((await b.state()).why, 'out');
});

test('a private room: only its code, its host and ten seats', async () => {
  const all = await people(12), [host, guest] = all, { room } = await host.call('create_room');
  assert.match(room.code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal((await guest.call('join_code', { p_code: 'AAAAAA' })).why, 'code');
  assert.equal((await host.call('start')).why, 'few');
  assert.ok((await guest.call('join_code', { p_code: ` ${room.code.slice(0, 3).toLowerCase()}-${room.code.slice(3)} ` })).ok);
  assert.equal((await guest.call('options', { p_minutes: 10, p_sabotage: false })).why, 'host');
  assert.equal((await guest.call('start')).why, 'host');
  assert.equal((await host.call('options', { p_minutes: 6, p_sabotage: false })).why, 'value');
  assert.ok((await host.call('options', { p_minutes: 7, p_sabotage: false })).ok);
  const joined = await Promise.all(all.slice(2).map(p => p.call('join_code', { p_code: room.code })));
  assert.deepEqual([joined.filter(j => j.ok).length, joined.filter(j => j.why === 'full').length], [8, 2]);
  assert.equal((await all[2].call('quick_match')).room.open, true, 'a quick match never puts anybody in a private room');
  await host.call('leave');
  assert.equal((await guest.state()).room.host, 2, 'the longest waiting player is the new host');
  assert.ok((await guest.call('start')).ok);
  const s = await guest.state();
  assert.deepEqual([s.room.minutes, s.room.sabotage, s.room.plan.seconds, s.room.ends - s.room.starts], [7, false, 420, 420000]);
  assert.ok(!s.room.plan.ids.includes('tough'));
  assert.equal((await guest.call('options', { p_minutes: 5, p_sabotage: true })).why, 'locked');
  pass(6);
  assert.equal((await host.call('join_code', { p_code: room.code })).why, 'running');
});

test('leaving a match and coming back keeps the seat and the score', async () => {
  const { all: [a, b], code } = await match(2);
  await fish(a);
  const before_ = (await a.state()).room.players[0].score;
  assert.ok(before_ > 0);
  await a.call('leave');
  assert.equal((await a.state()).why, 'out');
  assert.equal((await b.state()).room.players[0].gone, true);
  assert.equal((await rpc('fishing_hello', { p_key: a.key })).back, true);
  const s = await a.call('back');
  assert.deepEqual([s.me.s, s.room.players[0].score, s.room.players[0].gone], [1, before_, false]);
  await a.call('leave');
  assert.equal((await a.call('join_code', { p_code: code })).me.s, 1);
  assert.equal((await rpc('fishing_hello', { p_key: a.key })).state.me.s, 1, 'a new page finds its match');
});

// ------------------------------------------------------------------- fishing
test('casting needs a running match and a real zone', async () => {
  const { all: [a] } = await match(2, { begun: false });
  assert.equal((await a.cast()).why, 'early');
  await a.call('start');
  assert.equal((await a.cast()).why, 'early');
  pass(5.2);
  assert.equal((await a.cast('moon')).why, 'value');
  const c = await a.cast('reef'), { bite: [soon, late], reel, tugs } = game.ZONES.reef;
  assert.ok(c.ok && c.reel === reel && c.tugs.length === tugs[0] && !c.hot);
  const wait = (c.bite - (await rpc('fishing_time'))) / 1000;
  assert.ok(wait > soon + 0.8 - 1 && wait < late + 0.8 + 0.1, `${wait}`);
  assert.equal((await a.cast('shallows')).hot, true);
  pass(300);
  assert.equal((await a.cast()).why, 'over');
});

test('busy water runs low, the others stay full, and it all comes back', async () => {
  const { all, room, channel } = await match(4), [a, b] = all, ear = await listen(channel), water = async () => (await a.state()).room.plan.water, { WATER: w } = game;
  assert.deepEqual(await water(), {}, 'full at the start');
  // The same sum as in water.ts, cast after cast.
  let was, seen = [];
  for (let i = 0; i < 9; i++) {
    const c = await all[i % 4].cast('reef'), now = (await water()).reef, level = game.levelAt(was, now[1]);
    assert.ok(Math.abs(now[0] - Math.max(0, level - game.takes('reef', 4))) < 0.0002, `cast ${i}: ${now[0]}`);
    // The bite follows from how it was before this line.
    const [soon, late] = game.ZONES.reef.bite, stock = game.stockAt(level), part = { full: w.soon, fair: 1, low: w.late }[stock], wait = (c.bite - now[1]) / 1000 - game.TIMES.cast;
    assert.ok(wait > soon * part - 0.02 && wait < late * part + 0.02, `${stock}: ${wait}`);
    seen.push(stock); was = now;
    if (i % 4 === 3) pass(3);
  }
  assert.deepEqual([...new Set(seen)], ['full', 'fair', 'low']);
  await sleep(300);
  assert.deepEqual(ear.heard.filter(e => e.event === 'cast').map(e => e.w).at(-1), was[0], 'everybody is told');
  assert.deepEqual(Object.keys(await water()), ['reef'], 'nobody has touched the others');
  const casts = sql('select count(*) from fishing.casts');
  assert.equal((await b.cast('reef', randomUUID())).ok, true);
  assert.equal(sql('select count(*) from fishing.casts'), casts + 1);
  pass(w.refill + 1);
  await a.cast('reef');
  assert.ok(Math.abs((await water()).reef[0] - (1 - game.takes('reef', 4))) < 0.0002, 'full again after a rest');
  // One more line than there are people counts less in a bigger room, and a refused or repeated cast takes nothing.
  const same = randomUUID(); await b.cast('deep', same); const once = (await water()).deep; await b.cast('deep', same); await b.cast('harbour');
  assert.deepEqual((await water()).deep, once);
  sql(`update fishing.rooms set ends_at = fishing.clock() - interval '3 seconds' where id = '${room}'`);
  await a.call('results'); await a.call('rematch'); for (const p of all.slice(1)) await p.call('rematch');
  await a.call('start'); pass(5.5);
  assert.deepEqual(await water(), {}, 'the next match begins with full water');
  await ear.close();
});

test('the same request gives the same cast, and there is never more than one line in the water', async () => {
  const { all: [a], room } = await match(2), id = randomUUID();
  const same = await Promise.all(Array.from({ length: 5 }, () => a.cast('deep', id)));
  assert.equal(new Set(same.map(c => c.cast)).size, 1);
  await Promise.all(Array.from({ length: 5 }, () => a.cast('deep')));
  assert.deepEqual(sql(`select jsonb_object_agg(state, n) from (select state, count(*) n from fishing.casts where room_id = '${room}' group by state) x`), { lost: 5, open: 1 });
});

test('too early is refused, twice counts once, too late is lost', async () => {
  const { all: [a, b], room } = await match(2);
  let c = await a.cast('deep');
  const early = await a.land(c.cast);
  assert.equal(early.why, 'early');
  pass(early.wait / 1000 - 2); assert.equal((await a.land(c.cast)).why, 'early');
  assert.equal((await b.land(c.cast)).why, 'gone', 'the cast of somebody else');
  pass(2.1);
  const all = await Promise.all(Array.from({ length: 6 }, () => a.land(c.cast, 1)));
  assert.equal(all.filter(r => r.n).length, 1, 'one event');
  assert.equal(new Set(all.map(({ n, ...r }) => JSON.stringify(r))).size, 1);
  assert.equal(seatRow(room, 1).landed, 1);
  assert.equal(seatRow(room, 1).score, all[0].score);
  c = await a.cast('shallows'); pass(60);
  assert.equal((await a.land(c.cast)).why, 'gone');
  assert.equal(seatRow(room, 1).streak, 0);
  assert.equal((await a.land(randomUUID())).why, 'gone');
});

test('points are exactly those of the game, whatever quality is sent', async () => {
  const { all: [a], room } = await match(2, { minutes: 10, sabotage: false });
  let score = 0, streak = 0;
  for (const [i, [zone, quality, up]] of [['shallows', 0, '{}'], ['reef', 1, '{}'], ['shallows', 0.37, '{}'], ['deep', 0.5, '{net}'], ['shallows', 7, '{net,line}'], ['reef', -3, '{net}'], ['shallows', 0.8, '{net}']].entries()) {
    set(room, 1, `upgrades = '${up}'`);
    if (i === 6) sql(`update fishing.rooms set starts_at = starts_at - interval '9 minutes 1 second' + (fishing.clock() - fishing.clock()), ends_at = fishing.clock() + interval '50 seconds'; update fishing.rooms set starts_at = ends_at - interval '10 minutes';`);
    const c = await a.cast(zone); pass(zone === 'deep' ? 12 : 9);
    const r = await a.land(c.cast, quality), rush = i === 6, base = game.ZONES[zone].fish.find(f => f.id === r.fish).points;
    streak++;
    const want = game.pointsOf({ base, quality, streak, upgrades: up.slice(1, -1).split(','), hot: c.hot, rush });
    assert.equal(r.points, want, `${zone} ${quality} ${up}`);
    score += want + (r.chest ? game.CHEST.points : 0);
    assert.deepEqual([r.score, r.streak, r.extras.includes('rush')], [score, streak, rush]);
  }
});

test('a fish that is landed at the bell counts, and a second later it does not', async () => {
  const { all: [a, b], room } = await match(2);
  sql(`update fishing.rooms set starts_at = fishing.clock() - interval '290 seconds', ends_at = fishing.clock() + interval '10 seconds' where id = '${room}'`);
  const [c, d] = [await a.cast(), await b.cast()];
  pass(9.8); await sleep(300); assert.ok((await a.land(c.cast)).ok);
  pass(1.2); assert.equal((await b.land(d.cast)).why, 'over');
});

// --------------------------------------------------------------------- rods
test('everybody picks their own rod until the match begins, and keeps it for the next one', async () => {
  const { all: [a, b], room, code } = await match(2, { begun: false }), rods = async p => (await p.state()).room.players.map(q => q.rod);
  assert.deepEqual(await rods(a), ['oak', 'oak'], 'the first rod');
  const ear = await listen((await a.state()).channel);
  assert.ok((await b.call('rod', { p_rod: 'needle' })).ok);
  assert.deepEqual([await rods(a), await rods(b)], [['oak', 'needle'], ['oak', 'needle']]);
  await sleep(400); assert.ok(ear.heard.length, 'the others are told'); await ear.close();
  for (const p_rod of ['golden', '', null, 'NEEDLE', '__proto__']) assert.equal((await a.call('rod', { p_rod })).why, 'value', String(p_rod));
  assert.equal((await rpc('fishing_rod', { p_key: 'f'.repeat(64), p_rod: 'oak' })).why, 'who');
  // Also during the countdown, but not later: then it is for the match after this one.
  await a.call('start'); assert.ok((await a.call('rod', { p_rod: 'bamboo' })).ok);
  assert.deepEqual(await rods(b), ['bamboo', 'needle']);
  pass(5.2); assert.ok((await a.call('rod', { p_rod: 'needle' })).ok);
  assert.deepEqual(await rods(b), ['bamboo', 'needle'], 'nobody changes rods in a match');
  assert.equal((await a.cast()).ok, true); assert.equal(seatRow(room, 1).rod, 'bamboo');
  pass(301); await a.call('results'); await b.call('rematch'); await a.call('rematch');
  assert.deepEqual(await rods(b), ['needle', 'needle'], 'the wish counts now');
  await b.call('leave'); const own = await b.call('create_room');
  assert.deepEqual(own.room.players.map(p => p.rod), ['needle'], 'taken along into another room');
  assert.notEqual(own.room.code, code);
});

test('a rod changes when a fish bites and how fast it can be landed, and nothing else', async () => {
  const { all: [a], room } = await match(2), times = {}, { soonest, cast: flight } = game.TIMES;
  /** Seconds until the bite and from there to the earliest landing, of so many casts. */
  const casts = async (rod, n, up = '{}') => {
    sql(`delete from fishing.casts where room_id = '${room}'`); set(room, 1, `rod = '${rod}', upgrades = '${up}'`);
    for (let i = 0; i < n; i++) assert.ok((await a.cast('shallows')).ok);
    return sql(`select jsonb_agg(jsonb_build_array((reply ->> 'bite')::float - fishing.ms(cast_at), fishing.ms(earliest) - (reply ->> 'bite')::float)) from fishing.casts where room_id = '${room}'`).map(([bite, least]) => [bite / 1000 - flight, least / 1000]);
  };
  for (const rod of game.ROD_IDS) {
    const { sooner, gold } = game.RODS[rod], { bite: [from, to], reel } = game.ZONES.shallows, all = await casts(rod, 25), waits = all.map(c => c[0]);
    assert.ok(Math.min(...waits) >= Math.max(soonest, from * game.WATER.soon - sooner) - 0.002 && Math.max(...waits) <= to * game.WATER.late - sooner + 0.002, `${rod}: ${Math.min(...waits)} to ${Math.max(...waits)}`);
    for (const [, least] of all) assert.ok(Math.abs(least - (reel / gold * 0.95 - 0.2)) < 0.003, `${rod}: ${least}`);
    times[rod] = all[0][1];
  }
  assert.ok(times.needle < times.bamboo && times.bamboo < times.oak);
  assert.ok((await casts('bamboo', 25, '{quick}')).every(([wait]) => wait >= soonest - 0.002), 'never at once');
});

// ------------------------------------------------------------------ upgrades
test('an offer opens at its time, can be taken once, and swaps what is owned', async () => {
  const { all: [a], room } = await match(2, { minutes: 10 }), at = game.TIMELINES[10].picks;
  const plan = sql(`select plan from fishing.rooms where id = '${room}'`), hidden = await a.state();
  assert.deepEqual([hidden.room.plan.picks, hidden.me.offers], [at, []]);
  assert.equal((await a.call('choose', { p_pick: 1, p_upgrade: plan.picks[0].offer[0] })).why, 'early');
  pass(at[0]);
  const { offers: [first] } = await a.call('offers');
  assert.deepEqual(first, { i: 1, offer: plan.picks[0].offer });
  const outside = plan.ids.find(u => !first.offer.includes(u));
  assert.equal((await a.call('choose', { p_pick: 1, p_upgrade: outside })).why, 'value');
  const two = await Promise.all([0, 1, 2].map(i => a.call('choose', { p_pick: 1, p_upgrade: first.offer[i] })));
  assert.deepEqual(two.map(r => r.ok ? 'ok' : r.why).sort(), ['ok', 'used', 'used']);
  const owned = seatRow(room, 1).upgrades;
  assert.equal(owned.length, 1);
  pass(at[1] - at[0]);
  assert.deepEqual((await a.state()).me.offers, [{ i: 2, offer: game.offerFor(plan.picks[1].offer, owned, plan.ids) }]);
});

// ------------------------------------------------------------------ sabotage
test('sabotage needs time, a full meter and a fair target, and a refusal costs nothing', async () => {
  const { all: [a, b, c, d], room } = await match(4), no = async (card, target) => (await a.attack(card, target)).why;
  assert.equal(await no('ink', 2), 'early');
  pass(30);
  assert.equal(await no('ink', 2), 'charge');
  set(room, 1, 'ready = true, score = 50'); set(room, 2, 'score = 90'); set(room, 3, 'score = 40'); set(room, 4, 'score = 5');
  assert.equal(await no('ink', 1), 'target');
  assert.equal(await no('ink', 9), 'target');
  assert.equal(await no('bomb', 2), 'value');
  assert.equal(await no('ink', 4), 'last');
  await c.call('leave');
  assert.equal(await no('ink', 3), 'target');
  await c.call('back');
  set(room, 3, `last_cast_at = fishing.clock() - interval '46 seconds'`);
  assert.equal(await no('ink', 3), 'target');
  assert.equal(seatRow(room, 1).ready, true);
  assert.ok((await a.attack('ink', 2)).ok);
  assert.equal(seatRow(room, 1).ready, false);
  assert.equal(await no('ink', 2), 'charge');
  void b; void d;
});

test('two attackers at once: one gets through, and the other keeps the charge', async () => {
  const { all: [, b, c, d, e], room } = await match(5);
  pass(30);
  sql(`update fishing.players set ready = true, score = 100 - seat * 10 where room_id = '${room}'`);
  const got = await Promise.all([b, c, d, e].map(p => p.attack('tangle', 1)));
  assert.deepEqual(got.map(g => g.ok ? 'ok' : g.why).sort(), ['immune', 'immune', 'immune', 'ok']);
  assert.equal(sql(`select count(*) from fishing.players where room_id = '${room}' and ready`), 4);
});

test('every card does what it says, and Tough Boat halves it', async () => {
  const { all: [a, b], room } = await match(2);
  pass(30);
  const { SABOTAGE: s } = game, ready = () => { set(room, 2, `ready = true`); set(room, 1, 'effect = null, immune_until = null, shield = false'); };
  for (const [up, share] of [['{}', 1], ['{tough}', s.tough]]) {
    set(room, 1, `upgrades = '${up}'`);
    ready(); await b.attack('tangle', 1);
    let c = await a.cast();
    assert.deepEqual([c.knot, c.hit, c.by], [s.tangle * share, 'tangle', 2]);
    assert.equal((await b.state()).room.players[0].ef, undefined);
    ready(); await b.attack('scare', 1);
    c = await a.cast();
    const wait = (c.bite - await rpc('fishing_time')) / 1000, [soon, late] = [game.ZONES.shallows.bite[0] * game.WATER.soon, game.ZONES.shallows.bite[1] * game.WATER.late];
    assert.ok(c.hit === 'scare' && wait > 0.8 + soon + s.scare * share - 0.6 && wait < 0.8 + late + s.scare * share + 0.1, `${wait}`);
    ready(); const theirs = seatRow(room, 2).score; await b.attack('seagull', 1);
    c = await a.cast(); pass(10);
    const mine = seatRow(room, 1).score, r = await a.land(c.cast, 0), chest = r.chest === 'points' ? game.CHEST.points : 0;
    assert.deepEqual([r.wants, r.by, r.score], [Math.round(r.points * s.steal * share + 1e-9), 2, mine + r.points + chest], 'the seagull has nothing yet');
    pass(1);
    assert.equal((await a.call('shoo', { p_cast: c.cast, p_away: false })).stolen, r.wants);
    assert.deepEqual([seatRow(room, 1).score, seatRow(room, 2).score], [r.score - r.wants, theirs + r.wants]);
    ready(); const ear = await listen((await a.state()).channel); await b.attack('ink', 1); await sleep(300);
    assert.equal(ear.heard.find(e => e.card === 'ink').long, s.ink * share);
    await ear.close();
    set(room, 2, 'ready = true');
    assert.equal((await b.attack('ink', 1)).why, 'immune');
    pass(s.ink * share + s.immune + 0.5);
    assert.ok((await b.attack('ink', 1)).ok);
  }
});

test('a seagull is driven away in time or has its share, and only once', async () => {
  const { all: [a, b], room, channel } = await match(2), { dodge } = game.SABOTAGE, ear = await listen(channel);
  pass(30);
  const land = async () => { set(room, 2, 'ready = true, score = 0'); set(room, 1, 'effect = null, immune_until = null, score = 0'); await b.attack('seagull', 1); const c = await a.cast(); pass(8); return { ...c, ...(await a.land(c.cast, 0)) }; };
  const shoo = (cast, away) => a.call('shoo', { p_cast: cast, p_away: away }), scores = () => [seatRow(room, 1).score, seatRow(room, 2).score];
  let c = await land(); pass(1);
  const all = [...await Promise.all([shoo(c.cast, true), shoo(c.cast, true)]), await shoo(c.cast, false)];
  assert.deepEqual(all.map(r => r.stolen), [0, 0, 0]);
  assert.deepEqual(scores(), [c.score, 0]);
  // Faster than any hand, and too late.
  c = await land(); assert.equal((await shoo(c.cast, true)).stolen, c.wants);
  c = await land(); pass(dodge.seconds + 2.2); assert.equal((await shoo(c.cast, true)).stolen, c.wants);
  // Nobody says anything: the next call of anybody settles it. And the next fish of the same player, too.
  c = await land(); pass(dodge.seconds + 2.2); await b.call('beat'); assert.deepEqual(scores(), [c.score - c.wants, c.wants]);
  assert.equal((await b.call('shoo', { p_cast: c.cast, p_away: true })).why, 'gone', 'not the fish of somebody else');
  await sleep(400);
  assert.deepEqual(ear.heard.filter(e => e.event === 'gull').map(e => e.stolen > 0), [false, true, true, true]);
  // At the bell it has its share.
  c = await land(); sql(`update fishing.rooms set starts_at = starts_at - interval '1 hour', ends_at = fishing.clock() - interval '2 seconds'`);
  const { players, tricks } = await a.call('results');
  assert.equal(players.find(p => p.s === 2).score, c.wants);
  assert.deepEqual(tricks.map(t => t[5]), [true, false, false, false, false]);
  await ear.close();
});

test('a knot and a duck can be driven away, but not all of it', async () => {
  const { all: [a, b], room } = await match(2), { tangle, scare, dodge } = game.SABOTAGE;
  pass(30);
  for (const card of ['tangle', 'scare']) {
    set(room, 2, 'ready = true'); set(room, 1, 'effect = null, immune_until = null'); await b.attack(card, 1);
    const c = await a.cast(), row = sql(`select jsonb_build_object('earliest', fishing.ms(earliest)) from fishing.casts where id = '${c.cast}'`), least = game.ZONES.shallows.reel / game.RODS[game.FIRST_ROD].gold * 0.95 * 1000 - 200;
    const want = c.bite + least + (card === 'tangle' ? tangle * dodge.keep : -scare * (1 - dodge.keep)) * 1000;
    assert.ok(Math.abs(row.earliest - want) < 5, `${card}: ${row.earliest - want}`);
    if (card === 'scare') assert.equal(c.scare, scare);
  }
});

// -------------------------------------------------------------------- duels
test('in a duel nobody pulls more than is possible, everybody is paid, and the best one gets the prize, once', async () => {
  const { all: [a, b, c, d], room, channel } = await match(4), [from] = game.TIMELINES[5].duels, { long, prize } = game.DUEL, ear = await listen(channel), pull = (p, n, done = false) => p.call('pull', { p_pulled: n, p_done: done });
  for (const p of [a, b, c]) await p.cast();
  await pull(a, 50); assert.equal(seatRow(room, 1).pull, 0, 'before it begins');
  pass(from + 4);
  await Promise.all([pull(a, 3), pull(b, 999), pull(c, -5), pull(a, 3), pull(b, 999)]);
  const most = game.LINE.goldPace * 5.5, b1 = seatRow(room, 2).pull;
  assert.ok(b1 > game.LINE.goldPace * 4 && b1 < most, `${b1}`);
  assert.deepEqual([seatRow(room, 1).pull, seatRow(room, 3).pull], [3, 0]);
  await sleep(300);
  assert.equal(ear.heard.filter(e => e.event === 'pull').length, 1, 'one message a second for the whole room');
  assert.equal((await c.state()).pulls[2], Math.round(b1 * 10) / 10);
  to(room, from + long - 0.4);
  await pull(a, 11.4, true); await pull(b, 9.2, true);
  to(room, from + long + 0.1);
  assert.equal((await a.state()).room.plan.fought[0], undefined, 'one of them is still on the way');
  await Promise.all([pull(c, 0.4, true), pull(a, 20, true)]);
  const won = (await a.state()).room.plan.fought[0];
  assert.deepEqual(won, [{ s: 1, p: 11.4, prize: 11 + prize }, { s: 2, p: 9.2, prize: 9 }, { s: 3, p: 0.4, prize: 0 }]);
  await Promise.all([a, b, c, d].flatMap(p => [pull(p, 5, true), p.call('settle')]));
  assert.deepEqual([1, 2, 3, 4].map(i => seatRow(room, i).score), [11 + prize, 9, 0, 0]);
  assert.deepEqual([1, 2].map(i => seatRow(room, i).pull), [0, 0]);
  await sleep(300);
  assert.equal(ear.heard.filter(e => e.event === 'duel').length, 1);
  await ear.close();
});

test('a duel does not wait for somebody who is gone, and costs nobody their streak', async () => {
  const { all: [a, b], room } = await match(2), [from] = game.TIMELINES[5].duels, { long } = game.DUEL;
  await fish(a); await fish(a);
  to(room, from - 1);
  await a.cast('deep'); await b.cast();
  to(room, from + long); sql(`update fishing.casts set cast_at = cast_at - interval '${long + 1} seconds'`);
  await a.call('pull', { p_pulled: 6, p_done: true });
  assert.equal(seatRow(room, 1).score, (await a.state()).room.players[0].score);
  assert.equal((await a.state()).room.plan.fought[0], undefined);
  pass(1.2); await a.call('pull', { p_pulled: 6, p_done: true });
  assert.equal((await a.state()).room.plan.fought[0][0].s, 1);
  await a.cast();
  assert.equal(seatRow(room, 1).streak, 2, 'the giant took that line');
  await a.cast();
  assert.equal(seatRow(room, 1).streak, 0, 'and this one was let go');
});

test('a quick match lasts 3 minutes for two or three, and 5 for more', async () => {
  const all = await people(4), looks = [];
  for (const p of all) { const { room } = await p.call('quick_match'); looks.push([room.minutes, room.starts && (room.ends - room.starts) / 60000, room.plan?.seconds ?? null]); }
  assert.deepEqual(looks, [[3, null, null], [3, 3, 180], [3, 3, 180], [5, 5, 300]]);
  await all[3].call('leave');
  const { room } = await all[0].state();
  assert.deepEqual([room.minutes, room.plan.duels, room.plan.rush], [3, game.TIMELINES[3].duels.map(d => [d, d + game.DUEL.long]), 180 - game.TIMELINES[3].rush]);
});

test('a shield stops one attack and is gone', async () => {
  const { all: [a, b], room } = await match(2);
  pass(30);
  sql(`update fishing.players set ready = true where room_id = '${room}'`);
  assert.ok((await a.attack('shield', null)).ok);
  set(room, 1, 'ready = true');
  assert.equal((await a.attack('shield', null)).why, 'shield');
  const hit = await b.attack('seagull', 1);
  assert.deepEqual([hit.ok, hit.blocked], [true, true]);
  const me = seatRow(room, 1);
  assert.deepEqual([me.shield, me.effect], [false, null]);
  assert.equal(seatRow(room, 2).ready, false);
});

test('the meter fills with fish: four for the leaders, three behind, one less for a Trickster', async () => {
  const { all: [a, b], room } = await match(2, { minutes: 10 });
  set(room, 1, 'score = 5000');
  const count = async p => { let n = 0, r; do { r = await fish(p); n++; } while (!r.ready && n < 9); return r.chest === 'charge' ? null : n; };
  const until = async (p, seat) => { for (;;) { set(room, seat, 'ready = false, charge = 0'); sql(`update fishing.rooms set starts_at = fishing.clock() - interval '40 seconds', ends_at = fishing.clock() + interval '560 seconds'`); const n = await count(p); if (n) return n; } };
  assert.equal(await until(a, 1), 4);
  assert.equal(await until(b, 2), 3);
  set(room, 2, `upgrades = '{trickster}'`);
  assert.equal(await until(b, 2), 2);
  // Only one can be kept.
  const r = await fish(b);
  assert.deepEqual([r.ready, r.charge], [true, 0]);
});

// -------------------------------------------------------------- hunt and end
test('the prizes of a hunt are paid once, however many ask', async () => {
  const { all, room } = await match(4), [from] = game.TIMELINES[5].hunts;
  pass(from - 3);
  for (const p of all.slice(0, 3)) { const c = await p.cast(); pass(3.6); await p.land(c.cast).then(async r => { if (r.why === 'early') { pass(r.wait / 1000 + 0.1); await p.land(c.cast); } }); }
  const caught = sql(`select jsonb_object_agg(seat, points) from fishing.casts where room_id = '${room}' and state = 'landed' and landed_at >= (select starts_at + interval '${from} seconds' from fishing.rooms where id = '${room}')`);
  const before_ = all.map((_, i) => seatRow(room, i + 1).score);
  assert.deepEqual((await all[3].state()).hunt, caught);
  assert.equal((await all[0].call('settle')).paid, 0);
  pass(31);
  await Promise.all([...all, ...all, ...all].map(p => p.call('settle')));
  const paid = all.map((_, i) => seatRow(room, i + 1).score - before_[i]), entered = Object.keys(caught).length;
  assert.deepEqual([...paid].sort((x, y) => y - x), [...game.HUNT.prizes.slice(0, entered), 0, 0, 0, 0].slice(0, 4));
  assert.equal(paid[3], 0, 'without a fish there is no prize');
  assert.equal(Object.keys((await all[0].state()).room.plan.won).length, 1);
});

test('everybody gets the same results, and ties are decided by the rules', async () => {
  const { all, room } = await match(4);
  assert.equal((await all[0].call('results')).why, 'running');
  sql(`update fishing.players set score = 100, scored_at = fishing.clock() - make_interval(secs => 10 - seat), rarest = 7 where room_id = '${room}'`);
  set(room, 3, 'rarest = 75'); set(room, 4, 'score = 120');
  await all[1].call('leave');
  await all[1].call('back');
  pass(301.5);
  const got = await Promise.all(all.map(p => p.call('results')));
  assert.equal(new Set(got.map(({ me, ...r }) => JSON.stringify(r))).size, 1);
  assert.deepEqual(got[0].players.map(p => p.s), [4, 3, 1, 2]);
  assert.deepEqual(got[0].players.map(p => p.w), [1, 0, 0, 0]);
  assert.deepEqual(got.map(g => g.me), [1, 2, 3, 4]);
});

test('the results tell the story of everybody', async () => {
  const { all: [a, b], room } = await match(2, { minutes: 3 });
  pass(30); set(room, 2, 'ready = true'); await b.attack('seagull', 1);
  const c = await a.cast(); pass(8); const r = await a.land(c.cast, 0); pass(1); await a.call('shoo', { p_cast: c.cast, p_away: false });
  const second = await fish(a, 'reef');
  pass(181);
  const got = await b.call('results'), [mine] = got.players.filter(p => p.s === 1);
  assert.deepEqual(mine.log.map(l => l.slice(1)), [[r.fish, r.points, r.wants], [second.fish, second.points, 0]]);
  assert.ok(mine.log[0][0] >= 38 && mine.log[0][0] <= 45, `${mine.log[0][0]}`);
  assert.deepEqual(got.tricks.map(t => t.slice(1)), [[2, 1, 'seagull', false, false, r.wants]]);
  assert.deepEqual([got.seconds, got.plan.duels.length, Object.keys(got.fought).length, mine.giants], [180, 2, 2, 0]);
});

test('friends can play again, with their wins and without their points', async () => {
  const { all, room } = await match(3);
  await fish(all[0]);
  assert.equal((await all[0].call('rematch')).why, 'running');
  await all[2].call('leave');
  pass(300);
  await all[0].call('results');
  const again = await Promise.all([all[1].call('rematch'), all[0].call('rematch')]);
  assert.ok(again.every(a => a.ok && a.room.round === 2 && a.room.starts === null && a.room.players.length === 2));
  assert.deepEqual(again[0].room.players.map(p => [p.score, p.w, p.ch]), [[0, 1, true], [0, 0, false]]);
  assert.equal((await all[2].state()).why, 'out');
  assert.ok((await all[0].call('start')).ok);
  pass(5.5);
  assert.ok((await all[0].cast()).ok);
  assert.equal(sql(`select count(*) from fishing.rooms where id = '${room}'`), 1);
});

// ------------------------------------------------------------------- realtime
test('events come in order without gaps, and the state agrees with them', async () => {
  const { all, channel } = await match(3), ear = await listen(channel), from = (await all[0].state()).n;
  await Promise.all(all.map(async p => { for (let i = 0; i < 3; i++) await p.cast(); }));
  pass(12);
  const c = await all[0].cast(); pass(10); await all[0].land(c.cast);
  await sleep(700);
  assert.deepEqual(ear.heard.map(e => e.n), Array.from({ length: 11 }, (_, i) => from + 1 + i));
  const s = await all[1].state(), last = ear.heard.at(-1);
  assert.equal(s.n, last.n);
  assert.deepEqual(last.p[0], s.room.players[0]);
  await ear.close();
});
