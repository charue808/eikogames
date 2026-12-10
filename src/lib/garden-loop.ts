export type Mark = 'empty' | 'fence' | 'cross';

export const size = 5;
const stride = size + 1;
const horizontalCount = stride * size;

export const puzzles = [
	{ name: 'First Fence', level: 'Tutorial', rows: ['01100', '12210', '12210', '01100', '00000'] },
	{ name: 'Herb Patch', level: 'Easy', rows: ['.22..', '121.1', '122.1', '3232.', '2.2.1'] },
	{ name: 'Clover Path', level: 'Medium', rows: ['2...0', '..210', '.11..', '22..2', '.1..2'] },
	{ name: 'Hidden Grove', level: 'Tricky', rows: ['.3.21', '1.2.2', '.....', '...2.', '02...'] }
];

export const edges = Array.from({ length: horizontalCount * 2 }, (_, id) => {
	const horizontal = id < horizontalCount;
	const index = horizontal ? id : id - horizontalCount;
	const row = Math.floor(index / (horizontal ? size : stride));
	const col = index % (horizontal ? size : stride);
	const start = row * stride + col;
	return { id, horizontal, row, col, start, end: start + (horizontal ? 1 : stride) };
});

export const cells = Array.from({ length: size * size }, (_, index) => {
	const row = Math.floor(index / size);
	const col = index % size;
	const left = horizontalCount + row * stride + col;
	return { row, col, sides: [index, index + size, left, left + 1] };
});

export function emptyBoard(): Mark[] {
	return edges.map(() => 'empty');
}

export function nextMark(mark: Mark): Mark {
	return mark === 'empty' ? 'fence' : mark === 'fence' ? 'cross' : 'empty';
}

export function countFences(marks: readonly Mark[], sides: readonly number[]) {
	return sides.filter((id) => marks[id] === 'fence').length;
}

export function isSolved(rows: readonly string[], marks: readonly Mark[]): boolean {
	for (const { row, col, sides } of cells) {
		const clue = rows[row][col];
		if (clue !== '.' && countFences(marks, sides) !== Number(clue)) return false;
	}

	const neighbors = new Map<number, number[]>();
	for (const { id, start, end } of edges) {
		if (marks[id] !== 'fence') continue;
		if (!neighbors.has(start)) neighbors.set(start, []);
		if (!neighbors.has(end)) neighbors.set(end, []);
		neighbors.get(start)!.push(end);
		neighbors.get(end)!.push(start);
	}
	if (!neighbors.size || [...neighbors.values()].some((list) => list.length !== 2)) return false;

	// Every used post has degree two. Check that all used posts belong to the same loop.
	const seen = new Set<number>();
	const pending = [[...neighbors.keys()][0]];
	while (pending.length) {
		const post = pending.pop()!;
		if (seen.has(post)) continue;
		seen.add(post);
		pending.push(...neighbors.get(post)!);
	}
	return seen.size === neighbors.size;
}
