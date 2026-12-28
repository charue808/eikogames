import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';

export const POST: RequestHandler = async ({ params }) => {
	try {
		const { roomId } = params;

		// Get the game
		const { data: game, error: gameError } = await supabase
			.from('games')
			.select('id, status, current_round, current_phase, phase_started_at')
			.eq('room_code', roomId)
			.single();

		if (gameError || !game) {
			return json({ error: 'Game not found' }, { status: 404 });
		}

		if (game.status !== 'playing') {
			return json({ error: 'Game not started' }, { status: 400 });
		}

		// Get the current round
		const { data: gameRound, error: roundError } = await supabase
			.from('game_rounds')
			.select('round_number, phase, phase_started_at')
			.eq('game_id', game.id)
			.eq('round_number', game.current_round)
			.single();

		if (roundError || !gameRound) {
			return json({ error: 'Round not found' }, { status: 404 });
		}

		let nextPhase: string;

		if (gameRound.phase === 'answering') {
			// Get player count
			const { data: players, error: playersError } = await supabase
				.from('players')
				.select('id')
				.eq('game_id', game.id);

			if (playersError) {
				console.error('Error fetching players:', playersError);
				return json({ error: 'Failed to check players' }, { status: 500 });
			}

			const playerCount = players?.length || 0;

			// Check how many answers were submitted
			const { data: answers, error: answersError } = await supabase
				.from('answers')
				.select('id')
				.eq('game_id', game.id)
				.eq('round_number', game.current_round);

			if (answersError) {
				console.error('Error fetching answers:', answersError);
				return json({ error: 'Failed to check answers' }, { status: 500 });
			}

			const answerCount = answers?.length || 0;

			// Check if all players have submitted
			if (answerCount < playerCount) {
				return json({
					error: 'Not all players have submitted answers yet',
					submitted: answerCount,
					total: playerCount
				}, { status: 400 });
			}

			// Skip voting if only 0 or 1 answer
			if (answerCount <= 1) {
				nextPhase = 'results';
				console.log('Single-player mode: skipping voting phase');
			} else {
				nextPhase = 'voting';
			}
		} else if (gameRound.phase === 'voting') {
			// Get player count
			const { data: players, error: playersError } = await supabase
				.from('players')
				.select('id')
				.eq('game_id', game.id);

			if (playersError) {
				console.error('Error fetching players:', playersError);
				return json({ error: 'Failed to check players' }, { status: 500 });
			}

			const playerCount = players?.length || 0;

			// Check how many players have voted (one row per rating, so count voters)
			const { data: votes, error: votesError } = await supabase
				.from('votes')
				.select('voter_id')
				.eq('game_id', game.id)
				.eq('round_number', game.current_round);

			if (votesError) {
				console.error('Error fetching votes:', votesError);
				return json({ error: 'Failed to check votes' }, { status: 500 });
			}

			const voteCount = new Set((votes ?? []).map((v) => v.voter_id)).size;

			// Check if all players have voted
			if (voteCount < playerCount) {
				return json({
					error: 'Not all players have voted yet',
					voted: voteCount,
					total: playerCount
				}, { status: 400 });
			}

			nextPhase = 'results';
		} else {
			// Already in results phase, cannot advance further
			return json({
				error: 'Already in results phase',
				phase: 'results'
			}, { status: 400 });
		}

		// Update the game phase
		const newPhaseStartTime = new Date().toISOString();

		const { error: updateGameError } = await supabase
			.from('games')
			.update({
				current_phase: nextPhase,
				phase_started_at: newPhaseStartTime
			})
			.eq('id', game.id);

		if (updateGameError) {
			console.error('Error updating game:', updateGameError);
			return json({ error: 'Failed to update game phase' }, { status: 500 });
		}

		// Update the round phase
		const { error: updateRoundError } = await supabase
			.from('game_rounds')
			.update({
				phase: nextPhase,
				phase_started_at: newPhaseStartTime
			})
			.eq('game_id', game.id)
			.eq('round_number', game.current_round);

		if (updateRoundError) {
			console.error('Error updating round:', updateRoundError);
			return json({ error: 'Failed to update round phase' }, { status: 500 });
		}

		return json({
			success: true,
			previousPhase: gameRound.phase,
			newPhase: nextPhase,
			phaseStartedAt: newPhaseStartTime
		});
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
