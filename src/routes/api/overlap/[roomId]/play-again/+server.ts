import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';

/**
 * Reset the game back to the lobby with the same room code and players.
 * Used by Play Again (finished game) and the host's Restart (game in progress).
 * Clears the game's rounds, answers and votes and sets scores to 0.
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

		// Back to the lobby first, so answers or votes sent during the reset are
		// rejected (they need status 'playing') and can't leak into the next game.
		// The cleanup below still runs if the game is already in the lobby, so a
		// retry after a failed reset finishes the job.
		const { error: updateError } = await supabase
			.from('games')
			.update({ status: 'lobby', current_round: 0, current_phase: null, phase_started_at: null })
			.eq('id', game.id);

		if (updateError) {
			console.error('Error resetting game:', updateError);
			return json({ error: 'Failed to reset game' }, { status: 500 });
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

		return json({ success: true, status: 'lobby' });
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
