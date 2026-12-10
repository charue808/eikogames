import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';
import { OVERLAP_TOTAL_ROUNDS } from '$lib/overlap';

/**
 * Move from the results phase to the next round with a prompt this game has
 * not used yet. Safe against double clicks: the UNIQUE(game_id, round_number)
 * constraint on game_rounds lets only one request create the next round.
 */
export const POST: RequestHandler = async ({ params }) => {
	try {
		const { roomId } = params;

		const { data: game, error: gameError } = await supabase
			.from('games')
			.select('id, status, current_round, current_phase')
			.eq('room_code', roomId)
			.single();

		if (gameError || !game) {
			return json({ error: 'Game not found' }, { status: 404 });
		}

		if (game.status !== 'playing') {
			return json({ error: 'Game not in progress' }, { status: 400 });
		}

		if (game.current_phase !== 'results') {
			return json({ error: 'Round is not finished yet' }, { status: 400 });
		}

		if (game.current_round >= OVERLAP_TOTAL_ROUNDS) {
			return json({ error: 'That was the last round' }, { status: 400 });
		}

		// Pick a prompt that has not been used in this game
		const [promptsRes, usedRes] = await Promise.all([
			supabase.from('prompts').select('id'),
			supabase.from('game_rounds').select('prompt_id').eq('game_id', game.id)
		]);

		if (promptsRes.error || usedRes.error || !promptsRes.data?.length) {
			console.error('Error loading prompts:', promptsRes.error || usedRes.error);
			return json({ error: 'No prompts available' }, { status: 500 });
		}

		const used = new Set((usedRes.data ?? []).map((r) => r.prompt_id));
		const unused = promptsRes.data.filter((p) => !used.has(p.id));
		const pool = unused.length > 0 ? unused : promptsRes.data;
		const prompt = pool[Math.floor(Math.random() * pool.length)];

		const nextRound = game.current_round + 1;
		const startedAt = new Date().toISOString();

		// Create the round first; a duplicate request fails here
		const { error: roundError } = await supabase.from('game_rounds').insert({
			game_id: game.id,
			round_number: nextRound,
			prompt_id: prompt.id,
			phase: 'answering',
			phase_started_at: startedAt
		});

		if (roundError) {
			if (roundError.code === '23505') {
				return json({ error: 'Next round already started' }, { status: 409 });
			}
			console.error('Error creating round:', roundError);
			return json({ error: 'Failed to create round' }, { status: 500 });
		}

		const { error: updateError } = await supabase
			.from('games')
			.update({
				current_round: nextRound,
				current_phase: 'answering',
				phase_started_at: startedAt
			})
			.eq('id', game.id)
			.eq('current_round', game.current_round);

		if (updateError) {
			console.error('Error updating game:', updateError);
			return json({ error: 'Failed to start next round' }, { status: 500 });
		}

		return json({ success: true, roundNumber: nextRound, phase: 'answering' });
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
