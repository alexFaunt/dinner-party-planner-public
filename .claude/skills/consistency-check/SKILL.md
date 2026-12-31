---

name: consistency-check
description: Checks that the docs, code, tests and tour of this repo agree with each other, using the numbered rules in rules.md. Use before every commit, or when asked to "run the consistency check", "check the docs match the code" or "check for drift".
---

# Consistency check

The rules are in `rules.md`, beside this file. Each rule has an id and the file has a version.

## Who does what

You are the **checker**. You do not apply the rules yourself.

1. Start one subagent, the **reader**. Give it the reader brief below, word for word.
2. Read its findings. For each one, open the files it names and confirm the evidence is real.
3. Drop a finding when the evidence is wrong, when it is about wording that changes no meaning, or when it reports something on the README's "Skipped for the prototype" table as missing.
4. Report what is left, in the findings format below. If nothing is left, report `{"rulesVersion": "<version>", "findings": []}`.

## Reader brief

> Apply every rule in `.claude/skills/consistency-check/rules.md` to this repo. Read `README.md`, `AGENTS.md`, everything in `docs/` except `prompt-history.md`, and the code in `src/`, `e2e-tests/`, `scripts/`, `package.json`, `cloudflare.config.ts` and `.github/workflows/check.yml`. For each place a rule is broken, give one finding. Quote the exact lines as evidence. Do not report style. Do not report anything listed in the README's "Skipped for the prototype" table as missing. Reply with only JSON that fits `findings.schema.json`.

## Findings format

The reply must fit `findings.schema.json`, beside this file. Each finding has:

- `rules`: the ids of the rules it breaks, for example `["1.2"]`.
- `files`: the files involved, with line numbers where they help.
- `evidence`: the quoted lines that disagree.
- `fix`: the smallest change that would make them agree.
