<script lang="ts">
	import { onMount } from "svelte";
	import { page } from "$app/state";
	import { goto } from "$app/navigation";
	import QRCode from "qrcode";
	import { ordinal } from '$lib/overlap';

	let qrCanvas = $state<HTMLCanvasElement>();
	let players = $state<any[]>([]);
	let roomCode = page.params.roomId;
	let pollInterval: ReturnType<typeof setInterval>;
	let origin = $state('');
	let gameState = $state<any>(null);
	let currentPrompt = $state<any>(null);
	let votingAnswers = $state<any[]>([]);
	let results = $state<any>(null);
	let isAdvancingRound = $state(false);
	let isResetting = $state(false);
	let menuOpen = $state(false);
	/** Host action waiting for confirmation in the dialog */
	let hostAction = $state<'restart' | 'end' | null>(null);
	let isEnding = $state(false);
	let winners = $derived(results?.leaderboard?.filter((e: any) => e.place === 1) ?? []);
	const stars = (n: number) => `${n} ${n === 1 ? 'star' : 'stars'}`;
	const PHASE_LABELS: Record<string, string> = { answering: 'Answering', voting: 'Voting', results: 'Results' };
	let roundLabel = $derived(
		gameState?.status === 'playing' && currentPrompt
			? `Round ${currentPrompt.roundNumber} of ${currentPrompt.totalRounds} · ${PHASE_LABELS[currentPrompt.phase] ?? ''}`
			: gameState?.status === 'finished'
				? 'Final Scores'
				: ''
	);

	onMount(() => {
		origin = window.location.origin;

		pollGameData();
		pollInterval = setInterval(pollGameData, 2000);

		return () => {
			clearInterval(pollInterval);
		};
	});

	// Generate QR code when canvas is available and we're in lobby
	$effect(() => {
		if (qrCanvas && gameState?.status === 'lobby' && origin) {
			const joinUrl = `${origin}/overlap/${roomCode}/join`;
			QRCode.toCanvas(qrCanvas, joinUrl, {
				width: 300,
				color: {
					dark: '#2d1810',
					light: "#ffffff"
				}
			}).catch(error => {
				console.error('Error generating QR code:', error);
			});
		}
	});

	async function pollGameData() {
		try {
			// Poll players
			const playersResponse = await fetch(`/api/overlap/${roomCode}/players`);
			if (playersResponse.ok) {
				players = await playersResponse.json();
			}

			// Poll game state
			const stateResponse = await fetch(`/api/overlap/${roomCode}/state`);
			// Room was ended (here or on another screen) - back to the start page
			if (stateResponse.status === 404) {
				clearInterval(pollInterval);
				goto('/overlap');
				return;
			}
			if (stateResponse.ok) {
				gameState = await stateResponse.json();

				// Back in the lobby (Play Again) - forget the previous game
				if (gameState.status === 'lobby') {
					currentPrompt = null;
					votingAnswers = [];
					results = null;
				}

				// Game over - make sure the final scores are loaded
				if (gameState.status === 'finished' && !results?.final) {
					await fetchResults();
				}

				// If game is playing, fetch current prompt
				if (gameState.status === 'playing') {
					const promptResponse = await fetch(`/api/overlap/${roomCode}/current-prompt`);
					if (promptResponse.ok) {
						const newPrompt = await promptResponse.json();

						// New round - clear the previous round's answers
						if (currentPrompt && newPrompt.roundNumber !== currentPrompt.roundNumber) {
							votingAnswers = [];
						}

						// Check if phase changed to voting - fetch answers
						if (currentPrompt && currentPrompt.phase !== 'voting' && newPrompt.phase === 'voting') {
							await fetchVotingAnswers();
						}

						// Also fetch answers if we're in voting phase but don't have answers yet
						if (newPrompt.phase === 'voting' && votingAnswers.length === 0) {
							await fetchVotingAnswers();
						}

						currentPrompt = newPrompt;

						// Load results once per round
						if (newPrompt.phase === 'results' && results?.roundNumber !== newPrompt.roundNumber) {
							await fetchResults();
						}

						// Auto-advance as soon as every player has answered / voted
						const everyoneAnswered =
							currentPrompt.phase === 'answering' && currentPrompt.submittedCount >= players.length;
						const everyoneVoted =
							currentPrompt.phase === 'voting' && currentPrompt.votedCount >= players.length;
						if (players.length > 0 && (everyoneAnswered || everyoneVoted)) {
							await checkPhaseTransition();
						}
					} else {
						console.error('Failed to fetch current prompt:', await promptResponse.text());
					}
				}
			}
		} catch(error) {
			console.error('Error fetching game data:', error);
		}
	}

	async function startGame() {
		try {
			console.log('Starting game...');
			const response = await fetch(`/api/overlap/${roomCode}/start`, {
				method: 'POST'
			});
			if (!response.ok) {
				const errorText = await response.text();
				console.error('Failed to start game:', response.status, errorText);
				alert(`Failed to start game: ${errorText}`);
			} else {
				const result = await response.json();
				console.log('Game started successfully:', result);
			}
		} catch (error) {
			console.error('Error starting game:', error);
			alert(`Error starting game: ${error.message}`);
		}
	}

	async function fetchVotingAnswers() {
		try {
			console.log('[TV] Fetching voting answers...');
			const response = await fetch(`/api/overlap/${roomCode}/answers`);
			if (response.ok) {
				const data = await response.json();
				votingAnswers = data.answers;
				console.log('[TV] Fetched voting answers:', data);
				console.log('[TV] Number of answers:', votingAnswers.length);
			} else {
				console.error('[TV] Failed to fetch voting answers:', await response.text());
			}
		} catch (error) {
			console.error('[TV] Error fetching voting answers:', error);
		}
	}

	async function fetchResults() {
		try {
			const response = await fetch(`/api/overlap/${roomCode}/results`);
			if (response.ok) {
				results = await response.json();
			} else {
				console.error('[TV] Failed to fetch results:', await response.text());
			}
		} catch (error) {
			console.error('[TV] Error fetching results:', error);
		}
	}

	async function nextRound() {
		if (isAdvancingRound) return;
		isAdvancingRound = true;
		try {
			const response = await fetch(`/api/overlap/${roomCode}/next-round`, { method: 'POST' });
			if (response.ok) {
				await pollGameData();
			} else {
				console.error('[TV] Failed to start next round:', await response.text());
			}
		} catch (error) {
			console.error('[TV] Error starting next round:', error);
		} finally {
			isAdvancingRound = false;
		}
	}

	async function finishGame() {
		if (isAdvancingRound) return;
		isAdvancingRound = true;
		try {
			const response = await fetch(`/api/overlap/${roomCode}/finish`, { method: 'POST' });
			if (response.ok) {
				await pollGameData();
			} else {
				console.error('[TV] Failed to finish game:', await response.text());
			}
		} catch (error) {
			console.error('[TV] Error finishing game:', error);
		} finally {
			isAdvancingRound = false;
		}
	}

	async function playAgain() {
		if (isResetting) return;
		isResetting = true;
		try {
			const response = await fetch(`/api/overlap/${roomCode}/play-again`, { method: 'POST' });
			if (response.ok) {
				await pollGameData();
			} else {
				console.error('[TV] Failed to reset game:', await response.text());
				alert('Could not start a new game. Please try again.');
			}
		} catch (error) {
			console.error('[TV] Error resetting game:', error);
		} finally {
			isResetting = false;
		}
	}

	async function confirmHostAction() {
		if (hostAction === 'restart') {
			await playAgain();
			hostAction = null;
		} else if (hostAction === 'end') {
			await endRoom();
		}
	}

	async function endRoom() {
		if (isEnding) return;
		isEnding = true;
		try {
			const response = await fetch(`/api/overlap/${roomCode}/end`, { method: 'POST' });
			if (response.ok) {
				clearInterval(pollInterval);
				goto('/overlap');
			} else {
				console.error('[TV] Failed to end room:', await response.text());
				alert('Could not end the room. Please try again.');
			}
		} catch (error) {
			console.error('[TV] Error ending room:', error);
		} finally {
			isEnding = false;
		}
	}

	async function checkPhaseTransition() {
		if (!currentPrompt) return;

		console.log('[TV] Attempting to advance phase from:', currentPrompt.phase);

		try {
			const response = await fetch(`/api/overlap/${roomCode}/advance-phase`, {
				method: 'POST'
			});

			if (response.ok) {
				const data = await response.json();
				console.log('[TV] Phase advanced successfully from', data.previousPhase, 'to', data.newPhase);
			} else {
				const data = await response.json();
				console.log('[TV] Phase advance response:', data);
			}
		} catch (error) {
			console.error('[TV] Error advancing phase:', error);
		}
	}

</script>

<svelte:head>
	<title>Overlap Room {roomCode} - Eiko Games</title>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
	<link href="https://fonts.googleapis.com/css2?family=Righteous&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
</svelte:head>

<main>
	<div class="tv-container">
		<div class="header">
			<h1 class="logo">Eiko Games</h1>
			{#if roundLabel}
				<div class="round-pill">{roundLabel}</div>
			{/if}
			<div class="header-right">
				<div class="room-code">Room: {roomCode}</div>
				<div class="host-menu-wrap">
					<button
						class="menu-button"
						onclick={() => (menuOpen = !menuOpen)}
						aria-expanded={menuOpen}
						aria-label="Host menu"
					>
						☰
					</button>
					{#if menuOpen}
						<div class="host-menu">
							{#if gameState?.status === 'playing' || gameState?.status === 'finished'}
								<button onclick={() => { hostAction = 'restart'; menuOpen = false; }}>
									Restart game
								</button>
							{/if}
							<button class="danger" onclick={() => { hostAction = 'end'; menuOpen = false; }}>
								End room
							</button>
						</div>
					{/if}
				</div>
			</div>
		</div>

		{#if gameState?.status === 'lobby'}
			<!-- LOBBY VIEW -->
			<div class="main-content">
				<div class="qr-section">
					<h2>Scan to Join</h2>
					<div class="qr-wrapper">
						<canvas bind:this={qrCanvas}></canvas>
					</div>
					<p class="join-url">or visit: {origin}/overlap/{roomCode}/join</p>

					{#if players.length >= 1}
						<button class="start-game-button" onclick={startGame}>
							Start Game
						</button>
					{/if}
				</div>

				<div class="players-section">
					<h2>Players ({players.length}/4)</h2>
					<div class="player-grid">
						{#each Array(4) as _, i}
							<div class="player-slot" class:filled={players[i]}>
								{#if players[i]}
									<div class="player-avatar">
										{players[i].player_name.charAt(0).toUpperCase()}
									</div>
									<div class="player-name">{players[i].player_name}</div>
								{:else}
									<div class="player-avatar empty">?</div>
									<div class="player-name waiting">Waiting...</div>
								{/if}
							</div>
						{/each}
							</div>
							<p class="lobby-status" class:ready={players.length >= 1}>
								{players.length === 0
									? 'Waiting for players to join...'
									: players.length < 4
										? 'Press Start Game when everyone is in'
										: 'Room full - press Start Game!'}
							</p>
						</div>
						</div>

		{:else if gameState?.status === 'playing' && currentPrompt}
			{#if currentPrompt.phase === 'answering'}
				<!-- ANSWERING PHASE VIEW -->
				<div class="game-content">
					<div class="prompt-container">
						<h2 class="instruction">What belongs in both?</h2>

						<div class="venn-diagram">
							<div class="circle circle-left">
								<div class="circle-content">
									{currentPrompt.topic1}
								</div>
							</div>
							<div class="circle circle-right">
								<div class="circle-content">
									{currentPrompt.topic2}
								</div>
							</div>
							<div class="overlap-label">?</div>
						</div>
					</div>

					<div class="submission-status">
						<h3>Submissions: {currentPrompt.submittedCount}/{players.length}</h3>
						<div class="player-status-grid">
							{#each players as player}
								{@const done = currentPrompt.submittedPlayerIds?.includes(player.id)}
								<div class="player-status" class:done>
									<div class="player-avatar-small">
										{done ? '✓' : player.player_name.charAt(0).toUpperCase()}
									</div>
									<span class="player-status-name">{player.player_name}</span>
								</div>
							{/each}
						</div>
					</div>
				</div>
			{:else if currentPrompt.phase === 'voting'}
				<!-- VOTING PHASE VIEW -->
				<div class="game-content">
					<div class="voting-container">
						<h2 class="instruction">Rate the answers on your phone!</h2>
						<div class="voting-prompt">
							<div class="topic topic-1">{currentPrompt.topic1}</div>
							<div class="overlap-icon">∩</div>
							<div class="topic topic-2">{currentPrompt.topic2}</div>
						</div>

						{#if votingAnswers.length === 0}
							<div class="no-votes-message">
								<p>No answers to display</p>
								<p class="sub-text">Moving to results...</p>
							</div>
						{:else}
							<div class="tv-answers-grid">
								{#each votingAnswers as answer}
									<div class="tv-answer-card">
										<div class="tv-answer-text">{answer.answerText}</div>
									</div>
								{/each}
							</div>
						{/if}
					</div>

					<div class="submission-status">
						<h3>Rated: {currentPrompt.votedCount}/{players.length}</h3>
						<div class="player-status-grid">
							{#each players as player}
								{@const done = currentPrompt.votedPlayerIds?.includes(player.id)}
								<div class="player-status" class:done>
									<div class="player-avatar-small">
										{done ? '✓' : player.player_name.charAt(0).toUpperCase()}
									</div>
									<span class="player-status-name">{player.player_name}</span>
								</div>
							{/each}
						</div>
					</div>
				</div>
				{:else if currentPrompt.phase === 'results'}
				<!-- RESULTS PHASE VIEW -->
				<div class="game-content">
					<div class="results-container">
						<div class="voting-prompt">
							<div class="topic topic-1">{currentPrompt.topic1}</div>
							<div class="overlap-icon">∩</div>
							<div class="topic topic-2">{currentPrompt.topic2}</div>
						</div>

						{#if !results}
							<p class="results-message">Counting votes...</p>
						{:else}
							<div class="top-answers">
								<p class="top-label">
									{results.topAnswers.length > 1 ? 'Top answers (tie)' : 'Top answer'}
								</p>
								{#each results.topAnswers as top, i (top.answerId)}
									<div class="result-card winner" style="animation-delay: {i * 0.4}s">
										<div class="result-text">{top.answerText}</div>
										<div class="result-meta">
											<span class="result-author">by {top.playerName}</span>
										</div>
									</div>
								{/each}
								<p class="results-message">Scores are revealed at the end of the game.</p>
								{#if currentPrompt.roundNumber < currentPrompt.totalRounds}
									<button class="start-game-button" onclick={nextRound} disabled={isAdvancingRound}>
										{isAdvancingRound ? 'Starting...' : 'Next Round'}
									</button>
								{:else}
									<button class="start-game-button" onclick={finishGame} disabled={isAdvancingRound}>
										Final Scores
									</button>
								{/if}
							</div>
						{/if}
					</div>
				</div>
			{/if}
		{:else if gameState?.status === 'finished'}
			<!-- GAME OVER VIEW -->
			<div class="game-content">
				<div class="final-container">
					<h2 class="instruction">Game Over!</h2>

					{#if !results?.final}
						<p class="results-message">Adding up the scores...</p>
					{:else}
						{#if winners.length > 0}
							<div class="winner-banner">
								<div class="winner-crown">👑</div>
								<div class="winner-names">
									{winners.map((w: any) => w.playerName).join(' & ')}
								</div>
								<div class="winner-label">
									{winners.length > 1 ? 'tie for the win' : 'wins'} with {stars(winners[0].score)}!
								</div>
							</div>
						{/if}

						<div class="final-leaderboard">
							{#each results.leaderboard as entry, i (entry.playerId)}
								<div
									class="final-row"
									class:first={entry.place === 1}
									style="animation-delay: {i * 0.3}s"
								>
									<span class="final-place">{ordinal(entry.place)}</span>
									<span class="final-name">{entry.playerName}</span>
									<span class="final-score">{entry.score} ★</span>
								</div>
							{/each}
						</div>

						<button class="start-game-button" onclick={playAgain} disabled={isResetting}>
							{isResetting ? 'Resetting...' : 'Play Again'}
						</button>
					{/if}
				</div>
			</div>
		{/if}
	</div>

	{#if hostAction}
		<div class="dialog-backdrop">
			<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="host-dialog-title">
				<h3 id="host-dialog-title">{hostAction === 'restart' ? 'Restart the game?' : 'End the room?'}</h3>
				<p>
					{hostAction === 'restart'
						? 'Everyone goes back to the lobby. This game\'s answers and scores are lost.'
						: 'The game stops for everyone and all phones are disconnected.'}
				</p>
				<div class="dialog-buttons">
					<button class="dialog-cancel" onclick={() => (hostAction = null)} disabled={isResetting || isEnding}>
						Cancel
					</button>
					<button
						class="dialog-confirm"
						class:danger={hostAction === 'end'}
						onclick={confirmHostAction}
						disabled={isResetting || isEnding}
					>
						{hostAction === 'restart'
							? isResetting ? 'Restarting...' : 'Restart'
							: isEnding ? 'Ending...' : 'End room'}
					</button>
				</div>
			</div>
		</div>
	{/if}
</main>

<style>
	:global(body) {
		margin: 0;
		padding: 0;
		font-family: 'DM Sans', sans-serif;
		background: linear-gradient(135deg, #ffecd2 0%, #fcb69f 100%) fixed;
		min-height: 100vh;
		}
	
	.tv-container {
		min-height: 100vh;
		box-sizing: border-box;
		padding: 2rem 3rem;
		display: flex;
		flex-direction: column;
	}
	
	.header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-bottom: 1.5rem;
	}

	.logo {
		font-family: 'Righteous', cursive;
		font-size: 3rem;
		color: #2d1810;
		margin: 0;
	}
	
	.header-right {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.host-menu-wrap {
		position: relative;
	}

	.menu-button {
		font-size: 1.8rem;
		line-height: 1;
		color: #2d1810;
		background: rgba(255, 255, 255, 0.7);
		border: none;
		border-radius: 20px;
		padding: 1rem 1.25rem;
		cursor: pointer;
	}

	.menu-button:hover {
		background: white;
	}

	.host-menu {
		position: absolute;
		right: 0;
		top: calc(100% + 0.5rem);
		z-index: 20;
		display: flex;
		flex-direction: column;
		min-width: 220px;
		background: white;
		border-radius: 16px;
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.15);
		overflow: hidden;
	}

	.host-menu button {
		font: 700 1.2rem 'DM Sans', sans-serif;
		color: #2d1810;
		background: none;
		border: none;
		padding: 1rem 1.25rem;
		text-align: left;
		cursor: pointer;
	}

	.host-menu button:hover {
		background: rgba(255, 107, 107, 0.1);
	}

	.host-menu button.danger {
		color: #c62828;
	}

	.dialog-backdrop {
		position: fixed;
		inset: 0;
		z-index: 30;
		display: flex;
		align-items: center;
		justify-content: center;
		background: rgba(45, 24, 16, 0.45);
	}

	.dialog {
		background: white;
		border-radius: 24px;
		padding: 2rem 2.5rem;
		max-width: 520px;
		text-align: center;
		box-shadow: 0 20px 60px rgba(0, 0, 0, 0.25);
	}

	.dialog h3 {
		font-family: 'Righteous', cursive;
		font-size: 2rem;
		color: #2d1810;
		margin: 0 0 0.75rem;
	}

	.dialog p {
		font-size: 1.2rem;
		color: #5d3a2e;
		margin: 0 0 1.5rem;
	}

	.dialog-buttons {
		display: flex;
		gap: 1rem;
		justify-content: center;
	}

	.dialog-buttons button {
		font: 700 1.3rem 'Righteous', cursive;
		border: none;
		border-radius: 50px;
		padding: 0.9rem 2rem;
		cursor: pointer;
	}

	.dialog-cancel {
		background: rgba(45, 24, 16, 0.1);
		color: #2d1810;
	}

	.dialog-confirm {
		background: #4caf50;
		color: white;
	}

	.dialog-confirm.danger {
		background: #c62828;
	}

	.dialog-buttons button:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.room-code {
		font-size: 2rem;
		font-weight: 700;
		color: #2d1810;
		background: rgba(255, 255, 255, 0.7);
		padding: 1rem 2rem;
		border-radius: 20px;
		backdrop-filter: blur(10px);
	}
	
	.main-content {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 3rem;
		flex: 1;
	}
	
	.qr-section,
	.players-section {
		background: rgba(255, 255, 255, 0.8);
		border-radius: 30px;
		padding: 3rem;
		backdrop-filter: blur(10px);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
	}
	
	h2 {
		font-family: 'Righteous', cursive;
		font-size: 2.5rem;
		color: #2d1810;
		margin: 0 0 2rem 0;
	}
	
	.qr-wrapper {
		background: white;
		padding: 2rem;
		border-radius: 20px;
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
	}
	
	.join-url {
		margin-top: 2rem;
		color: #5d3a2e;
		font-size: 1.2rem;
		text-align: center;
	}
	
	.player-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 2rem;
		width: 100%;
	}
	
	.player-slot {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1rem;
		padding: 1.5rem;
		border-radius: 20px;
		background: rgba(255, 255, 255, 0.5);
		transition: all 0.3s ease;
	}
	
	.player-slot.filled {
		background: rgba(255, 107, 107, 0.2);
		animation: slideIn 0.4s ease-out;
	}
	
	@keyframes slideIn {
		from {
			opacity: 0;
			transform: scale(0.8);
		}
		to {
			opacity: 1;
			transform: scale(1);
		}
	}
	
	.player-avatar {
		width: 80px;
		height: 80px;
		border-radius: 50%;
		background: #ff6b6b;
		color: white;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 2.5rem;
		font-weight: 700;
		font-family: 'Righteous', cursive;
	}
	
	.player-avatar.empty {
		background: rgba(255, 255, 255, 0.5);
		color: #ccc;
	}
	
	.player-name {
		font-size: 1.5rem;
		font-weight: 700;
		color: #2d1810;
	}
	
	.player-name.waiting {
		color: #999;
		font-style: italic;
	}
	
	.start-game-button {
		margin-top: 2rem;
		background: #4caf50;
		color: white;
		border: none;
		padding: 1.5rem 3rem;
		border-radius: 50px;
		font-size: 1.8rem;
		font-weight: 700;
		font-family: 'Righteous', cursive;
		cursor: pointer;
		box-shadow: 0 10px 30px rgba(76, 175, 80, 0.4);
		transition: all 0.3s ease;
		animation: pulse 2s infinite;
	}

	.start-game-button:hover {
		background: #45a049;
		transform: scale(1.05);
		box-shadow: 0 15px 40px rgba(76, 175, 80, 0.6);
	}

	.start-game-button:disabled {
		opacity: 0.6;
		cursor: default;
		animation: none;
	}

	.start-game-button:active {
		transform: scale(0.95);
	}

	/* GAME PHASE STYLES */
	.game-content {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		animation: fadeIn 0.6s ease-out;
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

	.round-pill {
		font-family: 'Righteous', cursive;
		font-size: 2rem;
		color: #2d1810;
	}

	@keyframes pulse {
		0%, 100% {
			transform: scale(1);
		}
		50% {
			transform: scale(1.1);
		}
	}

	.prompt-container {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		background: rgba(255, 255, 255, 0.8);
		padding: 2rem;
		border-radius: 30px;
		backdrop-filter: blur(10px);
	}

	.instruction {
		font-family: 'Righteous', cursive;
		font-size: 2.5rem;
		color: #2d1810;
		margin: 0 0 1.5rem 0;
		text-align: center;
	}

	.venn-diagram {
		position: relative;
		width: 100%;
		max-width: 800px;
		height: 340px;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.circle {
		position: absolute;
		width: 330px;
		height: 330px;
		box-sizing: border-box;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.8rem;
		font-weight: 700;
		text-align: center;
		color: white;
		padding: 2rem;
		box-shadow: 0 10px 40px rgba(0, 0, 0, 0.15);
	}

	.circle-left {
		left: 110px;
		padding-right: 6rem;
		background: rgba(255, 107, 107, 0.8);
		animation: slideInLeft 0.8s ease-out;
	}

	.circle-right {
		right: 110px;
		padding-left: 6rem;
		background: rgba(76, 175, 255, 0.75);
		mix-blend-mode: multiply;
		animation: slideInRight 0.8s ease-out;
	}

	@keyframes slideInLeft {
		from {
			opacity: 0;
			left: -100px;
		}
		to {
			opacity: 1;
			left: 110px;
		}
	}

	@keyframes slideInRight {
		from {
			opacity: 0;
			right: -100px;
		}
		to {
			opacity: 1;
			right: 110px;
		}
	}

	.circle-content {
		position: relative;
		z-index: 2;
	}

	.overlap-label {
		position: absolute;
		font-family: 'Righteous', cursive;
		font-size: 4rem;
		color: #2d1810;
		z-index: 3;
		animation: pulseQuestion 2s infinite;
	}

	@keyframes pulseQuestion {
		0%, 100% {
			transform: scale(1);
			opacity: 0.8;
		}
		50% {
			transform: scale(1.2);
			opacity: 1;
		}
	}

	.submission-status {
		background: rgba(255, 255, 255, 0.8);
		padding: 1.25rem 2rem;
		border-radius: 20px;
		backdrop-filter: blur(10px);
		text-align: center;
	}

	.submission-status h3 {
		font-family: 'Righteous', cursive;
		font-size: 1.8rem;
		color: #2d1810;
		margin: 0 0 1rem 0;
	}

	.player-status-grid {
		display: flex;
		gap: 1.5rem;
		justify-content: center;
		flex-wrap: wrap;
	}

	.player-status {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.5rem;
	}

	.player-avatar-small {
		width: 50px;
		height: 50px;
		border-radius: 50%;
		background: #ff6b6b;
		color: white;
		display: flex;
		align-items: center;
		justify-content: center;
		font-size: 1.5rem;
		font-weight: 700;
		font-family: 'Righteous', cursive;
	}

	.player-status {
		opacity: 0.55;
		transition: opacity 0.3s ease;
	}

	.player-status.done {
		opacity: 1;
	}

	.player-status.done .player-avatar-small {
		background: #4caf50;
	}

	.player-status-name {
		font-size: 1rem;
		color: #5d3a2e;
		font-weight: 600;
	}

	/* VOTING PHASE STYLES */
	.voting-container {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		background: rgba(255, 255, 255, 0.8);
		padding: 3rem;
		border-radius: 30px;
		backdrop-filter: blur(10px);
	}

	.voting-prompt {
		display: flex;
		align-items: center;
		gap: 2rem;
		margin-bottom: 2rem;
	}

	.topic {
		background: rgba(255, 107, 107, 0.2);
		padding: 1.5rem 2rem;
		border-radius: 20px;
		font-size: 1.5rem;
		font-weight: 700;
		color: #2d1810;
		min-width: 200px;
		text-align: center;
	}

	.topic-2 {
		background: rgba(76, 175, 255, 0.2);
	}

	.overlap-icon {
		font-size: 3rem;
		color: #2d1810;
		font-weight: 700;
	}

	.tv-answers-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 1.25rem;
		width: 100%;
		max-width: 1100px;
	}

	.tv-answer-card {
		display: flex;
		align-items: center;
		justify-content: center;
		background: white;
		border: 3px solid rgba(45, 24, 16, 0.1);
		border-radius: 20px;
		padding: 1.25rem 1.5rem;
		transition: all 0.3s ease;
		animation: slideIn 0.4s ease-out;
	}

	.tv-answer-text {
		font-size: 1.8rem;
		font-weight: 700;
		color: #2d1810;
		display: flex;
		align-items: center;
		justify-content: center;
		text-align: center;
	}

	.no-votes-message {
		text-align: center;
		padding: 3rem;
	}

	.no-votes-message p {
		font-size: 1.8rem;
		color: #2d1810;
		margin: 0.5rem 0;
	}

	.no-votes-message .sub-text {
		font-size: 1.2rem;
		color: #999;
		font-style: italic;
	}

	/* RESULTS PHASE STYLES */
	.results-container {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		background: rgba(255, 255, 255, 0.8);
		padding: 2rem;
		border-radius: 30px;
		backdrop-filter: blur(10px);
		text-align: center;
	}

	.results-message {
		font-size: 1.5rem;
		color: #5d3a2e;
		font-style: italic;
	}

	.lobby-status {
		margin: 2rem 0 0 0;
		font-size: 1.4rem;
		font-weight: 700;
		color: #e68a00;
	}

	.lobby-status.ready {
		color: #2e7d32;
	}

	/* GAME OVER STYLES */
	.final-container {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		background: rgba(255, 255, 255, 0.8);
		padding: 3rem;
		border-radius: 30px;
		backdrop-filter: blur(10px);
		text-align: center;
	}

	.winner-banner {
		margin-bottom: 2.5rem;
		animation: bounceInCenter 0.8s ease-out;
	}

	@keyframes bounceInCenter {
		0% { opacity: 0; transform: scale(0.3); }
		60% { transform: scale(1.08); }
		100% { opacity: 1; transform: scale(1); }
	}

	.winner-crown {
		font-size: 4rem;
	}

	.winner-names {
		font-family: 'Righteous', cursive;
		font-size: 3.5rem;
		color: #ff6b6b;
	}

	.winner-label {
		font-size: 1.6rem;
		color: #2d1810;
		font-weight: 700;
	}

	.final-leaderboard {
		display: flex;
		flex-direction: column;
		gap: 1rem;
		width: 100%;
		max-width: 700px;
	}

	.final-row {
		display: flex;
		align-items: center;
		gap: 1.5rem;
		background: white;
		border: 3px solid rgba(45, 24, 16, 0.1);
		border-radius: 20px;
		padding: 1.25rem 2rem;
		font-size: 1.8rem;
		color: #2d1810;
		opacity: 0;
		animation: slideIn 0.4s ease-out forwards;
	}

	.final-row.first {
		border-color: #ffb300;
		box-shadow: 0 10px 30px rgba(255, 179, 0, 0.35);
	}

	.final-place {
		font-family: 'Righteous', cursive;
		width: 3rem;
	}

	.final-name {
		flex: 1;
		text-align: left;
		font-weight: 700;
	}

	.final-score {
		font-family: 'Righteous', cursive;
	}

	.top-answers {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1.25rem;
		width: 100%;
		max-width: 900px;
	}

	.top-label {
		margin: 1rem 0 0;
		font-family: 'Righteous', cursive;
		font-size: 2rem;
		color: #2d1810;
	}

	.top-answers .start-game-button {
		margin-top: 0.5rem;
	}

	.result-card {
		background: white;
		border: 3px solid rgba(45, 24, 16, 0.1);
		border-radius: 20px;
		padding: 1.25rem 2rem;
		width: 100%;
		box-sizing: border-box;
		opacity: 0;
		animation: slideIn 0.4s ease-out forwards;
	}

	.result-card.winner {
		border-color: #ffb300;
		box-shadow: 0 10px 30px rgba(255, 179, 0, 0.35);
	}

	.result-text {
		font-size: 2.6rem;
		font-weight: 700;
		color: #2d1810;
	}

	.result-meta {
		margin-top: 0.4rem;
		font-size: 1.5rem;
	}

	.result-author {
		color: #5d3a2e;
	}
</style>