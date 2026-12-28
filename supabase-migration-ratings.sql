-- Overlap: star ratings instead of a single vote (2026-12-10)
-- Each player now rates every other answer in the round from 1 to 3 stars.
-- One row per (voter, answer) instead of one row per (voter, round).
-- Run once in the Supabase SQL editor. Safe to run again.

ALTER TABLE votes
    ADD COLUMN IF NOT EXISTS rating INTEGER NOT NULL DEFAULT 1 CHECK (rating BETWEEN 1 AND 3);

ALTER TABLE votes DROP CONSTRAINT IF EXISTS votes_game_id_round_number_voter_id_key;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'votes_voter_answer_key') THEN
        ALTER TABLE votes ADD CONSTRAINT votes_voter_answer_key UNIQUE (voter_id, voted_for_answer_id);
    END IF;
END $$;
