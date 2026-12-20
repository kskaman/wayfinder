# Wayfinder design

Taken from three reference screens of a delivery driver's app, and extended to planning, history and
wide screens. The values live in [src/styles/index.css](src/styles/index.css), and the map colors in
[map-config.ts](src/components/map/map-config.ts) and [map-style.ts](src/components/map/map-style.ts).

## The idea

The map is the page. Everything else floats on it, and **orange is the trip**: the route, the car,
the stops already done, and the one button that moves the trip on.

## Color

| Token | Value | Used for |
| --- | --- | --- |
| `accent` | `#f05a00` | Route, car, finished stops. Never behind or as small text |
| `accent-strong` | `#ce4a00` | The "go" button and the destination |
| `accent-text` on `accent-soft` | `#b54100` on `#fdeadd` | Route updates and "In progress" |
| `me` | `#1a6dff` | Only the dot for the user's own location |
| `ink` | `#1e1e1b` | Text and ordinary buttons |
| `muted` | `#666661` | Labels and secondary text |
| `land` | `#e4f0de` | Map land, and behind the map while it loads |
| `soft`, `line` | `#f4f4f0`, `#e7e7e2` | Page background and fields, dividers |
| `good` | `#2f7d14` | On time, saved, completed |
| `danger`, `slow` | `#c0241d`, `#ea1e1e` | Late or failed, slow traffic on the map |
| `notice` | `#7a4b00` | Not certain, or not real |

Status is always written out as well, never shown by color alone.

## Type

Geist, one family. Titles are 30 px semibold, facts 18 px medium with even-width digits, body 16 px,
and labels above facts 12 px capitals with an icon.

## Layout

- **One map:** it stays loaded behind every page, and pages only change what it shows. It glides to a new
  route instead of jumping.
- **Phone:** the map fills the top 44% of the screen. The sheet overlaps it with 28 px corners and
  scrolls up over it. Pulling or pressing the handle shows more of the map. The map itself never
  changes size, so it never redraws.
- **Wide screen (from 1024 px):** the map fills the window, and the sheet becomes a 420 px panel on
  the left, only as tall as its content.
- **Top bar:** Plan and History on ordinary pages. On a trip: close, where it goes, history.

## Parts

| Part | Rule |
| --- | --- |
| Button | 48 px, fully round. At most one orange "go" button on screen |
| Stats | Three facts in a row: arrival, time, distance |
| Chip | One short status |
| Stop line | Finished stops are checked. The line is solid where driven and dashed ahead |
| Route update | Orange card in the sheet, saying what changed and the new arrival time |
| Route choice | Up to three tiles in a row: name, driving time, distance. The others are grey lines on the map, and a tap selects one |
| Map route | Orange when planned. While driving: orange behind the car, dark dashes ahead, red where slow |
| Map pins | Number matches the list, with the name beside it |
| Route times | Each route carries its driving time on the map. A label that would cover a pin is hidden |
| Your location | Blue dot that breathes, in a circle as wide as the position is uncertain. The round button glides back to it |
| Car | Orange disc with an arrow. The map turns with it, tilted, with more room ahead than behind |
| Re-centre | Appears when the driver moves the map. After 10 seconds the map goes back by itself |

## Motion

Motion shows where something went, and nothing moves only to look lively.

- The car glides along the road from one position to the next, so it never hops or cuts a corner.
- The map glides to a new view in 0.7 seconds. From far away it jumps instead, because the map in
  between is not loaded.
- With "reduce motion" switched on, the map stays flat with north up, and nothing glides or breathes.

## Left out of the reference on purpose

- **"AI route alert".** Reroutes here come from ordinary code, so the card says "Route update".
- **"Switch route" with a countdown.** The app has no second route to offer while driving.
- **Parcels, load number and copy button.** They belong to a delivery app.
