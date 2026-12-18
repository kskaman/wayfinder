import { fileURLToPath } from 'node:url';
import type { CaseResult } from './run-case.js';

export const RESULTS_DIR = fileURLToPath(new URL('./results', import.meta.url));

export type EvalRun = {
  model: string;
  promptVersion: string;
  date: string;
  results: CaseResult[];
};
