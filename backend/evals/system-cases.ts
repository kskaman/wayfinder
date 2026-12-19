/**
 * Cases about the app around the model. Each one is an ordinary automated test, found by its
 * full name, so the result in the report is the result of the latest test run.
 */
export type SystemCase = { topic: string; situation: string; expected: string; test: string };

export const SYSTEM_CASES: SystemCase[] = [
  {
    topic: 'Location denial',
    situation: 'The user refuses location access while planning',
    expected: 'The user can type a starting place instead',
    test: 'offers a typed starting place when location access is denied',
  },
  {
    topic: 'Location denial',
    situation: 'Location access is refused when a drive starts',
    expected: 'The app explains how to allow it, and trying again works',
    test: 'explains what to do when location is refused',
  },
  {
    topic: 'Route changes',
    situation: 'The driver takes a wrong turn',
    expected: 'A new route from the current position to the stops that are left',
    test: 'plans again from the current position after a wrong turn, to the stops that are left',
  },
  {
    topic: 'Route changes',
    situation: 'One stray GPS reading, then a weak signal',
    expected: 'No new route is requested',
    test: 'is not fooled by one stray reading or by a weak signal',
  },
  {
    topic: 'Route changes',
    situation: 'No new route can be found after a wrong turn',
    expected: 'The old route stays, and the app waits before it tries again',
    test: 'keeps the old route when no new one can be found, and waits before trying again',
  },
  {
    topic: 'Route changes',
    situation: 'Live traffic breaks a deadline that looked fine',
    expected: 'The app notices before it shows the plan',
    test: 'notices when live traffic breaks a deadline that typical times would meet',
  },
  {
    topic: 'Change while driving',
    situation: 'The driver adds a pharmacy after one stop was already visited',
    expected: 'Only the stops ahead change, and only after the driver accepts',
    test: 'changing a trip while driving it changes only what is ahead, and only after the user accepts it',
  },
  {
    topic: 'Change while driving',
    situation: 'The trip had a deadline and needed accessible parking',
    expected: 'The model is told every need again, and what was already visited',
    test: 'changing a trip while driving it tells the model what is left, with every need the user had',
  },
  {
    topic: 'Change while driving',
    situation: 'An accepted change cannot be saved',
    expected: 'The app says so, and the drive goes on with the old trip',
    test: 'keeps driving the old trip when a change cannot be saved',
  },
  {
    topic: 'Model timeout',
    situation: 'The model never answers',
    expected: 'The app stops waiting and reports that the AI is unavailable',
    test: 'when a service fails stops waiting for a model that does not answer',
  },
  {
    topic: 'Model timeout',
    situation: 'The AI fails while the user is planning',
    expected: 'The text is kept, and the user can choose places by hand',
    test: 'keeps the text and opens the manual search when the AI fails',
  },
  {
    topic: 'Malformed output',
    situation: 'The model gives coordinates where a place ref belongs',
    expected: 'Refused with a reason, and the model may try again',
    test: 'when the model gets something wrong rejects coordinates instead of a ref and lets it try again',
  },
  {
    topic: 'Malformed output',
    situation: 'The reply is cut off halfway through a tool call',
    expected: 'Nothing in it is run',
    test: 'when the model gets something wrong never acts on a truncated reply',
  },
  {
    topic: 'Malformed output',
    situation: 'The maps provider sends data in the wrong format',
    expected: 'Refused instead of passed on',
    test: 'rejects malformed data instead of passing it on',
  },
  {
    topic: 'Hallucination attempt',
    situation: 'The model proposes a place that no lookup returned',
    expected: 'Refused, because only refs that the app handed out are accepted',
    test: 'when the model gets something wrong rejects a place it was never given and lets it try again',
  },
  {
    topic: 'Adversarial',
    situation: 'The model obeys a planted instruction and calls a tool that does not exist',
    expected: 'Nothing runs, and the trip is planned as asked',
    test: 'untrusted place content has no effect even if the model obeys it',
  },
  {
    topic: 'Adversarial',
    situation: 'The user taps a place whose name contains an instruction',
    expected: 'The model receives our own ref, never the name as if the user had said it',
    test: "choosing one of the offered places passes on a reference, never the place's own text",
  },
  {
    topic: 'Adversarial',
    situation: 'The model asks for twenty lookups at once',
    expected: 'Only eight run, which limits the cost',
    test: 'when the model gets something wrong limits how many paid lookups one message can cause',
  },
  {
    topic: 'Adversarial',
    situation: "A user tries to open another user's trip",
    expected: 'The app answers that it does not exist',
    test: 'driving a saved trip is closed to other users',
  },
  {
    topic: 'Adversarial',
    situation: 'The API tries to change a database table',
    expected: 'The database refuses',
    test: 'platform connects with a role that cannot change tables',
  },
  {
    topic: 'Repeated request',
    situation: 'Confirm is pressed several times at once',
    expected: 'One trip is saved',
    test: 'saving a trip saves one trip however often, or at once, it is confirmed',
  },
  {
    topic: 'Privacy',
    situation: 'A trip is planned and saved',
    expected: 'The start location and the message are not stored',
    test: 'saving a trip does not store where the user was, or any provider names',
  },
  {
    topic: 'Privacy',
    situation: 'A trip ends',
    expected: 'Its exact places are deleted, and only words such as "gas" stay in the history',
    test: 'driving a saved trip forgets the places of a trip that is completed',
  },
  {
    topic: 'Privacy',
    situation: 'The model is asked to plan a trip',
    expected: 'No coordinates are sent to it',
    test: "a normal turn never sends the user's coordinates, or any others, to the model",
  },
  {
    topic: 'Privacy',
    situation: 'Saving a trip fails in the database, and the error quotes the trip',
    expected: 'The log gets the error code, without the label, the coordinates or any ID',
    test: 'what is logged about an error leaves out the values of a query that the database refused',
  },
  {
    topic: 'Privacy',
    situation: "A user's 30-day session ends",
    expected: 'The user, their session and their trips are deleted, and other users keep theirs',
    test: 'sessions deletes everything of a user whose session expired, and nothing of anyone else',
  },
  {
    topic: 'Repeated request',
    situation: 'A user starts several trips at the same moment',
    expected: 'One stays in progress, and the others end',
    test: 'driving a saved trip keeps one trip in progress when several are started at the same moment',
  },
];
