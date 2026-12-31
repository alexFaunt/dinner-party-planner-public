import { AIChatAgent } from '@cloudflare/ai-chat'
import { type Connection, callable } from 'agents'
import { convertToModelMessages, pruneMessages, stepCountIs, streamText, type UIMessage } from 'ai'
import { z } from 'zod'
import { needsModel } from '../shared/doneRule'
import { EMPTY_VIEW, formatClock, isBoundaryStep, type PlanView, summarisePlan, timeSteps } from '../shared/plan'
import { MAX_MODEL_MESSAGES, MAX_OUTPUT_TOKENS, MAX_TOOL_ROUNDS } from './config'
import { pickModel } from './model'
import { OPENING_MESSAGE, SYSTEM_PROMPT } from './prompt'
import { createTables, loadView, saveView } from './store'
import { planTools } from './tools'
import { LAST_ROUND_NOTE, pressTime, repairToolInput, toolsForRound, wantsToStart } from './turnRules'

const requestBody = z.object({ now: z.number() })
const savedOutput = z.object({ ok: z.literal(true) })
const neuronUsage = z.object({ raw: z.object({ neurons: z.number() }) })

function textMessage(role: 'user' | 'assistant', text: string): UIMessage {
  return { id: crypto.randomUUID(), role, parts: [{ type: 'text', text }] }
}

function textOf(message: UIMessage): string {
  return message.parts.map((part) => (part.type === 'text' ? part.text : '')).join('')
}

/** One of these exists per chat. It owns that chat's messages and its plan. */
export class PlannerAgent extends AIChatAgent<Env, PlanView> {
  initialState: PlanView = EMPTY_VIEW

  /** The browser clock time that came with the newest message or button press. */
  private clockNow: number | null = null

  async onStart(): Promise<void> {
    createTables(this.ctx.storage.sql)
    if (this.messages.length === 0) await this.persistMessages([textMessage('assistant', OPENING_MESSAGE)])
    this.setState(loadView(this.ctx.storage.sql))
  }

  /** Only this object may change the plan. A browser cannot push its own copy. */
  validateStateChange(_next: PlanView, source: Connection | 'server'): void {
    if (source !== 'server') throw new Error('The plan can only be changed through the chat.')
  }

  private writeView(view: PlanView): void {
    saveView(this.ctx.storage, view)
    this.setState(view)
  }

  private beginCooking(): string {
    const view = loadView(this.ctx.storage.sql)
    if (view.cookingStartedAt !== null) return `Cooking already started at ${formatClock(view.cookingStartedAt)}.`
    const now = this.clockNow ?? 0
    this.writeView({ ...view, cookingStartedAt: now })
    return `Cooking started at ${formatClock(now)}.`
  }

  async onChatMessage(_onFinish: unknown, options?: { body?: unknown }): Promise<Response> {
    const lastUser = this.messages.findLast((message) => message.role === 'user')
    const lastText = lastUser ? textOf(lastUser) : ''
    // A button press carries its own time. The body on that turn belongs to an older typed message.
    const body = requestBody.safeParse(options?.body)
    const pressedAt = pressTime(lastText)
    if (pressedAt !== null) this.clockNow = pressedAt
    else if (body.success) this.clockNow = body.data.now
    const sql = this.ctx.storage.sql
    const system = () => `${SYSTEM_PROMPT}\n\n${summarisePlan(loadView(sql), this.clockNow)}`
    // Starting twice would only close the tools, so the tool is offered once per meal.
    const askedToStart = loadView(sql).cookingStartedAt === null && wantsToStart(lastText)
    const recent = this.messages.slice(-MAX_MODEL_MESSAGES)
    const result = streamText({
      model: pickModel(this.env),
      system: system(),
      // Old tool calls are dropped. The plan summary in the system prompt replaces them.
      messages: pruneMessages({ messages: await convertToModelMessages(recent), toolCalls: 'before-last-message' }),
      tools: planTools({ read: () => loadView(sql), write: (view) => this.writeView(view), startCooking: () => this.beginCooking() }),
      stopWhen: stepCountIs(MAX_TOOL_ROUNDS),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      prepareStep: ({ stepNumber, steps }) => {
        const saved = steps.flatMap((step) =>
          step.toolResults.filter((made) => savedOutput.safeParse(made.output).success).map((made) => made.toolName),
        )
        const activeTools = toolsForRound({
          round: stepNumber,
          maxRounds: MAX_TOOL_ROUNDS,
          askedToStart,
          fromButton: pressedAt !== null,
          saved,
        })
        if (activeTools.length === 0) return { system: `${system()}\n\n${LAST_ROUND_NOTE}`, activeTools, toolChoice: 'none' }
        return { system: system(), activeTools }
      },
      repairToolCall: async ({ toolCall }) => {
        const repaired = repairToolInput(toolCall.input)
        return repaired === null ? null : { ...toolCall, input: repaired }
      },
      onStepFinish: (step) => {
        const calls = step.toolCalls.map((call) => ({ tool: call.toolName, input: JSON.stringify(call.input).slice(0, 400) }))
        const results = step.toolResults.map((made) => JSON.stringify(made.output).slice(0, 400))
        const neurons = neuronUsage.safeParse(step.usage).data?.raw.neurons ?? null
        console.log(JSON.stringify({ event: 'model_round', finish: step.finishReason, calls, results, neurons, usage: step.usage }))
      },
    })
    return result.toUIMessageStreamResponse()
  }

  @callable()
  async startCooking(now: number): Promise<void> {
    await this.waitUntilStable()
    this.clockNow = now
    const line = this.beginCooking()
    await this.persistMessages([...this.messages, textMessage('assistant', line)])
  }

  @callable()
  async pressDone(stepId: string, now: number): Promise<void> {
    await this.press('done', stepId, now)
  }

  @callable()
  async pressMoreTime(stepId: string, now: number, part: 'work' | 'then' = 'work'): Promise<void> {
    await this.press('more-time', stepId, now, part)
  }

  /** Saves a button press as a chat message, then asks the model only if the plan may need to change. */
  private async press(kind: 'done' | 'more-time', stepId: string, now: number, part: 'work' | 'then' = 'work'): Promise<void> {
    await this.waitUntilStable()
    this.clockNow = now
    const view = loadView(this.ctx.storage.sql)
    const timed = view.plan ? timeSteps(view.plan).find((item) => item.step.id === stepId) : undefined
    if (!view.plan || !timed) return
    if (kind === 'done') this.writeView({ ...view, doneAt: { ...view.doneAt, [stepId]: now } })
    const words = kind === 'done' ? 'done at' : 'needs more time at'
    // A press on the cooking or waiting bar names that bar, not the hands-on step before it.
    const label = part === 'then' && timed.step.then ? timed.step.then.label : timed.step.label
    const message = textMessage('user', `[${label}](step ${stepId}) ${words} ${formatClock(now)}`)
    const ask = needsModel({ kind, plannedEnd: timed.workEnd, at: now, isBoundary: isBoundaryStep(view.plan, stepId) })
    if (ask) {
      await this.saveMessages((messages) => [...messages, message])
      return
    }
    const note = textMessage('assistant', 'Saved. The plan is unchanged.')
    await this.persistMessages([...this.messages, message, note])
  }
}
