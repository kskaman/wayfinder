# Engineering journey

I built Wayfinder using Claude Code as my primary coding assistant. Claude Code generated most of
the implementation, tests and documentation. I was responsible for defining the scope, directing
development, reviewing architectural decisions, configuring external integrations, conducting manual
testing and prioritizing corrections.

The short version is in the [README](../README.md#how-i-built-it). Each fix below names its commit.

## Scope and structure

- I chose React, TypeScript and the Claude API. I already had Claude API access, and I was happy with
  React and TypeScript.
- I aimed to finish the build early, leaving time for technical review, validation, regression
  testing and presentation preparation. To fit that window, I kept the scope to four capabilities: A
  (trip-planning agent), B (constraints and optimization), I (evaluation and observability) and J
  (prompt-injection resistance). The other six, C to H, are
  documented as [designs](remaining-capabilities.md).
- Before building a feature, I checked whether the brief required it. Voice input wasn't required, so
  it stayed a design.
- I set a layered structure on both sides before any feature was built, with models, controllers and
  utils on the backend.
- The trip planner was planned before any of it was written. I specified the first endpoint: start,
  destination, stops and whether parking is needed go in, and routes, travel times and whether parking
  is available come out.

## Maps: Google first, then TomTom

I set up Google Cloud myself: billing, the Maps JavaScript, Places and Routes APIs, and a browser key
limited to localhost. Places and Routes kept answering 403 even with everything turned on. I decided to
keep Google with TomTom behind an adapter as a backup, and later to drop Google and use only TomTom. It
works without a billing account, and the adapter keeps the choice reversible.

## The database

I reviewed the database schema table by table, examining the trade-offs between opaque session tokens
and JWTs, anonymous sessions and registered accounts, and the normalization of trips and their
associated stops. One trip is one row in `trips` and, say, four rows in `trip_stops` with the same
`trip_id`.

Two rules came from me. Only one trip can be in progress, so starting another one cancels it, and so
does a day without any change. And expired users are deleted once a day instead of every hour, because
checking every hour added load for nothing.

## The AI timeout

I initially considered increasing the AI timeout to 20–30 seconds. However, the measurements showed
answers coming well within 10 seconds. In the evaluation, 95% of answers came within 5.6 seconds, and
the slowest took 7.5 seconds. In real use during development, 68 messages to December 20, 95% came
within 7.5 seconds (`pnpm ai:stats` shows this). I retained the original 10-second requirement and
proposed real-time progress updates to improve the perceived responsiveness of the application.

Later, a request with three stops timed out on its third call to the model, after 3.7 + 2.1 + 3.4
seconds. So each call to the model still has 10 seconds, and the whole message now has 15
(`ea4d11c`).

The page now shows the step the server is really on, such as "Looking up “Avalon Mall” and “gas
station”". The server sends each step as a line of the same response when it starts, so nothing is
guessed from a timer.

## Testing it by hand

The design is based on reference pictures I picked: a phone-style app built around the map. Using the
app on my laptop, I found six problems the automated tests had missed, and each became its own fix:

- Finding my location showed an error first, and then it found me. Devices often find the location a
  few seconds later, so now the app keeps listening for ten more seconds instead (`956ec0b`).
- There was no marker for where I was when the app opened. Now there's a blue dot with its accuracy
  circle (`956ec0b`, `d2ffbd7`).
- The map loaded again every time I started, stopped or opened a trip. Now one map stays loaded
  behind every page (`1c80c3e`).
- Pressing Start trip asked me to start the trip a second time (`f3398a4`).
- A trip I started at home kept going blank. It turned out that a map frame could be older than the
  movement it belonged to, which gave the map a negative margin, and a problem in the map took the
  whole page down with it (`f3398a4`).
- Only one route was shown. Now a plan shows up to three, each checked against every limit
  (`87cd700`).

I also wanted it to feel like the Google Maps app, so the car now glides along the road and the map
turns with it (`d2ffbd7`).

I looked at deploying to Vercel, Render or Supabase, and chose to run it on my laptop and open it on my
iPhone through Tailscale Serve. Phones share their location only over HTTPS, and Tailscale gives that
without putting the app on the internet. While setting it up I found that TomTom's key settings want a
bare domain, not one starting with https://, and corrected the README.

## Reviews and the fixes I chose

I had Claude Code grade the app against the brief, and got two independent reviews from ChatGPT. From
them I chose five fixes:

1. If the AI named a stop "destination", it clashed with the app's own ID for the real destination.
   The stop was left out but still reported as visited. Now the AI can't use that ID, and the
   optimizer refuses two stops with the same ID (`186ec24`).
2. When a place was chosen by hand, the browser sent the whole place back and the server trusted it,
   so a made-up place could be saved. Now the browser sends only the ID, and the server uses its own
   copy (`ade62ea`).
3. The longest-detour limit wasn't saved with the trip, so changing the trip on the road lost it.
   It's now stored in the `trips` table (`67b0b84`).
4. Every compromise needs its own route, and one failed request failed the whole plan. Now the ones
   that got a route are kept: `Promise.allSettled` instead of `Promise.all` (`0d7d18d`).
5. If someone must have accessible parking and nobody can confirm it, the app only showed a note.
   Now they have to tick that they understand before they can save, start or change the trip, and
   the server refuses it otherwise (`23d8b93`).

## Tools

- Claude Code (Claude Opus 5.5) wrote the code, tests and documents.
- ChatGPT gave two independent reviews.
- Three skills in Claude Code: Karpathy guidelines, to keep changes small and checked; Impeccable, for
  the design; and Humanizer, to keep the documents plain.
- Archify drew the four diagrams in [docs/diagrams](diagrams).
