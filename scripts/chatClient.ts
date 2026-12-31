import { z } from 'zod'
import type { PlanView } from '../src/shared/plan.ts'

const messageList = z.array(
  z.object({
    id: z.string(),
    role: z.string(),
    parts: z.array(z.looseObject({ type: z.string(), text: z.string().optional(), input: z.unknown().optional() })),
  }),
)
export type ChatMessage = z.infer<typeof messageList>[number]

const AGENT_PATH = 'agents/planner-agent'

/** A chat driven from Node over the same socket the browser uses. */
export type ChatClient = {
  id: string
  view: () => PlanView | null
  messages: () => Promise<ChatMessage[]>
  say: (text: string, now: number) => Promise<void>
  call: (method: string, args: unknown[]) => Promise<void>
  close: () => void
}

export async function openChat(baseUrl: string): Promise<ChatClient> {
  const created = await fetch(`${baseUrl}/api/chats`, { method: 'POST' })
  const { id } = z.object({ id: z.string() }).parse(await created.json())
  const socket = new WebSocket(`${baseUrl.replace(/^http/, 'ws')}/${AGENT_PATH}/${id}`)
  let latestView: PlanView | null = null
  const waiting = new Map<string, () => void>()
  const failed = new Map<string, (reason: Error) => void>()

  socket.addEventListener('message', (event) => {
    const data = JSON.parse(String(event.data))
    if (data.type === 'cf_agent_state') latestView = data.state
    const finished =
      (data.type === 'cf_agent_use_chat_response' || data.type === 'rpc') && (data.done || data.error || data.success === false)
    if (!finished) return
    if (data.error || data.success === false) failed.get(data.id)?.(new Error(String(data.error ?? data.body)))
    else waiting.get(data.id)?.()
  })
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve())
    socket.addEventListener('error', () => reject(new Error(`Could not connect to ${baseUrl}`)))
  })

  const send = (requestId: string, payload: object) =>
    new Promise<void>((resolve, reject) => {
      waiting.set(requestId, resolve)
      failed.set(requestId, reject)
      socket.send(JSON.stringify(payload))
    })

  const messages = async (): Promise<ChatMessage[]> => {
    const response = await fetch(`${baseUrl}/${AGENT_PATH}/${id}/get-messages`)
    return messageList.parse(await response.json())
  }

  return {
    id,
    view: () => latestView,
    messages,
    close: () => socket.close(),
    async say(text, now) {
      const requestId = crypto.randomUUID()
      const mine = { id: crypto.randomUUID(), role: 'user', parts: [{ type: 'text', text }] }
      const body = JSON.stringify({ messages: [...(await messages()), mine], trigger: 'submit-message', now })
      await send(requestId, { id: requestId, type: 'cf_agent_use_chat_request', init: { method: 'POST', body } })
    },
    async call(method, args) {
      const requestId = crypto.randomUUID()
      await send(requestId, { id: requestId, type: 'rpc', method, args })
    },
  }
}

/** Turns "14:05" into minutes since midnight. */
export function minutes(clock: string): number {
  const [hours = 0, mins = 0] = clock.split(':').map(Number)
  return hours * 60 + mins
}
