// Turns Claude Code session logs into docs/prompt-history.md: the user's messages and the assistant's replies only.
// Usage: npm run prompt-history -- <session.jsonl> [more.jsonl]
import { readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'

const OUT_FILE = new URL('../docs/prompt-history.md', import.meta.url)

const block = z.looseObject({ type: z.string(), text: z.string().optional() })
const entry = z.looseObject({
  type: z.string(),
  timestamp: z.string().optional(),
  isSidechain: z.boolean().optional(),
  isApiErrorMessage: z.boolean().optional(),
  origin: z.looseObject({ kind: z.string() }).optional(),
  message: z.looseObject({ content: z.union([z.string(), z.array(block)]) }).optional(),
})
type Entry = z.infer<typeof entry>

export type Turn = { who: 'User' | 'Assistant'; at: string; text: string }

function textOf(item: Entry): string {
  const content = item.message?.content
  if (content === undefined) return ''
  if (typeof content === 'string') return content
  return content
    .filter((part) => part.type === 'text')
    .map((part) => part.text ?? '')
    .join('\n\n')
}

/** Removes notes the tools add inside a message. They are not the user's words. */
function withoutSystemNotes(text: string): string {
  return text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').trim()
}

/** A slash command with arguments, such as /goal, is something the user typed. */
function commandText(text: string): string | null {
  const name = /<command-name>(.*?)<\/command-name>/s.exec(text)?.[1]
  const args = /<command-args>(.*?)<\/command-args>/s.exec(text)?.[1]?.trim()
  return name && args ? `${name} ${args}` : null
}

function toTurn(item: Entry): Turn | null {
  if (item.isSidechain || item.isApiErrorMessage) return null
  const at = item.timestamp ?? ''
  if (item.type === 'assistant') {
    const text = textOf(item).trim()
    return text ? { who: 'Assistant', at, text } : null
  }
  if (item.type !== 'user') return null
  const raw = textOf(item)
  const command = commandText(raw)
  if (command) return { who: 'User', at, text: command }
  if (item.origin?.kind !== 'human') return null
  const text = withoutSystemNotes(raw)
  return text ? { who: 'User', at, text } : null
}

/** Reads log lines and keeps the turns worth showing, in order, without repeats. */
export function readTurns(lines: string[]): Turn[] {
  const turns: Turn[] = []
  const seen = new Set<string>()
  for (const line of lines) {
    if (!line.trim()) continue
    const parsed = entry.safeParse(JSON.parse(line))
    const turn = parsed.success ? toTurn(parsed.data) : null
    if (!turn) continue
    const key = `${turn.who}:${turn.text}`
    if (seen.has(key)) continue
    seen.add(key)
    turns.push(turn)
  }
  return turns
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const HOME_PATH = /\/(?:Users|home)\/[A-Za-z0-9._-]+/g
const ACCOUNT_ID = /\b[0-9a-f]{32}\b/g
// The part before workers.dev is the same for every app in an account, so it is hidden.
const WORKERS_SUBDOMAIN = /[A-Za-z0-9-]+(?=\.workers\.dev)/g

/** Hides private details: home folders, email addresses, account ids and workers.dev subdomains. */
export function redact(text: string): string {
  return text
    .replace(HOME_PATH, '~')
    .replace(EMAIL, '[email removed]')
    .replace(ACCOUNT_ID, '[id removed]')
    .replace(WORKERS_SUBDOMAIN, '[subdomain removed]')
}

export function toMarkdown(turns: Turn[]): string {
  const intro = [
    '# Prompt history',
    '',
    'How this repo was made: what the user typed and what the assistant replied, in order.',
    'Tool calls, tool output, thinking and system notes are left out. Home folders, email addresses, account ids and workers.dev subdomains are hidden.',
  ]
  const body = turns.map(
    (turn) => `---\n\n**${turn.who}**${turn.at ? ` · ${turn.at.slice(0, 16).replace('T', ' ')} UTC` : ''}\n\n${redact(turn.text)}`,
  )
  return `${[...intro, '', ...body].join('\n')}\n`
}

/** The last safety net. Lists anything private that is still in the text. */
export function findProblems(text: string): string[] {
  const checks: [string, RegExp][] = [
    ['an email address', EMAIL],
    ['a system note', /system-reminder/g],
    ['a home path', HOME_PATH],
    ['a Cloudflare account id', ACCOUNT_ID],
  ]
  return checks.flatMap(([name, pattern]) => {
    const found = text.match(pattern)
    return found ? [`Found ${name}: ${found[0]}`] : []
  })
}

if (import.meta.main) {
  const files = process.argv.slice(2)
  if (files.length === 0) throw new Error('Pass the path of at least one session log (.jsonl).')
  const lines = files.flatMap((file) => readFileSync(file, 'utf8').split('\n'))
  const markdown = toMarkdown(readTurns(lines))
  writeFileSync(OUT_FILE, markdown)
  const problems = findProblems(markdown)
  if (problems.length > 0) {
    console.error(`docs/prompt-history.md was written but is NOT safe to share:\n${problems.join('\n')}`)
    process.exit(1)
  }
  console.log('Wrote docs/prompt-history.md. The privacy check passed. Read it before you make it public.')
}
