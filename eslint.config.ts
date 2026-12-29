import { defineConfig } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import security from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['dist/**', 'coverage/**', 'test-results/**', 'src/lib/database.types.ts', '.wrangler/**'] },
  tseslint.configs.strictTypeChecked,
  security.configs.recommended,
  reactHooks.configs.flat['recommended-latest'],
  { languageOptions: { parserOptions: { projectService: true } } },
  {
    // The compiler already limits every index to known keys, and `noUncheckedIndexedAccess` covers the rest.
    // Anything keyed by outside text uses a Map.
    rules: { 'security/detect-object-injection': 'off' },
  },
  {
    // Node tooling reads repo paths it builds itself, never a path from outside input.
    files: ['scripts/**/*.ts', 'integration/**/*.ts', 'e2e/**/*.ts', 'src/test/workbook.ts'],
    rules: { 'security/detect-non-literal-fs-filename': 'off' },
  },
  {
    // Its patterns are made of the names of the months and of a limit of the app, never of a text from outside.
    files: ['supabase/functions/_shared/assistant/check.ts'],
    rules: { 'security/detect-non-literal-regexp': 'off' },
  },
);
