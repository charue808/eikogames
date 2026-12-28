import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { supabase } from '$lib/supabase';

/**
 * Round results and, once the game is finished, the final leaderboard.
 *
 * Scoring: a player's score is the total stars their answers received over all
 * rounds. Scores stay secret until the end, so between rounds this only returns
 * the round's top answer(s) and who wrote them - no numbers. `leaderboard` is
 * null until the game status is 'finished'; then the totals are also written to
 * `players.score` (absolute value, so repeated calls never double-count).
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

		const final = game.status === 'finished';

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
				.select('voted_for_answer_id, rating')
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
		const nameById = new Map(players.map((p) => [p.id, p.player_name]));

		// Stars received per answer
		const starsByAnswer = new Map<string, number>();
		for (const vote of votes) {
			starsByAnswer.set(vote.voted_for_answer_id, (starsByAnswer.get(vote.voted_for_answer_id) ?? 0) + vote.rating);
		}

		// This round's top answer(s): every answer tied for the most stars
		const roundAnswers = answers.filter((a) => a.round_number === game.current_round);
		const topStars = Math.max(0, ...roundAnswers.map((a) => starsByAnswer.get(a.id) ?? 0));
		const topAnswers = roundAnswers
			.filter((a) => (starsByAnswer.get(a.id) ?? 0) === topStars)
			.map((a) => ({
				answerId: a.id,
				answerText: a.answer_text,
				playerId: a.player_id,
				playerName: nameById.get(a.player_id) ?? 'Unknown'
			}));

		if (!final) {
			return json({ roundNumber: game.current_round, final, topAnswers, leaderboard: null });
		}

		// Final scores: total stars per player over all rounds
		const totalByPlayer = new Map<string, number>();
		for (const answer of answers) {
			const stars = starsByAnswer.get(answer.id) ?? 0;
			totalByPlayer.set(answer.player_id, (totalByPlayer.get(answer.player_id) ?? 0) + stars);
		}

		// Keep players.score in sync (absolute value, only when it changed)
		const staleScores = players.filter((p) => p.score !== (totalByPlayer.get(p.id) ?? 0));
		if (staleScores.length > 0) {
			const updates = await Promise.all(
				staleScores.map((p) =>
					supabase
						.from('players')
						.update({ score: totalByPlayer.get(p.id) ?? 0 })
						.eq('id', p.id)
				)
			);
			const failed = updates.find((r) => r.error);
			if (failed) console.error('Error updating scores:', failed.error);
		}

		// Ties share a place (1, 1, 3, ...)
		const sorted = players
			.map((p) => ({
				playerId: p.id,
				playerName: p.player_name,
				score: totalByPlayer.get(p.id) ?? 0
			}))
			.sort((a, b) => b.score - a.score);
		const leaderboard = sorted.map((entry) => ({
			...entry,
			place: sorted.findIndex((other) => other.score === entry.score) + 1
		}));

		return json({ roundNumber: game.current_round, final, topAnswers, leaderboard });
	} catch (error) {
		console.error('Unexpected error:', error);
		return json({ error: 'Internal server error' }, { status: 500 });
	}
};
