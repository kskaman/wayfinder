# Wayfinder

Wayfinder is a navigation app that plans multi-stop trips from plain language. Ask for something
like "Take me to the mall, stop for fuel, and get me there before 4:30 pm", and it finds real places, plans the route, and updates the plan as things change.

The AI model only works out what you are asking for and suggests the steps. The server checks and runs every step and does all the calculations, so places, routes and travel times always come from a maps provider, never from the model.

<p>
  <img src="docs/images/1-question.png" width="250" alt="The app asks which mall is meant, and lists four real malls in St. John's">
  <img src="docs/images/2-plan.png" width="250" alt="A planned trip with a gas stop and Avalon Mall, three routes to choose from and the arrival time">
  <img src="docs/images/3-drive.png" width="250" alt="A simulated drive showing the next turn, the next stop and the arrival times">
</p>

*Real TomTom places in St. John's. The third screen is a simulated drive, as it says on screen.*

## Features

| Feature                                                                                                  | Capability in the brief         | Acceptance scenario                                                                             |
| -------------------------------------------------------------------------------------------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------- |
| Plans a trip from a sentence, and asks when something is unclear                                         | A. Trip-planning agent          | **Ambiguous request**: "Take me to the mall and stop for gas" asks which mall                   |
| Finds the best places and order, tells needs from wishes, and explains the choice                        | B. Constraints and optimization | **Constraint conflict**: an impossible deadline gets an explanation and up to three compromises |
| Changes a trip on the road, after the driver accepts                                                     | A and B                         | **Mid-trip change**: "Add a pharmacy after the gas station, but keep my arrival deadline"       |
| Treats place names and addresses as data, never as instructions                                          | J. Prompt-injection resistance  | **Untrusted place content**: planted instructions change nothing that is saved                  |
| Keeps the request and offers choosing places by hand                                                     | Baseline                        | **Provider or model outage**: 10 seconds per AI call, 15 per message                           |
| Tests the AI with 31 cases on three models, and records speed, cost and errors                           | I. Evaluation and observability | [Results](docs/test-cases.md)                                                                   |
| Map, current location or a typed start, live progress, a heads-up for the next turn, rerouting after a wrong turn, history with delete | Baseline |                                                                                                 |

Capability B is partial: budget, fuel type, and choosing between fastest or scenic are not supported.
Capabilities C to H are [designs only](docs/remaining-capabilities.md).

**Simulated:** the app starts with made-up places until you add keys, and the drive can be simulated.
Both are labelled on screen. Automated tests never call a paid service.

## Quick start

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

Without API keys, the app uses made-up places and routes, clearly labelled. It then has no map, and you
choose the places by hand instead of describing the trip. Driving and history still work. For the map,
real places and planning by text, add the keys described under [Maps](#maps) and [AI](#ai).

## Documents

| Document                                                 | Contents                                                                        |
| -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [Architecture and AI design](docs/architecture.md)       | Diagrams, model, prompt, tools, speed, cost, decisions and known weaknesses     |
| [Security and privacy](docs/security-privacy.md)         | Data, retention, secrets, prompt injection, deletion and known gaps             |
| [API](docs/api.md)                                       | Endpoints with examples, validation, errors and authentication                  |
| [Database](docs/database.md)                             | Tables and their rules                                                          |
| [Test cases and results](docs/test-cases.md)             | AI evaluation, system cases and browser journeys                                |
| [Remaining capabilities](docs/remaining-capabilities.md) | Designs for voice, memory, predictions, disruptions, photos and local knowledge |
| [Engineering journey](docs/engineering-journey.md)       | How I built it: decisions, testing by hand, and the fixes I chose               |

## Stack

| Layer    | Technology                                            |
| -------- | ----------------------------------------------------- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, TanStack Query |
| Backend  | Node.js, Express, TypeScript, Zod                     |
| Database | PostgreSQL, Drizzle ORM                               |
| Maps     | TomTom, drawn with MapLibre GL                        |
| AI       | Claude API                                            |
| Testing  | Vitest, Supertest, Testing Library, Playwright        |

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
docs/            Architecture, security, API, database, test results, screenshots
.claude/         Claude Code skills and agents used to build it, not part of the app
```

## Setup and use

### Maps

`MAPS_PROVIDER` in `.env` chooses where places and routes come from. Restart after changing it.

| Value       | Source                           | Keys needed                                    |
| ----------- | -------------------------------- | ---------------------------------------------- |
| `simulated` | Made-up places, labelled as such | None                                           |
| `tomtom`    | TomTom                           | `TOMTOM_SERVER_KEY`, `VITE_TOMTOM_BROWSER_KEY` |

Create two keys at <https://developer.tomtom.com>: one for the server, and one for the browser that
can only draw the map. TomTom's free plan includes 2,500 place searches and 2,500 travel-time tables
a month. One planned trip usually uses two or three searches and one table.

With TomTom, routes use current traffic. The app shows the delay, and draws slow parts of the route
in red. TomTom does not report accessible parking, and has opening hours for some cities only.
Anything missing is shown as not confirmed, never guessed. If you need accessible parking, you have to
accept that before you can save the trip.

TomTom's terms do not allow its results to be stored. The app keeps the places of a trip only while
they are needed to drive it: until the trip ends, and never for more than a day. After that the
history shows what you call each stop, such as "gas", and where the trip started: the name of a place
you chose, or the street address TomTom finds nearest to you. That address is a TomTom result kept
with the trip, so it needs TomTom's agreement before any public release. The terms also ask for a
separate agreement before an app may give live turn-by-turn directions. Wayfinder shows the next turn
while driving (see [Driving](#driving)), so that needs TomTom's agreement before any public release
too.

To confirm that the database and every key work, run `pnpm check:setup`. It makes one small request to
each paid service.

### Your location

The Plan page asks for your location when it opens, marks it on the map and uses it as the start. Press
**Change** to start somewhere else. If you refuse, or the device cannot find it, you type a starting place.

### Driving

While driving, the browser itself works out progress, arrival times and wrong turns. Arrival times
count from the current time, so they move on even while you wait in a parked car. It sends the
position and direction to the server only to get a route: at the start, after leaving the route, and
about every five minutes for new travel times. The position is never stored. If you leave the route and
keep going, the new route goes on from there instead of turning you around.

A plan shows up to three routes past the same stops. Tap one in the list or on the map. The drive keeps
to it until you leave it, and then takes the best route. A route that would miss your deadline is not
offered. The choice only counts when you start the trip from the plan. A trip opened from the history
takes the best route at that time.

The map follows the car and turns with it. Move the map to look around, and press **Re-centre** to go
back. It also goes back by itself after ten seconds.

**Start trip** begins the drive at once. To try it at a desk, press **Simulate this drive** on the
drive screen. The simulated car can take a wrong turn, and nothing it does is saved with the trip.

At each stop the app asks you to mark it done and continue. If you just drive away, it is marked for
you. A stop that is done is never planned again, and the drive goes on from there if you close the page.

Press **Change trip** to change what is left of the trip in a sentence. Stops already visited stay as
they are, and nothing changes until you accept the new plan. In a simulated drive, the change stays
out of the saved trip.

Wayfinder follows the trip only while the page is open and in front. A phone gives a web page no
position while its screen is locked or another app is in front, so the screen stays on during a
drive. Above the next stop, the app shows the next turn and how far away it is, in TomTom's words,
such as "In 300 m, Turn left onto Queen St". From 500 m it stands out, and a phone that can vibrate
does so once. iPhones cannot vibrate for a web page. There are no spoken directions. Browsers allow
location only on `localhost` or over HTTPS.

### On your phone

For a real drive, open the app on your phone while it runs on your computer, through
[Tailscale Serve](https://tailscale.com/kb/1312/serve). Only your own devices can reach it, and it
uses HTTPS, which phones need before they share their location.

1. Install Tailscale on the computer and the phone, and sign in to the same account on both.
2. Start the app with `pnpm dev --host 127.0.0.1`. Tailscale forwards only to that address, and plain
   `pnpm dev` may listen on another one.
3. Run `tailscale serve --bg 5180`. If HTTPS is not turned on for your devices yet, it shows a link
   to turn it on.
4. On the phone, open the address it prints, such as `https://laptop.tail1234.ts.net`.

If your TomTom browser key is limited to certain domains, add the domain of this address to them,
such as `laptop.tail1234.ts.net` without `https://`, or the map stays empty. The address contains
the computer's name, which also appears in a public log of HTTPS certificates, so rename the
computer in Tailscale first if the name is private.

The computer has to stay on and awake while you drive. `tailscale serve reset` stops sharing.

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

`pnpm e2e` opens the built page in Chrome, on a desktop and a phone screen, and goes through eleven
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

## How I built it

I used Claude Code (Claude Opus 5.5) as my main coding assistant, and it wrote most of the code,
tests and documents. ChatGPT gave two independent reviews.

**What I did myself**

- Set up the outside services: Google Cloud (billing, APIs and keys), then the TomTom and Claude
  keys, and Tailscale to open the app on my iPhone.
- Tested it by hand: six problems on my laptop that the automated tests had missed, from a blank
  screen during a drive to a map that reloaded on every button, and three more on real drives with my
  iPhone. Each was fixed in its own commit.
- Reviewed the database design and set its two data rules: only one trip can be in progress, and
  expired sessions are cleaned up once a day.

**What I decided, and Claude Code built**

- The scope: capabilities A, B, I and J, so they would work reliably, with C to H as designs.
- The move from Google Maps to TomTom after Places and Routes kept answering 403, with the provider
  behind an adapter.
- The AI time limits. I considered 20–30 seconds, but in the evaluation 95% of answers came within
  5.6 seconds, and in real use within 7.5. I kept 10 seconds and added live progress updates instead.
  Later, a request with three stops timed out on its third call to the model, after 3.7 + 2.1 + 3.4
  seconds. So each call still has 10 seconds, and the whole message now has 15.
- Five fixes chosen from a grading against the brief and two independent reviews, such as keeping the
  other compromises when one route fails.
- The next-turn heads-up and the stored start address, after weighing TomTom's terms.

The full story, with the commit for each change, is in the
[engineering journey](docs/engineering-journey.md).
