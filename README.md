# Dinner party planner

Paste your recipes and say when you want to eat. An AI model on Cloudflare Workers AI turns them into one timed plan for the day, drawn as a chart with one lane for each part of the kitchen. You change the plan by chat, and once you start cooking you tick steps off and the plan is adjusted as you go.

**This is a prototype.** It was built to show an AI application on Cloudflare, not to be used by real people. It has no login, no rate limits and a deliberately short system prompt. Everything left out is listed in [Skipped for the prototype](#skipped-for-the-prototype) at the bottom. For demonstration purposes only, not to be deployed.

**Start with the tour.** After `npm run init`, run `npm run tour`. It opens one page that says what the product is, shows the architecture diagram and points at the code to read first.

## Aims

This repo is a submission for Cloudflare's AI application brief. The brief asks for four things:

| The brief asks for          | What this repo does                                                                                                                                                                                                                                                                                                  | Where to look                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| An LLM                      | Llama 3.3 70B on Workers AI, called through AI Gateway. The model is one setting.                                                                                                                                                                                                                                    | `src/server/config.ts`, `src/server/model.ts`                                                     |
| Workflow or coordination    | One Durable Object per chat runs the model in a loop of tool calls. The model can only change the plan through seven tools, and each call is checked before it is saved. Fixed rules decide which tools are offered each round, repair badly formed calls, and decide whether a button press needs the model at all. | `src/server/agent.ts`, `src/server/tools.ts`, `src/server/turnRules.ts`, `src/shared/doneRule.ts` |
| User input by chat or voice | Chat over a WebSocket. The Done and Need more time buttons call the chat object, which saves each press as a chat message.                                                                                                                                                                                           | `src/client/Chat.tsx`, `src/client/ChatPage.tsx`                                                  |
| Memory or state             | SQLite inside the Durable Object: the chat messages, and the plan in its own tables. The plan is pushed to every open browser when it changes, so a reload or a second device shows the same thing.                                                                                                                  | `src/server/store.ts`, `src/server/agent.ts`                                                      |

It is a cut-down version of a meal planner I had already built for myself. The aims were:

- **A small public repo.** A minimum vertical slice of a real product idea that uses Cloudflare's services in a fitting way. It is not a to-do list with AI added, and it is not a full product. Corners that a real product could never skip, such as login, are skipped on purpose so the repo stays small enough to read.
- **A new UI idea.** Everything revolves around one chart. Once you have started cooking, a bar opens to show its instructions when the "now" line reaches it, so there is no separate step by step list.
- **Learning Workers AI.** The model, the tool loop and the state all run on Cloudflare.
- **Easy to try.** One command to set up, one to run, and one to open the tour.
- **Low cost.** Tests replay saved model answers, so no test calls the real model.

Two things were decided up front:

- **The system prompt is short on purpose.** The tuned prompt from the private version is not here. `src/server/prompt.ts` ends by saying further rules have been removed.
- **One clock.** The chart and the chat share one clock. Its time goes with every message and button press, so the model always knows what time it is.

## Commands

You need Node 24 or newer.

### Without a Cloudflare login

Everything except the real model works with no account.

1. `npm run init` installs everything. It will say the Cloudflare login is missing, which is fine.
2. `npm run tour` opens the one page tour. Do this first.
3. `npm run check` runs every test. Tests are free: they replay model answers saved in `src/server/fixtures/recorded.json`, and none calls the real model.
4. `npm run dev:recorded` runs the app with those saved answers. Open the address it prints, press **Start chat**, press **Use sample recipes**, then **Send**. Only the sample messages have saved answers. Anything else you type gets "I have no recorded answer for that message."

### With a Cloudflare login

To try the prototype for real, with your own recipes and the real model, you need a Cloudflare account. A free one is enough, and no account id or secret is kept in this repo.

1. `npm run init`, if you have not run it.
2. `npx cf auth login` opens the browser to log in. Run `npm run init` again and it should say everything is ready.
3. `npm run dev` runs the app on your machine, calling real Workers AI. Open the address it prints.
4. `npm run deploy` is optional. It builds the app and deploys it to your account.

The first model call makes an AI Gateway called `default` in your account. Model calls are logged there. Workers AI gives 10,000 free neurons a day, and building the sample plan was measured at 879. There is no hosted demo.

### All commands

| Command                                 | Needs a Cloudflare login | What it does                                                                                                                                              |
| --------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run init`                          | No                       | Installs packages and the test browser, writes the worker types, checks the Cloudflare login, and says what is missing.                                   |
| `npm run tour`                          | No                       | Opens `docs/tour.html`, a one page explanation of the repo.                                                                                               |
| `npm run dev:recorded`                  | No                       | Runs the app locally with saved model answers. Only the sample messages have answers.                                                                     |
| `npm run check`                         | No                       | Type check, lint and format check, and every test. Run it before each commit.                                                                             |
| `npm run test:unit`                     | No                       | Unit tests and React component tests. Add a path to run one file.                                                                                         |
| `npm run test:workers`                  | No                       | Tests of the chat object, run inside the Workers runtime.                                                                                                 |
| `npm run test:e2e`                      | No                       | Playwright tests of the whole app in a browser.                                                                                                           |
| `npm run format`                        | No                       | Fixes formatting and lint problems that can be fixed.                                                                                                     |
| `npm run prompt-history -- <log.jsonl>` | No                       | Writes `docs/prompt-history.md` from a Claude Code session log.                                                                                           |
| `npm run dev`                           | **Yes**                  | Runs the app locally against real Workers AI. Uses neurons.                                                                                               |
| `npm run deploy`                        | **Yes**                  | Builds and deploys to your account.                                                                                                                       |
| `npm run record`                        | **Yes**                  | Records real model answers from a running `npm run dev` into the test fixture. Uses neurons.                                                              |
| `npm run smoke -- <url>`                | **Yes**                  | Runs the whole flow once against a running app with the real model: plan, edit, start cooking by chat, Done, Need more time. Uses neurons. Saves nothing. |

## How it is built

- `docs/design.html` is the design, with the architecture diagram, the options that were turned down and what changed during the build.
- The model never writes the whole plan. It gives each step a length and the number of minutes before its course. Code works out the clock times.
- The model can only change the plan through seven small tools. Each call is checked before it is saved.
- Every pull request to `main` runs `npm run check` in GitHub Actions (`.github/workflows/check.yml`), and it must pass before merging. It needs no Cloudflare login and makes no model call.
- It was designed and built with Claude Code. `docs/prompt-history.md` is the record: only what the user typed and what the assistant replied. `npm run prompt-history` makes it from the session log.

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

## Product limitations

What using it is like today.

**The plan**

- The chart covers the day of the meal only. Anything you cook on an earlier day is left out.
- Recipes are pasted as text. Files, photos and links are not read.
- A kitchen can only be made of four known areas: oven, hob, counter and fridge. The model may leave one out, but it cannot add a new kind.
- A meal that runs past midnight is not handled.
- Two hands-on steps can overlap. When steps are added, the tool tells the model about the first three of these busy times. It is told not to fix them unless the cook asks, because Llama 3.3 kept moving steps about when every edit reported them.
- Something that cooks right up to serving is drawn from when it goes in until the course time. If the model starts it too early, the bar is longer than the recipe says and nothing warns about it. The sample plan's roast potatoes show this.

**While cooking**

- Pressing Done does not move any times by itself. A step done late stays where it was planned unless the model moves it.
- After `start_cooking` is saved, the tools close for the rest of that turn, because Llama 3.3 otherwise rebuilt the plan. So a message that starts cooking and then asks for a change gets only the start.
- Nothing reminds you. There are no timers or notifications, so you have to look at the chart.

**The chat and the model**

- Plan quality is modest with the short public prompt. Llama 3.3 merges steps, often uses every round of a turn, and sometimes leaves a course a few minutes late and says so.
- Llama 3.3 sometimes sends a list or a number as text, repeats a tool call, or writes a tool call as plain words. The first is repaired in `src/server/turnRules.ts`. For the last, the chat shows "Updated the plan."
- The long random chat address is the only key. Anyone who has it can read and change that chat.
- On a phone, Chat and Plan are tabs. The tabs have no arrow key support.

**Under the hood**

- In `src/server/fixtures/recorded.json` each saved turn says where it came from. Some are real recordings and some are written by hand.
- The scheduling engine in `src/shared/engine.ts` was copied from another experiment. It has bugs and more code than is used here.

## Skipped for the prototype

Things a real product clearly needs, left out so this repo stays small. This table is the roadmap.

| What                                                    | Why it was skipped for the prototype                                                                                                                                                                                                                 | When a real product adds it                                                            |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Login and accounts                                      | The long random chat address is the only key. That is enough to show the idea.                                                                                                                                                                       | Before launch                                                                          |
| Rate limiting, bot checks and per-chat usage caps       | On Workers Free, model calls stop when the daily allowance runs out. Nothing in the app limits a visitor.                                                                                                                                            | Before launch, with the Workers rate limiting binding, Turnstile and AI Gateway limits |
| Recipes from files, photos, PDFs and URLs               | Pasted text shows the planning. Reading other formats is a separate problem.                                                                                                                                                                         | Before launch                                                                          |
| Prep on earlier days                                    | The chart covers the day of the meal only.                                                                                                                                                                                                           | Before launch                                                                          |
| Code mode                                               | Small checked tool calls were enough for this size of plan.                                                                                                                                                                                          | After launch, in response to evals and session traces                                  |
| Choosing the model per task, or letting the user choose | One model is set in config.                                                                                                                                                                                                                          | After launch, once evals can compare models                                            |
| Evals and an `/evals` folder                            | Tests replay saved answers. They do not score how good a plan is.                                                                                                                                                                                    | Before launch                                                                          |
| The full system prompt                                  | The tuned prompt is kept private.                                                                                                                                                                                                                    | Never in this public repo                                                              |
| Advanced CI checks, and deploy on merge                 | A GitHub Actions check runs `npm run check` on every pull request and must pass before a merge to `main`. We've skipped enforcing advanced CI checks such as running the consistency checker on PRs with a billed AI call, as it's only a prototype. | Before launch                                                                          |
| Monitoring and alerts                                   | Each model round is logged with its token and neuron use, and AI Gateway logs each call. Nothing watches the logs.                                                                                                                                   | Before launch, with Workers Logs, AI Gateway analytics and Cloudflare notifications    |
| Timers and push notifications                           | You have to look at the chart.                                                                                                                                                                                                                       | Before launch                                                                          |
| Billing, and free credit per email                      | No accounts, so nothing to bill.                                                                                                                                                                                                                     | Before launch                                                                          |
| Cleaning up the copied engine                           | It works for the paths used here.                                                                                                                                                                                                                    | Before launch                                                                          |
| Improving the consistency rules                         | The starting rules are enough for a repo this small.                                                                                                                                                                                                 | As the repo grows                                                                      |
| Scale and throughput work                               | One Durable Object per chat already keeps chats apart. Nothing was measured.                                                                                                                                                                         | After launch, from real traffic                                                        |
