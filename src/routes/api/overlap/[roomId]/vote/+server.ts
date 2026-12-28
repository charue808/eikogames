import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';
import { OVERLAP_MAX_RATING } from '$lib/overlap';

/**
 * Submit a player's ratings for the round: 1 to OVERLAP_MAX_RATING stars for
 * every answer except their own, all at once.
 * Body: { playerId, ratings: [{ answerId, rating }] }
 */
export const POST: RequestHandler = async ({ params, request }) => {
	try {
		const { roomId } = params;
		const { playerId, ratings } = await request.json();

		if (!playerId || !Array.isArray(ratings)) {
			return json({ error: 'Missing playerId or ratings' }, { status: 400 });
		}

		const validRating = (r: unknown) => Number.isInteger(r) && (r as number) >= 1 && (r as number) <= OVERLAP_MAX_RATING;
		if (!ratings.every((r) => r && typeof r.answerId === 'string' && validRating(r.rating))) {
			return json({ error: `Ratings must be 1 to ${OVERLAP_MAX_RATING} stars` }, { status: 400 });
		}

		const { data: game, error: gameError } = await supabase
			.from('games')
			.select('id, status, current_round, current_phase')
			.eq('room_code', roomId)
			.single();

		if (gameError || !game) {
			return json({ error: 'Game not found' }, { status: 404 });
		}

		if (game.status !== 'playing') {
			return json({ error: 'Game not started' }, { status: 400 });
		}

		if (game.current_phase !== 'voting') {
			return json({ error: 'Not in voting phase' }, { status: 400 });
		}

		const { data: player } = await supabase
			.from('players')
			.select('id')
			.eq('id', playerId)
			.eq('game_id', game.id)
			.single();

		if (!player) {
			return json({ error: 'Player not found in this game' }, { status: 404 });
		}

		const { count: existing } = await supabase
			.from('votes')
			.select('id', { count: 'exact', head: true })
			.eq('game_id', game.id)
			.eq('round_number', game.current_round)
			.eq('voter_id', playerId);

		if (existing) {
			return json({ error: 'Already voted' }, { status: 400 });
		}

		// Every other answer in the round must be rated exactly once
		const { data: answers, error: answersError } = await supabase
			.from('answers')
			.select('id, player_id')
			.eq('game_id', game.id)
			.eq('round_number', game.current_round);

		if (answersError) {
			console.error('Error fetching answers:', answersError);
			return json({ error: 'Failed to submit ratings' }, { status: 500 });
		}

		const toRate = new Set((answers ?? []).filter((a) => a.player_id !== playerId).map((a) => a.id));
		const rated = new Set(ratings.map((r) => r.answerId));

		if (rated.size !== ratings.length || rated.size !== toRate.size || [...rated].some((id) => !toRate.has(id))) {
			return json({ error: 'Please rate every answer (except your own)' }, { status: 400 });
		}

		// One insert, so a player's ratings are saved all together or not at all
		const { error: voteError } = await supabase.from('votes').insert(
			ratings.map((r) => ({
				game_id: game.id,
				round_number: game.current_round,
				voter_id: playerId,
				voted_for_answer_id: r.answerId,
				rating: r.rating
			}))
		);

		if (voteError) {
			// 23505 = unique violation: a double tap already saved these ratings
			if (voteError.code === '23505') {
				return json({ error: 'Already voted' }, { status: 400 });
			}
			console.error('Error submitting ratings:', voteError);
			return json({ error: 'Failed to submit ratings' }, { status: 500 });
		}

		return json({ success: true });
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
