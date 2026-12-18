import { mkdirSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { PROMPT_VERSION } from '../src/agent/prompt.js';
import { TOOLS } from '../src/agent/tools.js';
import { env } from '../src/config/env.js';
import { ClaudeProvider } from '../src/providers/ai/claude-provider.js';
import { CASES } from './cases.js';
import { RESULTS_DIR, type EvalRun } from './results.js';
import { runCase, type CaseResult } from './run-case.js';

/**
 * Runs the cases against a real model, which costs money. Maps are simulated.
 * Usage: pnpm eval --model claude-opus-5-5 --repeat 3 --max-usd 2 [--only case-id,case-id]
 */
const { values } = parseArgs({
  options: {
    model: { type: 'string', default: env.CLAUDE_MODEL },
    repeat: { type: 'string', default: '1' },
    'max-usd': { type: 'string', default: '1' },
    only: { type: 'string' },
  },
});
if (!env.ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY is not set.');

/** Few at once, so that waiting for each other does not change the measured times. */
const PARALLEL = 3;
const maxUsd = Number(values['max-usd']);
const only = values.only?.split(',');
const cases = CASES.filter(({ id }) => !only || only.includes(id));
if (only && cases.length !== only.length) throw new Error('Unknown case in --only.');

const ai = new ClaudeProvider(env.ANTHROPIC_API_KEY, values.model);
await ai.warmUp(TOOLS);

const queue = Array.from({ length: Number(values.repeat) }, () => cases).flat();
const results: CaseResult[] = [];
const spent = () => results.reduce((sum, result) => sum + result.costUsd, 0);

async function work() {
  for (let next = queue.shift(); next; next = queue.shift()) {
    if (spent() >= maxUsd) return;
    const result = await runCase(next, ai);
    results.push(result);
    const seconds = result.turnMs.map((ms) => (ms / 1000).toFixed(1)).join(' + ');
    console.log(`${result.passed ? 'pass' : 'FAIL'}  ${result.id}  ${seconds} s`);
    if (!result.passed) {
      for (const line of [...result.problems, ...result.actual, ...result.toolCalls]) {
        console.log(`      ${line}`);
      }
    }
  }
}
await Promise.all(Array.from({ length: PARALLEL }, work));

const planned = cases.length * Number(values.repeat);
const passed = results.filter((result) => result.passed).length;
console.log(`\n${values.model}: ${passed} of ${results.length} passed, $${spent().toFixed(3)}`);
if (results.length < planned) {
  console.log(`Stopped at the --max-usd limit. ${planned - results.length} runs were skipped.`);
} else if (!only) {
  const run: EvalRun = {
    model: values.model,
    promptVersion: PROMPT_VERSION,
    date: new Date().toISOString().slice(0, 10),
    results,
  };
  mkdirSync(RESULTS_DIR, { recursive: true });
  writeFileSync(`${RESULTS_DIR}/${values.model}.json`, `${JSON.stringify(run, null, 1)}\n`);
}
process.exitCode = passed === results.length ? 0 : 1;
