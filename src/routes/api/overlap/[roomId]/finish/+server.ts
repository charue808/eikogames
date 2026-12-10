import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';
import { OVERLAP_TOTAL_ROUNDS } from '$lib/overlap';

/** End the game after the last round's results. Safe to call more than once. */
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

		if (game.status === 'finished') {
			return json({ success: true, status: 'finished' });
		}

		if (game.status !== 'playing' || game.current_phase !== 'results') {
			return json({ error: 'Round is not finished yet' }, { status: 400 });
		}

		if (game.current_round < OVERLAP_TOTAL_ROUNDS) {
			return json({ error: 'There are rounds left to play' }, { status: 400 });
		}

		// current_phase stays 'results' so the results endpoint keeps serving the final scores
		const { error: updateError } = await supabase
			.from('games')
			.update({ status: 'finished' })
			.eq('id', game.id);

		if (updateError) {
			console.error('Error finishing game:', updateError);
			return json({ error: 'Failed to finish game' }, { status: 500 });
		}

		return json({ success: true, status: 'finished' });
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
