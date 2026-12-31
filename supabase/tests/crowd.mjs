// Simulated players in whole matches, in real time, on the local database.
//   node supabase/tests/crowd.mjs [players per room] [rooms] [seconds] [minutes]
// `seconds` below the length of a match skips its middle, so that a short run
// still has a start, the first giant, a Final Rush and an end.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { gameCode, listen, match, people, restore, fakeClock, rpc, sleep, sql, warmUp, Player } from './kit.mjs';

const [size = 10, rooms = 1, seconds = 75, minutes = 5] = process.argv.slice(2).map(Number), game = await gameCode();
const times = {}, calls = {}, why = {};
/** Counts and times every call of the players. */
const plain = Player.prototype.call;
Player.prototype.call = async function (name, args) {
  const t = performance.now(), r = await plain.call(this, name, args);
  (times[name] ??= []).push(performance.now() - t); calls[name] = (calls[name] ?? 0) + 1;
  if (!r?.ok) { const w = `${name}: ${r?.why ?? r?.message ?? r?.status}`; why[w] = (why[w] ?? 0) + 1; }
  return r;
};

/** A player of flesh and blood: some are quick, some miss a bite now and then. Everything they know comes from answers and events. */
async function play(p, i, began, ends, ear) {
  const skill = 0.25 + 0.6 * ((i * 7) % 10) / 9, know = { score: 0, scores: {} };
  ear.ch.on('broadcast', { event: '*' }, m => { for (const c of m.payload.p ?? []) know.scores[c.s] = c.score; });
  let beat = Date.now() + 5000 + Math.random() * 15000;
  const [from, to] = game.TIMELINES[minutes].duels.map(at => [began + at * 1000, began + (at + game.DUEL.long) * 1000])[0];
  let fought = false;
  while (Date.now() < ends - 300) {
    // Everybody pulls at the giant, and says once a second how far they are.
    if (!fought && Date.now() > from && Date.now() < to - 1000) {
      fought = true;
      let pulled = 0;
      while (Date.now() < to - 900) { await sleep(1000); pulled += 0.6 + skill * Math.random(); await p.call('pull', { p_pulled: pulled, p_done: false }); }
      await sleep(Math.max(0, to - Date.now()) + 60);
      await p.call('pull', { p_pulled: pulled, p_done: true });
      await sleep(700);
      continue;
    }
    if (Date.now() > beat) { await p.call('beat'); beat += 20000; }
    const zone = game.ZONE_IDS[Math.floor(Math.random() * 3)], c = await p.cast(zone);
    if (!c.ok) { await sleep(500); continue; }
    if (know.ready && Math.random() < 0.8) {
      const others = Object.keys(know.scores).map(Number).filter(s => s !== p.seat).sort((a, b) => know.scores[b] - know.scores[a]);
      const card = game.CARDS[Math.floor(Math.random() * 5)];
      for (const to of card === 'shield' ? [null] : others.slice(0, 3)) { const r = await p.attack(card, to); if (r.ok) { know.ready = false; break; } }
    }
    const now = await rpc('fishing_time'), wait = c.bite - now;
    await sleep(Math.max(0, wait) + 250 + Math.random() * 350);
    if (Math.random() < 0.12) { await sleep(2000); continue; }
    await sleep((c.knot + c.reel * (1.55 - 0.75 * skill)) * 1000);
    if (Date.now() > ends + 900) break;
    let r = await p.land(c.cast, skill * Math.random() * 1.2);
    if (r.why === 'early') { await sleep(r.wait + 30); r = await p.land(c.cast, skill); }
    if (r.ok) know.ready = r.ready;
    // A seagull is above it. The quick ones are fast enough.
    if (r.wants) { const away = Math.random() < skill; await sleep(away ? 1100 + Math.random() * 900 : 2400); await p.call('shoo', { p_cast: c.cast, p_away: away }); }
    const { offers } = Math.random() < 0.3 ? await p.call('offers') : { offers: [] };
    if (offers?.length) await p.call('choose', { p_pick: offers[0].i, p_upgrade: offers[0].offer[0] });
    await sleep(900 + Math.random() * 900);
  }
}

fakeClock();
try {
  await warmUp();
  sql('delete from fishing.rooms; delete from fishing.people;');
  const groups = [];
  for (let r = 0; r < rooms; r++) groups.push(await match(size, { minutes, begun: false }));
  const ears = await Promise.all(groups.flatMap(g => g.all.map(async p => (p.ear = await listen(g.channel)))));
  assert.ok(ears.every(e => e.status === 'SUBSCRIBED'), ears.map(e => e.status).join());
  for (const k of [times, calls, why]) for (const n of Object.keys(k)) delete k[n];
  await Promise.all(groups.map(g => g.all[0].call('start')));
  await sleep(5100);
  const whole = minutes * 60, short = Math.min(seconds, whole), began = Date.now(), ends = began + short * 1000;
  // Half of the time from the start, or until the first giant is gone, and the rest up to the bell.
  const first = Math.max(short / 2, game.TIMELINES[minutes].duels[0] + game.DUEL.long + 3);
  assert.ok(first < short, `at least ${Math.ceil(first + 15)} seconds, please`);
  if (short < whole) setTimeout(() => sql(`update fishing.rooms set starts_at = starts_at - make_interval(secs => ${whole - short}), ends_at = ends_at - make_interval(secs => ${whole - short});`), first * 1000);
  await Promise.all(groups.flatMap(g => g.all.map((p, i) => play(p, i, began, ends, p.ear))));
  await sleep(Math.max(0, ends + 1600 - Date.now()));
  let sent = 0;
  for (const g of groups) {
    const got = await Promise.all(g.all.map(p => p.call('results')));
    assert.ok(got.every(r => r.ok), JSON.stringify(got[0]));
    assert.equal(new Set(got.map(({ me, n, ...r }) => JSON.stringify(r))).size, 1, 'everybody sees the same results');
    await sleep(300);
    const final = Object.fromEntries(got[0].players.map(p => [p.s, p.score]));
    for (const p of g.all) {
      const ns = p.ear.heard.map(e => e.n), known = {};
      for (const e of p.ear.heard) for (const c of e.p ?? []) known[c.s] = c.score;
      assert.deepEqual(ns, ns.map((_, i) => ns[0] + i), `seat ${p.seat} misses an event`);
      for (const [s, score] of Object.entries(known)) assert.equal(score, final[s], `seat ${p.seat} believes a wrong score of ${s}`);
      sent += ns.length;
    }
    // The points in the table are those of the fish, the chests, the hunts and the giants. A seagull only carries them around.
    const sum = sql(`select coalesce(sum(points + case when result ->> 'chest' = 'points' then 15 else 0 end), 0) from fishing.casts where room_id = '${g.room}' and state = 'landed'`), won = sql(`select coalesce(sum((w ->> 'prize')::int), 0) from fishing.rooms r, jsonb_each(r.plan -> 'won') h, jsonb_array_elements(h.value) w where r.id = '${g.room}'`),
      giants = sql(`select coalesce(sum((w ->> 'prize')::int), 0) from fishing.rooms r, jsonb_each(r.plan -> 'fought') h, jsonb_array_elements(h.value) w where r.id = '${g.room}'`);
    assert.equal(got[0].players.reduce((a, p) => a + p.score, 0), sum + won + giants, 'no point is made or lost on the way');
    assert.ok(giants > 0, 'somebody has pulled the giant');
    g.scores = got[0].players.map(p => p.score); g.results = got[0];
  }
  const all = Object.values(times).flat().sort((a, b) => a - b), at = (l, q) => +l[Math.min(l.length - 1, Math.floor(l.length * q))].toFixed(0);
  const events = sent / size, total = all.length + sent + events;
  console.log(JSON.stringify({ players: size * rooms, seconds: short, scores: groups.slice(0, 2).map(g => g.scores), calls, refused: why,
    ms: { half: at(all, 0.5), most: at(all, 0.95), worst: at(all, 1) }, by: Object.fromEntries(Object.entries(times).map(([n, l]) => [n, at(l.sort((a, b) => a - b), 0.95)])),
    perSecond: { calls: +(all.length / short).toFixed(1), messages: +((sent + events) / short).toFixed(1) }, realtimePerRoom: Math.round((sent + events) / rooms), total: Math.round(total) }, null, 1));
  const hits = groups.flatMap(g => g.results.hits); const birds = groups.flatMap(g => g.results.tricks).filter(t => t[3] === 'seagull' && !t[4]);
  console.log('attacks', hits.reduce((a, h) => a + h.n, 0), 'stolen', hits.reduce((a, h) => a + h.stolen, 0), 'seagulls', birds.length, 'chased', birds.filter(t => t[5]).length, 'giant', JSON.stringify(groups[0].results.fought[0]));
  await Promise.all(ears.map(e => e.close()));
} finally { restore(); }
process.exit(0);
