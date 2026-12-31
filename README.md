# Dinner party planner

Paste your recipes and say when you want to eat. An AI model on Cloudflare Workers AI turns them into one timed plan for the day, drawn as a chart with one lane for each part of the kitchen. You change the plan by chat, and once you start cooking you tick steps off and the plan is adjusted as you go.

**This is a prototype.** It was built to show an AI application on Cloudflare, not to be used by real people. It has no login, no rate limits and a deliberately short system prompt. Everything left out is listed in [Not built](#not-built) at the bottom. For demonstration purposes only, not to be deployed.

- Live demo: https://dinner-party-planner.sevenhandpoker.workers.dev
- Workers AI gives 10,000 free neurons a day. Building the sample plan was measured at 879. The demo account also has a $1 a day spend cap on its AI Gateway. If the model stops answering, the allowance or the cap is used up. Both reset at 00:00 UTC.

## Try it with no Cloudflare account

You need Node 24 or newer.

```sh
npm run init          # installs everything; it will say the Cloudflare login is missing, which is fine
npm run dev:recorded  # the app with saved model answers
```

Open the address it prints, press **Start chat**, press **Use sample recipes**, then **Send**. Only the sample messages have saved answers.

## Set up with your own Cloudflare account

A free account is enough. No account id or secret is kept in this repo.

```sh
npm run init          # installs everything and checks your login
npx cf auth login     # only if init says the login is missing
npm run dev           # the app on your machine, calling real Workers AI
npm run deploy        # build and deploy to your account
```

The first model call makes an AI Gateway called `default` in your account. Model calls are logged there.

## Commands

| Command                                 | What it does                                                                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run init`                          | Installs packages and the test browser, writes the worker types, checks the Cloudflare login, and says what is missing.                                    |
| `npm run dev`                           | Runs the app locally against real Workers AI. Needs a login.                                                                                               |
| `npm run dev:recorded`                  | Runs the app locally with saved model answers. Needs no account.                                                                                           |
| `npm run check`                         | Type check, lint and format check, and every test. Run it before each commit.                                                                              |
| `npm run test:unit`                     | Unit tests and React component tests. Add a path to run one file.                                                                                          |
| `npm run test:workers`                  | Tests of the chat object, run inside the Workers runtime.                                                                                                  |
| `npm run test:e2e`                      | Playwright tests of the whole app in a browser.                                                                                                            |
| `npm run format`                        | Fixes formatting and lint problems that can be fixed.                                                                                                      |
| `npm run deploy`                        | Builds and deploys.                                                                                                                                        |
| `npm run tour`                          | Opens `docs/tour.html`, a one page explanation of the repo.                                                                                                |
| `npm run record`                        | Records real model answers from a running `npm run dev` into the test fixture. Costs neurons.                                                              |
| `npm run smoke -- <url>`                | Runs the whole flow once against a running app with the real model: plan, edit, start cooking by chat, Done, Need more time. Costs neurons. Saves nothing. |
| `npm run prompt-history -- <log.jsonl>` | Writes `docs/prompt-history.md` from a Claude Code session log.                                                                                            |

No test calls the real model. Tests use a replay model that reads `src/server/fixtures/recorded.json`.

## How it meets the brief

| The brief asks for          | What this repo does                                                                                                                                                                                                                                                                                                  | Where to look                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| An LLM                      | Llama 3.3 70B on Workers AI, called through AI Gateway. The model is one setting.                                                                                                                                                                                                                                    | `src/server/config.ts`, `src/server/model.ts`                                                     |
| Workflow or coordination    | One Durable Object per chat runs the model in a loop of tool calls. The model can only change the plan through seven tools, and each call is checked before it is saved. Fixed rules decide which tools are offered each round, repair badly formed calls, and decide whether a button press needs the model at all. | `src/server/agent.ts`, `src/server/tools.ts`, `src/server/turnRules.ts`, `src/shared/doneRule.ts` |
| User input by chat or voice | Chat over a WebSocket. The Done and Need more time buttons call the chat object, which saves each press as a chat message.                                                                                                                                                                                           | `src/client/Chat.tsx`, `src/client/ChatPage.tsx`                                                  |
| Memory or state             | SQLite inside the Durable Object: the chat messages, and the plan in its own tables. The plan is pushed to every open browser when it changes, so a reload or a second device shows the same thing.                                                                                                                  | `src/server/store.ts`, `src/server/agent.ts`                                                      |

## How it works

- `docs/design.html` is the design, with the architecture diagram and the options that were turned down.
- `npm run tour` opens a one page summary.
- The browser has one clock. Its time goes with every message and button press, and is put in the model's prompt.
- The model never writes the whole plan. It gives each step a length and the number of minutes before its course. Code works out the clock times.
- The system prompt in `src/server/prompt.ts` is short on purpose. Further rules have been removed from this public version.

## Layout

```
src/shared   plan types, scheduling engine, the rule for button presses, sample recipes
src/server   worker entry, the chat object, tools, storage, model choice, saved answers
src/client   React app: landing page, chat, chart, clock
e2e-tests    Playwright tests
scripts      setup, recording, prompt history
docs         design, diagram, tour
.claude/skills/consistency-check   a check that docs, code and tests agree
```

Unit tests sit beside the files they test.

## How this repo was made

It was designed and built with Claude Code. `npm run prompt-history` turns the session log into `docs/prompt-history.md`: only what the user typed and what the assistant replied.

## Known rough edges

- Llama 3.3 sometimes sends a list or a number as text, repeats a tool call, or writes a tool call as plain words. The first is repaired in `src/server/turnRules.ts`. For the last, the chat shows "Updated the plan."
- In `src/server/fixtures/recorded.json` each saved turn says where it came from. Some are real recordings and some are written by hand.
- The scheduling engine in `src/shared/engine.ts` was copied from another experiment. It has bugs and more code than is used here.
- A kitchen can only be made of four known areas: oven, hob, counter and fridge. The model may leave one out, but it cannot add a new kind.
- A meal that runs past midnight is not handled.
- Something that cooks right up to serving is drawn from when it goes in until the course time. If the model starts it too early, the bar is longer than the recipe says and nothing warns about it. The sample plan's roast potatoes show this.
- A message that starts cooking cannot also change the plan. Once `start_cooking` is saved, the tools close for that turn, because Llama 3.3 otherwise rebuilt the plan.
- Two hands-on steps can overlap. When steps are added, the tool tells the model about the first three of these busy times. It is told not to fix them unless the cook asks, because Llama 3.3 kept moving steps about when every edit reported them.

## Not built

This table is the roadmap.

| What                                                    | Why it was skipped for the prototype                                                                               | When a real product adds it                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Login and accounts                                      | The long random chat address is the only key. That is enough to show the idea.                                     | Before launch                                                                          |
| Rate limiting, bot checks and per-chat usage caps       | On the free plan, calls stop when the allowance runs out. The demo account adds a $1 a day AI Gateway spend cap.   | Before launch, with the Workers rate limiting binding, Turnstile and AI Gateway limits |
| Recipes from files, photos, PDFs and URLs               | Pasted text shows the planning. Reading other formats is a separate problem.                                       | Before launch                                                                          |
| Prep on earlier days                                    | The chart covers the day of the meal only.                                                                         | Before launch                                                                          |
| Code mode                                               | Small checked tool calls were enough for this size of plan.                                                        | After launch, in response to evals and session traces                                  |
| Choosing the model per task, or letting the user choose | One model is set in config.                                                                                        | After launch, once evals can compare models                                            |
| Evals and an `/evals` folder                            | Tests replay saved answers. They do not score how good a plan is.                                                  | Before launch                                                                          |
| The full system prompt                                  | The tuned prompt is kept private.                                                                                  | Never in this public repo                                                              |
| CI/CD: GitHub Actions, PR checks, deploy on merge       | One person, pushing to `main`. `npm run check` is run by hand.                                                     | Before launch                                                                          |
| Monitoring and alerts                                   | Each model round is logged with its token and neuron use, and AI Gateway logs each call. Nothing watches the logs. | Before launch, with Workers Logs, AI Gateway analytics and Cloudflare notifications    |
| Timers and push notifications                           | You have to look at the chart.                                                                                     | Before launch                                                                          |
| Billing, and free credit per email                      | No accounts, so nothing to bill.                                                                                   | Before launch                                                                          |
| Cleaning up the copied engine                           | It works for the paths used here.                                                                                  | Before launch                                                                          |
| Improving the consistency rules                         | The starting rules are enough for a repo this small.                                                               | As the repo grows                                                                      |
| Scale and throughput work                               | One Durable Object per chat already keeps chats apart. Nothing was measured.                                       | After launch, from real traffic                                                        |
