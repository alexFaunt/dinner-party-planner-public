import { SELF } from 'cloudflare:test'
import { z } from 'zod'
import type { PlanView } from '../shared/plan'

const BASE = 'http://planner.test'
const AGENT_PATH = 'agents/planner-agent'

const messageList = z.array(
  z.object({ id: z.string(), role: z.string(), parts: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })) }),
)

export type TestChat = {
  view: () => PlanView | null
  /** Each message as "role: text", in order. */
  transcript: () => Promise<string[]>
  say: (text: string, now: number) => Promise<void>
  call: (method: string, args: unknown[]) => Promise<void>
  /** Sends a raw socket message, as a misbehaving browser could. */
  sendRaw: (payload: object) => void
  close: () => void
}

/** Opens a chat the way the browser does: over a WebSocket to the worker. */
export async function openTestChat(id: string): Promise<TestChat> {
  const response = await SELF.fetch(`${BASE}/${AGENT_PATH}/${id}`, { headers: { Upgrade: 'websocket' } })
  const socket = response.webSocket
  if (!socket) throw new Error('The worker did not open a socket.')
  let latestView: PlanView | null = null
  const waiting = new Map<string, () => void>()
  const failed = new Map<string, (reason: Error) => void>()
  socket.accept()
  socket.addEventListener('message', (event) => {
    const data = JSON.parse(String(event.data))
    if (data.type === 'cf_agent_state') latestView = data.state
    const isReply = data.type === 'cf_agent_use_chat_response' || data.type === 'rpc'
    if (!isReply) return
    if (data.error || data.success === false) failed.get(data.id)?.(new Error(String(data.error ?? data.body)))
    else if (data.done) waiting.get(data.id)?.()
  })

  const send = (requestId: string, payload: object) =>
    new Promise<void>((resolve, reject) => {
      waiting.set(requestId, resolve)
      failed.set(requestId, reject)
      socket.send(JSON.stringify(payload))
    })

  const messages = async () => {
    const reply = await SELF.fetch(`${BASE}/${AGENT_PATH}/${id}/get-messages`)
    return messageList.parse(await reply.json())
  }

  return {
    view: () => latestView,
    close: () => socket.close(),
    sendRaw: (payload) => socket.send(JSON.stringify(payload)),
    async transcript() {
      const all = await messages()
      return all.map(
        (message) => `${message.role}: ${message.parts.map((part) => (part.type === 'text' ? (part.text ?? '') : '')).join('')}`,
      )
    },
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
