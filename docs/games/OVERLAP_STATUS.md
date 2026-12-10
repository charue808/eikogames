# Overlap - Development Status

Last updated: 2026-12-09

This is the current snapshot. `OVERLAP_GAME_DESIGN.md` is the original design and is partly
out of date (it still marks built routes as TODO). `docs/RECENT_CHANGES.md` covers the
2026-01-12 session.

## Where things stand

A full game can be played: lobby → 3 rounds of answering / voting / results → final
leaderboard → Play Again (back to the lobby with the same players).

| Area | Status |
|---|---|
| Room creation, room code, QR code | ✅ Working |
| Phone join (name entry, localStorage session) | ✅ Working |
| Lobby + host "Start Game" button (1+ players) | ✅ Working |
| Answering phase (submit / resubmit, TV submission count) | ✅ Working |
| Voting phase (anonymous, no self-votes, one vote each) | ✅ Working |
| Phase auto-advance when everyone has acted | ✅ Fixed 2026-12-09 |
| Results phase (vote counts, scores, reveal authors) | ✅ Built 2026-12-09 |
| Multiple rounds (no repeat prompts) | ✅ Built 2026-12-09 (3 rounds, host taps Next Round) |
| Final leaderboard / game status `finished` / Play Again | ✅ Built 2026-12-09 |

## Changes made 2026-12-09 (uncommitted)

- **Removed 4th-player auto-start** (`api/overlap/[roomId]/join/+server.ts`). It set the game
  to `playing` without creating a round, so the TV and phones got "Round not found" and
  Start Game returned 409. A full room now waits for the host.
- **Removed hidden timers.** `checkPhaseTransition()` on the TV and phones returned early while
  `timeRemaining > 0`, so answering took at least 60s and voting at least 30s. `current-prompt`
  no longer returns `timeRemaining`; it now returns `submittedCount` and `votedCount`. The TV
  and phones advance as soon as every player has answered or voted. Countdown UI removed.
- **Anonymous voting.** The `answers` API no longer returns player names, and the TV and phones
  no longer show "by {name}". Names should come back in the results phase.
- **Phone lobby text** now says the host starts the game from the TV.
- **Removed unused `typescript` import** from the join route.
- **`vite.config.ts`:** `server.allowedHosts` allows `.trycloudflare.com` and `.ngrok-free.app`
  so tunnels work with the dev server (Vite 6+ blocks unknown hosts).
- Also in the working tree from earlier work: dependency updates, `engines` + `.nvmrc` (Node 24),
  Netlify adapter only, README updates, Garden Loop game, removed `.backup` files.
  `bun.lock` was deleted - **npm is the package manager**.

## Next steps

1. ~~**Results phase**~~ - done. `GET /api/overlap/[roomId]/results` (only in the results
   phase) returns this round's answers with authors and vote counts, plus a leaderboard.
   Scores are recomputed from `votes` (1 point per vote, all rounds) and written to
   `players.score` as an absolute value, so repeated calls never double-count. TV shows
   answers + scoreboard; phones show their own points/place and all answers.
2. ~~**Multiple rounds**~~ - done. `POST /api/overlap/[roomId]/next-round` (results phase only)
   creates the next `game_rounds` row with a prompt not used in this game. A double tap gets
   409 thanks to `UNIQUE(game_id, round_number)`. Round count is `OVERLAP_TOTAL_ROUNDS` in
   `src/lib/overlap.ts` (3). TV has a Next Round button and shows "Round X of Y".
3. ~~**Game over**~~ - done. On the last round's results the TV shows **Final Scores**
   (`POST .../finish` sets `status = 'finished'`; `current_phase` stays `results` so the results
   endpoint still serves the leaderboard). TV shows winner(s) + leaderboard; phones show their
   place. **Play Again** (`POST .../play-again`) deletes the game's votes/answers/rounds,
   resets scores to 0 and returns the same room to the lobby - players don't rejoin.
4. **Cleanup:** remove debug logging (`answers` logs every answer as JSON), regenerate Supabase
   types to clear `npm run check` errors (joined rows are typed as arrays), update
   `OVERLAP_GAME_DESIGN.md`.
5. **Later:** reconnection handling, timeouts for players who never answer or vote, check
   Supabase RLS rules (API routes use the public key).

## Known type-check issues (pre-existing)

`npm run check` reports 5 errors and 1 warning in Overlap files: Supabase join typing in
`current-prompt`, `error` typed `unknown` in the TV page, `roomCode` possibly undefined in the
join page, and an unused `.playing-state` CSS selector in the play page. None block the build.

## Testing

- **Player count:** works with 1-4 players. 1 player skips voting; 2 players covers a full round.
- **Testing with phones on localhost:** phones can't reach `localhost` (and WSL2 isn't reachable
  from the LAN by default), so use a tunnel:
  ```bash
  npm run dev
  cloudflared tunnel --url http://localhost:5173   # or: ngrok http 5173
  ```
  Open the TV page at the tunnel URL so the QR code points there too. `cloudflared` 2026.12.0 is
  installed in WSL (`/usr/local/bin/cloudflared`).
- **Multiple players on one computer:** not possible in one browser - the player ID is in
  shared `localStorage`. Use a second browser or a private window. (A dev-only `?slot=` option
  was discussed but not built.)
- **Manual checks for the 2026-12-09 fixes:** a full lobby waits for Start Game; voting starts
  ~2s after the last answer; results show ~2s after the last vote; voting shows no names.
