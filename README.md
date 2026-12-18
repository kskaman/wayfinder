# Wayfinder

Wayfinder is a navigation app that plans multi-stop trips from plain language. Ask for something
like "Take me to the mall, stop for fuel, and get me there before 4:30 pm", and it finds real
places, plans the route, and updates the plan as things change.

The AI model only interprets the request and proposes steps. The server checks and runs every step
and does all the calculations, so places, routes and travel times always come from a maps provider
and never from the model.

## Status

| Area | State |
| --- | --- |
| Anonymous sessions, location permission with typed fallback, place search, map display | Built |
| Viewing and deleting trip history | Built, but the app does not save trips yet |
| Multi-stop driving routes and travel times | Built in the API, not on screen yet |
| Choosing places and stop order under must/prefer constraints | Built in the API, not on screen yet |
| Planning from a sentence, with follow-up questions and changes | Built in the API, not on screen yet |
| Confirming and saving a trip | Next |
| Live location, rerouting, AI evaluation suite, prompt-injection tests | Planned |

Automated tests use simulated data only, and never call a paid service.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, TanStack Query |
| Backend | Node.js, Express, TypeScript, Zod |
| Database | PostgreSQL, Drizzle ORM |
| Maps | Google Maps Platform, with TomTom as a backup provider |
| AI | Claude API |
| Testing | Vitest, Supertest, Testing Library |

## Project structure

```text
backend/src/
  routes/        URLs and the middleware each one uses
  controllers/   Read the request, call a service, send the response
  services/      Application logic
  agent/         The AI's prompt, its allowed tools, and the loop that checks and runs them
  planning/      Trip optimizer: plain calculations, no network or AI
  models/        Database queries
  providers/     Adapters for outside services: maps and AI
  middleware/    Sessions, rate limits, logging, error handling
  db/            Table definitions and migrations runner
  config/        Environment variables and constants
  scripts/       Command-line tools, such as the setup check
  utils/         Small shared helpers
frontend/src/
  pages/         One component per screen
  components/    UI grouped by area: layout, location, map, places, ui
  hooks/         State and data fetching
  services/      API calls
  config/        Environment variables
  styles/        Theme and global styles
shared/src/      Request and response schemas used by both sides
docker/          Database setup
```

## Run it locally

You need Node.js 22.12 or later, pnpm 10 and Docker.

1. Copy `.env.example` to `.env` and change the two passwords. Each appears twice: once on its own
   and once inside a database URL.
2. Run:

   ```sh
   pnpm install
   pnpm db:up
   pnpm db:migrate
   pnpm dev
   ```

3. Open <http://localhost:5180>.

The app starts with simulated places, clearly labelled, and needs no API keys.

### Maps providers

`MAPS_PROVIDER` in `.env` chooses where places and the map come from. Restart after changing it.

| Value | Source | Keys needed |
| --- | --- | --- |
| `simulated` | Made-up places | None |
| `google` | Google Maps Platform (main provider) | `GOOGLE_MAPS_SERVER_KEY`, `VITE_GOOGLE_MAPS_BROWSER_KEY` |
| `tomtom` | TomTom (backup) | `TOMTOM_SERVER_KEY`, `VITE_TOMTOM_BROWSER_KEY` |

The switch is manual on purpose. Google's terms do not allow its data alongside another provider's
map, so search and map always change together. TomTom search does not report accessible parking, and
has opening hours for some cities only. Anything missing is shown as not confirmed, never guessed.

To confirm that the database and every key work, run `pnpm check:setup`. It makes one small request to
each paid service.

### AI

Put a Claude API key in `ANTHROPIC_API_KEY` to plan trips from a sentence. Without one, the rest of
the app still works. `CLAUDE_MODEL` chooses the model. When the server starts, it makes one very
small request so that the first plan is not slow.

The model never receives coordinates, only place names and the user's message.

## Checks

```sh
pnpm typecheck
pnpm test        # needs the database running
```

## AI coding tools

Built with help from Claude Code.
