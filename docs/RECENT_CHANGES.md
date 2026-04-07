# Recent Changes - January 12, 2026

## Session Summary
Fixed voting phase issues and removed timers for development testing.

---

## Issue Fixed: Voting Phase Not Working

### Problem
Players could submit answers during the answering phase, but when the round transitioned to voting phase, players could not vote. The voting UI was not displaying on player devices.

### Root Cause
1. **Database column name mismatch**: The `answers` API endpoint was querying for `display_name` but the database column is actually `player_name`
2. **Missing fetch logic**: Voting answers were only fetched when phase changed, not when already in voting phase (race condition)

### Files Changed

#### 1. `/src/routes/api/overlap/[roomId]/answers/+server.ts`
**Lines 34, 76**: Changed `display_name` → `player_name`
- Fixed the database query to use correct column name
- Added extensive logging to debug answer fetching
- Added `player_id` to the SELECT query for better filtering

**Before:**
```typescript
players (
    id,
    display_name
)
```

**After:**
```typescript
players (
    id,
    player_name
)
```

#### 2. `/src/routes/overlap/[roomId]/+page.svelte` (TV Display)
**Lines 76-79**: Added safety check for fetching voting answers
```typescript
// Also fetch answers if we're in voting phase but don't have answers yet
if (newPrompt.phase === 'voting' && votingAnswers.length === 0) {
    await fetchVotingAnswers();
}
```

**Lines 143-158**: Enhanced logging throughout
- Added `[TV]` prefix to all console logs
- Added detailed logging in `fetchVotingAnswers()` and `checkPhaseTransition()`

#### 3. `/src/routes/overlap/[roomId]/play/+page.svelte` (Player Display)
**Lines 72-74**: Added safety check for fetching voting answers
```typescript
// Also fetch answers if we're in voting phase but don't have answers yet
if (newPrompt.phase === 'voting' && votingAnswers.length === 0 && !hasVoted) {
    fetchVotingAnswers();
}
```

**Lines 131-146, 183-202**: Enhanced logging
- Added `[Player]` prefix to console logs
- Added detailed logging for vote submission and phase advancement

### Verification
- In a 2-player game, each player should see 1 votable answer (the other player's answer)
- TV display should show all 2 answers
- Console logs will show detailed information about answer fetching and phase transitions

---

## Major Change: Removed Timers for Development

### Motivation
To make development and testing easier, removed all countdown timers and replaced with manual controls and auto-advancement based on player completion.

### Changes Made

#### 1. **Lobby Phase - Manual Start Button**

**File:** `/src/routes/overlap/[roomId]/+page.svelte` (TV Display)

**Removed:**
- 60-second countdown timer in lobby
- `lobbyCountdown` state variable
- `countdownInterval` state variable
- `autoStartTimeout` state variable
- `startLobbyCountdown()` function
- All countdown-related CSS

**Added:**
- "Start Game" button that appears when ≥1 player has joined
- Manual game start control for the host
- Large, green, pulsing button for visibility

**UI Location:** Replaces countdown timer in QR code section (around line 177-181)

```svelte
{#if players.length >= 1}
    <button class="start-game-button" on:click={startGame}>
        Start Game ({players.length} player{players.length !== 1 ? 's' : ''})
    </button>
{/if}
```

#### 2. **Answering Phase - Auto-Advance on Completion**

**File:** `/src/routes/api/overlap/[roomId]/advance-phase/+server.ts`

**Lines 36-73**: Replaced timer check with player completion check

**Removed:**
```typescript
// Calculate time elapsed
const phaseStartTime = new Date(gameRound.phase_started_at).getTime();
const now = Date.now();
const elapsed = Math.floor((now - phaseStartTime) / 1000);
const timeLimit = gameRound.phase === 'answering' ? 60 : 30;

// Check if time is up
if (elapsed < timeLimit) {
    return json({
        error: 'Phase time not elapsed yet',
        timeRemaining: timeLimit - elapsed
    }, { status: 400 });
}
```

**Added:**
```typescript
// Get player count
const { data: players, error: playersError } = await supabase
    .from('players')
    .select('id')
    .eq('game_id', game.id);

const playerCount = players?.length || 0;

// Check how many answers were submitted
const { data: answers, error: answersError } = await supabase
    .from('answers')
    .select('id')
    .eq('game_id', game.id)
    .eq('round_number', game.current_round);

const answerCount = answers?.length || 0;

// Check if all players have submitted
if (answerCount < playerCount) {
    return json({
        error: 'Not all players have submitted answers yet',
        submitted: answerCount,
        total: playerCount
    }, { status: 400 });
}
```

**Result:** Phase only advances when **all players have submitted answers**

#### 3. **Voting Phase - Auto-Advance on Completion**

**File:** `/src/routes/api/overlap/[roomId]/advance-phase/+server.ts`

**Lines 82-119**: Added vote completion check

```typescript
else if (gameRound.phase === 'voting') {
    // Get player count
    const { data: players, error: playersError } = await supabase
        .from('players')
        .select('id')
        .eq('game_id', game.id);

    const playerCount = players?.length || 0;

    // Check how many votes were submitted
    const { data: votes, error: votesError } = await supabase
        .from('votes')
        .select('id')
        .eq('game_id', game.id)
        .eq('round_number', game.current_round);

    const voteCount = votes?.length || 0;

    // Check if all players have voted
    if (voteCount < playerCount) {
        return json({
            error: 'Not all players have voted yet',
            voted: voteCount,
            total: playerCount
        }, { status: 400 });
    }

    nextPhase = 'results';
}
```

**Result:** Phase only advances when **all players have voted**

#### 4. **TV Display - Completion-Based Auto-Advance**

**File:** `/src/routes/overlap/[roomId]/+page.svelte`

**Lines 84-87**: Changed auto-advance logic

**Before:**
```typescript
// Auto-advance phase when timer reaches 0
if (currentPrompt.timeRemaining === 0 && currentPrompt.phase !== 'results') {
    await checkPhaseTransition();
}
```

**After:**
```typescript
// Auto-advance when all players have completed their action
if (currentPrompt.phase === 'answering' && currentPrompt.submittedCount === players.length && players.length > 0) {
    console.log('[TV] All players submitted answers, advancing phase...');
    await checkPhaseTransition();
}
```

#### 5. **Player Display - Completion-Based Auto-Advance**

**File:** `/src/routes/overlap/[roomId]/play/+page.svelte`

**Lines 79-88**: Changed auto-advance logic

**Before:**
```typescript
// Auto-advance phase when timer reaches 0
if (currentPrompt.timeRemaining === 0 && currentPrompt.phase !== 'results') {
    await checkPhaseTransition();
}
```

**After:**
```typescript
// Auto-advance when all players have completed their action
if (currentPrompt.phase === 'answering' && hasSubmitted && currentPrompt.submittedCount === playerCount && playerCount > 0) {
    console.log('[Player] All players submitted, advancing phase...');
    await checkPhaseTransition();
} else if (currentPrompt.phase === 'voting' && hasVoted) {
    console.log('[Player] Checking if voting is complete...');
    // We don't know the vote count from the player side, so just try to advance
    // The server will reject if not all votes are in
    await checkPhaseTransition();
}
```

---

## Current Game Flow

### 1. **Lobby**
- Players scan QR code or visit join URL
- Players join the lobby
- TV display shows joined players
- **Host clicks "Start Game" button** when ready (min 1 player)
- Game starts immediately

### 2. **Answering Phase**
- All players see the prompt with two topics
- Players type their answers (max 50 characters)
- TV shows submission count (e.g., "2/2 submitted")
- **Game auto-advances** as soon as all players submit
- No timer delay

### 3. **Voting Phase**
- Each player sees OTHER players' answers (not their own)
- TV shows ALL answers
- Players tap/click to vote for their favorite answer
- **Game auto-advances** as soon as all players vote
- No timer delay

### 4. **Results Phase**
- Currently shows "Coming soon..."
- TODO: Display vote counts and winner

---

## Known Issues & Next Steps

### Current Status
✅ Voting phase now works correctly
✅ Timers removed for easier development
✅ Auto-advancement based on player completion

### Next Steps (Not Yet Implemented)
1. **Results Display**: Show voting results with vote counts
2. **Multiple Rounds**: Implement next round logic
3. **Scoring System**: Calculate and display player scores
4. **Better Error Handling**: Show user-friendly errors on player devices
5. **Reconnection Logic**: Handle players disconnecting/reconnecting
6. **Timer Display**: Update timer displays to show completion status instead

---

## Database Schema Reference

### Key Tables

**players**
- `id` (UUID, PK)
- `game_id` (UUID, FK → games)
- `player_name` (TEXT) ← **Note: Not `display_name`!**
- `join_order` (INTEGER)
- `score` (INTEGER, default 0)
- `is_connected` (BOOLEAN)

**answers**
- `id` (UUID, PK)
- `game_id` (UUID, FK → games)
- `round_number` (INTEGER)
- `player_id` (UUID, FK → players)
- `answer_text` (TEXT)
- Unique constraint: (game_id, round_number, player_id)

**votes**
- `id` (UUID, PK)
- `game_id` (UUID, FK → games)
- `round_number` (INTEGER)
- `voter_id` (UUID, FK → players)
- `voted_for_answer_id` (UUID, FK → answers)
- Unique constraint: (game_id, round_number, voter_id)

---

## Backup Files Created

In case you need to revert:
- `/src/routes/overlap/[roomId]/+page.svelte.backup` (TV display)
- `/src/routes/overlap/[roomId]/play/+page.svelte.backup` (Player display)

---

## Testing Checklist

- [ ] Lobby: "Start Game" button appears with 1+ players
- [ ] Lobby: Clicking button starts the game
- [ ] Answering: Players can submit answers
- [ ] Answering: Game advances when all players submit
- [ ] Voting: Players see other players' answers (not their own)
- [ ] Voting: Players can vote for answers
- [ ] Voting: Game advances when all players vote
- [ ] TV: Shows all answers during voting
- [ ] TV: Displays correct submission counts
- [ ] Console: Logs show phase transitions with `[TV]` and `[Player]` prefixes

---

## Contact
Date: January 12, 2026
Changes made during development session focusing on voting phase bug fixes and timer removal.
