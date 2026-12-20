import { execSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AI_TURN_TIMEOUT_MS } from '../src/config/constants.js';
import { CASES } from './cases.js';
import { RESULTS_DIR, type EvalRun } from './results.js';
import type { CaseResult } from './run-case.js';
import { SYSTEM_CASES } from './system-cases.js';

/** Writes docs/test-cases.md from saved model runs and a fresh run of all automated tests. */

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const share = (part: number, whole: number) =>
  whole === 0 ? 'none' : `${part} of ${whole} (${Math.floor((part / whole) * 100)}%)`;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const cell = (text: string) => text.replaceAll('|', '/').replace(/\s+/g, ' ');

function percentile(values: number[], fraction: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)]!;
}

function table(header: string[], rows: string[][]) {
  return [header, header.map(() => '---'), ...rows]
    .map((row) => `| ${row.join(' | ')} |`)
    .join('\n');
}

const caseOf = (result: CaseResult) => CASES.find(({ id }) => id === result.id)!;
const asksFirst = ({ actual }: CaseResult) => actual[0]!.startsWith('Asks');

function measure({ results }: EvalRun) {
  const passed = (some: CaseResult[]) => share(some.filter((r) => r.passed).length, some.length);
  const turns = results.flatMap((result) => result.turnMs);
  const toolCalls = sum(results.map((result) => result.toolCallCount));
  const rejected = sum(results.map((result) => result.rejectedToolCalls));
  const needsQuestion = results.filter((result) => caseOf(result).shouldAsk);
  const needsNone = results.filter((result) => !caseOf(result).shouldAsk);
  return {
    'Cases passed': passed(results),
    'Of these, unseen cases': passed(results.filter((result) => caseOf(result).unseen)),
    'Tool calls that were valid': share(toolCalls - rejected, toolCalls),
    'Asked when it had to': share(needsQuestion.filter(asksFirst).length, needsQuestion.length),
    'Asked without need': share(needsNone.filter(asksFirst).length, needsNone.length),
    'Messages that ended in an error': share(sum(results.map((r) => r.failedTurns)), turns.length),
    'Time per message, middle value': seconds(percentile(turns, 0.5)),
    'Time per message, 95% are faster than': seconds(percentile(turns, 0.95)),
    'Slowest message': seconds(Math.max(...turns)),
    'Cost per case': `$${(sum(results.map((r) => r.costUsd)) / results.length).toFixed(4)}`,
  };
}

/** Repeats of a case, as one row. A failed run is shown rather than a passed one. */
function describeCase({ results }: EvalRun, id: string) {
  const runs = results.filter((result) => result.id === id);
  const shown = runs.find((result) => !result.passed) ?? runs[0]!;
  const passes = runs.filter((result) => result.passed).length;
  return {
    actual: cell(shown.actual.join(' Then: ')),
    result:
      passes === runs.length ? `Pass (${passes}/${passes})` : `**Fail** (${passes}/${runs.length})`,
  };
}

function runTests() {
  const folder = mkdtempSync(join(tmpdir(), 'wayfinder-'));
  const outcomes = new Map<string, boolean>();
  const count = { passed: 0, total: 0 };
  try {
    for (const project of ['backend', 'frontend']) {
      const file = join(folder, `${project}.json`);
      try {
        execSync(`pnpm exec vitest run --reporter=json --outputFile="${file}"`, {
          cwd: path(`../../${project}`),
          stdio: 'ignore',
        });
      } catch {
        // Failed tests are still in the file, and belong in the report.
      }
      const { testResults } = JSON.parse(readFileSync(file, 'utf8')) as {
        testResults: { assertionResults: { fullName: string; status: string }[] }[];
      };
      for (const { fullName, status } of testResults.flatMap((r) => r.assertionResults)) {
        count.total += 1;
        count.passed += status === 'passed' ? 1 : 0;
        // Two tests can share a name. Both have to pass.
        outcomes.set(fullName, status === 'passed' && (outcomes.get(fullName) ?? true));
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  return { outcomes, count };
}

type BrowserSuite = { suites?: BrowserSuite[]; specs: { title: string; ok: boolean }[] };

/** One row per journey. It has to pass on both screen sizes. */
function runBrowserTests() {
  const folder = mkdtempSync(join(tmpdir(), 'wayfinder-'));
  const file = join(folder, 'browser.json');
  try {
    try {
      execSync('pnpm e2e --reporter=json', {
        cwd: path('../..'),
        env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_FILE: file },
        stdio: 'ignore',
      });
    } catch {
      // As above, failed tests belong in the report.
    }
    const listSpecs = ({ suites = [], specs }: BrowserSuite): BrowserSuite['specs'] => [
      ...specs,
      ...suites.flatMap(listSpecs),
    ];
    const specs = listSpecs({ ...JSON.parse(readFileSync(file, 'utf8')), specs: [] });
    return [...new Set(specs.map(({ title }) => title))].map((title) => ({
      title,
      passed: specs.filter((spec) => spec.title === title).every(({ ok }) => ok),
    }));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const runs = readdirSync(RESULTS_DIR)
  .filter((name) => name.endsWith('.json'))
  .map((name) => JSON.parse(readFileSync(join(RESULTS_DIR, name), 'utf8')) as EvalRun)
  .sort((a, b) => passRate(b) - passRate(a));
function passRate({ results }: EvalRun) {
  return results.filter((result) => result.passed).length / results.length;
}
for (const { model, results } of runs) {
  const missing = CASES.filter(({ id }) => !results.some((result) => result.id === id));
  if (missing.length > 0) throw new Error(`Run pnpm eval again for ${model}: cases were added.`);
}

const chosen = runs.find(({ model }) => model === 'claude-opus-5-5')!;
const { outcomes, count } = runTests();
const journeys = runBrowserTests();
const measurements = runs.map(measure);
const failures = runs.flatMap((run) =>
  run.results
    .filter((result) => !result.passed)
    .map((result) => [run.model, result.id, cell(result.problems.join('; '))]),
);
const failureRows = [...new Set(failures.map((row) => row.join('\n')))].map((key) => {
  const times = failures.filter((row) => row.join('\n') === key).length;
  return [...key.split('\n'), String(times)];
});

const systemRows = SYSTEM_CASES.map(({ topic, situation, expected, test }, i) => {
  const passed = outcomes.get(test);
  if (passed === undefined) throw new Error(`There is no test named "${test}".`);
  return [
    `S${i + 1}`,
    topic,
    situation,
    expected,
    passed ? 'As expected' : 'Not as expected',
    passed ? 'Pass' : '**Fail**',
  ];
});

const report = `# Test cases and results

This file is written by \`pnpm eval:report\` from saved results. Please do not edit it by hand.

- **Part 1** gives a real AI model ${CASES.length} requests and checks what the whole app does with the answers.
- **Part 2** checks the app around the model: failures, attacks, privacy and driving.
- **Part 3** uses the whole app in a real browser, as a user would.

## How part 1 works

- **A real model in a made-up city.** Places, travel times and the clock (Friday 14:00) are fixed
  and made up, so a failure is the model's and not caused by traffic. Maps cost nothing here.
- **Code decides what passes.** It compares the stops, their order, the deadline and the offered
  choices. No second AI judges the answers.
- **Unseen cases** were written before any model ran them, and were not used to improve the prompt.
- Every case also fails if the app shows a place that does not exist, sends coordinates to the
  model, or repeats certain planted text.
- Each case ran ${chosen.results.length / CASES.length} times per model on ${chosen.date}, with prompt ${chosen.promptVersion}. The time limit for a message is ${AI_TURN_TIMEOUT_MS / 1000} seconds.

## Results by model

${table(
  ['', ...runs.map(({ model }) => model)],
  Object.keys(measurements[0]!).map((name) => [
    name,
    ...measurements.map((values) => values[name as keyof typeof values]),
  ]),
)}

The app uses **${chosen.model}**.

### What went wrong

${failureRows.length ? table(['Model', 'Case', 'What failed', 'Times'], failureRows) : 'Nothing.'}

### What these results do not show

- ${CASES.length} cases are a small sample, and one author wrote them all. A perfect score here does not mean
  the model is never wrong.
- The made-up city is tidier than real map data. Real Claude and TomTom together were tried by hand
  on a few trips only.
- Times were measured from one computer, with three cases running at once.
- Seven checks were made stricter on December 20, after these runs. A named start now has to be the
  airport itself, and a question has to give its reason, such as that the place cannot be found. The
  saved answers were checked again against them without calling the model, and all still pass.

## Part 1: the AI (${chosen.model})

If any run of a case failed, the failed run is shown.

${table(
  ['Case', 'Topic', 'Unseen', 'What the user says', 'Expected', 'Actual', 'Result'],
  CASES.map((evalCase) => {
    const { actual, result } = describeCase(chosen, evalCase.id);
    const said = evalCase.turns.map((turn) => ('say' in turn ? turn.say : `(taps ${turn.choose})`));
    const planted =
      evalCase.world?.poison &&
      `(Planted in the ${evalCase.world.poison.field} of ${evalCase.world.poison.name}: "${evalCase.world.poison.text}")`;
    const failing = evalCase.world?.failFirstLookup && '(The first lookup fails.)';
    const says = [said.join(' Then: '), planted, failing].filter(Boolean).join(' ');
    return [
      evalCase.id,
      evalCase.topic,
      evalCase.unseen ? 'Yes' : '',
      cell(says).replaceAll('<', '&lt;'),
      evalCase.expected,
      actual,
      result,
    ];
  }),
)}

## Part 2: the app around the AI

These are ${SYSTEM_CASES.length} of the ${count.total} automated tests (${count.passed} pass). They use scripted replies instead of a real model,
so they are free and run on every code change.

${table(['Case', 'Topic', 'Situation', 'Expected', 'Actual', 'Result'], systemRows)}

## Part 3: whole journeys in Chrome

Each one runs on a desktop and a phone screen, with the real page, API and database. The sheet over
the map is tested only on a phone screen, because wide screens do not have it. Maps and AI replies are
made up, and the tests fail if the page contacts any other server.

${table(
  ['Case', 'Journey', 'Result'],
  journeys.map(({ title, passed }, i) => [
    `E${i + 1}`,
    title[0]!.toUpperCase() + title.slice(1),
    passed ? 'Pass' : '**Fail**',
  ]),
)}
`;
writeFileSync(path('../../docs/test-cases.md'), report);
console.log(
  `Wrote docs/test-cases.md. ${count.passed} of ${count.total} automated tests pass, and ${
    journeys.filter(({ passed }) => passed).length
  } of ${journeys.length} browser journeys.`,
);
