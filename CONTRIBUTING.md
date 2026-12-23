# Contributing

[`AGENTS.md`](AGENTS.md) is the working guide for people and AI agents alike: the commands, the guardrails, the conventions, the documentation map and the Definition of done.

1. Branch from `develop` (`feat/…`, `fix/…`, `docs/…`, `chore/…`), or from the last open pull request if yours builds on it.
2. Make the change with its tests, and run the Definition of done locally.
3. Open a pull request into the branch you started from, titled in [Conventional Commits](https://www.conventionalcommits.org/) form. It's squash-merged once CI is green.

## CI

`.github/workflows/ci.yml` runs on every pull request and on pushes to `main` and `develop`:

- **Quality**: `pnpm check:supply-chain`, `typecheck`, `lint`, `test` and `build`.
- **Security**: gitleaks over the full history and `pnpm audit --audit-level=high`.
- **Actions**: actionlint and zizmor over the workflows.
- **Database**: builds the database from the migrations, runs `pnpm db:test`, `pnpm db:lint` and `pnpm test:int`, and fails when `src/lib/database.types.ts` differs from the migrations.
- **E2E**: builds the app and runs `pnpm e2e` in a browser against a new local database.

`codeql.yml` analyzes the code once the repository is public. `release.yml` tags and publishes a merged `release: vX.Y.Z` pull request into `main`. Every action is pinned to a commit SHA, and jobs get read-only `contents` permission unless they need more.

## Supply-chain hardening

pnpm is pinned in `package.json`'s `packageManager` to an exact `11.x` version. `pnpm-workspace.yaml`
holds the settings pnpm 11 reads instead of `.npmrc`:

- `minimumReleaseAge: 4320`: no package version (transitive ones included) published less than 3
  days ago installs, so a compromised release has a window to be caught and pulled.
- `minimumReleaseAgeExclude: []`: nothing is exempt from the age gate.
- `trustPolicy: no-downgrade`: an install fails if a package's trust evidence (provenance, trusted
  publishing) regresses from an earlier release.
- `blockExoticSubdeps: true`: only a direct dependency may resolve from a git or tarball URL.
- `strictDepBuilds: true` with `dangerouslyAllowAllBuilds: false`: a dependency's install script
  fails the install unless `allowBuilds` approves it.
- `engineStrict: true`: a dependency whose `engines` excludes this repo's Node fails the install.
- There is no `allowBuilds` list: no dependency has needed its build script. Add one, with the reason, only when a real install proves it.

`pnpm check:supply-chain` (`scripts/check-supply-chain.ts`) reads the file with a real YAML parser and
fails if any of these settings is missing or weaker, or if a `trustPolicyExclude` appears.

**Updating a dependency:** edit `package.json`, run `pnpm install` (not `--frozen-lockfile`), run
the gate, and commit both files together. A lockfile change must always come from a local
`pnpm install` or `pnpm update` with these settings on, never a hand-edited or externally generated
lockfile. When `minimumReleaseAge` refuses a version, wait it out or pin an older compatible one.

## Bumping pinned CI tools and zizmor by hand

Dependabot bumps the `uses:` actions (pinned by commit SHA with a version comment) and npm packages,
both against `develop`. Three CI tools sit outside its reach and are bumped by hand:

- **gitleaks** (`.github/workflows/ci.yml`'s Security job) and **actionlint** (the Actions job) run
  as Docker images pinned by tag and digest, `zricethezav/gitleaks:<tag>@sha256:<digest>` and
  `rhysd/actionlint:<tag>@sha256:<digest>`. To bump one, pick the new release tag, read its digest
  (`docker buildx imagetools inspect <image>:<tag>`, the index digest on the first lines), and
  replace both the tag and the digest in the `run:` line.
- **zizmor** installs with `pip install --require-hashes -r .github/zizmor-requirements.txt`. To bump
  it, change the version in that file, then fetch every file's sha256 from PyPI's JSON API
  (`https://pypi.org/pypi/zizmor/<version>/json`, each `urls[].digests.sha256`: every platform
  wheel and the sdist) and replace the `--hash` lines with them. zizmor declares no runtime
  dependencies, so it is the only entry.

Then open a `chore:` pull request; CI's Actions job runs the new zizmor and actionlint against the
workflows.
