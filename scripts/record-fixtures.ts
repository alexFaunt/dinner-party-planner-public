// Records real model replies from a running `npm run dev`, so tests can replay them for free.
// Usage: node scripts/record-fixtures.ts [base url] [--script-only]
// With --script-only it writes nothing. Against a real-model app that is a smoke test and costs neurons.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { courseTimes, timeSteps } from '../src/shared/plan.ts'
import { SAMPLE_ANSWER, SAMPLE_EDIT, SAMPLE_START } from '../src/shared/sample.ts'
import { type ChatClient, type ChatMessage, openChat } from './chatClient.ts'

type Round = { text?: string; toolCalls?: { toolName: string; input: unknown }[] }

const OUT_FILE = new URL('../src/server/fixtures/recorded.json', import.meta.url)
const base = process.argv.slice(2).find((arg) => arg.startsWith('http')) ?? 'http://localhost:5173'
const scriptOnly = process.argv.includes('--script-only')
const SOURCE = `Recorded from Llama 3.3 on Workers AI on ${new Date().toISOString().slice(0, 10)}. Not edited.`

function key(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120)
}

function textOf(message: ChatMessage): string {
  return message.parts.map((part) => (part.type === 'text' ? (part.text ?? '') : '')).join('')
}

/** Splits one assistant message into the model rounds that made it. */
function roundsOf(message: ChatMessage): Round[] {
  const rounds: Round[] = []
  for (const part of message.parts) {
    if (part.type === 'step-start') rounds.push({})
    const current = rounds.at(-1)
    if (!current) continue
    if (part.type === 'text' && part.text) current.text = `${current.text ?? ''}${part.text}`
    if (part.type.startsWith('tool-'))
      current.toolCalls = [...(current.toolCalls ?? []), { toolName: part.type.slice(5), input: part.input }]
  }
  return rounds
}

/** Reads the newest user message and the reply after it. */
async function lastTurn(chat: ChatClient): Promise<{ user: string; rounds: Round[]; reply: string }> {
  const messages = await chat.messages()
  const userIndex = messages.map((message) => message.role).lastIndexOf('user')
  const user = messages[userIndex]
  const reply = messages[userIndex + 1]
  if (!user || !reply) throw new Error('The model gave no reply.')
  return { user: textOf(user), rounds: roundsOf(reply), reply: textOf(reply) }
}

function clock(text: string): number {
  const [hours = 0, mins = 0] = text.split(':').map(Number)
  return hours * 60 + mins
}

const chat = await openChat(base)
const savedFile = z.object({ replies: z.record(z.string(), z.object({ source: z.string(), rounds: z.array(z.custom<Round>()) })) })
// Typed turns this script does not record are kept. Old button presses are dropped, as their step ids may change.
const replies: Record<string, { source: string; rounds: Round[] }> = Object.fromEntries(
  Object.entries(savedFile.parse(JSON.parse(readFileSync(OUT_FILE, 'utf8'))).replies).filter(([text]) => !text.startsWith('[')),
)

const ABOUT =
  'Model replies that tests and the recorded dev mode replay, so they never call Workers AI. Each turn says where it came from. Re-record with: npm run record'
let script = {}

// Writing inside src restarts the local worker in the middle of a turn, so drafts go to a temp file.
const DRAFT_FILE = join(tmpdir(), 'dinner-party-planner-recording.json')

/** Saved after every turn, so a later failure does not waste the turns already paid for. */
function save(): void {
  if (scriptOnly) return
  writeFileSync(DRAFT_FILE, `${JSON.stringify({ about: ABOUT, replies, script }, null, 2)}\n`)
}

async function keep(label: string): Promise<void> {
  const turn = await lastTurn(chat)
  replies[key(turn.user)] = { source: SOURCE, rounds: turn.rounds }
  console.log(`key: ${key(turn.user)}`)
  console.log(`${label}: ${turn.rounds.length} rounds. Reply: ${turn.reply}`)
}

await chat.say(SAMPLE_ANSWER, clock('09:00'))
await keep('plan')
const firstPlan = chat.view()?.plan
if (!firstPlan || firstPlan.steps.length < 9) throw new Error('The model did not build a full plan. Nothing was saved.')
save()

await chat.say(SAMPLE_EDIT, clock('09:05'))
await keep('edit')

const plan = chat.view()?.plan
if (!plan) throw new Error('The plan went missing.')
const late = courseTimes(plan).filter((course) => course.lateBy > 0)
if (late.length > 0) console.log(`Warning: late courses in the recorded plan: ${late.map((course) => course.id).join(', ')}`)

const jobs = timeSteps(plan).filter((item) => item.step.kind === 'prep' && item.step.workMin > 0)
const [onTime, lateJob, slowJob] = jobs
if (!onTime || !lateJob || !slowJob) throw new Error('The plan has too few steps to record the button presses.')

const press = (item: typeof onTime, at: number) => ({ id: item.step.id, label: item.step.label, at })
const presses = {
  startAt: onTime.start - 5,
  onTime: press(onTime, onTime.workEnd),
  late: press(lateJob, lateJob.workEnd + 12),
  moreTime: press(slowJob, Math.max(slowJob.workEnd, lateJob.workEnd + 14)),
}

script = presses
save()

// Starting is typed, so the model's own start is recorded. The Start cooking button calls no model.
await chat.say(SAMPLE_START, presses.startAt)
if (JSON.stringify(chat.view()?.plan) !== JSON.stringify(plan)) throw new Error('The model changed the plan when asked to start cooking.')
if (chat.view()?.cookingStartedAt === presses.startAt) {
  await keep('start')
} else {
  // The rest of the flow is still worth running, so the button is used to start. The reply is not saved.
  console.log('Warning: the model did not start cooking when asked in chat. Starting with the button.')
  await chat.call('startCooking', [presses.startAt])
}
await chat.call('pressDone', [presses.onTime.id, presses.onTime.at])
await chat.call('pressDone', [presses.late.id, presses.late.at])
await keep('done late')
save()
await chat.call('pressMoreTime', [presses.moreTime.id, presses.moreTime.at])
await keep('more time')

save()

chat.close()
console.log(`script: ${JSON.stringify(presses)}`)
if (!scriptOnly) {
  copyFileSync(DRAFT_FILE, OUT_FILE)
  console.log(`Saved ${Object.keys(replies).length} recorded turns.`)
}
