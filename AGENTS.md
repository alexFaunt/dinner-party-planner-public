# Working in this repo

A prototype. Read `README.md` first. The "Skipped for the prototype" table at the bottom of the README is the roadmap: do not build anything on it unless asked.

## Commands

- Use the `package.json` scripts. Never run `tsc`, `vitest`, `biome` or `playwright` by hand.
- While working, run one test file: `npm run test:unit -- src/server/planEdits.test.ts`.
- Chat object tests are named `*.workers.test.ts` and run with `npm run test:workers -- <file>`.
- `npm run dev` calls real Workers AI and spends the free daily allowance, and money on a paid plan. Use `npm run dev:recorded` unless you need the real model.
- `npm run record` also spends the allowance. Ask before running it.

## Tests

- Write the test first. Keep it beside the file it tests.
- No test may call the real model. Tests get model answers from `src/server/fixtures/recorded.json`.
- Mock only when you need to inspect a call. Do not mock libraries.
- Use exact assertions (`toBe`, `toEqual`). Do not use `toContain` or `toMatch`.
- Write test names and code comments in simple English.

## Code

- No `x as y` casts outside test files. Parse with zod or narrow instead.
- No `await import()`.
- Comments are two lines at most and say why, not what.
- The model changes the plan only through the tools in `src/server/tools.ts`. Do not add a path that lets it write the plan directly.
- Never commit an email address, a Cloudflare account id, a home path, or anything in `.scratch/`. Stage files by name.

## Before every commit

1. `npm run check` passes. GitHub Actions runs the same command on every pull request to `main`, and it must pass before merging.
2. Code review: start a subagent that did not write the code. Ask it for logic bugs and drift from the README only. Give it the "Skipped for the prototype" table and tell it not to report anything on that table.
3. Consistency check: run the `consistency-check` skill in `.claude/skills/consistency-check/` and fix what it reports.
