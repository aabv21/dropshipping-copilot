import { readFileSync } from 'node:fs';

import { expect, test } from 'vitest';

import { supplyChainProblems } from '../check-supply-chain.ts';

const GOOD = `packages:
  - '.'
minimumReleaseAge: 4320 # minutes (3 days)
minimumReleaseAgeExclude: []
trustPolicy: no-downgrade # installs fail if trust evidence regresses
blockExoticSubdeps: true
strictDepBuilds: true
dangerouslyAllowAllBuilds: false
engineStrict: true
`;

test("the repo's own pnpm-workspace.yaml passes", () => {
  expect(supplyChainProblems(readFileSync(new URL('../../pnpm-workspace.yaml', import.meta.url), 'utf8'))).toEqual([]);
});

test('a config with every setting passes, and so does a longer waiting time', () => {
  expect(supplyChainProblems(GOOD)).toEqual([]);
  expect(supplyChainProblems(GOOD.replace('4320', '10080'))).toEqual([]);
});

test.each([
  ['trustPolicy', 'no-downgrade', 'off', 'trustPolicy must be no-downgrade'],
  ['minimumReleaseAge', '4320', '0', 'minimumReleaseAge must be at least 4320 minutes'],
  ['minimumReleaseAge', '4320', '1', 'minimumReleaseAge must be at least 4320 minutes'],
  ['minimumReleaseAge', '4320', "'4320'", 'minimumReleaseAge must be at least 4320 minutes'],
  ['minimumReleaseAgeExclude', '[]', "['left-pad']", 'minimumReleaseAgeExclude must be an empty list'],
  ['blockExoticSubdeps', 'true', 'false', 'blockExoticSubdeps must be true'],
  ['strictDepBuilds', 'true', 'false', 'strictDepBuilds must be true'],
  ['dangerouslyAllowAllBuilds', 'false', 'true', 'dangerouslyAllowAllBuilds must be false'],
  ['engineStrict', 'true', 'false', 'engineStrict must be true'],
])('%s: %s weakened to %s, or missing, fails', (key, good, weak, problem) => {
  expect(supplyChainProblems(GOOD.replace(`${key}: ${good}`, `${key}: ${weak}`))).toEqual([problem]);
  expect(supplyChainProblems(GOOD.split('\n').filter((line) => !line.startsWith(`${key}:`)).join('\n'))).toEqual([problem]);
});

test.each([
  ['a plain key', "trustPolicyExclude:\n  - 'semver@6.3.1'\n"],
  ['an empty list', 'trustPolicyExclude: []\n'],
  ['a quoted key', '"trustPolicyExclude": [semver]\n'],
  ['a space before the colon', 'trustPolicyExclude : [semver]\n'],
])('trustPolicyExclude fails when written as %s', (_name, line) => {
  expect(supplyChainProblems(GOOD + line)).toEqual(['trustPolicyExclude must not be present']);
});

test('a file that YAML readers could read in different ways fails', () => {
  expect(supplyChainProblems(`${GOOD}"trustPolicy": off\n`)).toEqual(['the file is not valid YAML']);
  expect(supplyChainProblems(`${GOOD}packages: [`)).toEqual(['the file is not valid YAML']);
  expect(supplyChainProblems('')).toEqual(['the file is not a list of settings']);
});
