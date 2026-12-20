# Designs for the capabilities that were not built

The assessment lists ten advanced capabilities. Wayfinder implements four: the planning agent (A),
constraints and optimization (B), evaluation (I) and AI security (J). **Nothing on this page is
built.** It describes how the other six would fit into the [existing design](architecture.md).

All six keep the same rule: the model reads and proposes, code checks and calculates, and the user
confirms.

## C. Voice conversation

**Flow.** Speech to text → the existing plan request → text to speech. Voice would be another way to
send the same message, so every check, limit and confirmation stays as it is.

- A speech service turns speech into text while the driver talks, and notices when they stop.
  Speaking again interrupts the app's voice at once and cancels the running request.
- The app reads a short summary built from the checked plan, such as "Pharmacy added. You still arrive
  by 4:20. Accept?" The model does not write it.
- "Yes" counts as confirmation only while a question is open. Unclear speech is repeated back instead
  of guessed, and large buttons always work.
- The microphone is off until the driver presses a button. Audio is not stored.

**Main risk.** Mishearing a place or time. The app would show the transcript, confirm every change, and
add noisy recordings to the evaluation.

## D. Preferences and memory

**Flow.** The user states a preference → the model proposes to remember it → the user confirms → it is
stored and used for later trips.

- The `preferences` table already exists, with a key, value and must/prefer strength per user. Nothing
  writes to it yet.
- Keys come from a fixed list, such as `avoid_tolls`, `fuel_type`, `accessible_parking` and
  `saved_place`. The app cannot store free-form guesses about a person, and it never works one out
  from their behaviour.
- Code picks the preferences that matter for a trip. Fuel type is sent only if the trip has a fuel
  stop.
- The conversation stays separate: it lives in memory for two hours at most, and nothing moves from there
  into preferences without the user's confirmation.
- The plan shows which were used ("Avoiding tolls, from your preferences"), with a switch to ignore one
  for this trip. A page lists all of them to edit or delete.

**Main risk.** A forgotten preference quietly changing a plan. That is why each use is shown.

## E. Arrival time as a range

**Flow.** Route time + spread → "4:12 to 4:21, most likely 4:15", and the reason for the uncertainty.

- Start with the live route time. Add a spread for distance, time of day, current delay and visit
  lengths, which are our own assumptions.
- Estimate the spread from a simulated set of trips with a fixed random seed, so anyone can reproduce
  it. Label it as a prototype trained on simulated data.
- Narrow the range during the drive by comparing expected and actual progress, which the browser
  already measures.
- Show the largest cause: "Mostly because of the 15-minute pharmacy stop".

**Check.** On simulated trips held back from the estimate, an 80% range should contain the real arrival
about 80% of the time. If it does not, the app should not show it.

## F. Disruptions

**Flow.** An event arrives → does it touch the rest of this route? → plan again → offer the alternative
with its source and effect.

- A `DisruptionProvider` adapter, like the maps adapter, with a simulated source first and TomTom's
  traffic incidents later. Each event carries its source, time and whether it is verified, simulated or
  reported by a user.
- Code decides whether an event matters: it must touch the remaining route and cost more than a few
  minutes.
- The existing optimizer plans the trip without the closed part. This needs the maps adapter to accept
  areas to avoid.
- The driver sees: "Simulated closure on Main Road. The other route arrives at 4:22 instead of 4:15.
  Switch?" Nothing changes without an answer.

**Main risk.** Too many alerts while driving. One event would give one alert.

## G. Photos and screenshots

**Flow.** Photo → vision model → typed observations → the user confirms → an ordinary trip request.

- The model fills in a schema, such as
  `{ kind: 'parking_sign', text, meaning, confidence, unreadable }`. It returns observations and never
  actions.
- The app shows the photo beside what was read and asks "Is this right?" Nothing is used before that.
- Text in a photo is untrusted, exactly like a place name. It could contain planted instructions.
- A photo never overrides map data or road rules. If they disagree, the app shows both.
- Location details are removed from the file in the browser, and photos are not stored.

**Main risk.** Misreading a sign, for example the hours on a parking sign. Those fields always need
confirmation.

## H. Local knowledge with sources

**Flow.** Question → search a small set of checked notes → answer from the passages found, with
sources → or "I don't know".

- A `knowledge_passages` table in the existing PostgreSQL database: text, source, link, date checked
  and place. PostgreSQL's text search is enough for a small collection.
- The model receives a few passages with refs, like places today, and must name the refs it used. Code
  refuses an answer that names none or one that was not sent.
- Old passages are left out or marked with their date. If nothing suitable is found, the app says so
  without calling the model.
- Retrieved text is untrusted, and the model gets no new tools because of it.

**Why first.** It could fill a real gap: whether a place has accessible parking, which TomTom does not
report. Such a note would be shown with its source and date, and never as a guarantee.
