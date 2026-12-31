import { routeAgentRequest } from 'agents'

export { PlannerAgent } from './agent'

/** Makes a chat id that is too long to guess. The id is the only key to the chat. */
function newChatId(): string {
  return `${crypto.randomUUID()}${crypto.randomUUID()}`.replaceAll('-', '')
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/chats' && request.method === 'POST') return Response.json({ id: newChatId() })
    const agentResponse = await routeAgentRequest(request, env)
    return agentResponse ?? new Response('Not found', { status: 404 })
  },
}
