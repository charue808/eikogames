<script lang="ts">
	import {
		cells,
		countFences,
		edges,
		emptyBoard,
		isSolved,
		nextMark,
		puzzles,
		size
	} from '$lib/garden-loop';
	import type { Mark } from '$lib/garden-loop';

	let selected = $state(0);
	let games = $state(puzzles.map(() => ({ marks: emptyBoard(), history: [] as Mark[][] })));
	let game = $derived(games[selected]);
	let puzzle = $derived(puzzles[selected]);
	let solved = $derived(isSolved(puzzle.rows, game.marks));
	let hasMarks = $derived(game.marks.some((mark) => mark !== 'empty'));

	const posts = Array.from({ length: (size + 1) ** 2 }, (_, index) => ({
		row: Math.floor(index / (size + 1)),
		col: index % (size + 1)
	}));

	function changeMarks(marks: Mark[]) {
		game.history.push(game.marks);
		game.marks = marks;
	}

	function undo() {
		const previous = game.history.pop();
		if (previous) game.marks = previous;
	}
</script>

<svelte:head>
	<title>Garden Loop | Eiko Games</title>
	<meta
		name="description"
		content="Build one continuous garden fence in this cozy solo logic puzzle."
	/>
</svelte:head>

<main class="garden">
	<div class="shell">
		<a class="home" href="/">← Eiko Games</a>
		<header>
			<p class="eyebrow">Solo logic puzzle</p>
			<h1>Garden Loop</h1>
			<p>
				Build one continuous fence. Each number tells you how many sides of that square need a
				fence.
			</p>
		</header>

		<section class="puzzle-card" aria-label="Garden Loop puzzle">
			<label for="puzzle">Choose a puzzle</label>
			<select id="puzzle" bind:value={selected}>
				{#each puzzles as option, index (option.name)}
					<option value={index}>{option.name} · {option.level}</option>
				{/each}
			</select>
			<p class="instructions" id="board-help">
				Tap an edge to cycle: empty → fence → ×. An × marks an edge you want to leave open.
			</p>

			<div
				class="board"
				role="group"
				aria-label={puzzle.name}
				aria-describedby="board-help"
				style:--step={`${100 / size}%`}
			>
				<div class="grid">
					{#each cells as cell (cell.sides[0])}
						{@const clue = puzzle.rows[cell.row][cell.col]}
						{#if clue !== '.'}
							{@const count = countFences(game.marks, cell.sides)}
							<span
								class="clue"
								class:matched={count === Number(clue)}
								class:over={count > Number(clue)}
								style:--x={cell.col + 0.5}
								style:--y={cell.row + 0.5}
							>
								<span class="sr-only">Row {cell.row + 1}, column {cell.col + 1}: </span>{clue}
							</span>
						{/if}
					{/each}
					{#each edges as edge (edge.id)}
						{@const mark = game.marks[edge.id]}
						<button
							type="button"
							class="edge"
							class:horizontal={edge.horizontal}
							class:fence={mark === 'fence'}
							class:cross={mark === 'cross'}
							style:--x={edge.col + (edge.horizontal ? 0.5 : 0)}
							style:--y={edge.row + (edge.horizontal ? 0 : 0.5)}
							aria-label={`${edge.horizontal ? 'Horizontal' : 'Vertical'} edge, row ${edge.row + 1}, column ${edge.col + 1}: ${mark === 'cross' ? 'marked open' : mark}`}
							onclick={() =>
								changeMarks(
									game.marks.map((current, id) => (id === edge.id ? nextMark(current) : current))
								)}
						>
							{#if mark === 'cross'}<span aria-hidden="true">×</span>{/if}
						</button>
					{/each}
					{#each posts as post (post.row * (size + 1) + post.col)}
						<span class="post" aria-hidden="true" style:--x={post.col} style:--y={post.row}></span>
					{/each}
				</div>
			</div>

			<div class="actions">
				<button type="button" onclick={undo} disabled={!game.history.length}>Undo</button>
				<button type="button" onclick={() => changeMarks(emptyBoard())} disabled={!hasMarks}
					>Restart</button
				>
			</div>
			<p class="status" role="status">
				{solved ? 'Puzzle solved! Your garden has one complete fence.' : ''}
			</p>
		</section>
	</div>
</main>

<style>
	.garden {
		min-height: 100vh;
		background: #edf1de;
		color: #253b2c;
		padding: 1.25rem 0.75rem 2rem;
	}
	.shell {
		max-width: 34rem;
		margin: 0 auto;
	}
	.home {
		color: #32573e;
		font-weight: 700;
	}
	header {
		margin: 1.25rem 0;
	}
	header p {
		margin: 0;
	}
	.eyebrow {
		text-transform: uppercase;
		letter-spacing: 0.12em;
		font-size: 0.75rem;
		font-weight: 700;
	}
	h1 {
		margin: 0.15rem 0 0.35rem;
		font-size: clamp(2rem, 8vw, 3.75rem);
		line-height: 1.1;
	}
	.puzzle-card {
		background: #fcfaf0;
		border-radius: 1.25rem;
		padding: clamp(0.75rem, 3vw, 1.4rem);
		box-shadow: 0 8px 24px #253b2c14;
	}
	label {
		display: block;
		font-weight: 700;
		margin-bottom: 0.25rem;
	}
	select {
		width: 100%;
	}
	select,
	.actions button {
		font: inherit;
		min-height: 2.75rem;
		border: 1px solid #879779;
		border-radius: 0.55rem;
		background: #fffdf5;
		color: inherit;
		padding: 0.45rem 0.7rem;
	}
	.instructions {
		font-size: 0.9rem;
		margin: 0.65rem 0;
	}
	.board {
		display: grid;
		aspect-ratio: 1;
		padding: 1rem;
		box-sizing: border-box;
		background: #e0e9cb;
		border-radius: 0.8rem;
	}
	.grid {
		position: relative;
	}
	.edge,
	.clue,
	.post {
		position: absolute;
		left: calc(var(--x) * var(--step));
		top: calc(var(--y) * var(--step));
		transform: translate(-50%, -50%);
	}
	.clue {
		display: grid;
		place-items: center;
		width: 1.55em;
		height: 1.55em;
		border-radius: 50%;
		font-weight: 700;
		pointer-events: none;
	}
	.clue.matched {
		background: #cbddb5;
	}
	.clue.over {
		background: #f6ccbe;
		color: #763621;
	}
	.post {
		width: 0.4rem;
		height: 0.4rem;
		background: #49604a;
		border-radius: 50%;
		pointer-events: none;
	}
	.edge {
		display: grid;
		place-items: center;
		padding: 0;
		border: 0;
		border-radius: 0.25rem;
		background: transparent;
		width: calc(var(--step) * 0.32);
		height: calc(var(--step) * 0.88);
		cursor: pointer;
		touch-action: manipulation;
		color: #6d352a;
		font: 700 1.2rem/1 system-ui;
	}
	.edge.horizontal {
		width: calc(var(--step) * 0.88);
		height: calc(var(--step) * 0.32);
	}
	.edge::before {
		content: '';
		position: absolute;
		width: 2px;
		height: 113%;
		background: #a6b893;
		border-radius: 0.25rem;
		pointer-events: none;
	}
	.edge.horizontal::before {
		width: 113%;
		height: 2px;
	}
	.edge.fence::before {
		width: 0.4rem;
		background: #795035;
	}
	.edge.horizontal.fence::before {
		width: 113%;
		height: 0.4rem;
	}
	.edge.cross::before {
		opacity: 0.35;
	}
	.edge span {
		position: relative;
	}
	.edge:focus-visible {
		outline: 2px solid #284e37;
		z-index: 1;
	}
	.actions {
		display: flex;
		gap: 0.5rem;
		margin-top: 0.75rem;
	}
	.actions button:not(:disabled) {
		cursor: pointer;
	}
	.actions button:disabled {
		opacity: 0.55;
	}
	.status {
		font-weight: 700;
		margin: 0.5rem 0 0;
		min-height: 1.4em;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
</style>
