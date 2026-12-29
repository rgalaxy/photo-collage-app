-- ============================================================================
-- Juragan Kebun — record how each run was played, and no more score limit
-- ============================================================================
-- Run this in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Project: hqnfpjdkdiauzqolrwzn  (matches src/app/services/supabase.service.ts)
-- Safe to run more than once. Changes no existing data: it adds an empty column
-- and lifts the upper limits on scores.
--
-- Why: the leaderboard shows what a player did in the run: crops sold,
-- upgrades, plots, tips, fines and so on. The game fills this on every new
-- score. Rows saved before this column existed stay NULL and simply show less.
--
-- Run this BEFORE you deploy the version with four days and calm evenings. That
-- version marks its scores with "edition":2 and the leaderboard only lists those,
-- because the older six-minute scores are not comparable. The old rows stay in
-- the table. Scores saved before you run this have no edition, so they would
-- drop off the leaderboard afterwards.
--
-- No limit on scores: the table used to refuse anything above 60,000 (Rp 60
-- million), more than 300 sets or more than 5,000 crops. Now every score counts,
-- however high. The price of that: anyone can write to this table with the
-- public key, so a made-up score is no longer refused either. Delete such rows
-- in the dashboard: Table Editor → juragan_kebun_scores.
--
-- One JSON column instead of many, so a new detail later needs no new SQL.
-- Example: {"edition":2,"minutes":8,"sold":278,"fromBarn":120,"missed":2,
--           "rotted":1,"upgrades":12,"helpers":2,"plots":15,"tips":640,
--           "fines":31,"topCrop":"kelapa"}
-- ============================================================================

alter table public.juragan_kebun_scores
  add column if not exists details jsonb;

-- Anyone can add a score, so keep this small and an object.
alter table public.juragan_kebun_scores
  drop constraint if exists juragan_kebun_details_ok;
alter table public.juragan_kebun_scores
  add constraint juragan_kebun_details_ok
  check (details is null or (jsonb_typeof(details) = 'object' and octet_length(details::text) <= 1000));

comment on column public.juragan_kebun_scores.details is
  'How the run was played: rules edition, crops sold, upgrades, helpers, plots, tips, fines, best-selling crop. NULL = not recorded.';

-- No upper limits any more; only nonsense below zero is refused.
alter table public.juragan_kebun_scores
  drop constraint if exists juragan_kebun_score_rng,
  drop constraint if exists juragan_kebun_sets_ok,
  drop constraint if exists juragan_kebun_crops_ok;
alter table public.juragan_kebun_scores
  add constraint juragan_kebun_score_rng check (score >= 0),
  add constraint juragan_kebun_sets_ok   check (sets_served >= 0),
  add constraint juragan_kebun_crops_ok  check (crops_harvested >= 0);

-- make the new column visible to the API straight away
notify pgrst, 'reload schema';

-- ============================================================================
-- Rollback (the limits can only come back once every row is within them):
--   alter table public.juragan_kebun_scores drop column if exists details;
-- ============================================================================
