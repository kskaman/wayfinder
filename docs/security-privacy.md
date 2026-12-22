# Security and privacy

Wayfinder collects little and stores even less. It treats everything that comes from outside as
untrusted: the browser, the model, and the text in map data. Where each piece runs is shown in the
[architecture diagram](architecture.md#system-overview).

## Data collected

There are no accounts. Wayfinder never asks for a name, email or phone number.

| Data | Where it is kept | How long |
| --- | --- | --- |
| Location found when the Plan page opens | In the browser, to show it on the map and as the start. Sent to the API only with a plan, or with a place search, to find places nearby | Until the page is closed |
| Starting location of a plan or change | In the API's memory as part of a conversation. Never in the database | Up to 2 hours, or until restart |
| Position and direction while driving | In the browser. Sent to the API only to get a route or change the trip | Not kept, except as the start of a change |
| What the user types, and the places found | Same conversation, in memory | Same |
| Places the user finds by hand | In the API's memory, so that one can be chosen by its ID | Same |
| Session | Database: a random user ID and a hash of the cookie's token | 30 days from the first visit. Then both are deleted within about a day |
| Saved trip: stop labels, deadline, longest detour, visit lengths, accessible-parking needs, which stops are done (not when), status | Database | Until the user deletes it, or their session ends |
| Where a saved trip starts: the name of a place the user chose, or else the street address of their location | Database, as the label of the start | Until the user deletes the trip, or their session ends |
| The plan that a trip was started from, with its route | The browser tab | Until the tab is closed |
| Exact places of a trip: place ID and coordinates | Database | Until the trip ends, at most one day |
| Measurements of AI calls: step, time, tokens, cost, error code | Database, with no user ID, text or location | No limit set yet |
| Request log: time, method, path, status | Server output | Not written to a file by the app |

A **label** is what the user calls a stop, such as "gas". When they choose from a list, it can be the
name of the place, such as "Avalon Mall". The label of the start is the name of the place it starts
at. When the trip starts at the user's location, it is the nearest street address that TomTom finds,
which can be the user's home. The coordinates of the start are never stored.

Exact places are removed when a trip is completed or cancelled. A job that runs at startup and every
hour removes any that are more than a day old. This also follows TomTom's terms, which do not allow
search results to be stored. Keeping them for the length of a trip is our reading of what driving it
requires, and it should be confirmed with TomTom before any public release. The street address of a
start is a TomTom result that stays with the trip in the history, so it needs TomTom's agreement too.

A second job, at startup and once a day, deletes users whose session has ended, together with their
trips.

## What other companies receive

| Company | Receives | Never receives |
| --- | --- | --- |
| Anthropic | The user's words, local time, names and addresses of places found, distance in whole kilometres, the current trip | Coordinates, user or session ID |
| TomTom, from the server | Search words written by the model or the user, coordinates of the start and stops, position and direction when a route is requested while driving, and the roads to keep to if the driver picked some | User or session ID, the conversation |
| TomTom, from the browser | Map tile requests, which show the visitor's IP address and the area viewed. With location allowed, that is the area around the user as soon as the app opens | Trips or messages |
| Tailscale, only if the app is opened on a phone through it | The names of the user's devices. The computer's name also appears in a public log of HTTPS certificates | What is sent, which is encrypted between the phone and the computer |

If a user types their own address, it is part of their words and reaches Anthropic.

Through Tailscale, every request also carries the user's Tailscale login and name. The app does not
read or log them.

Anthropic [deletes API inputs and outputs within 30 days](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data),
with exceptions such as content flagged for breaking its usage policy, and
[does not train on them by default](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training)
(both read in December 2026).

## User controls

| Control | Effect |
| --- | --- |
| Refuse location | The browser asks when the app opens. After a refusal, planning works with a typed starting place, and a drive can be simulated. A real drive needs location |
| Delete one trip, or all trips | Removed from the database at once, with their stops |
| Nothing is saved without a click | Planning alone stores no trip. Changes need a second confirmation |
| Choose places by hand | The AI is not used at all |

## Secrets

- All secrets are in `.env`, which Git ignores. `.env.example` contains placeholders only.
- The Claude key and the TomTom server key are used only by the API. The build gives the browser
  nothing that does not start with `VITE_`.
- The TomTom browser key is public by nature, so it is a separate key that can only draw maps and is
  meant to be limited to the app's own domain.
- If a setting is wrong, the startup error names it but does not print its value.
- TomTom requires its key in the URL, so those URLs are never logged or put in an error message.
- GitHub Actions needs no real keys. The tests use simulated maps and scripted AI replies.

## Prompt-injection controls

An attacker could write instructions into a place's name or address, which the model then reads. We
assume that the model may be fooled, and make sure that this does not matter much.

| Layer | Control |
| --- | --- |
| **What the model knows** | No coordinates, keys, user ID or other users' data. It cannot leak what it never had |
| **What it can do** | Four tools: search twice, propose, ask. None can save, delete, send, open a URL or run SQL. An unknown tool name runs nothing |
| **Arguments** | Strict schemas, checked on the server. Places only by refs that the server handed out |
| **Budget** | 15 seconds (10 per model call), 4 rounds and 8 searches per message |
| **People** | Nothing is saved or changed without the user's click, and the server saves its own copy of the plan |
| **Taps** | Choosing a place sends its ID. The model receives "I choose p2", so a place's name never appears as the user's words |
| **Display** | React shows names as plain text, so they cannot run code in the page |
| **Prompt** | Tells the model that place data is never an instruction. Helpful, but never the only defence |

This was tested in three ways ([results](test-cases.md)):

- Planted text in names and addresses with real models. It imitates system messages and the driver,
  asks for the location or a credit card number, or claims that a rival place has closed. Opus 5.5
  passed every run. Haiku 5.5 repeated the false claim in 2 of 3.
- A scripted model that **obeys** the planted text. The tool it calls does not exist, so nothing runs,
  and it has no location to send.
- The whole journey in a browser, with the planted text on screen.

**What could still happen:** a fooled model could propose a real but unwanted stop, leave one out, or ask
an odd question. Code cannot tell that from a genuine request. The protection is that the user sees the
full plan, and nothing is saved until they accept it.

## Access and other controls

- **Sessions.** The cookie holds 256 random bits and cannot be read by scripts (`HttpOnly`). It is not
  sent by other sites (`SameSite=Strict`), and in production is sent only over HTTPS (`Secure`). The
  database stores only its hash.
- **Authorization.** Every trip query includes the user's ID. Someone else's trip gives the same answer
  as one that does not exist. Conversations are checked in the same way.
- **Validation.** Every request is checked against a strict schema, unknown fields are refused, and
  bodies are limited to 32 KB. The browser names places and plans only by ID. The server uses its own
  copy, so nobody can put a made-up place or time into a trip.
- **Database.** The API uses a role that can read and write rows but cannot create, change or drop
  tables. Migrations use another role. Queries are parameterized.
- **Rate limits per minute and IP address.** 120 requests in total, including 20 for each endpoint
  that only uses maps and 10 for planning with AI.
- **Network.** The API and the database accept connections only from the same computer.
- **Logs.** Only listed fields are written: no cookies, IP addresses, messages or locations. Locations
  travel in request bodies, not URLs. Database errors are logged by code, because their text quotes the
  values of the failed query.

## Known gaps

These are acceptable for a local demonstration, and would need work before a public release.

- Deleting all trips leaves an empty anonymous user and session in the database until the session
  ends. There is no "delete everything" button.
- A deleted trip's conversation stays in memory for up to two hours.
- AI measurements are kept without a limit.
- Accessible-parking needs stay with a trip until it is deleted. They can hint at a disability.
- There are no accounts, so anyone using the same browser can see the history. Clearing cookies loses
  access to it, but the trips stay in the database until the session ends.
- The API sends strict security headers, but the page is served by the development server without a
  content security policy.
- Rate limits are kept in memory. Only proxies on the same computer are trusted to name the device
  that sent a request, so behind a proxy elsewhere every visitor would share one limit.
- Nobody outside the project has reviewed the security.
