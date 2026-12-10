import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cells, emptyBoard, isSolved, nextMark, puzzles } from '../src/lib/garden-loop.ts';

const noClues = Array(5).fill('.....');

// The fence follows the outside boundary of the indicated cells.
function boundary(rows) {
	const marks = emptyBoard();
	for (const { row, col, sides } of cells) {
		if (rows[row][col] !== '#') continue;
		for (const id of sides) marks[id] = marks[id] === 'fence' ? 'empty' : 'fence';
	}
	return marks;
}

const designs = [
	['.....', '.##..', '.##..', '.....', '.....'],
	['.##..', '.###.', '...#.', '##.#.', '.###.'],
	['###..', '#....', '####.', '.####', '...##'],
	['.###.', '...#.', '##.##', '.###.', '..#..']
];

for (const [index, puzzle] of puzzles.entries()) {
	test(`${puzzle.name} accepts its intended fence`, () => {
		const marks = boundary(designs[index]);
		assert.equal(isSolved(puzzle.rows, marks), true);
		assert.equal(
			isSolved(
				puzzle.rows,
				marks.map((mark) => (mark === 'empty' ? 'cross' : mark))
			),
			true
		);
		assert.equal(
			isSolved(puzzle.rows, boundary(['#....', '.....', '.....', '.....', '.....'])),
			false
		);
	});
}

test('rejects an empty board, a broken loop, touching loops, and separate loops', () => {
	const open = boundary(['#....', '.....', '.....', '.....', '.....']);
	open[0] = 'empty';
	assert.equal(isSolved(noClues, emptyBoard()), false);
	assert.equal(isSolved(noClues, open), false);
	assert.equal(isSolved(noClues, boundary(['#....', '.#...', '.....', '.....', '.....'])), false);
	assert.equal(isSolved(noClues, boundary(['#...#', '.....', '.....', '.....', '.....'])), false);
});

test('cycles through each edge mark', () => {
	assert.equal(nextMark('empty'), 'fence');
	assert.equal(nextMark('fence'), 'cross');
	assert.equal(nextMark('cross'), 'empty');
});
