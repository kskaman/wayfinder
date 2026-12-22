# API

A REST API under `/api/v1` that sends and receives JSON. The examples are real responses from the app
with simulated maps. Long lists are cut short and marked with `…`.

## Authentication

- There are no accounts. `POST /sessions` creates an anonymous user and sets the cookie
  `wayfinder_session` (`HttpOnly`, `SameSite=Strict`, 30 days, `Secure` in production).
- Every endpoint needs that cookie, except `/health` and `/sessions`.
- The API assumes that the page and API share one address, so it allows no requests from other sites.
- Holding the cookie is the only proof of identity. Anyone who uses the same browser is the same user.

## Endpoints

| Method and path | Purpose | Success |
| --- | --- | --- |
| `GET /health` | Checks the API and database | 200, or 503 if the database is down |
| `POST /sessions` | Starts a session, or returns the current one | 201 new, 200 existing |
| `POST /places/search` | Searches for places | 200 |
| `POST /directions` | Route through one to five stops in a fixed order | 200 |
| `POST /plans` | Plans or changes a trip from a sentence | 200 |
| `POST /plans/manual` | Plans from places chosen by hand, without AI | 200 |
| `POST /trips` | Saves a plan the user accepted | 201 |
| `GET /trips` | The latest 50 trips | 200 |
| `GET /trips/:tripId` | One trip, with what is needed to drive it | 200 |
| `PATCH /trips/:tripId` | Starts, completes or cancels a trip | 200 |
| `PUT /trips/:tripId/plan` | Accepts a change to a trip being driven | 200 |
| `PUT /trips/:tripId/progress` | Marks stops as done while driving | 200 |
| `DELETE /trips/:tripId` | Deletes one trip | 204 |
| `DELETE /trips` | Deletes all trips of this user | 204 |

Searches, routes and plans use `POST` so that locations and messages stay out of URLs and logs.

## Errors

Every error has the same shape. `message` is safe to show to the user, and `requestId` finds the request
in the log.

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Some of the information sent was not valid.",
    "details": [
      { "path": "start.lat", "message": "Too big: expected number to be <=90" },
      { "path": "timeZone", "message": "Unknown time zone" }
    ]
  },
  "requestId": "156c29bf-6a1c-4bfc-bdc6-dc111bcce08b"
}
```

| Code | Status | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | The request does not match its schema. `details` says where, if it could be read |
| `UNAUTHENTICATED` | 401 | No valid session |
| `NOT_FOUND` | 404 | Missing, expired, or it belongs to someone else |
| `CONFLICT` | 409 | Not possible in the trip's current status, or the user has to accept something first |
| `NO_ROUTE` | 422 | No road connects the places |
| `RATE_LIMITED` | 429 | Too many requests |
| `MAPS_UNAVAILABLE` | 503 | The maps provider failed |
| `AI_UNAVAILABLE` | 503 | The AI failed, one call took over 10 seconds, the message took over 15, or the AI is switched off. Plan by hand instead |
| `INTERNAL_ERROR` | 500 | Unexpected failure |

**Validation.** The schemas are in [shared/src](../shared/src) and are the same ones the web page uses.
Unknown fields are refused, and a body can be at most 32 KB.

**Rate limits per minute and IP address.** 120 requests in total. Within that, 20 for `/places`, 20 for
`/directions`, 20 for `/plans/manual` and 10 for `/plans`. The `RateLimit` header shows what is left.

**Repeating a request.** Saving a plan, accepting a change and setting a status can be repeated safely.
Saving the same plan again returns the trip that was already saved, as it is now. This also holds after
the trip was changed on the road: a late repeat never saves a second trip or undoes a later change.

## Sessions

```http
POST /api/v1/sessions
```

```json
{ "userId": "327cfb18-8ba8-4ab1-8332-af4e6ef25fec", "expiresAt": "2027-01-17T23:15:54.217Z" }
```

## Places

```http
POST /api/v1/places/search
```

```json
{ "query": "coffee", "near": { "lat": 47.5615, "lng": -52.7126 } }
```

`query` is 2 to 200 characters. `near` is optional.

```json
{
  "source": "simulated",
  "places": [
    {
      "placeId": "simulated:coffee-1",
      "name": "Sample Coffee House",
      "address": "Simulated address",
      "location": { "lat": 47.563, "lng": -52.712 },
      "kind": "business",
      "openPeriods": null,
      "wheelchairAccessibleParking": true
    }
  ]
}
```

`source` is `simulated` or `tomtom`. `null` always means "the provider does not say", never "no".

## Directions

```http
POST /api/v1/directions
```

```json
{
  "origin": { "lat": 47.5615, "lng": -52.7126 },
  "stops": [{ "lat": 47.563, "lng": -52.712 }]
}
```

```json
{
  "source": "simulated",
  "route": {
    "distanceM": 225,
    "durationS": 20,
    "legs": [{ "distanceM": 225, "durationS": 20 }],
    "path": [{ "lat": 47.5615, "lng": -52.7126 }, { "lat": 47.563, "lng": -52.712 }],
    "traffic": null
  }
}
```

With TomTom, `traffic` holds the delay in seconds and the slow parts of the path.

To keep to roads that the driver picked, add `roads`: one line of 2 to 100 points for each stop, taken
from the `path` of an earlier route. The answer follows them with current travel times, even if other
roads are faster.

While driving, `headingDeg` says which way the car is going, from 0 to 359 degrees clockwise from north.
The route then goes on in that direction instead of beginning with a U-turn. It has no effect together
with `roads`, which already say where to go.

## Plans

### From a sentence

```http
POST /api/v1/plans
```

```json
{
  "start": { "lat": 47.5615, "lng": -52.7126 },
  "timeZone": "America/St_Johns",
  "message": "Take me to the mall and stop for gas."
}
```

| Field | Rule |
| --- | --- |
| `start`, `timeZone` | Required. The time zone gives "4:30 pm" its meaning |
| `message` | 2 to 500 characters. Send either this or `chosenPlaceId` |
| `chosenPlaceId` | The place the user tapped after a question |
| `conversationId` | Continues a conversation: an answer or a change |
| `drive` | Starts a change to a trip being driven. See below |

The answer has one of three outcomes.

**`question`**: more information is needed.

```json
{
  "outcome": "question",
  "conversationId": "2a29f383-fec7-4d6f-b7fa-08ebf0807791",
  "source": "simulated",
  "question": "Which mall do you want to go to?",
  "options": [
    { "placeId": "simulated:mall-north", "name": "Sample Mall North", "…": "…" },
    { "placeId": "simulated:mall-south", "name": "Sample Mall South", "…": "…" }
  ]
}
```

**`planned`**: a plan that breaks no must. This one follows from sending `conversationId` and
`"chosenPlaceId": "simulated:mall-north"`.

```json
{
  "outcome": "planned",
  "conversationId": "2a29f383-fec7-4d6f-b7fa-08ebf0807791",
  "source": "simulated",
  "startPlace": null,
  "departAt": "2026-12-18T23:15:57.547Z",
  "arriveBy": null,
  "optionsCompared": 2,
  "cannotVerify": [],
  "options": [
    {
      "planId": "7004a557-f525-4276-9596-bb6eacbd5a78",
      "itinerary": {
        "stops": [
          {
            "label": "gas",
            "place": { "placeId": "simulated:fuel-1", "name": "Sample Fuel Stop", "…": "…" },
            "arriveAt": "2026-12-18T23:18:21.547Z",
            "leaveAt": "2026-12-18T23:28:21.547Z",
            "visitAssumed": true
          },
          {
            "label": "Sample Mall North",
            "place": { "placeId": "simulated:mall-north", "name": "Sample Mall North", "…": "…" },
            "arriveAt": "2026-12-18T23:31:47.547Z",
            "leaveAt": "2026-12-18T23:31:47.547Z",
            "visitAssumed": false
          }
        ],
        "drivingS": 350,
        "distanceM": 3852,
        "checks": [
          { "constraint": "visit", "strength": "must", "status": "met", "stopLabel": "gas" },
          {
            "constraint": "opening_hours",
            "strength": "must",
            "status": "not_confirmed",
            "stopLabel": "gas"
          }
        ]
      },
      "route": { "distanceM": 3852, "durationS": 350, "…": "…" }
    }
  ],
  "runnerUp": null
}
```

- `options` starts with the best route. Up to two more have the same stops by other roads, each with its
  own times and `planId`. A road that would break a must is left out.
- `checks` says how each limit turned out: `met`, `not_confirmed` or `not_met`.
- `startPlace` is where the trip starts when the user named a place, such as "from the airport". It is
  `null` when the trip starts at `start`.
- `cannotVerify` lists wishes that no data can confirm, such as "quiet".
- `visitAssumed` marks visit lengths that are our own estimate.
- `runnerUp` is the second-best plan and how much later it arrives.

**`conflict`**: every plan breaks at least one must. Up to three options show what each one gives up.
After "Add a pharmacy and coffee and I must be there in 20 minutes", the first option keeps every stop
and arrives 21 minutes late:

```json
{
  "outcome": "conflict",
  "arriveBy": "2026-12-18T23:36:01.449Z",
  "optionsCompared": 27,
  "options": [
    {
      "planId": "35444629-b0bb-4137-a2a0-ef556ad4aefc",
      "itinerary": {
        "checks": [
          { "constraint": "arrive_by", "strength": "must", "status": "not_met", "overByS": 1287 },
          "…"
        ],
        "…": "…"
      },
      "…": "…"
    },
    "…"
  ],
  "…": "…"
}
```

### Seeing each step

Planning takes a few seconds. With `Accept: application/x-ndjson` the answer is one JSON value per line,
sent while the server works. The web page uses this to say what is happening.

```json
{ "type": "progress", "progress": { "step": "understanding" } }
{ "type": "progress", "progress": { "step": "looking_up", "queries": ["Avalon Mall", "gas station"] } }
{ "type": "progress", "progress": { "step": "choosing" } }
{ "type": "progress", "progress": { "step": "comparing_routes" } }
{ "type": "done", "response": { "outcome": "planned", "…": "…" } }
```

If planning fails after the first step, the status code is already `200`. The last line is then
`{ "type": "error", … }` with the usual `error` and `requestId`. A request that fails before the first
step gets its ordinary status code.

### A change while driving

The same endpoint, with the trip and the stops already visited. Only the stops ahead can change, and the
saved trip stays the same until the user accepts. A stop that is marked as done is never planned again,
even if `visitedPlaceIds` leaves it out.

```json
{
  "start": { "lat": 47.5615, "lng": -52.7126 },
  "timeZone": "America/St_Johns",
  "message": "Add a pharmacy after the gas station, but keep my arrival deadline.",
  "drive": { "tripId": "aca052b2-1995-4003-b7a5-58774a0a3083", "visitedPlaceIds": [] }
}
```

To accept the plan, send `PUT /trips/:tripId/plan` with the same fields as when [saving a trip](#trips).
If one of the stops it replaces was marked as done in the meantime, the answer is `409`.

The driver agreed to the deadline of the saved trip. If the plan would make it later, or drop it, the
driver has to accept that first. The request then also needs `"acceptsNewDeadline": true`. Without it
the answer is `409`. An earlier deadline needs nothing, because the plan is checked against it anyway.

### By hand

`POST /plans/manual` takes a `destination` and up to four `stops`:

```json
{
  "start": { "lat": 47.5615, "lng": -52.7126 },
  "destination": { "label": "mall", "placeId": "simulated:mall-north" },
  "stops": [{ "label": "gas", "placeId": "simulated:fuel-1" }]
}
```

`placeId` names a place that the same user found with `/places/search` in the last two hours. The server
uses its own copy of that place, and answers `404` for any other ID. The answer has the same shape as
above.

## Trips

```http
POST /api/v1/trips
```

```json
{
  "conversationId": "974fcad3-f452-4593-a805-f740495a41c3",
  "planId": "e9d4f8d1-6647-41b5-84be-4a323766bd62"
}
```

Only the IDs are sent. The server saves its own copy of the plan, so the browser cannot change places or
times on the way. Only a plan from the latest answer can be saved.

If accessible parking is a `must` in the plan and its check says `not_confirmed`, the user has to accept
that first. The request then also needs `"acceptsUnconfirmed": true`. Without it the answer is `409`.

If the user chose where the trip starts, the request also carries its name, such as
`"startLabel": "Avalon Mall"`, up to 200 characters. A start named in the message keeps the name of its
place. Otherwise the server asks the maps provider for the street address of the start and saves that,
or `"Your location"` if none is found. The coordinates of the start are never saved.

```json
{
  "id": "aca052b2-1995-4003-b7a5-58774a0a3083",
  "status": "confirmed",
  "arriveBy": null,
  "createdAt": "2026-12-18T23:16:07.097Z",
  "stops": [
    {
      "position": 0,
      "kind": "origin",
      "label": "Simulated address",
      "placeId": null,
      "placeSource": null,
      "done": false
    },
    {
      "position": 1,
      "kind": "waypoint",
      "label": "gas",
      "placeId": "simulated:fuel-1",
      "placeSource": "simulated",
      "done": false
    },
    {
      "position": 2,
      "kind": "destination",
      "label": "coffee",
      "placeId": "simulated:coffee-1",
      "placeSource": "simulated",
      "done": false
    }
  ]
}
```

`GET /trips` returns `{ "trips": [ … ] }` in this form. `GET /trips/:tripId` adds `location` and `visitS`
to each stop. `location` is `null` for the start, and for every stop once the trip has ended or a day has
passed.

```http
PATCH /api/v1/trips/aca052b2-1995-4003-b7a5-58774a0a3083
```

```json
{ "status": "active" }
```

| New status | Allowed from |
| --- | --- |
| `active` | `confirmed` |
| `completed` | `active` |
| `cancelled` | `confirmed`, `active` |

Starting a trip cancels any other trip the user had in progress, and a trip left in progress for a day
is cancelled too. Completing or cancelling a trip also deletes its exact places. Any other change is refused:

```json
{
  "error": {
    "code": "CONFLICT",
    "message": "This trip is already completed. Plan a new one instead."
  },
  "requestId": "c059f6d8-9910-473a-b0ae-c74c653c32b2"
}
```

### Stops that are done

```http
PUT /api/v1/trips/aca052b2-1995-4003-b7a5-58774a0a3083/progress
```

```json
{ "stopsDone": 1 }
```

Marks the first stops after the start as `done`, up to this number, and returns the trip. Sending it
again changes nothing, and a lower number never unmarks a stop. It works only while the trip is
`active`. The destination is never marked, because arriving there completes the trip.
