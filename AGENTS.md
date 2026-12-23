# Working in this repository

For people and AI agents. `CLAUDE.md` only points here.

## Project

A web app that helps dropshipping sellers in Latin America choose products, test them with a loss limit, and see their real profit. See [`README.md`](README.md).

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | the app at `http://127.0.0.1:5273` |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm build` | the checks CI runs |
| `pnpm check:supply-chain` | fails if the dependency policy was weakened |

## Where things live

| Path | What |
|---|---|
| `src/app/` | the root component |
| `src/test/` | test setup |
| `scripts/` | repository tooling, run with `node scripts/<name>.ts` |

## Guardrails

- **Free first.** The app must be complete with no outside service connected. Build the manual path before the integration, and keep the integration off by default.
- **Never invent a number.** If a value is missing, the screen says so. Every figure shows where it comes from.
- **Never spend, publish or delete** on a person's behalf without their explicit confirmation.
- Secrets never enter the repository. Only `VITE_*` values reach the browser, and none of them is a secret.
- No amounts, emails or messages in logs. Test emails use `example.com`.
- Never weaken `pnpm-workspace.yaml`. No dependency for what the platform or a few lines can do.

## Conventions

- TypeScript only, strict, ESM, with file extensions in imports. No `.js` or `.mjs` sources.
- Everything in English, except the Spanish catalog and email text.
- Tests sit in `__tests__/` next to the code, and are written first.
- Comments say why, not what. A deliberate simplification gets one `NOTE:` line with its limit and the way out.
- Lint exceptions live in `eslint.config.ts`, never inline.

## Docs to update with each kind of change

| Change | Update |
|---|---|
| A command, folder or guardrail | this file |
| Something a person can see or do | `README.md` |
| A new part, or how parts talk | `docs/architecture.md` |
| How tests run | `docs/testing.md` |
| CI or dependency policy | `CONTRIBUTING.md` |

## Branches and pull requests

- `main` and `develop` are protected. Work on a branch and open a pull request into `develop`. The owner merges.
- Conventional Commits. **No AI attribution** in commits or pull requests: no `Co-Authored-By`, no "Generated with".

## Definition of done

`pnpm typecheck && pnpm lint && pnpm test && pnpm build` pass, the docs above are current, and the change was seen working.
