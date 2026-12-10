import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';

/**
 * Reset a finished game back to the lobby with the same room code and players.
 * Clears the previous game's rounds, answers and votes and sets scores to 0.
 */
export const POST: RequestHandler = async ({ params }) => {
	try {
		const { roomId } = params;

		const { data: game, error: gameError } = await supabase
			.from('games')
			.select('id, status')
			.eq('room_code', roomId)
			.single();

		if (gameError || !game) {
			return json({ error: 'Game not found' }, { status: 404 });
		}

		if (game.status === 'lobby') {
			return json({ success: true, status: 'lobby' });
		}

		if (game.status !== 'finished') {
			return json({ error: 'Game is still in progress' }, { status: 400 });
		}

		// Children first: votes -> answers -> rounds
		for (const table of ['votes', 'answers', 'game_rounds'] as const) {
			const { error } = await supabase.from(table).delete().eq('game_id', game.id);
			if (error) {
				console.error(`Error clearing ${table}:`, error);
				return json({ error: 'Failed to reset game' }, { status: 500 });
			}
		}

		// Row-level security can make a delete silently remove nothing; check it worked
		const { count: roundsLeft } = await supabase
			.from('game_rounds')
			.select('id', { count: 'exact', head: true })
			.eq('game_id', game.id);

		if (roundsLeft) {
			console.error('Play again: game_rounds rows were not deleted (check Supabase RLS delete policies)');
			return json({ error: 'Failed to reset game' }, { status: 500 });
		}

		const { error: scoreError } = await supabase
			.from('players')
			.update({ score: 0 })
			.eq('game_id', game.id);

		if (scoreError) {
			console.error('Error resetting scores:', scoreError);
			return json({ error: 'Failed to reset game' }, { status: 500 });
		}

		const { error: updateError } = await supabase
			.from('games')
			.update({ status: 'lobby', current_round: 0, current_phase: null, phase_started_at: null })
			.eq('id', game.id);

		if (updateError) {
			console.error('Error resetting game:', updateError);
			return json({ error: 'Failed to reset game' }, { status: 500 });
		}

		return json({ success: true, status: 'lobby' });
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
