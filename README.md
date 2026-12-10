# Eiko Games

A cozy game hub with a goal of releasing new games quarterly. Play at [eikogames.com](https://eikogames.com).

## Overlap — The First Game

**Overlap** is a real-time multiplayer party game for 2-4 players. One screen (TV or laptop) hosts the game board while players join from their phones using a room code or QR code.

**How it works:** Two topics appear as a Venn diagram — players submit an answer that fits the overlap between both categories, then everyone votes on the best one. Creative thinking wins!

## Technical Highlights

- **Multiplayer synchronization** — The host board and player screens poll the game API every two seconds
- **Phase-based game engine** — Server-side state machine drives answering → voting → results transitions
- **Room-based architecture** — Short room codes + QR code generation for frictionless phone joining
- **SvelteKit full-stack** — API routes handle game logic server-side; Svelte 5 powers the reactive frontend
- **Normalized PostgreSQL schema** — Games, players, rounds, answers, and votes with proper constraints, indexes, and cascading deletes

## Architecture

```
Browser (TV/Host)  ──┐                 ┌──  Browser (Phone/Player)
                     └── SvelteKit API ─┘
                              │
                        Supabase (DB)
```

- **SvelteKit API routes** act as the game server, managing room creation, player joins, answer submissions, voting, and phase transitions
- **Supabase** stores games, players, rounds, answers, and votes
- **Netlify** hosts the production build

## Tech Stack

| Layer      | Technology                        |
|------------|-----------------------------------|
| Frontend   | SvelteKit, Svelte 5, TypeScript   |
| Backend    | SvelteKit API routes              |
| Database   | Supabase (PostgreSQL)             |
| Game sync  | HTTP polling via SvelteKit API   |
| Hosting    | Netlify                           |
| Utilities  | QR code generation (`qrcode`)     |

## Project Structure

```
src/
├── lib/                          # Supabase client, utilities, shared code
├── routes/
│   ├── +page.svelte              # Home — game hub landing page
│   ├── overlap/
│   │   ├── +page.svelte          # Overlap — create game screen
│   │   └── [roomId]/
│   │       ├── +page.svelte      # Lobby — waiting room with QR code
│   │       ├── join/             # Player join flow (phone)
│   │       └── play/             # Active gameplay (phone)
│   └── api/overlap/
│       ├── create/               # POST — create a new game room
│       └── [roomId]/
│           ├── join/             # POST — join an existing room
│           ├── start/            # POST — begin the game
│           ├── submit-answer/    # POST — submit a player's answer
│           ├── vote/             # POST — cast a vote
│           ├── advance-phase/    # POST — transition game phase
│           ├── state/            # GET  — current game state
│           ├── players/          # GET  — player list
│           ├── answers/          # GET  — round answers
│           └── current-prompt/   # GET  — active prompt
```

## Getting Started

### Prerequisites

- Node.js 24 recommended (run `nvm use`); Node.js 22.13+ on the 22.x line is also supported.
- A [Supabase](https://supabase.com) project

### Setup

```bash
# Install dependencies
npm ci

# Set up environment variables
cp .env.example .env
# Set PUBLIC_SUPABASE_URL and PUBLIC_SUPABASE_PUBLISHABLE_KEY

# Run the database schema
# Execute supabase-schema.sql against your Supabase project

# Start the dev server
npm run dev
```

### Dependency updates

npm and `package-lock.json` are the source of truth for clean installs. If a dependency update changes `package.json`, run `npm install --package-lock-only`, then verify with `npm ci` and `npm run build`.

### Scripts

```bash
npm run dev          # Local dev server
npm run build        # Production build
npm run preview      # Preview production build
npm run check        # TypeScript / Svelte type checking
npm run lint         # ESLint + Prettier
```

## Database Schema

Five core tables power the game:

- **games** — Room state (lobby → playing → finished), current round and phase
- **players** — Player names, scores, join order, connection status
- **prompts** — Topic pairs with difficulty ratings (e.g. "Things in the Ocean" + "Breakfast Foods")
- **game_rounds** — Links each round to its prompt and tracks the current phase
- **answers** / **votes** — Player submissions and votes per round, with uniqueness constraints to prevent duplicates
