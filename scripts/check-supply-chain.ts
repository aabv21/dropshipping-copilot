// Fails when pnpm-workspace.yaml loses its supply-chain settings: `pnpm install --frozen-lockfile` doesn't
// re-check trust evidence or release age, so CI would pass a weakened policy (or a trust exception) silently.

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { parseDocument } from 'yaml';

const WORKSPACE_FILE_PATH = fileURLToPath(new URL('../pnpm-workspace.yaml', import.meta.url));

/** The policy: what each setting must be, and how to say it when it isn't. */
const RULES: readonly (readonly [key: string, holds: (value: unknown) => boolean, rule: string])[] = [
  ['trustPolicy', (value) => value === 'no-downgrade', 'be no-downgrade'],
  ['minimumReleaseAge', (value) => typeof value === 'number' && value >= 4320, 'be at least 4320 minutes'],
  ['minimumReleaseAgeExclude', (value) => Array.isArray(value) && value.length === 0, 'be an empty list'],
  ['blockExoticSubdeps', (value) => value === true, 'be true'],
  ['strictDepBuilds', (value) => value === true, 'be true'],
  ['dangerouslyAllowAllBuilds', (value) => value === false, 'be false'],
  ['engineStrict', (value) => value === true, 'be true'],
  ['trustPolicyExclude', (value) => value === undefined, 'not be present'],
];

/** Every way `yaml` (a pnpm-workspace.yaml) falls short of the repo's policy; empty when it passes. */
export function supplyChainProblems(yaml: string): string[] {
  const document = parseDocument(yaml); // duplicate keys are errors, so no reader can pick another value
  if (document.errors.length > 0) return ['the file is not valid YAML'];
  const config: unknown = document.toJS();
  if (typeof config !== 'object' || config === null) return ['the file is not a list of settings'];
  const settings = new Map<string, unknown>(Object.entries(config));
  return RULES.filter(([key, holds]) => !holds(settings.get(key))).map(([key, , rule]) => `${key} must ${rule}`);
}

async function main(): Promise<void> {
  // A fixed path to the repo's own config, never user input.
  const problems = supplyChainProblems(await readFile(WORKSPACE_FILE_PATH, 'utf8'));
  if (problems.length > 0) {
    console.error(`pnpm-workspace.yaml: ${problems.join('; ')}`);
    process.exitCode = 1;
    return;
  }
  console.log('pnpm-workspace.yaml: supply-chain settings OK');
}

if (import.meta.main) await main();
