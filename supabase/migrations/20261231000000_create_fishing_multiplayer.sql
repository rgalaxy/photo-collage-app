-- ============================================================================
-- Tiny Tides (fishing game): online matches for 2 to 10 players
-- ============================================================================
-- NOT YET FOR THE REAL PROJECT. It is being developed on the local database in
-- supabase/local (npm run db:start). When it is ready: Supabase dashboard ->
-- SQL Editor -> New query -> paste -> Run. Safe to run more than once: it
-- replaces the functions and keeps the tables.
--
-- It does not touch the tables, policies or settings of the other games.
--
-- How it is protected
--   * There is no login. Each browser makes a secret key of 64 characters and
--     sends it with every call. Only a hash of it is stored.
--   * The tables live in the schema `fishing`, which the API does not offer.
--     Row Level Security is on and has no policies, so nobody can read or
--     write them directly. The functions `public.fishing_*` are the only door.
--   * The database draws every fish, keeps it secret until it is landed, checks
--     the time, and counts the points. The browser only says "cast here" and
--     "landed, this cleanly".
--   * The inner functions are in that same hidden schema. Do not move one to `public`
--     and then take it away from guests: in the version we develop on (Postgres
--     17.6.1.106 with supautils), refusing a function to `anon` crashes the server.
--   * Each room has a private Realtime channel with a random name that only its
--     players are told. The browser can listen, and cannot send.
--
-- One lock per room makes every action a single step. Ten people joining at the
-- same moment, or two attacks on one player, are handled one after the other.
-- ============================================================================

create schema if not exists fishing;
revoke all on schema fishing from public;

-- 1) Tables ------------------------------------------------------------------
create table if not exists fishing.people (
  key_hash   bytea       primary key,
  name       text        not null check (char_length(name) between 1 and 16),
  color      smallint    not null default 0 check (color between 0 and 9),
  room_id    uuid,
  seen_at    timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists fishing.rooms (
  id         uuid        primary key default gen_random_uuid(),
  channel    text        not null unique,
  code       text        unique,
  open       boolean     not null,
  mode       text        not null default 'ffa' check (mode in ('ffa')),
  minutes    smallint    not null default 3 check (minutes in (3, 5, 7, 10)),
  sabotage   boolean     not null default true,
  host       smallint,
  round      integer     not null default 1,
  starts_at  timestamptz,
  ends_at    timestamptz,
  plan       jsonb,
  hunts_paid smallint    not null default 0,
  duels_paid smallint    not null default 0,
  pulled_at  timestamptz,
  closed     boolean     not null default false,
  n          bigint      not null default 0,
  created_at timestamptz not null default now()
);
comment on column fishing.rooms.n is 'Number of the last event. Players use it to notice a missing one.';

create table if not exists fishing.players (
  room_id      uuid        not null references fishing.rooms (id) on delete cascade,
  seat         smallint    not null check (seat between 1 and 10),
  person       bytea       not null references fishing.people (key_hash) on delete cascade,
  name         text        not null,
  color        smallint    not null,
  joined_at    timestamptz not null,
  seen_at      timestamptz not null,
  gone         boolean     not null default false,
  wins         integer     not null default 0,
  champion     boolean     not null default false,
  score        integer     not null default 0,
  scored_at    timestamptz,
  last_cast_at timestamptz,
  streak       integer     not null default 0,
  best_streak  integer     not null default 0,
  landed       integer     not null default 0,
  quality_sum  real        not null default 0,
  rarest       integer     not null default 0,
  rod          text        not null default 'oak',
  upgrades     text[]      not null default '{}',
  picked       integer[]   not null default '{}',
  charge       smallint    not null default 0,
  ready        boolean     not null default false,
  shield       boolean     not null default false,
  effect       text,
  effect_by    smallint,
  immune_until timestamptz,
  raid         jsonb,
  pull         real        not null default 0,
  pulled       boolean     not null default false,
  primary key (room_id, seat),
  unique (room_id, person)
);

-- For a database that was made before there were rods.
alter table fishing.people  add column if not exists rod text not null default 'oak';
alter table fishing.players add column if not exists rod text not null default 'oak';
comment on column fishing.people.rod is 'The rod they picked last. A player takes it along into a room, and it cannot change during a match.';
comment on column fishing.players.raid is 'A seagull above a fish that has just been landed: which, whose, what it wants, and until when it can be driven away.';
comment on column fishing.players.pull is 'How much they have pulled in the duel that is on, and in `pulled` whether that was their last report.';

create table if not exists fishing.casts (
  id        uuid        primary key default gen_random_uuid(),
  room_id   uuid        not null references fishing.rooms (id) on delete cascade,
  round     integer     not null,
  seat      smallint    not null,
  request   uuid        not null,
  zone      text        not null,
  hot       boolean     not null,
  fish      text        not null,
  base      integer     not null,
  rare      boolean     not null,
  reply     jsonb       not null,
  earliest  timestamptz not null,
  latest    timestamptz not null,
  cast_at   timestamptz not null,
  state     text        not null default 'open' check (state in ('open', 'landed', 'lost', 'dropped')),
  landed_at timestamptz,
  points    integer,
  result    jsonb,
  unique (room_id, seat, request)
);
create index if not exists fishing_casts_by_round on fishing.casts (room_id, round, seat);
-- One open cast per player, whatever happens.
create unique index if not exists fishing_one_open_cast on fishing.casts (room_id, seat) where state = 'open';

create table if not exists fishing.sabotages (
  id      bigint      generated always as identity primary key,
  room_id uuid        not null references fishing.rooms (id) on delete cascade,
  round   integer     not null,
  request uuid        not null,
  by_seat smallint    not null,
  to_seat smallint    not null,
  card    text        not null,
  at      timestamptz not null,
  blocked boolean     not null default false,
  chased  boolean     not null default false,
  points  integer     not null default 0,
  result  jsonb       not null,
  unique (room_id, by_seat, request)
);
create index if not exists fishing_sabotages_by_round on fishing.sabotages (room_id, round);

alter table fishing.people    enable row level security;
alter table fishing.rooms     enable row level security;
alter table fishing.players   enable row level security;
alter table fishing.casts     enable row level security;
alter table fishing.sabotages enable row level security;
revoke all on all tables in schema fishing from public, anon, authenticated;

-- 2) The numbers of the game --------------------------------------------------
-- A copy of `serverConfig()` in src/app/pages/fishing-game/fishing-data.ts.
-- `npm run test:db` fails when the two are not the same.
create or replace function fishing.config() returns jsonb language sql immutable set search_path = '' as $f$
  select $config${"zones":{"shallows":{"bite":[1,2.5],"reel":3,"tugs":[0,0],"fish":[{"id":"anchovy","chance":38,"points":7},{"id":"crab","chance":22,"points":10},{"id":"clownfish","chance":18,"points":12},{"id":"flyingfish","chance":11,"points":15},{"id":"pufferfish","chance":8,"points":19},{"id":"moonjelly","chance":3,"points":40}]},"reef":{"bite":[2,4],"reel":5,"tugs":[1,1],"fish":[{"id":"mackerel","chance":40,"points":12},{"id":"parrotfish","chance":24,"points":15},{"id":"lionfish","chance":15,"points":18},{"id":"octopus","chance":10,"points":21},{"id":"turtle","chance":7,"points":25},{"id":"seahorse","chance":4,"points":60}]},"deep":{"bite":[3,6],"reel":8,"tugs":[2,3],"fish":[{"id":"snapper","chance":38,"points":20},{"id":"grouper","chance":24,"points":24},{"id":"anglerfish","chance":16,"points":27},{"id":"hammerhead","chance":11,"points":31},{"id":"swordfish","chance":7,"points":36},{"id":"lanternray","chance":4,"points":75}]}},"times":{"soonest":0.4,"cast":0.8,"hook":2,"reelLimit":3,"leap":1,"rareLeap":1.7,"reveal":1.5,"escape":1.5},"line":{"goldPace":1.8},"relaxed":{"hook":3.5},"clean":0.2,"streaks":[[3,0.1],[5,0.2]],"hot":{"every":60,"notice":10,"bonus":0.25},"rushTimes":2,"chest":{"chance":0.05,"points":15},"upgrades":{"line":1.15,"quick":0.8,"lucky":1.5,"net":0.1},"ids":["line","quick","lucky","net","trickster","tough"],"offer":3,"rods":{"bamboo":{"sooner":0.65,"gold":1.8},"oak":{"sooner":0,"gold":1.68},"needle":{"sooner":0,"gold":2.1}},"timelines":{"3":{"picks":[25,88],"hunts":[95],"storms":[[60,82]],"duels":[40,130],"rush":30},"5":{"picks":[75,165],"hunts":[105],"storms":[[180,225]],"duels":[42,146],"rush":60},"7":{"picks":[120,240],"hunts":[150,300],"storms":[[225,270]],"duels":[48,195,340],"rush":60},"10":{"picks":[150,300,450],"hunts":[180,360],"storms":[[240,285],[480,525]],"duels":[66,220,332,425],"rush":60}},"hunt":{"long":30,"prizes":[60,30,15]},"duel":{"long":12,"each":1,"prize":30},"storm":{"tugs":1,"luck":2},"water":{"refill":25,"feeds":0.5,"least":1.2,"handling":4,"full":0.66,"low":0.33,"soon":0.7,"late":1.5,"luck":2,"small":2},"cards":["seagull","tangle","scare","ink","shield"],"sabotage":{"from":30,"charge":{"top":4,"bottom":3,"least":2},"steal":0.35,"tangle":2.5,"scare":3,"ink":4,"dodge":{"taps":9,"relaxed":6,"seconds":2.4,"keep":0.3},"immune":15,"mercy":4,"trickster":1,"tough":0.5},"lobby":{"most":10,"least":2,"wait":20,"full":5,"shut":3,"start":5,"beat":10,"silent":25,"idle":45,"few":3}}$config$::jsonb
$f$;

-- 3) Small helpers -------------------------------------------------------------
/* The only clock. Tests replace it to make a match pass quickly. */
create or replace function fishing.clock() returns timestamptz language sql volatile set search_path = '' as $f$ select clock_timestamp() $f$;
create or replace function fishing.ms(t timestamptz) returns bigint language sql immutable set search_path = '' as $f$ select (extract(epoch from t) * 1000)::bigint $f$;
create or replace function fishing.span(seconds double precision) returns interval language sql immutable set search_path = '' as $f$ select make_interval(secs => seconds) $f$;
create or replace function fishing.no(why text) returns jsonb language sql immutable set search_path = '' as $f$ select jsonb_build_object('ok', false, 'why', why) $f$;
create or replace function fishing.lobby(what text) returns integer language sql immutable set search_path = '' as $f$ select (fishing.config() -> 'lobby' ->> what)::integer $f$;
/* How much everybody has pulled in the duel that is on. */
create or replace function fishing.pulls(p_room uuid) returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_object_agg(seat, round(pull::numeric, 1)), '{}'::jsonb) from fishing.players where room_id = p_room and pull > 0
$f$;
create or replace function fishing.shuffled(list jsonb, most integer) returns jsonb language sql volatile set search_path = '' as $f$
  select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements(list) x order by random() limit most) s
$f$;

/* Whether something is on at this second of the match, in a list of [from, to]. */
create or replace function fishing.during(spans jsonb, at double precision) returns boolean language sql immutable set search_path = '' as $f$
  select exists (select 1 from jsonb_array_elements(spans) s where at >= (s ->> 0)::float and at < (s ->> 1)::float)
$f$;

create or replace function fishing.nickname() returns text language sql volatile set search_path = '' as $f$
  select (array['Sunny','Salty','Happy','Lucky','Breezy','Merry','Jolly','Snug','Brave','Dozy','Minty','Cosy'])[1 + floor(random() * 12)::int] || ' ' ||
         (array['Otter','Puffin','Turtle','Pelican','Crab','Dolphin','Heron','Walrus','Seal','Gull','Newt','Clam'])[1 + floor(random() * 12)::int]
$f$;

/* A name that can be shown to others, or null. A short list of words, in English and Indonesian. */
create or replace function fishing.clean_name(raw text) returns text language plpgsql immutable set search_path = '' as $f$
declare
  v text := left(btrim(regexp_replace(regexp_replace(coalesce(raw, ''), '[^[:alnum:] ''._!-]', '', 'g'), '\s+', ' ', 'g')), 16);
  plain text := regexp_replace(translate(lower(v), '013457@$!', 'oieastasi'), '[^a-z]', '', 'g');
begin
  v := btrim(v);
  if v !~ '[[:alnum:]]' then return null; end if;
  if plain ~ '(fuck|shit|cunt|bitch|nigg|fagg|rape|whore|slut|dick|cock|penis|vagina|porn|nazi|hitler|asshole|bastard|kontol|memek|ngentot|entot|jembut|bangsat|anjing|pepek|perek|lonte|bajingan|goblok|tolol|jancok|pantek)' then return null; end if;
  return v;
end $f$;

/* Sends an event to everybody in the room, with the next number. */
create or replace function fishing.tell(p_room uuid, p_event text, p_payload jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_channel text; v_n bigint;
begin
  update fishing.rooms set n = n + 1 where id = p_room returning channel, n into v_channel, v_n;
  perform realtime.send(p_payload || jsonb_build_object('n', v_n, 'at', fishing.ms(fishing.clock())), p_event, v_channel, true);
  return v_n;
end $f$;

/* What everybody may know about a player. Every event carries this for the players it changes. */
create or replace function fishing.card(p fishing.players) returns jsonb language sql stable set search_path = '' as $f$
  select jsonb_strip_nulls(jsonb_build_object(
    's', p.seat, 'name', p.name, 'c', p.color, 'score', p.score, 'k', p.streak, 'rod', p.rod, 'up', p.upgrades,
    'sh', p.shield, 'ef', p.effect, 'im', fishing.ms(p.immune_until), 'gone', p.gone, 'w', p.wins, 'ch', p.champion,
    'at', fishing.ms(p.last_cast_at), 'rare', p.rarest, 'sc', fishing.ms(p.scored_at)))
$f$;
create or replace function fishing.cards(p_room uuid, variadic seats smallint[]) returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(fishing.card(p) order by p.seat), '[]'::jsonb) from fishing.players p where p.room_id = p_room and p.seat = any (seats)
$f$;

/* The room as everybody sees it. Offers are not in it before they are opened. */
create or replace function fishing.room_view(p_room uuid) returns jsonb language sql stable security definer set search_path = '' as $f$
  select jsonb_build_object(
    'id', r.id, 'code', r.code, 'open', r.open, 'mode', r.mode, 'minutes', r.minutes, 'sabotage', r.sabotage, 'host', r.host, 'round', r.round,
    'starts', fishing.ms(r.starts_at), 'ends', fishing.ms(r.ends_at),
    'plan', case when r.plan is null then null else (r.plan - 'picks') || jsonb_build_object('picks', (select coalesce(jsonb_agg((p ->> 'at')::int), '[]'::jsonb) from jsonb_array_elements(r.plan -> 'picks') p)) end,
    'players', (select coalesce(jsonb_agg(fishing.card(p) order by p.seat), '[]'::jsonb) from fishing.players p where p.room_id = r.id))
  from fishing.rooms r where r.id = p_room
$f$;

/* Best first. Ties go to the rarest fish, then to who had the score first. */
create or replace function fishing.ranking(p_room uuid, p_all boolean) returns table (seat smallint, place bigint, players bigint) language sql stable security definer set search_path = '' as $f$
  select p.seat, row_number() over (order by p.score desc, p.rarest desc, p.scored_at asc nulls last, p.seat), count(*) over ()
  from fishing.players p where p.room_id = p_room and (p_all or not p.gone)
$f$;

/* Fish that fill the meter of this player, right now. */
create or replace function fishing.need(p fishing.players) returns integer language sql stable security definer set search_path = '' as $f$
  select greatest((c ->> 'least')::int,
    (select case when k.place <= ceil(k.players / 2.0) then (c ->> 'top')::int else (c ->> 'bottom')::int end from fishing.ranking(p.room_id, false) k where k.seat = p.seat)
    - case when 'trickster' = any (p.upgrades) then (s ->> 'trickster')::int else 0 end)
  from (select fishing.config() -> 'sabotage' as s, fishing.config() -> 'sabotage' -> 'charge' as c) x
$f$;

/* The offers that are open for this player: what they own is swapped for something they do not. The same as offerFor() in match-plan.ts. */
create or replace function fishing.offers(p fishing.players, r fishing.rooms) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare
  at double precision := extract(epoch from fishing.clock() - r.starts_at); i int := 0; o jsonb; one jsonb; u text; spare text[]; ids text[]; list jsonb := '[]'::jsonb;
begin
  if r.plan is null or at < 0 then return list; end if;
  for one in select x from jsonb_array_elements(r.plan -> 'picks') with ordinality t(x, k) order by k loop
    i := i + 1;
    continue when at < (one ->> 'at')::float or i = any (p.picked);
    ids := array(select jsonb_array_elements_text(one -> 'offer'));
    spare := array(select a from jsonb_array_elements_text(r.plan -> 'ids') with ordinality t(a, k) where not a = any (p.upgrades) and not a = any (ids) order by k);
    o := '[]'::jsonb;
    foreach u in array ids loop
      if u = any (p.upgrades) then u := spare[1]; spare := spare[2:]; end if;
      if u is not null then o := o || to_jsonb(u); end if;
    end loop;
    list := list || jsonb_build_array(jsonb_build_object('i', i, 'offer', o));
  end loop;
  return list;
end $f$;

/* Everything one player needs to draw the room, also after being away. */
create or replace function fishing.view(p_room uuid, p_seat smallint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare r fishing.rooms; p fishing.players;
begin
  select * into r from fishing.rooms where id = p_room;
  select * into p from fishing.players where room_id = p_room and seat = p_seat;
  return jsonb_build_object('ok', true, 'now', fishing.ms(fishing.clock()), 'n', r.n, 'channel', r.channel, 'room', fishing.room_view(p_room),
    'me', jsonb_build_object('s', p.seat, 'charge', p.charge, 'ready', p.ready, 'need', fishing.need(p), 'offers', fishing.offers(p, r)),
    'pulls', case when fishing.during(r.plan -> 'duels', extract(epoch from fishing.clock() - r.starts_at)::float) then fishing.pulls(p_room) end,
    'hunt', (select coalesce(jsonb_object_agg(x.seat, x.sum), '{}'::jsonb) from jsonb_array_elements(r.plan -> 'hunts') h
      join lateral (select c.seat, sum(c.points)::int as sum from fishing.casts c where c.room_id = p_room and c.round = r.round and c.state = 'landed'
        and c.landed_at >= r.starts_at + fishing.span((h ->> 0)::float) and c.landed_at < r.starts_at + fishing.span((h ->> 1)::float) group by c.seat) x on true
      where fishing.during(jsonb_build_array(h), extract(epoch from fishing.clock() - r.starts_at)::float)));
end $f$;

-- 4) Who is calling -------------------------------------------------------------
create or replace function fishing.hash(p_key text) returns bytea language plpgsql immutable set search_path = '' as $f$
begin
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then raise exception 'This is not a player key' using errcode = '22023'; end if;
  return sha256(convert_to(p_key, 'UTF8'));
end $f$;

/* Locks the caller's room and gives their seat. No row when they are in no room. */
create or replace function fishing.me(p_key text) returns setof fishing.players language plpgsql security definer set search_path = '' as $f$
declare v_hash bytea := fishing.hash(p_key); v_room uuid;
begin
  select room_id into v_room from fishing.people where key_hash = v_hash;
  if v_room is null then return; end if;
  perform 1 from fishing.rooms where id = v_room for update;
  update fishing.people set seen_at = fishing.clock() where key_hash = v_hash;
  return query update fishing.players set seen_at = fishing.clock() where room_id = v_room and person = v_hash and not gone returning *;
end $f$;

/* Joining, leaving and making rooms happen one at a time. Rooms are few, so this costs nothing. */
create or replace function fishing.queue_up() returns void language sql volatile set search_path = '' as $f$ select pg_advisory_xact_lock(hashtext('fishing.rooms')) $f$;

-- 5) Rooms ------------------------------------------------------------------------
create or replace function fishing.make_plan(p_minutes integer, p_sabotage boolean) returns jsonb language plpgsql volatile set search_path = '' as $f$
declare
  c jsonb := fishing.config(); t jsonb := c -> 'timelines' -> p_minutes::text; every int := (c -> 'hot' ->> 'every')::int;
  hot text[] := array['shallows']; zone text; ids jsonb;
begin
  -- The Shallows first, then every minute another zone than the one before.
  for i in 1 .. ceil(p_minutes * 60.0 / every)::int - 1 loop
    select z into zone from unnest(array['shallows', 'reef', 'deep']) z where z <> hot[cardinality(hot)] order by random() limit 1;
    hot := hot || zone;
  end loop;
  -- The last two upgrades are about sabotage.
  ids := case when p_sabotage then c -> 'ids' else (c -> 'ids') - 'trickster' - 'tough' end;
  return jsonb_build_object('won', '{}'::jsonb, 'fought', '{}'::jsonb, 'water', '{}'::jsonb, 'seconds', p_minutes * 60, 'hot', hot, 'ids', ids, 'storms', t -> 'storms', 'rush', p_minutes * 60 - (t ->> 'rush')::int,
    'hunts', (select jsonb_agg(jsonb_build_array(h::int, h::int + (c -> 'hunt' ->> 'long')::int)) from jsonb_array_elements_text(t -> 'hunts') h),
    'duels', (select jsonb_agg(jsonb_build_array(d::int, d::int + (c -> 'duel' ->> 'long')::int)) from jsonb_array_elements_text(t -> 'duels') d),
    'picks', (select jsonb_agg(jsonb_build_object('at', a::int, 'offer', fishing.shuffled(ids, (c ->> 'offer')::int))) from jsonb_array_elements_text(t -> 'picks') a));
end $f$;

/* Sets the start, or takes it back with null. */
create or replace function fishing.set_start(p_room uuid, p_at timestamptz) returns void language sql volatile security definer set search_path = '' as $f$
  update fishing.rooms set starts_at = p_at, ends_at = p_at + make_interval(mins => minutes),
    plan = case when p_at is null then null else coalesce(plan, fishing.make_plan(minutes, sabotage)) end where id = p_room
$f$;

/* Puts the lobby in order after somebody came or went: who is host, how long a quick match will be, and when it starts. */
create or replace function fishing.tidy(p_room uuid) returns void language plpgsql security definer set search_path = '' as $f$
declare r fishing.rooms; v_n int; v_minutes int; v_now timestamptz := fishing.clock();
begin
  select * into r from fishing.rooms where id = p_room;
  if r.starts_at <= v_now then return; end if;
  select count(*) into v_n from fishing.players where room_id = p_room and not gone;
  if v_n = 0 then delete from fishing.rooms where id = p_room; return; end if;
  if not exists (select 1 from fishing.players where room_id = p_room and seat = r.host and not gone) then
    update fishing.rooms set host = (select seat from fishing.players where room_id = p_room and not gone order by joined_at, seat limit 1) where id = p_room;
  end if;
  v_minutes := case when v_n <= fishing.lobby('few') then 3 else 5 end;
  if r.open and r.minutes <> v_minutes then
    update fishing.rooms set minutes = v_minutes, plan = null where id = p_room;
    if r.starts_at is not null then perform fishing.set_start(p_room, r.starts_at); end if;
  end if;
  if v_n < fishing.lobby('least') then
    if r.starts_at is not null then perform fishing.set_start(p_room, null); end if;
  elsif r.open and r.starts_at is null then perform fishing.set_start(p_room, v_now + fishing.span(fishing.lobby('wait')));
  elsif r.open and v_n >= fishing.lobby('most') and r.starts_at > v_now + fishing.span(fishing.lobby('full')) then perform fishing.set_start(p_room, v_now + fishing.span(fishing.lobby('full')));
  end if;
end $f$;

/* Removes who has been silent for too long from a lobby. */
create or replace function fishing.sweep(p_room uuid) returns boolean language plpgsql security definer set search_path = '' as $f$
declare v_now timestamptz := fishing.clock(); v_gone int;
begin
  if exists (select 1 from fishing.rooms where id = p_room and starts_at <= v_now) then return false; end if;
  with out as (delete from fishing.players where room_id = p_room and seen_at < v_now - fishing.span(fishing.lobby('silent')) returning person)
    update fishing.people p set room_id = null from out where p.key_hash = out.person and p.room_id = p_room;
  get diagnostics v_gone = row_count;
  if v_gone > 0 then perform fishing.tidy(p_room); end if;
  return v_gone > 0;
end $f$;

/* Takes the caller out of the room they are in. In a running match their boat stays, and they may come back. */
create or replace function fishing.part(p_hash bytea) returns void language plpgsql security definer set search_path = '' as $f$
declare v_room uuid; r fishing.rooms; v_seat smallint;
begin
  select room_id into v_room from fishing.people where key_hash = p_hash;
  if v_room is null then return; end if;
  select * into r from fishing.rooms where id = v_room for update;
  if not found then update fishing.people set room_id = null where key_hash = p_hash; return; end if;
  select seat into v_seat from fishing.players where room_id = v_room and person = p_hash;
  if r.starts_at <= fishing.clock() then
    update fishing.players set gone = true where room_id = v_room and person = p_hash and not gone;
    if found then perform fishing.tell(v_room, 'left', jsonb_build_object('p', fishing.cards(v_room, v_seat))); end if;
    return;
  end if;
  delete from fishing.players where room_id = v_room and person = p_hash;
  update fishing.people set room_id = null where key_hash = p_hash;
  perform fishing.tidy(v_room);
  if exists (select 1 from fishing.rooms where id = v_room) then perform fishing.tell(v_room, 'room', jsonb_build_object('room', fishing.room_view(v_room))); end if;
end $f$;

/* Gives the caller the first free seat and a boat colour nobody else has. The room is locked by now. */
create or replace function fishing.sit(p_room uuid, p_hash bytea) returns smallint language plpgsql security definer set search_path = '' as $f$
declare v_seat smallint; v_color smallint; who fishing.people; v_now timestamptz := fishing.clock();
begin
  select * into who from fishing.people where key_hash = p_hash;
  select s into v_seat from generate_series(1, fishing.lobby('most')) s where not exists (select 1 from fishing.players where room_id = p_room and seat = s) order by s limit 1;
  if v_seat is null then return null; end if;
  select c into v_color from generate_series(0, 9) c where not exists (select 1 from fishing.players where room_id = p_room and color = c) order by (c = who.color) desc, c limit 1;
  insert into fishing.players (room_id, seat, person, name, color, rod, joined_at, seen_at) values (p_room, v_seat, p_hash, who.name, v_color, who.rod, v_now, v_now);
  update fishing.people set room_id = p_room, seen_at = v_now where key_hash = p_hash;
  perform fishing.tidy(p_room);
  perform fishing.tell(p_room, 'room', jsonb_build_object('room', fishing.room_view(p_room)));
  return v_seat;
end $f$;

create or replace function fishing.new_room(p_open boolean) returns uuid language plpgsql security definer set search_path = '' as $f$
declare v_id uuid; v_code text; abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  -- Old rooms are cleared away here, so no timer is needed.
  delete from fishing.rooms where ends_at < fishing.clock() - interval '1 hour' or (starts_at is null and created_at < fishing.clock() - interval '1 day')
    or (starts_at is null and not exists (select 1 from fishing.players p where p.room_id = rooms.id and p.seen_at > fishing.clock() - interval '10 minutes'));
  delete from fishing.people where seen_at < fishing.clock() - interval '60 days';
  -- Made for about 50 people at once. This only stops somebody who makes rooms without end.
  if (select count(*) from fishing.rooms where starts_at is null or ends_at > fishing.clock()) >= 60 then return null; end if;
  if not p_open then
    loop
      select string_agg(substr(abc, 1 + floor(random() * length(abc))::int, 1), '') into v_code from generate_series(1, 6);
      exit when not exists (select 1 from fishing.rooms where code = v_code);
    end loop;
  end if;
  insert into fishing.rooms (channel, code, open, created_at) values ('fishing:' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), v_code, p_open, fishing.clock()) returning id into v_id;
  return v_id;
end $f$;

/* Where the caller already is, when that is a lobby or a running match. This makes every way of joining safe to repeat. */
create or replace function fishing.already(p_hash bytea) returns fishing.players language sql stable security definer set search_path = '' as $f$
  select p.* from fishing.people w join fishing.players p on p.room_id = w.room_id and p.person = w.key_hash join fishing.rooms r on r.id = p.room_id
  where w.key_hash = p_hash and not p.gone and (r.ends_at is null or r.ends_at > fishing.clock())
$f$;

/* A seagull leaves: driven away, or with its share. Gives what it took. */
create or replace function fishing.raid(p_room uuid, p_seat smallint, p_away boolean) returns integer language plpgsql security definer set search_path = '' as $f$
declare q jsonb; v_got int; v_by smallint;
begin
  select raid into q from fishing.players where room_id = p_room and seat = p_seat;
  if q is null then return 0; end if;
  v_by := (q ->> 'by')::smallint; v_got := case when p_away then 0 else (q ->> 'n')::int end;
  update fishing.players set raid = null, score = score - v_got where room_id = p_room and seat = p_seat;
  if v_got > 0 then update fishing.players set score = score + v_got, scored_at = fishing.clock() where room_id = p_room and seat = v_by; end if;
  update fishing.sabotages set points = v_got, chased = p_away where id = (q ->> 'id')::bigint;
  update fishing.casts set result = result || jsonb_build_object('stolen', v_got) where id = (q ->> 'cast')::uuid;
  perform fishing.tell(p_room, 'gull', jsonb_build_object('s', p_seat, 'by', v_by, 'stolen', v_got, 'p', fishing.cards(p_room, p_seat, v_by)));
  return v_got;
end $f$;

/* Seagulls that nobody drove away in time, or all of them at the end of the match. */
create or replace function fishing.raids(p_room uuid, p_all boolean) returns void language plpgsql security definer set search_path = '' as $f$
declare v_seat smallint;
begin
  for v_seat in select seat from fishing.players where room_id = p_room and raid is not null and (p_all or (raid ->> 'due')::bigint <= fishing.ms(fishing.clock())) order by seat loop
    perform fishing.raid(p_room, v_seat, false);
  end loop;
end $f$;

/* Pays the hunts and the duels that are over, each of them once. */
create or replace function fishing.settle(p_room uuid) returns void language plpgsql security definer set search_path = '' as $f$
declare r fishing.rooms; h jsonb; v_from timestamptz; v_to timestamptz; prizes jsonb := fishing.config() -> 'hunt' -> 'prizes'; d jsonb := fishing.config() -> 'duel'; won jsonb; v_seats smallint[];
begin
  perform fishing.raids(p_room, false);
  select * into r from fishing.rooms where id = p_room;
  while r.plan is not null and r.starts_at is not null and r.hunts_paid < jsonb_array_length(r.plan -> 'hunts') loop
    h := r.plan -> 'hunts' -> r.hunts_paid::int;
    v_from := r.starts_at + fishing.span((h ->> 0)::float); v_to := r.starts_at + fishing.span((h ->> 1)::float);
    exit when fishing.clock() < v_to + interval '1 second';
    select coalesce(jsonb_agg(jsonb_build_object('s', x.seat, 'p', x.sum, 'prize', (prizes ->> (x.place - 1)::int)::int) order by x.place), '[]'::jsonb), array_agg(x.seat) into won, v_seats from (
      select c.seat, sum(c.points)::int as sum, row_number() over (order by sum(c.points) desc, max(c.landed_at), c.seat) as place
      from fishing.casts c where c.room_id = p_room and c.round = r.round and c.state = 'landed' and c.landed_at >= v_from and c.landed_at < v_to and c.points > 0 group by c.seat) x
      where x.place <= jsonb_array_length(prizes);
    update fishing.players p set score = p.score + (w ->> 'prize')::int, scored_at = fishing.clock() from jsonb_array_elements(won) w where p.room_id = p_room and p.seat = (w ->> 's')::smallint;
    update fishing.rooms set hunts_paid = hunts_paid + 1, plan = jsonb_set(plan, array['won', r.hunts_paid::text], won, true) where id = p_room returning * into r;
    perform fishing.tell(p_room, 'hunt', jsonb_build_object('i', r.hunts_paid, 'won', won, 'p', fishing.cards(p_room, variadic coalesce(v_seats, '{}'))));
  end loop;
  while r.plan is not null and r.starts_at is not null and r.duels_paid < jsonb_array_length(r.plan -> 'duels') loop
    v_to := r.starts_at + fishing.span((r.plan -> 'duels' -> r.duels_paid::int ->> 1)::float);
    exit when fishing.clock() < v_to;
    -- As soon as everybody who is fishing has sent their last report, and a second later in any case.
    exit when fishing.clock() < v_to + interval '1 second' and exists (select 1 from fishing.players where room_id = p_room and not gone and not pulled and last_cast_at > fishing.clock() - fishing.span(fishing.lobby('idle')));
    select coalesce(jsonb_agg(jsonb_build_object('s', x.seat, 'p', round(x.pull::numeric, 1), 'prize', round(x.pull * (d ->> 'each')::float)::int + case when x.place = 1 then (d ->> 'prize')::int else 0 end) order by x.place), '[]'::jsonb), array_agg(x.seat) into won, v_seats
      from (select p.seat, p.pull, row_number() over (order by p.pull desc, p.seat) as place from fishing.players p where p.room_id = p_room and p.pull > 0) x;
    update fishing.players p set score = p.score + (w ->> 'prize')::int, scored_at = fishing.clock() from jsonb_array_elements(won) w where p.room_id = p_room and p.seat = (w ->> 's')::smallint;
    update fishing.players set pull = 0, pulled = false where room_id = p_room;
    update fishing.rooms set duels_paid = duels_paid + 1, pulled_at = null, plan = jsonb_set(plan, array['fought', r.duels_paid::text], won, true) where id = p_room returning * into r;
    perform fishing.tell(p_room, 'duel', jsonb_build_object('i', r.duels_paid, 'won', won, 'p', fishing.cards(p_room, variadic coalesce(v_seats, '{}'))));
  end loop;
end $f$;

/* Once, after the end: pays what is left and counts the win. */
create or replace function fishing.close_match(p_room uuid) returns boolean language plpgsql security definer set search_path = '' as $f$
declare r fishing.rooms;
begin
  select * into r from fishing.rooms where id = p_room;
  if r.ends_at is null or fishing.clock() < r.ends_at + interval '1 second' then return false; end if;
  if r.closed then return true; end if;
  perform fishing.raids(p_room, true);
  perform fishing.settle(p_room);
  update fishing.casts set state = 'lost' where room_id = p_room and state = 'open';
  update fishing.players p set champion = (k.place = 1), wins = p.wins + (k.place = 1)::int from fishing.ranking(p_room, true) k where p.room_id = p_room and p.seat = k.seat;
  update fishing.rooms set closed = true where id = p_room;
  return true;
end $f$;

-- 6) What the browser may call: rooms -------------------------------------------------
create or replace function public.fishing_config() returns jsonb language sql stable security definer set search_path = '' as $f$ select fishing.config() || jsonb_build_object('now', fishing.ms(fishing.clock())) $f$;
create or replace function public.fishing_time() returns bigint language sql volatile security definer set search_path = '' as $f$ select fishing.ms(fishing.clock()) $f$;

/* Says hello, with a new name if there is one. Tells whether there is a match to go back to. */
create or replace function public.fishing_hello(p_key text, p_name text default null) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_hash bytea := fishing.hash(p_key); who fishing.people; at_ fishing.players; v_name text := fishing.clean_name(p_name); r fishing.rooms; v_back boolean := false;
begin
  if p_name is not null and v_name is null then return fishing.no('name'); end if;
  -- Everywhere, a room is locked before its people. Then two calls never wait for each other.
  perform 1 from fishing.rooms where id = (select room_id from fishing.people where key_hash = v_hash) for update;
  insert into fishing.people (key_hash, name, color, seen_at) values (v_hash, coalesce(v_name, fishing.nickname()), floor(random() * 10)::int, fishing.clock())
    on conflict (key_hash) do update set name = coalesce(v_name, people.name), seen_at = fishing.clock() returning * into who;
  at_ := fishing.already(v_hash);
  if at_.seat is not null then
    -- A new name shows up in the lobby at once, and never changes during a match.
    select * into r from fishing.rooms where id = at_.room_id;
    if v_name is not null and at_.name <> v_name and (r.starts_at is null or r.starts_at > fishing.clock()) then
      update fishing.players set name = v_name where room_id = at_.room_id and seat = at_.seat;
      perform fishing.tell(at_.room_id, 'room', jsonb_build_object('room', fishing.room_view(at_.room_id)));
    end if;
    return jsonb_build_object('ok', true, 'name', who.name, 'state', fishing.view(at_.room_id, at_.seat));
  end if;
  select true into v_back from fishing.players p join fishing.rooms o on o.id = p.room_id where p.room_id = who.room_id and p.person = v_hash and p.gone and o.ends_at > fishing.clock();
  return jsonb_build_object('ok', true, 'name', who.name, 'back', coalesce(v_back, false));
end $f$;

create or replace function public.fishing_quick_match(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_hash bytea := fishing.hash(p_key); at_ fishing.players; r fishing.rooms; v_room uuid; v_seat smallint;
begin
  perform fishing.queue_up();
  if not exists (select 1 from fishing.people where key_hash = v_hash) then return fishing.no('who'); end if;
  at_ := fishing.already(v_hash);
  if at_.seat is not null and exists (select 1 from fishing.rooms where id = at_.room_id and open) then return fishing.view(at_.room_id, at_.seat); end if;
  perform fishing.part(v_hash);
  -- The fullest room first, so that matches fill up instead of spreading out.
  for r in select o.* from fishing.rooms o where o.open and o.mode = 'ffa' and (o.starts_at is null or o.starts_at > fishing.clock() + fishing.span(fishing.lobby('shut')))
           order by (select count(*) from fishing.players p where p.room_id = o.id) desc, o.created_at for update of o loop
    perform fishing.sweep(r.id);
    continue when not exists (select 1 from fishing.rooms where id = r.id and (starts_at is null or starts_at > fishing.clock() + fishing.span(fishing.lobby('shut'))));
    if (select count(*) from fishing.players where room_id = r.id) < fishing.lobby('most') then v_room := r.id; exit; end if;
  end loop;
  v_room := coalesce(v_room, fishing.new_room(true));
  if v_room is null then return fishing.no('busy'); end if;
  v_seat := fishing.sit(v_room, v_hash);
  return fishing.view(v_room, v_seat);
end $f$;

create or replace function public.fishing_create_room(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_hash bytea := fishing.hash(p_key); at_ fishing.players; v_room uuid; v_seat smallint;
begin
  perform fishing.queue_up();
  if not exists (select 1 from fishing.people where key_hash = v_hash) then return fishing.no('who'); end if;
  at_ := fishing.already(v_hash);
  if at_.seat is not null and exists (select 1 from fishing.rooms where id = at_.room_id and not open and host = at_.seat and starts_at is null) then return fishing.view(at_.room_id, at_.seat); end if;
  perform fishing.part(v_hash);
  v_room := fishing.new_room(false);
  if v_room is null then return fishing.no('busy'); end if;
  v_seat := fishing.sit(v_room, v_hash);
  return fishing.view(v_room, v_seat);
end $f$;

create or replace function public.fishing_join_code(p_key text, p_code text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_hash bytea := fishing.hash(p_key); r fishing.rooms; p fishing.players; v_seat smallint;
begin
  perform fishing.queue_up();
  if not exists (select 1 from fishing.people where key_hash = v_hash) then return fishing.no('who'); end if;
  select * into r from fishing.rooms where code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')) for update;
  if not found then return fishing.no('code'); end if;
  select * into p from fishing.players where room_id = r.id and person = v_hash;
  if found then
    -- Back in the same seat, with the same score.
    if exists (select 1 from fishing.people where key_hash = v_hash and room_id is distinct from r.id) then perform fishing.part(v_hash); end if;
    update fishing.people set room_id = r.id where key_hash = v_hash;
    if p.gone then update fishing.players set gone = false, seen_at = fishing.clock() where room_id = r.id and seat = p.seat; perform fishing.tell(r.id, 'left', jsonb_build_object('p', fishing.cards(r.id, p.seat))); end if;
    return fishing.view(r.id, p.seat);
  end if;
  if r.starts_at <= fishing.clock() and r.ends_at > fishing.clock() then return fishing.no('running') || jsonb_build_object('ends', fishing.ms(r.ends_at), 'now', fishing.ms(fishing.clock())); end if;
  if r.starts_at is not null and r.ends_at <= fishing.clock() then return fishing.no('ended'); end if;
  perform fishing.sweep(r.id);
  if not exists (select 1 from fishing.rooms where id = r.id) then return fishing.no('code'); end if;
  if (select count(*) from fishing.players where room_id = r.id) >= fishing.lobby('most') then return fishing.no('full'); end if;
  perform fishing.part(v_hash);
  v_seat := fishing.sit(r.id, v_hash);
  return fishing.view(r.id, v_seat);
end $f$;

/* Back into a running match after leaving it. */
create or replace function public.fishing_back(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_hash bytea := fishing.hash(p_key); v_room uuid; v_seat smallint;
begin
  perform fishing.queue_up();
  select room_id into v_room from fishing.people where key_hash = v_hash;
  perform 1 from fishing.rooms where id = v_room and ends_at > fishing.clock() for update;
  if not found then return fishing.no('over'); end if;
  update fishing.players set gone = false, seen_at = fishing.clock() where room_id = v_room and person = v_hash returning seat into v_seat;
  if v_seat is null then return fishing.no('out'); end if;
  perform fishing.tell(v_room, 'left', jsonb_build_object('p', fishing.cards(v_room, v_seat)));
  return fishing.view(v_room, v_seat);
end $f$;

create or replace function public.fishing_leave(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
begin
  perform fishing.queue_up();
  perform fishing.part(fishing.hash(p_key));
  return jsonb_build_object('ok', true);
end $f$;

/* Every 10 seconds from a lobby, and now and then from a match. Gives the number of the last event, so that a lost one is noticed. */
create or replace function public.fishing_beat(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; v_n bigint;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  if fishing.sweep(p.room_id) then perform fishing.tell(p.room_id, 'room', jsonb_build_object('room', fishing.room_view(p.room_id))); end if;
  perform fishing.settle(p.room_id);
  select n into v_n from fishing.rooms where id = p.room_id;
  return jsonb_build_object('ok', true, 'n', v_n, 'now', fishing.ms(fishing.clock()));
end $f$;

create or replace function public.fishing_state(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  perform fishing.settle(p.room_id);
  return fishing.view(p.room_id, p.seat);
end $f$;

/* The rod for the next match. Everybody picks their own until the match begins. Later it counts for the match after this one. */
create or replace function public.fishing_rod(p_key text, p_rod text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; v_hash bytea := fishing.hash(p_key);
begin
  if p_rod is null or fishing.config() -> 'rods' -> p_rod is null then return fishing.no('value'); end if;
  select * into p from fishing.me(p_key);
  update fishing.people set rod = p_rod where key_hash = v_hash;
  if not found then return fishing.no('who'); end if;
  if p.seat is not null and p.rod <> p_rod and not exists (select 1 from fishing.rooms where id = p.room_id and starts_at <= fishing.clock()) then
    update fishing.players set rod = p_rod where room_id = p.room_id and seat = p.seat;
    return jsonb_build_object('ok', true, 'n', fishing.tell(p.room_id, 'room', jsonb_build_object('room', fishing.room_view(p.room_id))));
  end if;
  return jsonb_build_object('ok', true);
end $f$;

create or replace function public.fishing_options(p_key text, p_minutes integer, p_sabotage boolean) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; r fishing.rooms;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  select * into r from fishing.rooms where id = p.room_id;
  if r.open or r.host <> p.seat then return fishing.no('host'); end if;
  if r.starts_at is not null then return fishing.no('locked'); end if;
  if p_minutes is null or p_minutes not in (3, 5, 7, 10) or p_sabotage is null then return fishing.no('value'); end if;
  update fishing.rooms set minutes = p_minutes, sabotage = p_sabotage where id = r.id;
  perform fishing.tell(r.id, 'room', jsonb_build_object('room', fishing.room_view(r.id)));
  return jsonb_build_object('ok', true);
end $f$;

create or replace function public.fishing_start(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; r fishing.rooms;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  perform fishing.sweep(p.room_id);
  select * into r from fishing.rooms where id = p.room_id;
  if r.open or r.host <> p.seat then return fishing.no('host'); end if;
  if r.starts_at is not null then return jsonb_build_object('ok', true); end if;
  if (select count(*) from fishing.players where room_id = r.id and not gone) < fishing.lobby('least') then return fishing.no('few'); end if;
  perform fishing.set_start(r.id, fishing.clock() + fishing.span(fishing.lobby('start')));
  perform fishing.tell(r.id, 'room', jsonb_build_object('room', fishing.room_view(r.id)));
  return jsonb_build_object('ok', true);
end $f$;

/* A private group stays together. The first who wants another match opens the lobby again. */
create or replace function public.fishing_rematch(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; r fishing.rooms;
begin
  perform fishing.queue_up();
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  select * into r from fishing.rooms where id = p.room_id;
  if r.open then return fishing.no('open'); end if;
  if r.ends_at is null then return fishing.view(r.id, p.seat); end if;
  if not fishing.close_match(r.id) then return fishing.no('running'); end if;
  update fishing.people w set room_id = null from fishing.players q where q.room_id = r.id and q.gone and w.key_hash = q.person and w.room_id = r.id;
  delete from fishing.players where room_id = r.id and gone;
  delete from fishing.casts where room_id = r.id and round < r.round;
  delete from fishing.sabotages where room_id = r.id and round < r.round;
  update fishing.players set rod = coalesce((select w.rod from fishing.people w where w.key_hash = players.person), rod), seen_at = fishing.clock(), score = 0, scored_at = null, last_cast_at = null, streak = 0, best_streak = 0, landed = 0, quality_sum = 0, rarest = 0, upgrades = '{}', picked = '{}',
    charge = 0, ready = false, shield = false, effect = null, effect_by = null, immune_until = null, raid = null, pull = 0, pulled = false where room_id = r.id;
  update fishing.rooms set round = round + 1, starts_at = null, ends_at = null, plan = null, hunts_paid = 0, duels_paid = 0, pulled_at = null, closed = false where id = r.id;
  perform fishing.tidy(r.id);
  perform fishing.tell(r.id, 'room', jsonb_build_object('room', fishing.room_view(r.id), 'again', p.seat));
  return fishing.view(r.id, p.seat);
end $f$;

-- 7) What the browser may call: fishing ---------------------------------------------------
create or replace function public.fishing_cast(p_key text, p_zone text, p_request uuid) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare
  p fishing.players; r fishing.rooms; c jsonb := fishing.config(); z jsonb := c -> 'zones' -> p_zone; s jsonb := c -> 'sabotage';
  v_now timestamptz; at double precision; old jsonb; storm boolean; luck float; roll float; rare float; pick jsonb; f jsonb; v_left float;
  wait float; count_ int; tugs jsonb; ideal float; knot float := 0; scare float := 0; half float; bite timestamptz; v_id uuid := gen_random_uuid(); answer jsonb; v_hit jsonb; lost int; keep float := (s -> 'dodge' ->> 'keep')::float; v_latest timestamptz;
  w jsonb := c -> 'water'; level float; stock text; few float;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  if z is null or p_request is null then return fishing.no('value'); end if;
  select k.reply into old from fishing.casts k where k.room_id = p.room_id and k.seat = p.seat and k.request = p_request;
  if found then return old; end if;
  v_now := fishing.clock();
  select * into r from fishing.rooms where id = p.room_id;
  if r.starts_at is null or v_now < r.starts_at - interval '250 milliseconds' then return fishing.no('early'); end if;
  if v_now >= r.ends_at then return fishing.no('over'); end if;
  perform fishing.settle(r.id);
  select * into p from fishing.players where room_id = r.id and seat = p.seat;
  at := greatest(0, extract(epoch from v_now - r.starts_at));

  -- A cast that is still open now was missed, or its fish got away. When a giant has taken the line, that is nobody's fault.
  with done as (update fishing.casts k set state = case when exists (select 1 from jsonb_array_elements(r.plan -> 'duels') d where r.starts_at + fishing.span((d ->> 0)::float) between k.cast_at and v_now) then 'dropped' else 'lost' end
    where k.room_id = r.id and k.seat = p.seat and k.state = 'open' returning k.state)
    select count(*) filter (where state = 'lost') into lost from done;

  -- What somebody has prepared for this cast.
  half := case when 'tough' = any (p.upgrades) then (s ->> 'tough')::float else 1 end;
  if p.effect = 'tangle' then knot := (s ->> 'tangle')::float * half; elsif p.effect = 'scare' then scare := (s ->> 'scare')::float * half; end if;

  -- How many fish are left in this water. Every line takes some out, and they come back by themselves. The same as water.ts.
  level := coalesce(least(1, (r.plan -> 'water' -> p_zone ->> 0)::float + greatest(0, fishing.ms(v_now) - (r.plan -> 'water' -> p_zone ->> 1)::bigint) / 1000.0 / (w ->> 'refill')::float), 1);
  stock := case when level >= (w ->> 'full')::float then 'full' when level < (w ->> 'low')::float then 'low' else 'fair' end;
  level := greatest(0, level - (((z -> 'bite' ->> 0)::float + (z -> 'bite' ->> 1)::float) / 2 + (z ->> 'reel')::float + (w ->> 'handling')::float)
    / ((w ->> 'refill')::float * greatest((w ->> 'least')::float, (w ->> 'feeds')::float * (select count(*) from fishing.players where room_id = r.id and not gone))));
  update fishing.rooms set plan = jsonb_set(plan, array['water', p_zone], jsonb_build_array(round(level::numeric, 4), fishing.ms(v_now))) where id = r.id;

  storm := fishing.during(r.plan -> 'storms', at);
  luck := case when 'lucky' = any (p.upgrades) then (c -> 'upgrades' ->> 'lucky')::float else 1 end * case when storm then (c -> 'storm' ->> 'luck')::float else 1 end * case when stock = 'full' then (w ->> 'luck')::float else 1 end;
  -- The rare fish is the last one. The others share what is left. In low water only the small ones bite.
  pick := z -> 'fish'; rare := least(1, (pick -> -1 ->> 'chance')::float / 100 * luck); roll := random();
  if stock = 'low' then
    select sum((x ->> 'chance')::float) into few from jsonb_array_elements(pick) with ordinality t(x, i) where i <= (w ->> 'small')::int;
    v_left := roll * few;
    for i in 0 .. (w ->> 'small')::int - 1 loop v_left := v_left - (pick -> i ->> 'chance')::float; if v_left < 0 then f := pick -> i; exit; end if; end loop;
    f := coalesce(f, pick -> 0);
  elsif roll >= 1 - rare then f := pick -> -1;
  else
    v_left := roll / (1 - rare) * (100 - (pick -> -1 ->> 'chance')::float);
    for i in 0 .. jsonb_array_length(pick) - 2 loop v_left := v_left - (pick -> i ->> 'chance')::float; if v_left < 0 then f := pick -> i; exit; end if; end loop;
    f := coalesce(f, pick -> 0);
  end if;

  wait := ((z -> 'bite' ->> 0)::float + random() * ((z -> 'bite' ->> 1)::float - (z -> 'bite' ->> 0)::float)) * case when 'quick' = any (p.upgrades) then (c -> 'upgrades' ->> 'quick')::float else 1 end * case stock when 'full' then (w ->> 'soon')::float when 'low' then (w ->> 'late')::float else 1 end + scare;
  count_ := (z -> 'tugs' ->> 0)::int + floor(random() * ((z -> 'tugs' ->> 1)::int - (z -> 'tugs' ->> 0)::int + 1))::int + case when storm then (c -> 'storm' ->> 'tugs')::int else 0 end;
  select coalesce(jsonb_agg(round((0.1 + (i + 0.25 + random() * 0.5) / count_ * 0.65)::numeric, 3) order by i), '[]'::jsonb) into tugs from generate_series(0, count_ - 1) i;
  -- Some rods get a bite sooner.
  wait := greatest((c -> 'times' ->> 'soonest')::float, wait - (c -> 'rods' -> p.rod ->> 'sooner')::float);
  ideal := (z ->> 'reel')::float;
  bite := greatest(v_now, r.starts_at) + fishing.span((c -> 'times' ->> 'cast')::float + wait);
  answer := jsonb_build_object('ok', true, 'cast', v_id, 'zone', p_zone, 'bite', fishing.ms(bite), 'reel', ideal, 'knot', knot, 'tugs', tugs, 'hot', r.plan -> 'hot' ->> floor(at / (c -> 'hot' ->> 'every')::float)::int = p_zone)
    || case when knot + scare > 0 then jsonb_build_object('hit', p.effect, 'by', p.effect_by, 'scare', scare) else '{}'::jsonb end;
  -- As slow as it can be, in Relaxed Mode, and with a bad connection. A duel in between stops the time.
  v_latest := bite + fishing.span((c -> 'relaxed' ->> 'hook')::float + knot + ideal * (c -> 'times' ->> 'reelLimit')::float + 12);
  if exists (select 1 from jsonb_array_elements(r.plan -> 'duels') d where r.starts_at + fishing.span((d ->> 0)::float) between v_now and v_latest) then v_latest := v_latest + fishing.span((c -> 'duel' ->> 'long')::float + 3); end if;
  insert into fishing.casts (id, room_id, round, seat, request, zone, hot, fish, base, rare, reply, earliest, latest, cast_at) values (
    v_id, r.id, r.round, p.seat, p_request, p_zone, (answer ->> 'hot')::boolean, f ->> 'id', (f ->> 'points')::int, f = pick -> -1, answer,
    -- As fast as the line can be: in the gold from the first moment to the last, a knot or a duck driven away at once, and a little room for clocks.
    bite + fishing.span(knot * keep - scare * (1 - keep) + ideal / (c -> 'rods' -> p.rod ->> 'gold')::float * 0.95) - interval '200 milliseconds', v_latest, v_now);
  if knot + scare > 0 then
    update fishing.players set effect = null, effect_by = null, immune_until = bite + fishing.span(case when knot > 0 then knot + ideal else 0 end + (s ->> 'immune')::float) where room_id = r.id and seat = p.seat;
    v_hit := jsonb_build_object('hit', p.effect, 'by', p.effect_by);
  end if;
  update fishing.players set last_cast_at = v_now, streak = case when lost > 0 then 0 else streak end where room_id = r.id and seat = p.seat;
  -- With the number of its event, so that a player notices when that one does not arrive.
  return answer || jsonb_build_object('n', fishing.tell(r.id, 'cast', jsonb_build_object('s', p.seat, 'z', p_zone, 'b', fishing.ms(bite), 'r', ideal + knot, 'w', round(level::numeric, 4), 'p', fishing.cards(r.id, p.seat)) || coalesce(v_hit, '{}'::jsonb)));
end $f$;

create or replace function public.fishing_land(p_key text, p_cast uuid, p_quality double precision) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare
  p fishing.players; r fishing.rooms; k fishing.casts; c jsonb := fishing.config(); s jsonb := c -> 'sabotage'; v_now timestamptz; q float := least(1, greatest(0, coalesce(p_quality, 0)));
  rush boolean; streak_ int; more float := 0; x float; points_ int; wants int := 0; thief smallint; v_raid jsonb; extras text[] := '{}'; chest text; v_charge int; v_ready boolean; v_score int; answer jsonb; ev jsonb;
begin
  if q = 'NaN'::float then q := 0; end if;
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  select * into k from fishing.casts where id = p_cast and room_id = p.room_id and seat = p.seat;
  if not found then return fishing.no('gone'); end if;
  if k.state = 'landed' then return k.result; end if;
  select * into r from fishing.rooms where id = p.room_id;
  if k.state = 'lost' or k.round <> r.round then return fishing.no('gone'); end if;
  v_now := fishing.clock();
  if v_now > r.ends_at + interval '1 second' then return fishing.no('over'); end if;
  if v_now < k.earliest then return fishing.no('early') || jsonb_build_object('wait', ceil(extract(epoch from k.earliest - v_now) * 1000)); end if;
  if v_now > k.latest then
    update fishing.casts set state = 'lost' where id = k.id;
    update fishing.players set streak = 0 where room_id = r.id and seat = p.seat;
    return fishing.no('gone');
  end if;
  perform fishing.settle(r.id);
  perform fishing.raid(r.id, p.seat, false);
  select * into p from fishing.players where room_id = r.id and seat = p.seat;

  -- Base, clean reel, streak, Big Net, hot zone, Final Rush. Rounded once at the end. The same as pointsOf() in scoring.ts.
  rush := extract(epoch from v_now - r.starts_at) >= (r.plan ->> 'rush')::float;
  streak_ := p.streak + 1;
  select coalesce(max((b ->> 1)::float), 0) into more from jsonb_array_elements(c -> 'streaks') b where streak_ >= (b ->> 0)::int;
  x := k.base * (1 + (c ->> 'clean')::float * q) * (1 + more);
  if q >= 0.25 then extras := extras || 'gold'::text; end if;
  if more > 0 then extras := extras || 'streak'::text; end if;
  if 'net' = any (p.upgrades) then x := x * (1 + (c -> 'upgrades' ->> 'net')::float); extras := extras || 'net'::text; end if;
  if k.hot then x := x * (1 + (c -> 'hot' ->> 'bonus')::float); extras := extras || 'hot'::text; end if;
  if rush then x := x * (c ->> 'rushTimes')::float; extras := extras || 'rush'::text; end if;
  points_ := floor(x + 0.5 + 1e-9);

  -- A seagull dives for its part. It can still be driven away, see fishing_shoo.
  if p.effect = 'seagull' then
    thief := p.effect_by;
    wants := floor(points_ * (s ->> 'steal')::float * case when 'tough' = any (p.upgrades) then (s ->> 'tough')::float else 1 end + 0.5 + 1e-9);
    v_raid := jsonb_build_object('cast', k.id, 'by', thief, 'n', wants, 'due', fishing.ms(v_now + fishing.span((s -> 'dodge' ->> 'seconds')::float + 2)),
      'id', (select id from fishing.sabotages where room_id = r.id and round = r.round and to_seat = p.seat and by_seat = thief and card = 'seagull' and not blocked order by id desc limit 1));
  end if;

  -- A fish fills the meter, and a chest fills it at once. A full one gives points instead.
  v_ready := p.ready; v_charge := p.charge;
  if r.sabotage and not v_ready then v_charge := v_charge + 1; end if;
  if random() < (c -> 'chest' ->> 'chance')::float then
    if r.sabotage and not v_ready then chest := 'charge'; v_ready := true; else chest := 'points'; end if;
  end if;
  v_score := p.score + points_ + case when chest = 'points' then (c -> 'chest' ->> 'points')::int else 0 end;

  update fishing.players set score = v_score, scored_at = v_now, streak = streak_, best_streak = greatest(best_streak, streak_), landed = landed + 1, quality_sum = quality_sum + q, rarest = greatest(rarest, k.base), charge = v_charge, raid = v_raid,
    effect = case when thief is null then effect end, effect_by = case when thief is null then effect_by end,
    immune_until = case when thief is null then immune_until else v_now + fishing.span((s ->> 'immune')::float) end
    where room_id = r.id and seat = p.seat returning * into p;
  if v_ready or (r.sabotage and v_charge >= fishing.need(p)) then
    update fishing.players set ready = true, charge = 0 where room_id = r.id and seat = p.seat returning * into p;
  end if;

  answer := jsonb_build_object('ok', true, 'fish', k.fish, 'zone', k.zone, 'points', points_, 'base', k.base, 'rare', k.rare, 'quality', q, 'extras', extras, 'chest', chest,
    'score', p.score, 'streak', p.streak, 'charge', p.charge, 'ready', p.ready, 'need', fishing.need(p)) || case when thief is not null then jsonb_build_object('by', thief, 'wants', wants) else '{}'::jsonb end;
  update fishing.casts set state = 'landed', landed_at = v_now, points = points_, result = answer where id = k.id;
  ev := jsonb_build_object('s', p.seat, 'f', k.fish, 'pts', points_, 'q', round(q::numeric, 2), 'chest', chest, 'p', fishing.cards(r.id, p.seat)) || case when thief is not null then jsonb_build_object('by', thief, 'wants', wants) else '{}'::jsonb end;
  return answer || jsonb_build_object('n', fishing.tell(r.id, 'catch', ev));
end $f$;

/* What became of the seagull above this fish. The browser counts the taps, and the database looks at the time. */
create or replace function public.fishing_shoo(p_key text, p_cast uuid, p_away boolean) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; k fishing.casts; v_now timestamptz; v_got int;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  select * into k from fishing.casts where id = p_cast and room_id = p.room_id and seat = p.seat and state = 'landed';
  if not found then return fishing.no('gone'); end if;
  if p.raid is null or p.raid ->> 'cast' <> p_cast::text then return jsonb_build_object('ok', true, 'stolen', coalesce((k.result ->> 'stolen')::int, 0)); end if;
  v_now := fishing.clock();
  v_got := fishing.raid(p.room_id, p.seat, coalesce(p_away, false) and v_now >= k.landed_at + interval '400 milliseconds' and fishing.ms(v_now) <= (p.raid ->> 'due')::bigint);
  return jsonb_build_object('ok', true, 'stolen', v_got, 'n', (select n from fishing.rooms where id = p.room_id));
end $f$;

/* A report from the duel, once a second, and a last one at its end. Everybody hears about everybody at most once a second. */
create or replace function public.fishing_pull(p_key text, p_pulled double precision, p_done boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; r fishing.rooms; h jsonb; v_now timestamptz; at double precision; v_most float; v_n bigint;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  perform fishing.settle(p.room_id);
  select * into r from fishing.rooms where id = p.room_id;
  h := r.plan -> 'duels' -> r.duels_paid::int; v_now := fishing.clock(); at := extract(epoch from v_now - r.starts_at);
  if h is null or at is null or at < (h ->> 0)::float - 0.3 then return jsonb_build_object('ok', true, 'n', r.n); end if;
  -- Nobody can pull more than somebody who was in the gold all the time.
  v_most := (least(at, (h ->> 1)::float) - (h ->> 0)::float + 0.4) * (fishing.config() -> 'line' ->> 'goldPace')::float;
  update fishing.players set pull = greatest(0, least(coalesce(nullif(p_pulled, 'NaN'), 0), v_most)), pulled = coalesce(p_done, false) and at >= (h ->> 1)::float - 0.5, last_cast_at = v_now where room_id = r.id and seat = p.seat and not pulled;
  perform fishing.settle(r.id);
  select n into v_n from fishing.rooms where id = r.id;
  if v_n = r.n and not coalesce(p_done, false) and (r.pulled_at is null or v_now > r.pulled_at + interval '800 milliseconds') then
    update fishing.rooms set pulled_at = v_now where id = r.id;
    v_n := fishing.tell(r.id, 'pull', jsonb_build_object('pulls', fishing.pulls(r.id)));
  end if;
  return jsonb_build_object('ok', true, 'n', v_n);
end $f$;

create or replace function public.fishing_sabotage(p_key text, p_card text, p_target integer, p_request uuid) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare
  p fishing.players; t fishing.players; r fishing.rooms; s jsonb := fishing.config() -> 'sabotage'; v_now timestamptz; old jsonb; v_blocked boolean := false; v_long float; k record; v_n bigint; answer jsonb;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  if p_request is null or not coalesce(fishing.config() -> 'cards' ? p_card, false) then return fishing.no('value'); end if;
  select h.result into old from fishing.sabotages h where h.room_id = p.room_id and h.by_seat = p.seat and h.request = p_request;
  if found then return old; end if;
  select * into r from fishing.rooms where id = p.room_id;
  v_now := fishing.clock();
  if not r.sabotage then return fishing.no('off'); end if;
  if r.starts_at is null or v_now >= r.ends_at then return fishing.no('over'); end if;
  if v_now < r.starts_at + fishing.span((s ->> 'from')::float) then return fishing.no('early'); end if;
  if not p.ready then return fishing.no('charge'); end if;

  if p_card = 'shield' then
    if p.shield then return fishing.no('shield'); end if;
    t := p;
    update fishing.players set shield = true where room_id = r.id and seat = p.seat;
  else
    if p_target is null or p_target = p.seat then return fishing.no('target'); end if;
    select * into t from fishing.players where room_id = r.id and seat = p_target;
    if not found or t.gone or coalesce(t.last_cast_at, r.starts_at) < v_now - fishing.span(fishing.lobby('idle')) then return fishing.no('target'); end if;
    select * into k from fishing.ranking(r.id, false) x where x.seat = t.seat;
    if k.players >= (s ->> 'mercy')::int and k.place = k.players then return fishing.no('last'); end if;
    if t.effect is not null or t.immune_until > v_now then return fishing.no('immune'); end if;
    v_blocked := t.shield;
    if v_blocked then update fishing.players set shield = false, immune_until = v_now + fishing.span((s ->> 'immune')::float) where room_id = r.id and seat = t.seat;
    elsif p_card = 'ink' then
      v_long := (s ->> 'ink')::float * case when 'tough' = any (t.upgrades) then (s ->> 'tough')::float else 1 end;
      update fishing.players set immune_until = v_now + fishing.span(v_long + (s ->> 'immune')::float) where room_id = r.id and seat = t.seat;
    else update fishing.players set effect = p_card, effect_by = p.seat where room_id = r.id and seat = t.seat;
    end if;
  end if;
  update fishing.players set ready = false, charge = 0 where room_id = r.id and seat = p.seat returning * into p;
  answer := jsonb_build_object('ok', true, 'blocked', v_blocked, 'ready', false, 'charge', 0, 'need', fishing.need(p));
  insert into fishing.sabotages (room_id, round, request, by_seat, to_seat, card, at, blocked, result) values (r.id, r.round, p_request, p.seat, t.seat, p_card, v_now, v_blocked, answer);
  select fishing.tell(r.id, 'sab', jsonb_strip_nulls(jsonb_build_object('by', p.seat, 'to', t.seat, 'card', p_card, 'blocked', v_blocked, 'long', v_long, 'p', fishing.cards(r.id, p.seat, t.seat)))) into v_n;
  return answer || jsonb_build_object('n', v_n);
end $f$;

/* The offers that are open now. Nobody can see one before its time. */
create or replace function public.fishing_offers(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; r fishing.rooms;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  select * into r from fishing.rooms where id = p.room_id;
  return jsonb_build_object('ok', true, 'offers', fishing.offers(p, r));
end $f$;

create or replace function public.fishing_choose(p_key text, p_pick integer, p_upgrade text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; r fishing.rooms; o jsonb;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  select * into r from fishing.rooms where id = p.room_id;
  if r.starts_at is null or fishing.clock() >= r.ends_at then return fishing.no('over'); end if;
  if p_pick = any (p.picked) then return case when p_upgrade = any (p.upgrades) then jsonb_build_object('ok', true, 'upgrades', p.upgrades, 'offers', fishing.offers(p, r)) else fishing.no('used') end; end if;
  select x -> 'offer' into o from jsonb_array_elements(fishing.offers(p, r)) x where (x ->> 'i')::int = p_pick;
  if o is null then return fishing.no('early'); end if;
  if not coalesce(o ? p_upgrade, false) then return fishing.no('value'); end if;
  update fishing.players set upgrades = upgrades || p_upgrade, picked = picked || p_pick where room_id = r.id and seat = p.seat returning * into p;
  perform fishing.tell(r.id, 'pick', jsonb_build_object('s', p.seat, 'u', p_upgrade, 'p', fishing.cards(r.id, p.seat)));
  return jsonb_build_object('ok', true, 'upgrades', p.upgrades, 'offers', fishing.offers(p, r));
end $f$;

/* Any player may ask for the prizes of a hunt that is over. It is paid once, however many ask. */
create or replace function public.fishing_settle(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; r fishing.rooms;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  perform fishing.settle(p.room_id);
  select * into r from fishing.rooms where id = p.room_id;
  return jsonb_build_object('ok', true, 'paid', r.hunts_paid, 'n', r.n);
end $f$;

create or replace function public.fishing_results(p_key text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare p fishing.players; r fishing.rooms;
begin
  select * into p from fishing.me(p_key);
  if p.seat is null then return fishing.no('out'); end if;
  select * into r from fishing.rooms where id = p.room_id;
  if r.ends_at is null then return fishing.no('again'); end if;
  if not fishing.close_match(r.id) then return fishing.no('running') || jsonb_build_object('wait', ceil(extract(epoch from r.ends_at + interval '1 second' - fishing.clock()) * 1000)); end if;
  select * into r from fishing.rooms where id = p.room_id;
  return jsonb_build_object('ok', true, 'me', p.seat, 'round', r.round, 'open', r.open, 'n', r.n, 'players', (
    select jsonb_agg(fishing.card(q) || jsonb_build_object(
      'place', k.place, 'landed', q.landed, 'best', q.best_streak, 'clean', case when q.landed > 0 then round((q.quality_sum / q.landed)::numeric, 2) else 0 end,
      'lost', (select count(*) from fishing.casts c where c.room_id = r.id and c.round = r.round and c.seat = q.seat and c.state = 'lost'),
      'deep', (select count(*) from fishing.casts c where c.room_id = r.id and c.round = r.round and c.seat = q.seat and c.state = 'landed' and c.zone = 'deep'),
      'fish', (select coalesce(jsonb_object_agg(f.fish, f.n), '{}'::jsonb) from (select fish, count(*) n from fishing.casts c where c.room_id = r.id and c.round = r.round and c.seat = q.seat and c.state = 'landed' group by fish) f),
      'koi', (select count(*) from jsonb_each(coalesce(r.plan -> 'won', '{}'::jsonb)) w where (w.value -> 0 ->> 's')::int = q.seat),
      'giants', (select count(*) from jsonb_each(coalesce(r.plan -> 'fought', '{}'::jsonb)) w where (w.value -> 0 ->> 's')::int = q.seat),
      'log', (select coalesce(jsonb_agg(jsonb_build_array(round(extract(epoch from c.landed_at - r.starts_at))::int, c.fish, c.points, coalesce((c.result ->> 'stolen')::int, 0)) order by c.landed_at), '[]'::jsonb) from fishing.casts c where c.room_id = r.id and c.round = r.round and c.seat = q.seat and c.state = 'landed')) order by k.place)
    from fishing.players q join fishing.ranking(r.id, true) k on k.seat = q.seat where q.room_id = r.id),
    'hits', (select coalesce(jsonb_agg(jsonb_build_object('by', h.by_seat, 'to', h.to_seat, 'n', h.n, 'stolen', h.stolen) order by h.n desc, h.stolen desc), '[]'::jsonb)
      from (select by_seat, to_seat, count(*) n, sum(points) stolen from fishing.sabotages where room_id = r.id and round = r.round and by_seat <> to_seat and not blocked group by 1, 2) h),
    -- For the story of the match. It is over, so nothing of this is a secret any more.
    'tricks', (select coalesce(jsonb_agg(jsonb_build_array(round(extract(epoch from h.at - r.starts_at))::int, h.by_seat, h.to_seat, h.card, h.blocked, h.chased, h.points) order by h.id), '[]'::jsonb) from fishing.sabotages h where h.room_id = r.id and h.round = r.round),
    'seconds', (r.plan ->> 'seconds')::int, 'won', r.plan -> 'won', 'fought', r.plan -> 'fought', 'plan', jsonb_build_object('hunts', r.plan -> 'hunts', 'duels', r.plan -> 'duels', 'storms', r.plan -> 'storms', 'rush', r.plan -> 'rush'));
end $f$;

-- 8) Who may do what ----------------------------------------------------------------------
revoke execute on all functions in schema fishing from public, anon, authenticated;
do $do$
declare f record;
begin
  for f in select p.oid::regprocedure as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'fishing\_%' loop
    execute format('revoke execute on function %s from public', f.name);
    execute format('grant execute on function %s to anon, authenticated', f.name);
  end loop;
end $do$;

-- Realtime: whoever knows the name of a room's channel may listen to it. There is
-- no policy for sending, so nobody but the database can.
create or replace function fishing.may_listen(p_topic text) returns boolean language sql stable security definer set search_path = '' as $f$ select exists (select 1 from fishing.rooms where channel = p_topic) $f$;
revoke execute on function fishing.may_listen(text) from public;
grant usage on schema fishing to anon, authenticated;
grant execute on function fishing.may_listen(text) to anon, authenticated;

drop policy if exists "Fishing players can listen to their room" on realtime.messages;
create policy "Fishing players can listen to their room" on realtime.messages for select to anon, authenticated
  using (realtime.messages.extension = 'broadcast' and (select realtime.topic()) like 'fishing:%' and fishing.may_listen((select realtime.topic())));

notify pgrst, 'reload schema';

-- ============================================================================
-- Rollback (removes the online game and all its rooms, and nothing else):
--   drop policy if exists "Fishing players can listen to their room" on realtime.messages;
--   drop schema if exists fishing cascade;
--   then drop the functions public.fishing_*
-- ============================================================================
