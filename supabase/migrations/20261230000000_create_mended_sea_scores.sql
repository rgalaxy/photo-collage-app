-- ============================================================================
-- The Mended Sea — leaderboard table
-- ============================================================================
-- Run this in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Project: hqnfpjdkdiauzqolrwzn  (matches src/app/services/supabase.service.ts)
-- Safe to run more than once.
--
-- The browser talks to this table with the public anon key, so Row Level
-- Security lets anyone read the board and add a score, and nothing else.
--
-- Until this has been run the game still works: it keeps scores on the device
-- and sends them the next time the leaderboard can be reached.
--
-- The cap. Simulated players that never miss and act 12 times a second reach
-- about 50,000. 90,000 leaves room for a brilliant run while blocking made-up
-- numbers. This is a ceiling, not anti-cheat. If you retune the game's prices
-- (src/app/pages/mended-sea-game/sea-data.ts), check it again.
-- ============================================================================

-- 1) Table -------------------------------------------------------------------
create table if not exists public.mended_sea_scores (
  id          uuid        primary key default gen_random_uuid(),
  player_name text        not null,
  score       integer     not null,
  fish_count  integer     not null default 0,
  mends       integer     not null default 0,
  dragons     integer     not null default 0,
  shattered   integer     not null default 0,
  created_at  timestamptz not null default now(),

  constraint mended_sea_name_len     check (char_length(player_name) between 1 and 40),
  constraint mended_sea_score_rng    check (score between 0 and 90000),
  constraint mended_sea_fish_ok      check (fish_count between 0 and 20),
  constraint mended_sea_mends_ok     check (mends between 0 and 400),
  constraint mended_sea_dragons_ok   check (dragons between 0 and 3),
  constraint mended_sea_shattered_ok check (shattered between 0 and 1000)
);

comment on table public.mended_sea_scores is 'High scores for The Mended Sea browser game.';

-- 2) Index -------------------------------------------------------------------
create index if not exists mended_sea_board_idx
  on public.mended_sea_scores (score desc);

-- 3) Row Level Security ------------------------------------------------------
alter table public.mended_sea_scores enable row level security;

drop policy if exists "Mended Sea scores are public" on public.mended_sea_scores;
create policy "Mended Sea scores are public"
  on public.mended_sea_scores
  for select
  using (true);

drop policy if exists "Anyone can submit a Mended Sea score" on public.mended_sea_scores;
create policy "Anyone can submit a Mended Sea score"
  on public.mended_sea_scores
  for insert
  with check (true);

-- No update / delete policies → those are denied for the public roles.

-- ============================================================================
-- Rollback (run only if you need to remove the table):
--   drop table if exists public.mended_sea_scores cascade;
-- ============================================================================
