import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';

/**
 * This round's answers for the rating screen. Authors stay hidden; the asking
 * player's own answer is flagged with `isMine` so the phone can show it but not
 * let them rate it. Sorted by ID so the order is random but the same everywhere
 * (submission order would give away who answered first).
 */
export const GET: RequestHandler = async ({ params, url }) => {
	try {
		const { roomId } = params;
		const playerId = url.searchParams.get('playerId');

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

		const { data: answers, error: answersError } = await supabase
			.from('answers')
			.select('id, answer_text, player_id')
			.eq('game_id', game.id)
			.eq('round_number', game.current_round)
			.order('id', { ascending: true });

		if (answersError) {
			console.error('Error fetching answers:', answersError);
			return json({ error: 'Failed to fetch answers' }, { status: 500 });
		}

		let hasVoted = false;
		if (playerId) {
			const { count } = await supabase
				.from('votes')
				.select('id', { count: 'exact', head: true })
				.eq('game_id', game.id)
				.eq('round_number', game.current_round)
				.eq('voter_id', playerId);

			hasVoted = !!count;
		}

		return json({
			answers: (answers ?? []).map((answer) => ({
				id: answer.id,
				answerText: answer.answer_text,
				isMine: !!playerId && answer.player_id === playerId
			})),
			hasVoted
		});
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
