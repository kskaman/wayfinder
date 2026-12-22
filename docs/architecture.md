# Architecture and AI design

Wayfinder turns a sentence such as "Take me to the mall, stop for fuel, and get me there before
4:30" into a checked, multi-stop route. The whole design follows one rule: the model only proposes,
and ordinary code decides, calculates and saves.

The model reads the request and picks from real search results. It never supplies a coordinate, a
travel time or an arrival time, and nothing is saved until the user presses a button.

Interactive versions of the diagrams are in [docs/diagrams](diagrams): the system, planning a trip,
driving with rerouting, and the database. GitHub shows HTML files as code, so download them and open them in a browser.

Related documents: [security and privacy](security-privacy.md), [API](api.md),
[database](database.md), [test cases and results](test-cases.md),
[designs for the capabilities that were not built](remaining-capabilities.md).

## System overview

```mermaid
flowchart LR
  subgraph device["User's device (untrusted)"]
    UI["React app<br/>map, plan, drive screens"]
    Drive["Drive session<br/>progress, ETA, wrong turns"]
    UI --- Drive
  end

  subgraph server["Wayfinder API (trusted)"]
    Guard["Session, rate limits,<br/>request validation"]
    Plans["Plan service<br/>conversations, confirmation"]
    Agent["Trip agent<br/>tool allow-list, limits,<br/>argument checks"]
    Optimizer["Trip planner and optimizer<br/>plain arithmetic"]
    Trips["Trip service"]
    Adapters["Provider adapters<br/>check every response"]
    Guard --> Plans
    Guard --> Trips
    Plans --> Agent
    Plans --> Optimizer
    Plans --> Trips
    Agent --> Adapters
    Optimizer --> Adapters
  end

  DB[("PostgreSQL<br/>restricted role")]

  subgraph outside["Outside services (untrusted output)"]
    Claude["Claude API"]
    TomTom["TomTom<br/>search, routes, travel times"]
  end

  Tiles["TomTom map tiles"]

  UI -- "requests + session cookie" --> Guard
  Trips --> DB
  Adapters -- "words, place names, refs<br/>never coordinates" --> Claude
  Adapters -- "search words, coordinates" --> TomTom
  UI -- "browser key, tiles only" --> Tiles
```

Each outlined group is a trust boundary. Anything that crosses into the API is checked against a schema first:
requests from the browser, tool calls from the model, and responses from TomTom.

In development the page and API run on one computer over `http://localhost`. A phone can open them
over HTTPS through Tailscale Serve, which only the user's own devices can reach.

## From a sentence to a saved trip

```mermaid
sequenceDiagram
  actor User
  participant API as Plan service
  participant Agent as Trip agent
  participant Claude
  participant Maps as TomTom
  participant Planner as Optimizer
  participant DB as PostgreSQL

  User->>API: "The mall, gas on the way, by 4:30"
  API->>Agent: message, local time, current trip
  Agent->>Claude: prompt, four tools
  Claude-->>Agent: geocode_place, search_nearby_places
  Agent->>Agent: check names, arguments, limits
  Agent->>Maps: searches, at the same time
  Maps-->>Agent: places
  Agent-->>Claude: p1, p2, ... with names and distances
  alt Two malls match
    Claude-->>Agent: ask_user("Which mall?", p1, p2)
    Agent-->>User: question with real places to tap
  else Clear enough
    Claude-->>Agent: propose_trip(refs, limits)
    Agent->>Agent: every ref must exist
    API->>Maps: travel times between all places
    API->>Planner: try every choice and order
    Planner-->>API: best plan, or a conflict with options
    API->>Maps: real route with current traffic
    API->>API: check every limit again
    API-->>User: plan, reasons, anything unconfirmed
    User->>API: Save trip
    API->>DB: the plan the server kept, saved once
  end
```

A change works the same way. The current trip goes back to the model, which proposes the whole trip
again with only that change. While driving, stops already visited are locked, and the saved trip
changes only after the driver accepts. The model is told to keep the deadline, but the server does not
rely on that: a change that makes the deadline later, or drops it, needs its own tick from the driver.

At each stop the app asks the driver to mark it done. That is stored with the stop, so the server leaves
it out of every later change, and refuses a change that was planned before the stop was done.

## The AI layer

### Model and provider

Claude Opus 5.5 (`claude-opus-5-5`) through Anthropic's API. The model was chosen by measurement, with
31 cases run three times on each model:

| Model | Passed | Time per message (middle / 95%) | Cost per case |
| --- | --- | --- | --- |
| **Opus 5.5** | **93 of 93** | 3.8 s / 5.6 s | $0.0133 |
| Sonnet 5.5 | 89 of 93 | 3.3 s / 4.7 s | $0.0067 |
| Haiku 5.5 | 87 of 93 | 3.1 s / 6.7 s | $0.0005 |

The cheaper models mostly failed by quietly changing a need into a wish or losing a stop order. In a
trip planner those mistakes look like good answers, so the extra cent is worth it.

All Claude code is in one adapter behind the `AiProvider` interface
([ai-provider.ts](../backend/src/providers/ai/ai-provider.ts)). `CLAUDE_MODEL` changes the model
without a code change, and tests replace the adapter with scripted replies.

### Model parameters

| Setting | Value | Why |
| --- | --- | --- |
| Effort | `low` | The job is short. Higher levels add waiting time, and `low` passed every case |
| Thinking | Model default (adaptive) | Opus 5.5 does not allow it to be turned off |
| Temperature | Not set | Opus 5.5 does not accept it. Consistency comes from schemas and repeated evaluation |
| Output limit | 4,000 tokens | A reply that is cut off is thrown away, never half used |
| Tools | `strict: true` | Claude has to follow the schema. The server checks it again anyway |
| Streaming | Off | A tool call is useful only when complete |
| Prompt cache | Tools and instructions (2,961 tokens) | Never change, so repeats cost 5% of the normal price |
| Retries | 1, for a busy server | Counts towards the same 10 seconds for the call |

### Prompt strategy

The prompt is in [prompt.ts](../backend/src/agent/prompt.ts) and has a version (`plan-trip-v1`) that
is recorded with every call, so results can be compared between versions.

- **A narrow job.** "You only understand the request and pick suitable places." Routes, times and
  order belong to the app.
- **Always end with a tool.** The reply is `propose_trip` or `ask_user`, never free text.
- **When to ask, and when not to.** Ask if the destination could be several places. Do not ask if one
  clearly matches.
- **Must or prefer.** "Before 4:30" is a must. "If possible" is a wish.
- **Copy, never calculate.** "In 20 minutes" stays 20 minutes. The server works out the clock time.
- **Admit gaps.** A wish that no data can confirm, such as "quiet", goes in `cannotVerify` and is
  shown to the user as such.
- **Separate data from instructions.** The driver's words and the app's data arrive in separate,
  labelled sections, and the prompt says that place data is never an instruction. This helps, but
  safety does not depend on it. See [prompt-injection controls](security-privacy.md#prompt-injection-controls).

The only context sent is the local time, up to six earlier messages, the places found so far, and the
current trip.

### Tools

The model has four tools ([tools.ts](../backend/src/agent/tools.ts)). Two look things up and two finish
the turn. None can save, delete, send, open a URL or run a query.

| Tool | Input | What the server does |
| --- | --- | --- |
| `geocode_place` | `query`, `role` (start, stop, destination) | Searches for a named place or address |
| `search_nearby_places` | `query`, `near` (start, destination, on the way) | Searches for a kind of place |
| `propose_trip` | The typed trip below | Checks it, then plans it |
| `ask_user` | `question`, `optionRefs` | Shows the question with up to five places |

The brief also names `compute_route`, `estimate_stop_duration` and `save_trip`. In Wayfinder these are
**server steps, not model tools**. They always run after a valid proposal, or after the user's click
in the case of saving, so there is no decision for a model to get wrong.

### Structured schemas

The typed trip that `propose_trip` must match, shortened:

```ts
{
  startRef: 'p4' | null,                  // null: the user's own location
  destination: { ref, label, accessibleParking: 'must' | 'prefer' | 'none' },
  stops: [{                               // up to 4
    id, label,
    category: 'fuel' | 'coffee' | 'pharmacy' | 'other',
    refs: ['p1', 'p2'],                   // suitable places. The optimizer picks one
    optional, visitMinutes, accessibleParking,
  }],
  order: [{ before, after, strength: 'must' | 'prefer' }],
  arriveBy: { time: '16:30' | null, minutesFromNow: 20 | null, strength } | null,
  maxDetour: { minutes, strength } | null,
  cannotVerify: ['quiet'],
}
```

A **ref** such as `p1` is a name the server gives to a place it found. The model sees the ref, name,
address and distance from the start, and must answer with refs. An invented place has no ref, so it is
refused before anything is planned.

Zod schemas define all of this once. They produce the schema Claude receives, the check on the server,
and the TypeScript types. The API's own schemas, in [shared/src](../shared/src), are used by both the
server and the web page.

### Limits

| Limit | Value |
| --- | --- |
| One call to the model | 10 seconds |
| Whole AI turn, lookups included | 15 seconds. Comparing routes comes after it, and each call to TomTom has 5 seconds |
| Rounds with the model | 4 |
| Place searches | 8 |
| A refused tool call | The reason goes back to the model, which can try again within the limits above |
| Rounds in a row where every lookup fails | 2, then maps count as down |

### What the user sees meanwhile

The page shows the step the server is really on: "Understanding your request", "Looking up “Avalon
Mall” and “gas station”", "Choosing the places", "Comparing routes and traffic". The server sends each
step as a line of the same response when it starts, so nothing is guessed from a timer.

The brief asks for an AI timeout of 10 seconds with a fallback to choosing places by hand. Each call to
the model stops after 10 seconds, and the whole turn, lookups included, after 15. In the evaluation, 95%
of answers came within 5.6 seconds and the slowest took 7.5. In real use during development, 95% came
within 7.5 seconds. But a request with three stops needs three calls of about 3.5 seconds each, and one
was cut off at 10 seconds while writing the trip, so the turn has 5 seconds more than one call. A longer
wait, such as 20 or 30 seconds, would save very few requests. See [speed and cost](#speed-and-cost).

## Choosing the route

The optimizer ([optimizer.ts](../backend/src/planning/optimizer.ts)) contains no AI and makes no
network calls. It receives candidate places and a table of travel times, and then:

1. Tries every choice of place, in every order, including leaving stops out.
2. Checks each plan for stop order, arrival time, detour, accessible parking, opening hours and
   length of visits.
3. Keeps the plans that break no must, and picks the one with the shortest total time. A missed wish
   counts as 10 extra minutes, and something unconfirmed as 5.
4. If every plan breaks a must, offers up to three compromises, such as "arrive 12 minutes late" or
   "skip the coffee".

The table uses current traffic. Only when places are more than 350 km apart does it hold typical times,
because TomTom does not promise live ones for a larger area. Either way, the winner gets a real route,
and every limit is checked again. If the route breaks one, the trip is planned once more with slower
times. Compromises get real routes too, and one that turns out to fit becomes the plan.

The explanations on screen are built from these results, not written by the model.

## Live driving

The browser measures progress along the route, notices arrivals and calculates new arrival times. It
asks the server for a route only at the start, after leaving the route (three readings in a row more
than 40 m away), after a change, and about every five minutes for new traffic. The position is not
stored. Arrival times count from the current time, not from the last position: a parked phone may
report nothing new for minutes, but the deadline still comes closer.

A request for a route also says which way the car is going, worked out from its last 20 m or more.
Without that, TomTom takes the shortest way, and after a wrong turn that often begins with a U-turn. In
a check on six points of a real road, every route began with a U-turn before and none did after.

A phone can stop reporting its position without an error. This happened on a real drive, after a wait
in a parked car. After 15 seconds of silence, and whenever the page comes back into view, the app
starts listening again.

If the driver picked another road than the best one, the drive keeps to it. Each request for new times
sends those roads along, and TomTom calculates the same route again in current traffic. Leaving them
gives them up: from then on the drive takes the best route.

A simulated drive, labelled as simulated and 10 times faster, shows the same behaviour at a desk.

## Data sources

| Source | What it supplies | How it is labelled |
| --- | --- | --- |
| TomTom | Places, routes, travel times, traffic delay | "© TomTom" |
| Simulated provider | Made-up places and straight-line routes, for running without keys | "Simulated data: these places are not real" |
| Our own assumptions | Visit lengths: 10 minutes for fuel or coffee, 15 for others | "Our estimate" |
| Nobody | For example "quiet", or parking that TomTom does not report | "Not confirmed" |

## When something fails

| Failure | What the user sees |
| --- | --- |
| The model is slow, down, or gives unusable answers | After 10 seconds for one call, or 15 for the message: their text is kept, and they choose places by hand. The rest of the app does not need AI |
| One lookup fails | Nothing. The model tries again |
| Maps are down | A clear message. Their text is kept, and the same request works later |
| One of the compromises gets no route | The others. A message only if no route is left |
| Location refused | They type a starting place |
| No new route while driving | The old route stays, with a message. Retries are at least 10 seconds apart |
| A change cannot be saved | A message, and the drive goes on with the old trip |
| Save pressed twice, or a lost reply | One trip is saved |
| An old save or accept repeated after a change on the road | The trip stays as it is now |

Each row has an automated test. See [test cases](test-cases.md).

## Speed and cost

| Measured | Time (middle / 95%) | Cost |
| --- | --- | --- |
| Evaluation, 105 messages, made-up maps | 3.8 s / 5.6 s | $0.013 per case |
| Real use during development, 68 messages to December 20, AI only (`pnpm ai:stats`) | 4.3 s / 7.5 s | $0.023 per message |
| One place search at TomTom | 0.3 s / 0.6–0.8 s | Free plan |

- Real use costs more for two reasons. Claude's cache lasts about five minutes, so a single request
  often pays full price, and some of these messages were sent before the cache was added.
- A message usually takes two calls: one to look places up, one to propose.
- 2 of 129 real calls hit the time limit.
- Claude prepares a new tool schema on first use. This took 11.2 s before the server warmed it up at
  start, and 1.4 s after.
- A plan usually uses two or three TomTom searches, one travel-time table and one route. The free plan
  includes 2,500 searches and 2,500 tables a month.

`pnpm ai:stats` prints these numbers from the `evaluation_events` table. All of them come from one
computer in December 2026, so they are observations and not a guarantee.

## Key decisions

| Decision | Alternative | Why |
| --- | --- | --- |
| Our own small agent loop | An agent framework | About 300 lines make every limit and check visible and testable |
| Refs instead of names or coordinates | Checking the model's text afterwards | Invented places become impossible to accept, and the location stays private |
| Try every combination | A faster approximate method | With few places it takes no noticeable time, and the answer is the best of the places compared |
| Saving and routing outside the model | More tools | Planted text cannot trigger an action that does not exist |
| Other roads checked like the first | Only drawing them on the map | Each has its own arrival time, so one that breaks a deadline is never offered |
| TomTom | Google Maps | Works without a billing account. The adapter keeps the choice reversible |
| Conversations in memory | A database table | They hold the user's words and location, so they should not outlive the visit |
| Anonymous sessions | Accounts | Nothing in the app needs a name or email |

## Known weaknesses

**AI**

- 31 cases are a small sample, written by one author. A perfect score does not mean the model is never
  wrong. They also do not cover changes while driving, which were only tested with scripted replies and
  by hand.
- Planted text can still be displayed, because it is part of a place's name. It appears as plain text.
- `ask_user` contains the model's own words, so a question could be wrong or misleading. It cannot
  change a trip.

**Planning**

- To limit cost, a plan compares at most four candidate places in total. They are chosen by
  straight-line distance, so a slightly better place can be missed.
- When places are more than 350 km apart, they are compared with typical travel times. The plan is still
  checked against current traffic, but a better choice can be missed.
- Budget, fuel or charging type, and choosing between fastest, fewest stops or scenic are not
  supported.
- Only trips that start now, with up to four stops before the destination.
- A very long drive, such as to another province, is planned without a special warning. The travel time
  is shown before the user saves the trip.
- TomTom does not report accessible parking, and has opening hours for some cities only. These often
  show as "not confirmed". A place is refused only if the provider says no, because otherwise nobody who
  needs accessible parking could plan a trip. Instead, they have to accept that it is not confirmed
  before the trip can be saved or changed.
- On the road, the longest detour counts from where the driver is, because the coordinates of the
  start are not stored.

**Driving**

- Tested with simulated drives, browser tests and a few real drives on one phone. That is far from
  wide testing in moving cars.
- No voice or spoken directions. The next turn is shown as text, from the instructions that come with
  TomTom's route. TomTom's terms require a separate agreement for turn-by-turn directions, so this
  needs one before any public release. The app follows the trip only while the page is open.

**Running it**

- Built to run on one computer. Conversations, places found by hand and rate limits are in memory, so
  they are lost on restart, and several servers would need a shared store.
- There is no production hosting setup.
- On a phone, a page opened through `pnpm dev` reloads when its link to the development server drops,
  for example when the screen locks. The drive goes on from the saved trip. Serving the built page
  would avoid this.
