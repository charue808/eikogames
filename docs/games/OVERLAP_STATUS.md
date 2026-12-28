# Overlap - Development Status

Last updated: 2026-12-10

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
| Rating phase (rate every other answer 1-3 stars, anonymous) | ✅ Built 2026-12-10 |
| Phase auto-advance when everyone has acted | ✅ Fixed 2026-12-09 |
| Results phase (top answer + author only; scores hidden until the end) | ✅ Changed 2026-12-10 |
| Multiple rounds (no repeat prompts) | ✅ Built 2026-12-09 (3 rounds, host taps Next Round) |
| Final leaderboard / game status `finished` / Play Again | ✅ Built 2026-12-09 |
| Host menu on TV: Restart game / End room | ✅ Built 2026-12-10 |
| Phone Venn diagram (`src/lib/components/OverlapVenn.svelte`) | ✅ Built 2026-12-10 |

## Resume here (2026-12-10)

**Committed** to `main` (not pushed): everything up to `cae6e57` "Overlap UI cleanup"
(playtested on phone + TV 2026-12-10).

**Uncommitted: playtest follow-ups**, tested with a scripted 3-player, 3-round game. The user
reviewed them on 2026-12-10 ("that was improved") and paused there. **Next session:** confirm
they are happy, then commit as one "Overlap: star ratings, hidden scores, host menu, phone
Venn" commit (include the new files: `src/lib/components/`, `api/overlap/[roomId]/end/`,
`supabase-migration-ratings.sql`). Then the optional follow-ups below, then code cleanup
(step 5).

- **Phone Venn diagram:** the topic boxes with "∩" are now two overlapping circles
  (`OverlapVenn.svelte`; `compact` prop on the rating screen).
- **Host menu (☰ next to the room code on the TV):**
  - *Restart game* (while playing or finished) - confirm dialog, then
    `POST .../play-again`, which now works mid-game. It sets the game back to the lobby
    *first*, then deletes votes/answers/rounds, so late submissions are rejected.
  - *End room* - confirm dialog, then `POST .../end` deletes the `games` row (children
    cascade). The TV goes to `/overlap`; phones get 404 from `/state`, show "Game ended" and
    clear `eiko-player-id` / `eiko-room-code` from localStorage.
- **Star ratings instead of one vote:** each player rates every *other* answer 1-3 stars
  (`OVERLAP_MAX_RATING` in `src/lib/overlap.ts`); own answer is shown greyed out. `POST .../vote`
  takes `{ playerId, ratings: [{ answerId, rating }] }` and checks every other answer is rated
  exactly once. `votes` is now one row per (voter, answer) with a `rating` column - schema change
  in `supabase-migration-ratings.sql` (**already run in Supabase on 2026-12-10**) and
  `supabase-schema.sql`. `current-prompt` and `advance-phase` count distinct voters.
- **Scores hidden until the end:** `GET .../results` returns `topAnswers` (all tied for most
  stars, with authors) and `leaderboard: null` until `status = 'finished'`; then
  `final: true` and the leaderboard (score = total stars received). TV + phone show only the
  top answer between rounds.

Not changed (possible follow-ups): the TV rating / results screens still show topics as pills
with "∩", not the Venn; TV final screen with 3-4 players is tight at 1600x900.

**Playtest checklist:** phone Venn on answer + rating screens; stars on a real phone; own answer
greyed out; Restart mid-round (phones return to lobby); End room (phones show "Game ended");
no scores until Final Scores; tied top answers.

**Test data in Supabase** from scripted runs (safe to delete): rooms `YK4G`, `SLZR`, `UL5M`,
`QZEF`, `C3ZC`, `U37R`, `L6ZB`.

**Screenshot workflow** (used for the UI review): Playwright's cached Chromium is at
`~/.cache/ms-playwright/chromium_headless_shell-1194/chrome-linux/headless_shell`; with
`playwright-core` installed outside the project, a script can drive the TV (1600x900) and a
phone (390x844) through a scripted game against `npm run dev`.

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
4. **UI cleanup** - done, uncommitted (see "Resume here").
5. **Code cleanup:** remove debug logging (`answers` logs every answer as JSON), regenerate Supabase
   types to clear `npm run check` errors (joined rows are typed as arrays), update
   `OVERLAP_GAME_DESIGN.md`.
6. **Later:** reconnection handling, timeouts for players who never answer or vote, check
   Supabase RLS rules (API routes use the public key).

## Known type-check issues (pre-existing)

`npm run check` reports 5 errors and 0 warnings in Overlap files: Supabase join typing in
`current-prompt`, `error` typed `unknown` in the TV page, and `roomCode` possibly undefined in
the join page. None block the build.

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
- **Phones only see other players' answers when voting** - with 2 players that is a single
  answer, by design.
