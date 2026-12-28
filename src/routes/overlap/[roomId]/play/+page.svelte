<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ordinal, OVERLAP_MAX_RATING } from '$lib/overlap';
	import OverlapVenn from '$lib/components/OverlapVenn.svelte';

	let roomCode = page.params.roomId;
	let playerId = '';
	let playerName = '';
	let gameStatus = 'lobby';
	let playerCount = 0;
	let pollInterval: ReturnType<typeof setInterval>;
	let currentPrompt: any = null;
	let answerText = '';
	let hasSubmitted = false;
	let isSubmitting = false;
	let submitError = '';
	let votingAnswers: any[] = [];
	/** Stars given so far, by answer ID */
	let ratings: Record<string, number> = {};
	let hasVoted = false;
	let isVoting = false;
	let voteError = '';
	let results: any = null;
	let roomEnded = false;

	onMount(() => {
		playerId = localStorage.getItem('eiko-player-id') || '';
		playerName = localStorage.getItem('eiko-player-name') || '';
		const storedRoomCode = localStorage.getItem('eiko-room-code') || '';

		if (!playerId || storedRoomCode !== roomCode) {
			goto(`/overlap/${roomCode}/join`);
			return;
		}

		pollGameState();
		pollInterval = setInterval(pollGameState, 2000);
	})

	onDestroy(() => {
		if (pollInterval) {
			clearInterval(pollInterval);
		}
	});

	async function pollGameState() {
		try {
			const response = await fetch(`/api/overlap/${roomCode}/state?playerId=${playerId}`);
			// The host ended the room (or this player is no longer in it)
			if (response.status === 404) {
				endSession();
				return;
			}
			if (response.ok) {
				const data = await response.json();
				gameStatus = data.status;
				playerCount = data.playerCount;

				// Back in the lobby (Play Again) - forget the previous game
				if (gameStatus === 'lobby' && (currentPrompt || results)) {
					resetGameState();
				}

				// Game over - make sure the final scores are loaded
				if (gameStatus === 'finished' && !results?.final) {
					await fetchResults();
				}

				// If game is playing, fetch current prompt
				if (gameStatus === 'playing') {
					const promptResponse = await fetch(`/api/overlap/${roomCode}/current-prompt`);
					if (promptResponse.ok) {
						const newPrompt = await promptResponse.json();

						// Check if we have a new round - reset submission state
						if (currentPrompt && newPrompt.roundNumber !== currentPrompt.roundNumber) {
							hasSubmitted = false;
							answerText = '';
							submitError = '';
							hasVoted = false;
							votingAnswers = [];
							ratings = {};
							voteError = '';
						}

						// Check if phase changed to voting - fetch answers
						if (currentPrompt && currentPrompt.phase !== 'voting' && newPrompt.phase === 'voting') {
							fetchVotingAnswers();
						}

						// Also fetch answers if we're in voting phase but don't have answers yet
						if (newPrompt.phase === 'voting' && votingAnswers.length === 0 && !hasVoted) {
							fetchVotingAnswers();
						}

						currentPrompt = newPrompt;

						// Load results once per round
						if (newPrompt.phase === 'results' && results?.roundNumber !== newPrompt.roundNumber) {
							await fetchResults();
						}

						// Auto-advance when all players have completed their action
						if (currentPrompt.phase === 'answering' && hasSubmitted && currentPrompt.submittedCount === playerCount && playerCount > 0) {
							console.log('[Player] All players submitted, advancing phase...');
							await checkPhaseTransition();
						} else if (currentPrompt.phase === 'voting' && hasVoted && currentPrompt.votedCount >= playerCount && playerCount > 0) {
							console.log('[Player] All players voted, advancing phase...');
							await checkPhaseTransition();
						}
					} else {
						console.error('Failed to fetch current prompt:', await promptResponse.text());
					}
				}
			}
		} catch (error) {
			console.error('Error fetching game state:', error);
		}
	}

	async function submitAnswer() {
		if (!answerText.trim() || isSubmitting) return;

		isSubmitting = true;
		submitError = '';

		try {
			const response = await fetch(`/api/overlap/${roomCode}/submit-answer`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					playerId,
					answerText: answerText.trim()
				})
			});

			if (response.ok) {
				hasSubmitted = true;
				pollGameState();
			} else {
				const error = await response.json();
				submitError = error.error || 'Failed to submit answer';
			}
		} catch (error) {
			console.error('Error submitting answer:', error);
			submitError = 'Network error. Please try again.';
		} finally {
			isSubmitting = false;
		}
	}

	function handleKeyPress(event: KeyboardEvent) {
		if (event.key === 'Enter' && !isSubmitting) {
			submitAnswer();
		}
	}

	async function fetchVotingAnswers() {
		try {
			const response = await fetch(`/api/overlap/${roomCode}/answers?playerId=${playerId}`);
			if (response.ok) {
				const data = await response.json();
				votingAnswers = data.answers;
				hasVoted = data.hasVoted;
			} else {
				console.error('Failed to fetch voting answers:', await response.text());
			}
		} catch (error) {
			console.error('Error fetching voting answers:', error);
		}
	}

	async function submitRatings() {
		if (isVoting || !allRated) return;

		isVoting = true;
		voteError = '';

		try {
			const response = await fetch(`/api/overlap/${roomCode}/vote`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json'
				},
				body: JSON.stringify({
					playerId,
					ratings: answersToRate.map((a) => ({ answerId: a.id, rating: ratings[a.id] }))
				})
			});

			if (response.ok) {
				hasVoted = true;
				pollGameState();
			} else {
				const error = await response.json();
				voteError = error.error || 'Failed to submit ratings';
			}
		} catch (error) {
			console.error('Error submitting vote:', error);
			voteError = 'Network error. Please try again.';
		} finally {
			isVoting = false;
		}
	}

	function endSession() {
		roomEnded = true;
		clearInterval(pollInterval);
		localStorage.removeItem('eiko-player-id');
		localStorage.removeItem('eiko-room-code');
		resetGameState();
	}

	function resetGameState() {
		currentPrompt = null;
		answerText = '';
		hasSubmitted = false;
		submitError = '';
		votingAnswers = [];
		ratings = {};
		hasVoted = false;
		voteError = '';
		results = null;
	}

	async function fetchResults() {
		try {
			const response = await fetch(`/api/overlap/${roomCode}/results`);
			if (response.ok) {
				results = await response.json();
			} else {
				console.error('Failed to fetch results:', await response.text());
			}
		} catch (error) {
			console.error('Error fetching results:', error);
		}
	}

	$: answersToRate = votingAnswers.filter((a) => !a.isMine);
	$: allRated = answersToRate.length > 0 && answersToRate.every((a) => ratings[a.id]);
	$: iWonRound = results?.topAnswers.some((a: any) => a.playerId === playerId);
	$: myStanding = results?.leaderboard?.find((e: any) => e.playerId === playerId);
	$: winners = results?.leaderboard?.filter((e: any) => e.place === 1) ?? [];
	const stars = (n: number) => `${n} ${n === 1 ? 'star' : 'stars'}`;

	async function checkPhaseTransition() {
		if (!currentPrompt) return;

		console.log('Attempting to advance phase from:', currentPrompt.phase);

		try {
			const response = await fetch(`/api/overlap/${roomCode}/advance-phase`, {
				method: 'POST'
			});

			if (response.ok) {
				// Phase advanced, poll will pick up the change
				const data = await response.json();
				console.log('Phase advanced successfully from', data.previousPhase, 'to', data.newPhase);
			} else {
				// Might already be advanced or not ready yet
				const data = await response.json();
				console.log('Phase advance response:', data);
			}
		} catch (error) {
			console.error('Error advancing phase:', error);
		}
	}
</script>

<svelte:head>
	<title>Playing Overlap - Eiko Games</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Righteous&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
	<meta name="viewport" content="width=device-width, initial-scale=1.0">
</svelte:head>

<main>
	<div class="container">
		<div class="phone-controller">
			<div class="header">
				<h1 class="title">Eiko Games</h1>
				<div class="player-info">
					<div class="player-badge">{playerName.charAt(0).toUpperCase()}</div>
					<span>{playerName}</span>
				</div>
			</div>
			{#if roomEnded}
				<div class="waiting-state">
					<h2>Game ended</h2>
					<p>The host ended this game.</p>
					<p class="hint">To play again, scan the QR code on the TV.</p>
				</div>
			{:else if gameStatus === 'lobby'}
				<div class="waiting-state">
					<div class="spinner"></div>
					<h2>Waiting for players...</h2>
					<p>{playerCount}/4 players joined</p>
					<p class="hint">The host will start the game from the TV.</p>
				</div>
			{:else if gameStatus === 'playing' && currentPrompt}
				{#if currentPrompt.phase === 'answering'}
					<div class="answering-state">

						<div class="prompt-display">
							<h2>Round {currentPrompt.roundNumber} of {currentPrompt.totalRounds}</h2>
							<p class="instruction">What belongs in both?</p>
							<OverlapVenn topic1={currentPrompt.topic1} topic2={currentPrompt.topic2} />
						</div>

						{#if !hasSubmitted}
							<div class="answer-input-section">
								<input
									type="text"
									class="answer-input"
									placeholder="Type your answer..."
									maxlength="50"
									bind:value={answerText}
									on:keypress={handleKeyPress}
									disabled={isSubmitting}
								/>
								<div class="char-count" class:over={answerText.length >= 50}>
									{answerText.length}/50
								</div>
								<button
									class="submit-btn"
									on:click={submitAnswer}
									disabled={!answerText.trim() || isSubmitting}
								>
									{isSubmitting ? 'Submitting...' : 'Submit Answer'}
								</button>
								{#if submitError}
									<p class="error">{submitError}</p>
								{/if}
							</div>
						{:else}
							<div class="submitted-state">
								<div class="checkmark">✓</div>
								<h3>Answer Submitted!</h3>
								<p>Your answer: <strong>{answerText}</strong></p>
								<p class="hint">Waiting for other players...</p>
								<p class="hint">{currentPrompt.submittedCount}/{playerCount} submitted</p>
							</div>
						{/if}
					</div>
				{:else if currentPrompt.phase === 'voting'}
					<div class="voting-state">

						<div class="prompt-display">
							<h2>Round {currentPrompt.roundNumber} of {currentPrompt.totalRounds}</h2>
							<p class="instruction">Rate the answers!</p>
							<OverlapVenn topic1={currentPrompt.topic1} topic2={currentPrompt.topic2} compact />
						</div>

						{#if answersToRate.length === 0}
							<div class="no-answers">
								<p>No answers to rate!</p>
								<p class="hint">Waiting for results...</p>
							</div>
						{:else if !hasVoted}
							<div class="voting-section">
								<p class="vote-instruction">Give each answer 1 to {OVERLAP_MAX_RATING} stars</p>
								<div class="answers-list">
									{#each votingAnswers as answer (answer.id)}
										<div class="answer-card" class:mine={answer.isMine}>
											<div class="answer-text">{answer.answerText}</div>
											{#if answer.isMine}
												<div class="mine-label">Your answer</div>
											{:else}
												<div class="star-row" role="radiogroup" aria-label="Rate {answer.answerText}">
													{#each Array.from({ length: OVERLAP_MAX_RATING }, (_, i) => i + 1) as n}
														<button
															class="star"
															class:on={(ratings[answer.id] ?? 0) >= n}
															role="radio"
															aria-checked={ratings[answer.id] === n}
															aria-label={stars(n)}
															on:click={() => (ratings = { ...ratings, [answer.id]: n })}
															disabled={isVoting}
														>★</button>
													{/each}
												</div>
											{/if}
										</div>
									{/each}
								</div>
								<button class="submit-btn" on:click={submitRatings} disabled={!allRated || isVoting}>
									{isVoting ? 'Submitting...' : allRated ? 'Submit Ratings' : 'Rate every answer'}
								</button>
								{#if voteError}
									<p class="error">{voteError}</p>
								{/if}
							</div>
						{:else}
							<div class="voted-state">
								<div class="checkmark">✓</div>
								<h3>Ratings Submitted!</h3>
								<p class="hint">Waiting for other players...</p>
							</div>
						{/if}
					</div>
				{:else if currentPrompt.phase === 'results'}
					<div class="results-state">
						<div class="prompt-display">
							<h2>Round {currentPrompt.roundNumber} of {currentPrompt.totalRounds} Results</h2>
						</div>

						{#if !results}
							<p class="hint">Counting votes...</p>
						{:else}
							<div class="my-result">
								<p class="my-result-label">
									{results.topAnswers.length > 1 ? 'Top answers (tie)' : 'Top answer'}
								</p>
								{#each results.topAnswers as top (top.answerId)}
									<p class="my-result-text">{top.answerText}</p>
									<p class="top-author">by {top.playerId === playerId ? 'you!' : top.playerName}</p>
								{/each}
							</div>

							{#if iWonRound}
								<p class="my-standing">Nice one! 🎉</p>
							{/if}

							<p class="hint">Scores are revealed at the end of the game.</p>

							<p class="hint">
								{currentPrompt.roundNumber < currentPrompt.totalRounds
									? 'Waiting for the host to start the next round...'
									: 'Waiting for the host to show the final scores...'}
							</p>
						{/if}
					</div>
				{/if}
			{:else if gameStatus === 'finished'}
				<div class="results-state">
					<div class="prompt-display">
						<h2>Game Over!</h2>
					</div>

					{#if !results?.final}
						<p class="hint">Adding up the scores...</p>
					{:else}
						{#if myStanding}
							<div class="my-result">
								<p class="my-result-label">
									{myStanding.place === 1
										? winners.length > 1 ? 'You tied for the win!' : 'You won!'
										: 'You finished'}
								</p>
								<p class="final-place-big">{ordinal(myStanding.place)}</p>
								<p class="my-result-votes">{stars(myStanding.score)}</p>
							</div>
						{/if}

						<div class="results-list">
							{#each results.leaderboard as entry (entry.playerId)}
								<div class="results-row" class:mine={entry.playerId === playerId}>
									<div class="results-row-text">{ordinal(entry.place)} &nbsp;{entry.playerName}</div>
									<div class="results-row-votes">{entry.score} ★</div>
								</div>
							{/each}
						</div>

						<p class="hint">The host can start a new game from the TV.</p>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</main>

<style>
	:global(body) {
		margin: 0;
		padding: 0;
		font-family: 'DM Sans', sans-serif;
		background: linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%) fixed;
		min-height: 100vh;
		}
	
	.container {
		min-height: 100vh;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 0.75rem;
	}
	
	.phone-controller {
		background: rgba(255, 255, 255, 0.9);
		border-radius: 30px;
		padding: 1.25rem 1.5rem 1.5rem;
		box-sizing: border-box;
		max-width: 500px;
		width: 100%;
		min-height: 70vh;
		backdrop-filter: blur(10px);
		box-shadow: 0 10px 40px rgba(0, 0, 0, 0.1);
		display: flex;
		flex-direction: column;
	}
	
	.header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 1rem;
		padding-bottom: 1rem;
		border-bottom: 2px solid rgba(45, 24, 16, 0.1);
	}
	
	.title {
		font-family: 'Righteous', cursive;
		font-size: 1.8rem;
		color: #2d1810;
		margin: 0;
	}
	
	.player-info {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		color: #2d1810;
		font-weight: 600;
	}
	
	.player-badge {
		width: 40px;
		height: 40px;
		border-radius: 50%;
		background: #ff6b6b;
		color: white;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.2rem;
		font-weight: 700;
		font-family: 'Righteous', cursive;
	}
	
	.waiting-state {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 1rem;
	}
	
	.spinner {
		width: 60px;
		height: 60px;
		border: 4px solid rgba(255, 107, 107, 0.2);
		border-top-color: #ff6b6b;
		border-radius: 50%;
		animation: spin 1s linear infinite;
	}
	
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	
	h2 {
		font-family: 'Righteous', cursive;
		font-size: 1.8rem;
		color: #2d1810;
		margin: 1rem 0 0.5rem 0;
	}
	
	p {
		color: #5d3a2e;
		font-size: 1.1rem;
		margin: 0.25rem 0;
	}
	
	.hint {
		margin-top: 1rem;
		color: #7a5a4e;
		font-size: 1rem;
		text-align: center;
	}

	/* ANSWERING PHASE STYLES */
	.answering-state {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		animation: fadeIn 0.5s ease-out;
	}

	@keyframes fadeIn {
		from {
			opacity: 0;
			transform: translateY(20px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@keyframes pulse {
		0%, 100% {
			transform: scale(1);
		}
		50% {
			transform: scale(1.1);
		}
	}

	.prompt-display {
		text-align: center;
	}

	.prompt-display h2 {
		margin: 0;
	}

	.instruction {
		font-size: 1.2rem;
		color: #5d3a2e;
		margin: 0.25rem 0 0.75rem 0;
		font-weight: 500;
	}

	.answer-input-section {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		margin-top: 0.5rem;
	}

	.answer-input {
		width: 100%;
		padding: 1rem 1.5rem;
		font-size: 1.1rem;
		font-family: 'DM Sans', sans-serif;
		border: 2px solid rgba(45, 24, 16, 0.2);
		border-radius: 15px;
		background: white;
		color: #2d1810;
		transition: all 0.2s ease;
	}

	.answer-input:focus {
		outline: none;
		border-color: #ff6b6b;
		box-shadow: 0 0 0 3px rgba(255, 107, 107, 0.1);
	}

	.answer-input:disabled {
		background: #f5f5f5;
		cursor: not-allowed;
	}

	.char-count {
		align-self: flex-end;
		font-size: 0.9rem;
		color: #999;
	}

	.char-count.over {
		color: #c62828;
		font-weight: 700;
	}

	.submit-btn {
		width: 100%;
		padding: 1.25rem 2rem;
		font-size: 1.2rem;
		font-weight: 700;
		font-family: 'Righteous', cursive;
		background: #ff6b6b;
		color: white;
		border: none;
		border-radius: 50px;
		cursor: pointer;
		transition: all 0.2s ease;
		box-shadow: 0 4px 15px rgba(255, 107, 107, 0.3);
	}

	.submit-btn:hover:not(:disabled) {
		background: #ff5252;
		transform: translateY(-2px);
		box-shadow: 0 6px 20px rgba(255, 107, 107, 0.4);
	}

	.submit-btn:active:not(:disabled) {
		transform: translateY(0);
	}

	.submit-btn:disabled {
		background: #ccc;
		cursor: not-allowed;
		box-shadow: none;
	}

	.error {
		color: #c62828;
		font-size: 0.95rem;
		text-align: center;
		margin: 0;
	}

	.submitted-state {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 1rem;
		animation: slideUp 0.5s ease-out;
	}

	@keyframes slideUp {
		from {
			opacity: 0;
			transform: translateY(30px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.checkmark {
		width: 80px;
		height: 80px;
		border-radius: 50%;
		background: #4caf50;
		color: white;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 3rem;
		margin-bottom: 1rem;
		animation: bounceIn 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55);
	}

	@keyframes bounceIn {
		0% {
			transform: scale(0);
		}
		50% {
			transform: scale(1.2);
		}
		100% {
			transform: scale(1);
		}
	}

	.submitted-state h3 {
		font-family: 'Righteous', cursive;
		font-size: 1.8rem;
		color: #2d1810;
		margin: 0;
	}

	.submitted-state p {
		margin: 0.5rem 0;
	}

	.submitted-state strong {
		color: #ff6b6b;
	}

	/* VOTING PHASE STYLES */
	.voting-state {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		animation: fadeIn 0.5s ease-out;
	}

	.voting-section {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.vote-instruction {
		text-align: center;
		font-size: 1.1rem;
		font-weight: 600;
		color: #5d3a2e;
		margin: 0;
	}

	.answers-list {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.answer-card {
		background: white;
		border: 2px solid rgba(45, 24, 16, 0.1);
		border-radius: 15px;
		padding: 1rem 1.1rem;
		text-align: left;
	}

	.answer-card.mine {
		background: rgba(45, 24, 16, 0.05);
		border-style: dashed;
	}

	.answer-card.mine .answer-text {
		color: #7a5a4e;
	}

	.mine-label {
		margin-top: 0.4rem;
		font-size: 0.9rem;
		color: #7a5a4e;
	}

	.star-row {
		display: flex;
		gap: 0.5rem;
		margin-top: 0.6rem;
	}

	.star {
		flex: 1;
		font-size: 1.8rem;
		line-height: 1;
		padding: 0.5rem 0;
		color: rgba(45, 24, 16, 0.2);
		background: rgba(45, 24, 16, 0.05);
		border: none;
		border-radius: 12px;
		cursor: pointer;
		transition: color 0.15s ease, background 0.15s ease;
	}

	.star.on {
		color: #ffb300;
		background: rgba(255, 179, 0, 0.15);
	}

	.top-author {
		margin: 0 0 0.5rem;
		font-weight: 600;
		color: #5d3a2e;
	}

	.answer-text {
		font-size: 1.2rem;
		font-weight: 600;
		color: #2d1810;
	}

	.no-answers {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 0.5rem;
	}

	.voted-state {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 1rem;
		animation: slideUp 0.5s ease-out;
	}

	.voted-state h3 {
		font-family: 'Righteous', cursive;
		font-size: 1.8rem;
		color: #2d1810;
		margin: 0;
	}

	/* RESULTS PHASE STYLES */
	.results-state {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1rem;
		animation: fadeIn 0.5s ease-out;
	}
	.my-result {
		background: rgba(255, 179, 0, 0.15);
		border: 2px solid #ffb300;
		border-radius: 20px;
		padding: 1.25rem;
		text-align: center;
	}

	.my-result-label {
		margin: 0;
		font-size: 0.9rem;
		color: #5d3a2e;
	}

	.my-result-text {
		margin: 0.5rem 0;
		font-size: 1.4rem;
		font-weight: 700;
		color: #2d1810;
	}

	.my-result-votes {
		margin: 0;
		font-family: 'Righteous', cursive;
		font-size: 1.5rem;
		color: #4caf50;
	}

	.final-place-big {
		margin: 0.25rem 0;
		font-family: 'Righteous', cursive;
		font-size: 3rem;
		color: #2d1810;
	}

	.my-standing {
		margin: 0;
		text-align: center;
		font-weight: 700;
		color: #2d1810;
	}

	.results-list {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.results-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		background: white;
		border: 2px solid rgba(45, 24, 16, 0.1);
		border-radius: 15px;
		padding: 0.9rem 1.1rem;
	}

	.results-row.mine {
		border-color: #ffb300;
	}

	.results-row-text {
		font-weight: 700;
		color: #2d1810;
	}

	.results-row-votes {
		font-family: 'Righteous', cursive;
		font-size: 1.4rem;
		color: #ff6b6b;
	}
</style>