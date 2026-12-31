# Consistency rules

Version: 1.3

Change the version when a rule is added, removed or reworded. Keep the ids of old rules.

## 1. Words and commands

- **1.1** A name or phrase means the same thing in the docs, code, tests and UI text. One thing has one name.
- **1.2** Every command in `README.md` and `AGENTS.md` exists in `package.json` and does what the docs say.
- **1.3** Every file path in the docs exists.

## 2. Claims and proof

- **2.1** Every behaviour the docs say the app has is covered by a test. What a user can see is covered in `e2e-tests/` or a `*.workers.test.ts` file. A rule inside the code may be covered by a unit test.
- **2.2** `docs/tour.html`, `README.md` and `docs/design.html` agree with each other and with the code.
- **2.3** Numbers in the docs (limits, costs, counts of tools or tables) match the code or a stated measurement.

## 3. Scope

- **3.1** Nothing in the README's "Skipped for the prototype" table is built, and nothing that is built is in that table.
- **3.2** `docs/architecture.svg` matches the bindings and classes in `cloudflare.config.ts` and `src/server/`.
- **3.3** The system prompt in `src/server/prompt.ts` stays short and ends by saying further rules have been removed.

## Facts for the reader

These are true and are not findings.

- "The code tour" named in `docs/design.html` is a private page outside this repo. `docs/tour.html` is the short repo tour.
- `docs/prompt-history.md` is a record of the session that built the repo, made by a script. It is not checked against these rules.
- The chart drawn on the landing page is a made-up example meal. It is not the plan built from the sample recipes.
- `createAI` from the `agents` package sends every call through the AI Gateway named `default`, with no setting in this repo.
- The notice "For demonstration purposes only, not to be deployed." is fixed wording chosen by the owner. It means not for real users. The deploy command is for trying the demo on your own account.
