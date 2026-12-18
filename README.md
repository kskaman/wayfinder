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
| Planning from a sentence, with follow-up questions and changes | Built |
| Multi-stop routes, must/prefer limits, and alternatives when not everything fits | Built |
| Choosing places by hand when the AI is slow or unavailable | Built |
| Confirming, saving, viewing and deleting trips | Built |
| Live location, rerouting after a wrong turn, and a labelled simulated drive | Built |
| Changing a trip while driving, such as "add a pharmacy, but keep my arrival deadline" | Built |
| AI evaluation with 31 cases on three models, including prompt injection | Built |

Automated tests use simulated data only, and never call a paid service.

## Stack

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, TanStack Query |
| Backend | Node.js, Express, TypeScript, Zod |
| Database | PostgreSQL, Drizzle ORM |
| Maps | TomTom, drawn with MapLibre GL |
| AI | Claude API |
| Testing | Vitest, Supertest, Testing Library, Playwright |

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
backend/evals/   Test requests for a real AI model, and their saved results
frontend/src/
  pages/         One component per screen
  components/    UI grouped by area: layout, location, map, places, plan, drive, ui
  driving/       Follows a trip: progress, wrong turns, simulated car. No React
  hooks/         State and data fetching
  services/      API calls
  config/        Environment variables
  styles/        Theme and global styles
e2e/             Whole journeys in a real browser
shared/src/      Request and response schemas used by both sides
docker/          Database setup
docs/            Test cases and results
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

### Maps

`MAPS_PROVIDER` in `.env` chooses where places and routes come from. Restart after changing it.

| Value | Source | Keys needed |
| --- | --- | --- |
| `simulated` | Made-up places, labelled as such | None |
| `tomtom` | TomTom | `TOMTOM_SERVER_KEY`, `VITE_TOMTOM_BROWSER_KEY` |

Create two keys at <https://developer.tomtom.com>: one for the server, and one for the browser that
can only draw the map. TomTom's free plan includes 2,500 place searches and 2,500 travel-time tables
a month. One planned trip usually uses two or three searches and one table.

With TomTom, routes use current traffic. The app shows the delay, and draws slow parts of the route
in red. TomTom does not report accessible parking, and has opening hours for some cities only.
Anything missing is shown as not confirmed, never guessed.

TomTom's terms do not allow its results to be stored. The app keeps the places of a trip only while
they are needed to drive it: until the trip ends, and never for more than a day. After that the
history shows only your own words, such as "gas". The terms also ask for a separate agreement before
an app may give live turn-by-turn directions, so Wayfinder does not have them.

To confirm that the database and every key work, run `pnpm check:setup`. It makes one small request to
each paid service.

### Driving

While driving, the browser itself works out progress, arrival times and wrong turns. It sends the
position to the server only to get a route: at the start, after leaving the route, and about every
five minutes for new travel times. The position is never stored.

To try it at a desk, save a trip, press **Start trip**, then **Start simulated drive**. The simulated
car can take a wrong turn. It never changes the saved trip.

Press **Change trip** to change what is left of the trip in a sentence. Stops already visited stay as
they are, and nothing changes until you accept the new plan. In a simulated drive, the change stays
out of the saved trip.

Wayfinder follows the trip only while the page is open, and shows the route without spoken or
turn-by-turn directions. Browsers allow location only on `localhost` or over HTTPS.

### AI

Put a Claude API key in `ANTHROPIC_API_KEY` to plan trips from a sentence. Without one, the rest of
the app still works. `CLAUDE_MODEL` chooses the model. When the server starts, it makes one very
small request so that the first plan is not slow.

The model never receives coordinates, only place names and the user's message.

## Checks

```sh
pnpm typecheck
pnpm test        # needs the database running
pnpm e2e         # needs the database and Google Chrome; run it after pnpm test, not together
```

These are free, and GitHub Actions runs them on every push.

`pnpm e2e` opens the built page in Chrome, on a desktop and a phone screen, and goes through eight
whole journeys: choosing between two malls, a deadline that cannot be met, adding a stop while
driving, planted instructions, an AI or maps outage, and more. Each test starts its own copy of the
app with made-up maps and AI replies, so it needs no keys.

### AI evaluation

[docs/test-cases.md](docs/test-cases.md) lists every case with its expected result, actual result and
pass or fail. Claude Opus 5.5 passed 93 of 93 runs, Sonnet 5.5 passed 89 and Haiku 5.5 passed 87, so the app uses
Opus. The cases use a made-up city, so they test the AI and not the traffic of the day.

```sh
pnpm eval --model claude-opus-5-5 --repeat 3 --max-usd 2   # calls Claude, about $1.25
pnpm eval:report                                           # free, writes docs/test-cases.md
pnpm ai:stats                                              # speed, errors and cost in real use
```

## AI coding tools

Built with help from Claude Code.
