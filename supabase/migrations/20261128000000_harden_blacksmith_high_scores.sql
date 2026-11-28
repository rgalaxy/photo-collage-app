-- ============================================================================
-- Forge Master (mini-game-blacksmith) — leaderboard hardening + cheater list
-- ============================================================================
-- Run this in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Project: hqnfpjdkdiauzqolrwzn  (matches src/app/services/supabase.service.ts)
-- Safe to run more than once.
--
-- NOTHING HERE DELETES A ROW OR CHANGES A SCORE, NAME OR WEAPON.
-- The only change to existing rows is the new is_cheater flag (section 2),
-- which moves a row from the main board to the "Bots & cheaters" tab.
--
-- Why: the browser writes straight to this table with the public anon key, so
-- a hand-made request can submit any number (the audit found a 111,128 row
-- for a weapon the game cannot produce). The insert guard below is a ceiling,
-- not anti-cheat — a forged request can still claim anything up to the cap.
--
-- The cap. Listed points for the best run the rules allow (Warhammer, every
-- form taken to +15 Legendary with all four elements, each quality tier paid
-- once per form):
--   Warhammer   base  32 : 32 + 1815 + 1664 + 600          = 4111
--   Maul        base  51 : 354 (evolve) + 1815 + 2652 + 600 = 5421
--   Earthshaker base  82 : 478 (evolve) + 1815 + 4264 + 600 = 7157
--   Mjölnir     base 131 : 674 (evolve) + 1815 + 6812 + 600 = 9901
--                                                     total = 26590
-- Every payout is rolled within ±15% (GAIN_SPREAD), so the absolute maximum —
-- that run with every single roll at +15% — is 30576. The cap is 30600: no
-- real run can ever be rejected. (In practice a flawless run lands around
-- 25k–28k and ordinary good runs around 10k–18k.)
-- If you retune the game's numbers, recompute and raise the cap in section 3 —
-- a score over the cap is rejected and never reaches the board.
-- ============================================================================

-- 1) Remove the constraints from the first draft of this script ---------------
-- (No-ops if you never ran it. The weapon-name length limit is gone for good;
-- the score cap and player-name limit move into the insert guard in section 3,
-- so they can never block an edit to an old row.)
alter table public.high_scores drop constraint if exists high_scores_score_sane;
alter table public.high_scores drop constraint if exists high_scores_screen_name_len;
alter table public.high_scores drop constraint if exists high_scores_item_name_len;

-- 2) Cheater flag --------------------------------------------------------------
-- false = shown on the main board (default for every new score)
-- true  = shown only on the "Bots & cheaters" tab
alter table public.high_scores
  add column if not exists is_cheater boolean not null default false;

comment on column public.high_scores.is_cheater is
  'true = bot / exploit / forged run: hidden from the main Forge board, listed under the Bots & cheaters tab.';

create index if not exists high_scores_board_idx
  on public.high_scores (is_cheater, score desc);

-- Flag the runs already on the board. EDIT THIS LIST before running if you
-- disagree with any entry — these are the names that were on the board on
-- 2026-11-28 and either describe themselves as automation or were named in
-- the audit:
update public.high_scores
   set is_cheater = true
 where is_cheater = false
   and (
        score > 30600                       -- beyond what the game can pay
     or screen_name in (
          'Var',                            -- forged request (111,128, "Attempt Succeed +12")
          'Angkasa (Claude Bot)',           -- exploit script
          'Angkasa (Claude Bo',             -- same, name cut off by the input limit
          'Claude (bot)',
          'Gemini 4 Neon :)',               -- same clock exploit, 370 runs
          'GPT-ftw (PW CLI)',               -- Playwright CLI
          'GPT-ftw (Agent)',
          'GPT-ftw (AXI)',
          'Dion (Playwright Bot)',
          'Dion (Playwright B'              -- same, name cut off
        )
   );

-- To move someone later (run by hand, any time):
--   update public.high_scores set is_cheater = true  where screen_name = 'Some Name';
--   update public.high_scores set is_cheater = false where screen_name = 'Some Name';
-- or tick the is_cheater box on a single row in the Table Editor.

-- 3) Insert guard ----------------------------------------------------------------
-- Runs only when a NEW score is submitted — never on edits to existing rows.
create or replace function public.high_scores_insert_guard()
returns trigger
language plpgsql
as $$
begin
  if new.score is null or new.score < 1 or new.score > 30600 then
    raise exception 'high_scores: score % is outside what the game can produce', new.score
      using errcode = 'check_violation';
  end if;

  if new.screen_name is null or char_length(new.screen_name) not between 1 and 40 then
    raise exception 'high_scores: player name must be 1-40 characters'
      using errcode = 'check_violation';
  end if;

  -- no limit on item_name (weapon names may grow with future features)

  -- a submitter cannot choose which list they land on; flagging is done by hand
  new.is_cheater := false;
  return new;
end;
$$;

drop trigger if exists high_scores_insert_guard on public.high_scores;
create trigger high_scores_insert_guard
  before insert on public.high_scores
  for each row execute function public.high_scores_insert_guard();

-- 4) Protect existing rows -----------------------------------------------------
-- The game only ever reads the board and appends a row. Take away the public
-- roles' ability to change or delete what is already there (this also stops a
-- flagged player from un-flagging themselves).
revoke update, delete, truncate on public.high_scores from anon, authenticated;

-- ============================================================================
-- Rollback:
--   drop trigger if exists high_scores_insert_guard on public.high_scores;
--   drop function if exists public.high_scores_insert_guard();
--   drop index if exists public.high_scores_board_idx;
--   alter table public.high_scores drop column if exists is_cheater;
--   grant update, delete on public.high_scores to anon, authenticated;
-- ============================================================================
