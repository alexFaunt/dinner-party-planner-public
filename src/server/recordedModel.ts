import type { LanguageModelV4, LanguageModelV4CallOptions, LanguageModelV4Content, LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { z } from 'zod'

const recordedRound = z.object({
  text: z.string().optional(),
  toolCalls: z.array(z.object({ toolName: z.string(), input: z.unknown() })).optional(),
})

/** Saved replies, keyed by the user message that led to them. Each has one entry per round of the turn. */
export const recordingSchema = z.record(z.string(), z.object({ source: z.string(), rounds: z.array(recordedRound) }))

/** One model reply: some text, some tool calls, or both. */
export type RecordedRound = z.infer<typeof recordedRound>
export type Recording = z.infer<typeof recordingSchema>

export function recordingKey(userText: string): string {
  return userText.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 120)
}

function lastUserText(options: LanguageModelV4CallOptions): { text: string; round: number } {
  const lastUser = options.prompt.map((message) => message.role).lastIndexOf('user')
  const message = options.prompt[lastUser]
  const text = message?.role === 'user' ? message.content.map((part) => (part.type === 'text' ? part.text : '')).join('') : ''
  const round = options.prompt.slice(lastUser + 1).filter((later) => later.role === 'tool').length
  return { text, round }
}

const NO_USAGE = {
  inputTokens: { total: 0, noCache: 0, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 0, text: 0, reasoning: 0 },
}

function partsFor(round: RecordedRound): LanguageModelV4StreamPart[] {
  const text: LanguageModelV4StreamPart[] = round.text
    ? [
        { type: 'text-start', id: 'text' },
        { type: 'text-delta', id: 'text', delta: round.text },
        { type: 'text-end', id: 'text' },
      ]
    : []
  const calls: LanguageModelV4StreamPart[] = (round.toolCalls ?? []).map((call) => ({
    type: 'tool-call',
    toolCallId: crypto.randomUUID(),
    toolName: call.toolName,
    input: JSON.stringify(call.input),
  }))
  const reason = calls.length > 0 ? 'tool-calls' : 'stop'
  return [
    { type: 'stream-start', warnings: [] },
    ...text,
    ...calls,
    { type: 'finish', usage: NO_USAGE, finishReason: { unified: reason, raw: reason } },
  ]
}

export const NO_RECORDING = 'I have no recorded answer for that message.'

/** A model that replays saved replies. Tests and Playwright use it so they cost nothing. */
export function recordedModel(recording: Recording): LanguageModelV4 {
  const find = (options: LanguageModelV4CallOptions): RecordedRound => {
    const { text, round } = lastUserText(options)
    return recording[recordingKey(text)]?.rounds[round] ?? { text: NO_RECORDING }
  }
  return {
    specificationVersion: 'v4',
    provider: 'recorded',
    modelId: 'recorded',
    supportedUrls: {},
    async doGenerate(options) {
      const round = find(options)
      const calls = partsFor(round).filter((part) => part.type === 'tool-call')
      const content: LanguageModelV4Content[] = round.text ? [{ type: 'text', text: round.text }, ...calls] : calls
      const reason = calls.length > 0 ? 'tool-calls' : 'stop'
      return { content, usage: NO_USAGE, finishReason: { unified: reason, raw: reason }, warnings: [] }
    },
    async doStream(options) {
      const parts = partsFor(find(options))
      const stream = new ReadableStream<LanguageModelV4StreamPart>({
        start(controller) {
          for (const part of parts) controller.enqueue(part)
          controller.close()
        },
      })
      return { stream }
    },
  }
}
