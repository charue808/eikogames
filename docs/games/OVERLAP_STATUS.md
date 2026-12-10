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

## Resume here (2026-12-09)

**Committed** to `main` (not pushed): `bb6222d` deps/Node 24/tunnel hosts, `9d6b430` Garden
Loop, `4d953df` Overlap fixes + results + rounds + game over + Play Again.

**Uncommitted: two rounds of UI/UX cleanup**, waiting for a phone + TV playtest. If it looks
good, commit as one "Overlap UI cleanup" commit. Files: `src/lib/overlap.ts`,
`api/overlap/[roomId]/current-prompt/+server.ts`, and the four Overlap pages
(`overlap/+page.svelte`, `[roomId]/+page.svelte`, `join/+page.svelte`, `play/+page.svelte`).

What the cleanup changed:
- **TV lobby:** removed the fixed bottom banner that overlapped the panels and Start Game;
  status line now sits under the player grid.
- **TV header:** shows "Round X of 3 · Answering/Voting/Results" (or "Final Scores") between
  the logo and room code; the full-width round bar is gone.
- **Venn diagram:** circles now actually overlap (shaded middle with the "?").
- **Who's done:** TV avatars turn into a green ✓ when a player has answered / voted, plus a
  "Votes: x/y" count. `current-prompt` now returns `submittedPlayerIds` and `votedPlayerIds`
  (IDs only).
- **Fits a 16:9 screen:** tighter spacing; voting answers in a 2x2 grid; results put Next
  Round / Final Scores under the scoreboard. Background gradient is `fixed` on all Overlap
  pages (no flat band at the bottom when scrolling).
- **Scores:** `ordinal()` helper in `src/lib/overlap.ts` ("1st", "2nd"); "1 pt" / "3 pts";
  every answer tied for most votes gets the gold border.
- **Phone:** topics side by side; removed the 400px inner scroll on the vote list (it hid
  answers below the first); "Your own answer isn't shown." note; darker, centred hint text;
  phone refreshes right after answering / voting.
- Removed the unused `.playing-state` CSS (check now has 0 warnings).

**Playtest checklist:** lobby status line; ✓ avatars on TV while answering and voting;
4 players fit on the TV results screen; phone shows all other answers when voting.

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
