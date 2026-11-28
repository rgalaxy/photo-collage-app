-- ============================================================================
-- Forge Master (mini-game-blacksmith) — record the base weapon on each score
-- ============================================================================
-- Run this in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Project: hqnfpjdkdiauzqolrwzn  (matches src/app/services/supabase.service.ts)
-- Safe to run more than once. Changes no existing data: it only adds an empty
-- column.
--
-- Why: the leaderboard shows a small badge with the icon of the base the smith
-- picked. That used to be knowable only by reading the weapon's display name
-- (item_name), which changes with evolution, quality and elements. This column
-- stores the pick itself.
--
-- weapon_id holds the game's weapon id — one of:
--   fist · dagger · sword · bow · spear · axe · staff · shield · hammer
-- The game fills it on every new score. Rows saved before this column existed
-- stay NULL (no badge is shown) until you fill them in by hand. An id the game
-- does not know is simply shown without a badge, so adding weapons later needs
-- no change here.
-- ============================================================================

alter table public.high_scores
  add column if not exists weapon_id text;

comment on column public.high_scores.weapon_id is
  'Base weapon picked for the run (game weapon id: fist, dagger, sword, bow, spear, axe, staff, shield, hammer). NULL = not recorded.';

-- make the new column visible to the API straight away
notify pgrst, 'reload schema';

-- Filling in old rows by hand (run any time), for example:
--   update public.high_scores set weapon_id = 'hammer' where screen_name = 'Holgrehenn' and score = 15856;
--   update public.high_scores set weapon_id = 'sword'  where id = 123;
-- or type the id into the weapon_id cell in the Table Editor.

-- ============================================================================
-- Rollback:
--   alter table public.high_scores drop column if exists weapon_id;
-- ============================================================================
