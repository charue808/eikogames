# Garden Loop — paused after first playtest

Garden Loop is a Slitherlink-style solo puzzle at `/garden-loop`, linked from the Eiko Games home page. Overlap was set aside and is unchanged by this prototype.

- The prototype includes a 5×5 tutorial and three 5×5 puzzles. Each was independently verified to have exactly one solution.
- Tap an edge to cycle empty → fence → ×. Undo and restart are available. Switching puzzles preserves progress while the page stays open; refreshing clears it.
- Completion requires every clue to match and all fence edges to form a single closed loop. No account or Supabase connection is needed.
- `npm run build` and `node --test tests/garden-loop.test.mjs` passed. A mobile-sized browser smoke test covered the hub link, edge controls, undo, restart, tutorial completion, and puzzle switching.

## Pick up here

The first playtest is complete and feedback is pending. Start by capturing that feedback before changing the prototype. No next features have been agreed on.
