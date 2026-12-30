import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable({
  providedIn: 'root'
})
export class SupabaseService {
  private supabase: SupabaseClient;

  constructor() {
    const supabaseUrl = 'https://hqnfpjdkdiauzqolrwzn.supabase.co';
    const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhxbmZwamRrZGlhdXpxb2xyd3puIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTI1OTgxMzgsImV4cCI6MjA2ODE3NDEzOH0.4ZSbFBjQ9EHYLNyfj0kq9tbD7qhY_YudCuN0s75SZiA';
    
    this.supabase = createClient(supabaseUrl, supabaseAnonKey);
  }

  // Insert a high score. weaponId is the base weapon the run was forged from
  // (the game's weapon id, e.g. 'hammer') — stored in its own column so the
  // board never has to guess it from the weapon's display name.
  async insertHighScore(screenName: string, score: number, itemName: string, weaponId?: string) {
    const now = new Date().toISOString();
    const row = { screen_name: screenName, score: score, item_name: itemName, created_at: now, updated_at: now };

    let { data, error } = await this.supabase
      .from('high_scores')
      .insert([weaponId ? { ...row, weapon_id: weaponId } : row]);

    // The weapon_id column arrives with its own migration. If that has not been
    // run yet the API rejects the unknown column — save the score without it
    // rather than lose the run.
    const unknownColumn = !!error && (error.code === 'PGRST204' || error.code === '42703' || /weapon_id/.test(error.message ?? ''));
    if (weaponId && unknownColumn) {
      ({ data, error } = await this.supabase.from('high_scores').insert([row]));
    }

    if (error) {
      console.error('Insert error:', error);
    }
    return data;
  }

  // Get the top Forge scores for one board: the main board (cheaters = false)
  // or the flagged "Bots & cheaters" list (cheaters = true).
  // Pass weaponId to get the top scores forged from one base weapon only.
  async getHighScores(cheaters = false, limit = 10, weaponId?: string) {
    let query = this.supabase.from('high_scores').select('*').eq('is_cheater', cheaters);
    if (weaponId) query = query.eq('weapon_id', weaponId);
    const { data, error } = await query.order('score', { ascending: false }).limit(limit);

    if (!error) return data;

    // A weapon filter needs the weapon_id column (its own migration). Without
    // it there is nothing to show for a single weapon — never fall back to
    // unfiltered scores under a filter.
    if (weaponId) {
      console.error('Fetch error:', error);
      return [];
    }

    // The is_cheater column arrives with the leaderboard-hardening migration.
    // Until that has been run, nothing is flagged: the main board is simply
    // every score and the cheater list is empty.
    if (cheaters) return [];
    const all = await this.supabase
      .from('high_scores')
      .select('*')
      .order('score', { ascending: false })
      .limit(limit);
    if (all.error) {
      console.error('Fetch error:', all.error);
    }
    return all.data;
  }

  // Click The Target Game Methods
  // Insert a click the target game score
  async insertClickTargetScore(playerName: string, scores: number, accuracy: number, maxCombo: number) {
    const { data, error } = await this.supabase
      .from('click_the_target')
      .insert([
        { 
          player_name: playerName, 
          scores: scores, 
          accuracy: accuracy,
          max_combo: maxCombo,
          created_at: new Date().toISOString()
        }
      ]);

    if (error) {
      console.error('Insert click target score error:', error);
      throw error;
    }
    return data;
  }

  // Get top click the target scores
  async getClickTargetHighScores(limit: number = 10) {
    const { data, error } = await this.supabase
      .from('click_the_target')
      .select('*')
      .order('scores', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Fetch click target scores error:', error);
      throw error;
    }
    return data;
  }

  // Get player's best score
  async getPlayerBestClickTargetScore(playerName: string) {
    const { data, error } = await this.supabase
      .from('click_the_target')
      .select('*')
      .eq('player_name', playerName)
      .order('scores', { ascending: false })
      .limit(1);

    if (error) {
      console.error('Fetch player best score error:', error);
      throw error;
    }
    return data && data.length > 0 ? data[0] : null;
  }

  // Pong Game Methods
  // Insert a pong game score
  async insertPongScore(player1Name: string, player2Name: string, player1Score: number, player2Score: number, winner: string, gameDuration: number) {
    const { data, error } = await this.supabase
      .from('pong_scores')
      .insert([
        { 
          player1_name: player1Name, 
          player2_name: player2Name, 
          player1_score: player1Score,
          player2_score: player2Score,
          winner: winner,
          game_duration: gameDuration,
          created_at: new Date().toISOString()
        }
      ]);

    if (error) {
      console.error('Insert pong score error:', error);
      throw error;
    }
    return data;
  }

  // Get top pong game scores
  async getPongHighScores(limit: number = 10) {
    const { data, error } = await this.supabase
      .from('pong_scores')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Fetch pong scores error:', error);
      throw error;
    }
    return data;
  }

  // Perfect Harvest Methods
  // Insert a Perfect Harvest run score
  async insertPerfectHarvestScore(playerName: string, score: number, perfectCount: number, highestCombo: number) {
    const { data, error } = await this.supabase
      .from('perfect_harvest_scores')
      .insert([
        {
          player_name: playerName,
          score: score,
          perfect_count: perfectCount,
          highest_combo: highestCombo,
          created_at: new Date().toISOString()
        }
      ]);

    if (error) {
      console.error('Insert perfect harvest score error:', error);
      throw error;
    }
    return data;
  }

  // Get top Perfect Harvest scores (global leaderboard)
  async getPerfectHarvestHighScores(limit: number = 10) {
    const { data, error } = await this.supabase
      .from('perfect_harvest_scores')
      .select('*')
      .order('score', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Fetch perfect harvest scores error:', error);
      throw error;
    }
    return data;
  }

  // Get a player's best Perfect Harvest score
  async getPlayerBestPerfectHarvestScore(playerName: string) {
    const { data, error } = await this.supabase
      .from('perfect_harvest_scores')
      .select('*')
      .eq('player_name', playerName)
      .order('score', { ascending: false })
      .limit(1);

    if (error) {
      console.error('Fetch player best perfect harvest score error:', error);
      throw error;
    }
    return data && data.length > 0 ? data[0] : null;
  }

  // Animal Safari Match Methods
  // ---------------------------------------------------------------------------
  // The game's player-owned progression lives in localStorage (frontend-only
  // mechanic). Supabase only stores anonymous, append-only events: a row per
  // finished level + a row per animal discovered, which feed the community
  // "Players have discovered N lions" counter. See
  //   supabase/migrations/20260619120000_create_animal_safari_match.sql

  // Log one completed level (anonymous play session).
  async insertSafariSession(session: {
    playerName: string;
    theme: string;
    pairs: number;
    moves: number;
    durationSeconds: number;
    animalsFound: number;
    coinsEarned: number;
  }) {
    const { data, error } = await this.supabase
      .from('safari_sessions')
      .insert([
        {
          player_name: session.playerName,
          theme: session.theme,
          pairs: session.pairs,
          moves: session.moves,
          duration_seconds: session.durationSeconds,
          animals_found: session.animalsFound,
          coins_earned: session.coinsEarned,
          created_at: new Date().toISOString(),
        },
      ]);

    if (error) {
      console.error('Insert safari session error:', error);
      throw error;
    }
    return data;
  }

  // Append one discovery event per animal matched in a run (batched).
  async recordSafariDiscoveries(
    playerName: string,
    discoveries: { animalId: string; rarity: string; isFirst: boolean }[],
  ) {
    if (!discoveries.length) return null;
    const rows = discoveries.map(d => ({
      player_name: playerName,
      animal_id: d.animalId,
      rarity: d.rarity,
      is_first: d.isFirst,
      created_at: new Date().toISOString(),
    }));

    const { data, error } = await this.supabase.from('safari_discoveries').insert(rows);

    if (error) {
      console.error('Insert safari discoveries error:', error);
      throw error;
    }
    return data;
  }

  // Read per-animal community tallies (drives the discovery counter).
  async getSafariCommunityTotals() {
    const { data, error } = await this.supabase
      .from('safari_community_totals')
      .select('*');

    if (error) {
      console.error('Fetch safari community totals error:', error);
      throw error;
    }
    return data as { animal_id: string; total_found: number; total_discoverers: number }[] | null;
  }

  // Total number of anonymous sessions logged (community "games played").
  async getSafariSessionCount() {
    const { count, error } = await this.supabase
      .from('safari_sessions')
      .select('*', { count: 'exact', head: true });

    if (error) {
      console.error('Fetch safari session count error:', error);
      throw error;
    }
    return count ?? 0;
  }

  // Color Hide Methods
  // ---------------------------------------------------------------------------
  // One append-only row per finished run. The leaderboard is filterable by mode
  // ('mix' | 'seek') and difficulty so each tier competes fairly. See
  //   supabase/migrations/20260701000000_create_color_hide_scores.sql
  async insertColorHideScore(run: {
    playerName: string;
    score: number;
    mode: string;
    difficulty: string;
    perfectMatches: number;
    attempts: number;
    bestCombo: number;
    avgAccuracy: number;
  }) {
    const { data, error } = await this.supabase
      .from('color_hide_scores')
      .insert([
        {
          player_name: run.playerName,
          score: run.score,
          mode: run.mode,
          difficulty: run.difficulty,
          perfect_matches: run.perfectMatches,
          attempts: run.attempts,
          best_combo: run.bestCombo,
          avg_accuracy: run.avgAccuracy,
          created_at: new Date().toISOString(),
        },
      ]);

    if (error) {
      console.error('Insert color hide score error:', error);
      throw error;
    }
    return data;
  }

  // Top Color Hide scores, optionally scoped to a mode + difficulty.
  async getColorHideHighScores(
    limit: number = 10,
    filter: { mode?: string; difficulty?: string } = {},
  ) {
    let query = this.supabase.from('color_hide_scores').select('*');
    if (filter.mode) query = query.eq('mode', filter.mode);
    if (filter.difficulty) query = query.eq('difficulty', filter.difficulty);

    const { data, error } = await query.order('score', { ascending: false }).limit(limit);

    if (error) {
      console.error('Fetch color hide scores error:', error);
      throw error;
    }
    return data;
  }

  // A player's best Color Hide score (optionally within a mode + difficulty).
  async getPlayerBestColorHideScore(
    playerName: string,
    filter: { mode?: string; difficulty?: string } = {},
  ) {
    let query = this.supabase
      .from('color_hide_scores')
      .select('*')
      .eq('player_name', playerName);
    if (filter.mode) query = query.eq('mode', filter.mode);
    if (filter.difficulty) query = query.eq('difficulty', filter.difficulty);

    const { data, error } = await query.order('score', { ascending: false }).limit(1);

    if (error) {
      console.error('Fetch player best color hide score error:', error);
      throw error;
    }
    return data && data.length > 0 ? data[0] : null;
  }

  // Bubble Reef Methods
  // ---------------------------------------------------------------------------
  // The reef itself (rescued friends, cuddles) is local-first in localStorage.
  // Supabase only stores one append-only row per finished Bubble Rush run. See
  //   supabase/migrations/20260703000000_create_bubble_reef_scores.sql
  async insertBubbleReefScore(run: {
    playerName: string;
    score: number;
    bubblesPopped: number;
    friendsRescued: number;
    bestCombo: number;
  }) {
    const { data, error } = await this.supabase
      .from('bubble_reef_scores')
      .insert([
        {
          player_name: run.playerName,
          score: run.score,
          bubbles_popped: run.bubblesPopped,
          friends_rescued: run.friendsRescued,
          best_combo: run.bestCombo,
          created_at: new Date().toISOString(),
        },
      ]);

    if (error) {
      console.error('Insert bubble reef score error:', error);
      throw error;
    }
    return data;
  }

  // Top Bubble Rush scores (global leaderboard).
  async getBubbleReefHighScores(limit: number = 10) {
    const { data, error } = await this.supabase
      .from('bubble_reef_scores')
      .select('*')
      .order('score', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Fetch bubble reef scores error:', error);
      throw error;
    }
    return data;
  }

  // A player's best Bubble Rush score.
  async getPlayerBestBubbleReefScore(playerName: string) {
    const { data, error } = await this.supabase
      .from('bubble_reef_scores')
      .select('*')
      .eq('player_name', playerName)
      .order('score', { ascending: false })
      .limit(1);

    if (error) {
      console.error('Fetch player best bubble reef score error:', error);
      throw error;
    }
    return data && data.length > 0 ? data[0] : null;
  }

  // The Mended Sea Methods
  // ---------------------------------------------------------------------------
  // One append-only row per signed run. The caller makes the id, so a retry can
  // never add the same run twice. See
  //   supabase/migrations/20261230000000_create_mended_sea_scores.sql
  async insertMendedSeaScore(run: {
    id: string;
    playerName: string;
    score: number;
    fishCount: number;
    mends: number;
    dragons: number;
    shattered: number;
  }) {
    const { error } = await this.supabase.from('mended_sea_scores').insert([
      {
        id: run.id,
        player_name: run.playerName,
        score: run.score,
        fish_count: run.fishCount,
        mends: run.mends,
        dragons: run.dragons,
        shattered: run.shattered,
      },
    ]);

    // 23505: this id is already there, so an earlier try did arrive.
    if (error && error.code !== '23505') {
      console.error('Insert mended sea score error:', error);
      throw error;
    }
  }

  // Finest seas (global leaderboard).
  async getMendedSeaHighScores(limit: number = 10) {
    const { data, error } = await this.supabase
      .from('mended_sea_scores')
      .select('id, player_name, score, fish_count, mends, dragons')
      .order('score', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('Fetch mended sea scores error:', error);
      throw error;
    }
    return data;
  }

  // Juragan Kebun Methods
  // ---------------------------------------------------------------------------
  // One append-only row per finished run. `score` is the final cash in thousands
  // of rupiah (1245 = Rp 1.245.000). See
  //   supabase/migrations/20261228000000_create_juragan_kebun_scores.sql
  //   supabase/migrations/20261229000000_add_juragan_kebun_run_details.sql
  //
  // The caller makes the id, so sending the same run again is refused as a
  // duplicate instead of being added twice.
  async insertJuraganKebunScore(run: {
    id: string;
    playerName: string;
    score: number;
    setsServed: number;
    bestStreak: number;
    cropsHarvested: number;
    details: object;
  }) {
    const row = {
      id: run.id,
      player_name: run.playerName,
      score: run.score,
      sets_served: run.setsServed,
      best_streak: run.bestStreak,
      crops_harvested: run.cropsHarvested,
    };
    const table = () => this.supabase.from('juragan_kebun_scores');
    let { error } = await table().insert([{ ...row, details: run.details }]);
    // The details column is newer than the table: save the score without it.
    if (error && this.isMissingColumn(error)) ({ error } = await table().insert([row]));

    if (error) {
      console.error('Insert juragan kebun score error:', error);
      throw error;
    }
  }

  // Richest Juragan Kebun runs (global leaderboard). Scores are only comparable
  // within one edition of the rules, so older ones stay in the table unseen.
  async getJuraganKebunHighScores(edition: number, limit: number = 10) {
    const columns = 'id, player_name, score, sets_served, best_streak, crops_harvested, created_at';
    const read = (wanted: string) => this.supabase.from('juragan_kebun_scores').select(wanted);
    let { data, error } = await read(`${columns}, details`)
      .eq('details->>edition', String(edition))
      .order('score', { ascending: false })
      .limit(limit);
    // Without the details column the editions cannot be told apart: show all.
    if (error && this.isMissingColumn(error)) {
      ({ data, error } = await read(columns).order('score', { ascending: false }).limit(limit));
    }

    if (error) {
      console.error('Fetch juragan kebun scores error:', error);
      throw error;
    }
    return data;
  }

  // PGRST204 when writing, 42703 when reading a column that does not exist yet.
  private isMissingColumn(error: { code?: string }): boolean {
    return error.code === 'PGRST204' || error.code === '42703';
  }
}
