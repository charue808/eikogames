import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';

/**
 * Results for the current round plus the overall leaderboard.
 *
 * Scoring: 1 point per vote received. Scores are always recomputed from the
 * `votes` table and written to `players.score` as an absolute value, so the TV
 * and every phone can call this repeatedly without points being added twice.
 */
export const GET: RequestHandler = async ({ params }) => {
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

		// Authors are only revealed once the round reaches the results phase
		if (game.current_phase !== 'results') {
			return json({ error: 'Not in results phase' }, { status: 400 });
		}

		const [playersRes, answersRes, votesRes] = await Promise.all([
			supabase
				.from('players')
				.select('id, player_name, join_order, score')
				.eq('game_id', game.id)
				.order('join_order', { ascending: true }),
			supabase
				.from('answers')
				.select('id, answer_text, player_id, round_number')
				.eq('game_id', game.id)
				.lte('round_number', game.current_round),
			supabase
				.from('votes')
				.select('voted_for_answer_id, round_number')
				.eq('game_id', game.id)
				.lte('round_number', game.current_round)
		]);

		if (playersRes.error || answersRes.error || votesRes.error) {
			console.error('Error loading results:', playersRes.error || answersRes.error || votesRes.error);
			return json({ error: 'Failed to load results' }, { status: 500 });
		}

		const players = playersRes.data ?? [];
		const answers = answersRes.data ?? [];
		const votes = votesRes.data ?? [];

		// Votes received per answer
		const votesByAnswer = new Map<string, number>();
		for (const vote of votes) {
			votesByAnswer.set(vote.voted_for_answer_id, (votesByAnswer.get(vote.voted_for_answer_id) ?? 0) + 1);
		}

		// Total score and this round's points per player
		const totalByPlayer = new Map<string, number>();
		const roundByPlayer = new Map<string, number>();
		for (const answer of answers) {
			const count = votesByAnswer.get(answer.id) ?? 0;
			totalByPlayer.set(answer.player_id, (totalByPlayer.get(answer.player_id) ?? 0) + count);
			if (answer.round_number === game.current_round) {
				roundByPlayer.set(answer.player_id, count);
			}
		}

		// Keep players.score in sync (absolute value, only when it changed)
		const staleScores = players.filter((p) => p.score !== (totalByPlayer.get(p.id) ?? 0));
		if (staleScores.length > 0) {
			const results = await Promise.all(
				staleScores.map((p) =>
					supabase
						.from('players')
						.update({ score: totalByPlayer.get(p.id) ?? 0 })
						.eq('id', p.id)
				)
			);
			const failed = results.find((r) => r.error);
			if (failed) console.error('Error updating scores:', failed.error);
		}

		const nameById = new Map(players.map((p) => [p.id, p.player_name]));

		const roundAnswers = answers
			.filter((a) => a.round_number === game.current_round)
			.map((a) => ({
				answerId: a.id,
				answerText: a.answer_text,
				playerId: a.player_id,
				playerName: nameById.get(a.player_id) ?? 'Unknown',
				voteCount: votesByAnswer.get(a.id) ?? 0
			}))
			.sort((a, b) => b.voteCount - a.voteCount);

		// Ties share a place (1, 1, 3, ...)
		const sorted = players
			.map((p) => ({
				playerId: p.id,
				playerName: p.player_name,
				score: totalByPlayer.get(p.id) ?? 0,
				roundPoints: roundByPlayer.get(p.id) ?? 0
			}))
			.sort((a, b) => b.score - a.score);
		const leaderboard = sorted.map((entry) => ({
			...entry,
			place: sorted.findIndex((other) => other.score === entry.score) + 1
		}));

		return json({
			roundNumber: game.current_round,
			answers: roundAnswers,
			leaderboard
		});
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
