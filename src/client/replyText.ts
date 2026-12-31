import { isToolUIPart, type UIMessage } from 'ai'

function isToolCallAsText(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text)
    return typeof value === 'object' && value !== null && 'name' in value
  } catch {
    return false
  }
}

/** The text to show for one assistant message, or null to hide the message. */
export function replyText(parts: UIMessage['parts']): string | null {
  const texts = parts.flatMap((part) => (part.type === 'text' && part.text.trim() !== '' ? [part.text.trim()] : []))
  const real = texts.filter((text) => !isToolCallAsText(text))
  if (real.length > 0) return real.join('\n')
  return texts.length > 0 || parts.some(isToolUIPart) ? 'Updated the plan.' : null
}

/** Button presses arrive as "[Label](step id) done at 11:32". */
export function pressText(text: string): string {
  return text.replace(/^\[(.+)\]\(step [^)]*\) /, '$1 · ')
}

export type ShownMessage = { id: string; text: string }

export function shownMessage(message: UIMessage): ShownMessage | null {
  const raw = message.role === 'assistant' ? replyText(message.parts) : message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('')
  return raw === null || raw === '' ? null : { id: message.id, text: pressText(raw) }
}

export function latestReply(messages: UIMessage[]): ShownMessage | null {
  const last = messages.findLast((message) => message.role === 'assistant' && shownMessage(message) !== null)
  return last ? shownMessage(last) : null
}
