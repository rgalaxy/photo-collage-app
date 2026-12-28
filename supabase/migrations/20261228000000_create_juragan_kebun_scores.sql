-- ============================================================================
-- Juragan Kebun — leaderboard table
-- ============================================================================
-- Run this in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Project: hqnfpjdkdiauzqolrwzn  (matches src/app/services/supabase.service.ts)
-- Safe to run more than once.
--
-- The browser talks to this table with the public anon key, so Row Level
-- Security lets anyone read the board and add a score, and nothing else.
--
-- score is the final cash in thousands of rupiah: 1245 means Rp 1.245.000.
--
-- The cap. A test bot that never misses and acts 10 times a second (far beyond
-- a person) peaks around 35,000 over 40 simulated runs. 60,000 leaves plenty of
-- room for a brilliant run while blocking made-up numbers. This is a ceiling,
-- not anti-cheat. If you retune the game's prices, check it again.
-- ============================================================================

-- 1) Table -------------------------------------------------------------------
create table if not exists public.juragan_kebun_scores (
  id              uuid        primary key default gen_random_uuid(),
  player_name     text        not null,
  score           integer     not null,
  sets_served     integer     not null default 0,
  best_streak     integer     not null default 0,
  crops_harvested integer     not null default 0,
  created_at      timestamptz not null default now(),

  constraint juragan_kebun_name_len   check (char_length(player_name) between 1 and 40),
  constraint juragan_kebun_score_rng  check (score between 0 and 60000),
  constraint juragan_kebun_sets_ok    check (sets_served between 0 and 300),
  constraint juragan_kebun_streak_ok  check (best_streak between 0 and sets_served),
  constraint juragan_kebun_crops_ok   check (crops_harvested between 0 and 5000)
);

comment on table public.juragan_kebun_scores is 'High scores for the Juragan Kebun browser game. score = thousands of rupiah.';

-- 2) Index -------------------------------------------------------------------
create index if not exists juragan_kebun_board_idx
  on public.juragan_kebun_scores (score desc);

-- 3) Row Level Security ------------------------------------------------------
alter table public.juragan_kebun_scores enable row level security;

drop policy if exists "Juragan Kebun scores are public" on public.juragan_kebun_scores;
create policy "Juragan Kebun scores are public"
  on public.juragan_kebun_scores
  for select
  using (true);

drop policy if exists "Anyone can submit a Juragan Kebun score" on public.juragan_kebun_scores;
create policy "Anyone can submit a Juragan Kebun score"
  on public.juragan_kebun_scores
  for insert
  with check (true);

-- No update / delete policies → those are denied for the public roles.

-- ============================================================================
-- Rollback (run only if you need to remove the table):
--   drop table if exists public.juragan_kebun_scores cascade;
-- ============================================================================
