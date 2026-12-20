# Database

PostgreSQL 17. The tables are defined in [schema.ts](../backend/src/db/schema.ts), and the SQL
migrations are in [backend/drizzle](../backend/drizzle).

There is also an [interactive version of this diagram](diagrams/database.html). GitHub shows HTML files
as code, so download it and open it in a browser.

```mermaid
erDiagram
  users ||--o{ sessions : has
  users ||--o{ trips : saves
  users ||--o{ preferences : "has (not used yet)"
  trips ||--|{ trip_stops : contains

  users {
    uuid id PK
    timestamptz created_at
  }
  sessions {
    uuid id PK
    uuid user_id FK
    text token_hash UK
    timestamptz expires_at
    timestamptz created_at
  }
  trips {
    uuid id PK
    uuid user_id FK
    trip_status status
    timestamptz arrive_by
    preference_strength arrive_by_strength
    integer max_detour_minutes
    preference_strength max_detour_strength
    uuid plan_id UK
    timestamptz created_at
    timestamptz updated_at
  }
  trip_stops {
    uuid id PK
    uuid trip_id FK
    integer position
    stop_kind kind
    text label
    text place_id
    place_source place_source
    integer visit_s
    boolean optional
    preference_strength accessible_parking
    boolean done
    float8 lat
    float8 lng
    timestamptz coordinates_expire_at
  }
  preferences {
    uuid id PK
    uuid user_id FK
    text key
    jsonb value
    preference_strength strength
    timestamptz created_at
  }
  evaluation_events {
    uuid id PK
    uuid trace_id
    text step
    evaluation_outcome outcome
    text model
    text prompt_version
    integer latency_ms
    integer input_tokens
    integer output_tokens
    numeric cost_usd
    text error_code
    timestamptz created_at
  }
```

## Tables

| Table | Purpose |
| --- | --- |
| `users` | An anonymous ID. No personal details. Deleted, with everything linked to it, when the session ends |
| `sessions` | A hash of the cookie's token. The token itself is never stored |
| `trips` | One saved trip. Status goes from `confirmed` to `active` to `completed`, and can become `cancelled` before that. A user has one `active` trip at most: starting another cancels it, and so does a day without any change. Plans that are not saved stay in memory |
| `trip_stops` | Stops in travel order. The start is position 0 and has no location. `done` is set when the driver goes on from a stop. That stop is never planned again, and the drive continues after it when the page is opened again |
| `preferences` | Ready for saved preferences, but nothing uses it yet. See [the design](remaining-capabilities.md#d-preferences-and-memory) |
| `evaluation_events` | One row for each AI call and each tool call. Not linked to a user on purpose. `trace_id` groups the steps of one message, and is the `requestId` of an error response |

## Rules the database enforces

- `plan_id` is unique. Saving the same plan twice, even at the same moment, gives one trip.
- A trip cannot have two stops at the same position, or a negative position.
- A place ID is stored together with its provider, or not at all.
- Coordinates are stored together with an expiry time, or not at all.
- Deleting a trip deletes its stops. Deleting a user deletes everything linked to them.

## Roles

| Role | Used by | May |
| --- | --- | --- |
| `wayfinder_owner` | Migrations | Change tables |
| `wayfinder_app` | The API | Read and write rows only |

How long each kind of data is kept is in the [security and privacy note](security-privacy.md#data-collected).
