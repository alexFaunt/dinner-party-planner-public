import { describe, expect, it } from 'vitest'
import { findProblems, readTurns, redact, toMarkdown } from './export-prompt-history'

const human = (text: string) =>
  JSON.stringify({ type: 'user', timestamp: '2026-12-30T10:02:11.000Z', origin: { kind: 'human' }, message: { content: text } })
const assistant = (content: object[]) => JSON.stringify({ type: 'assistant', timestamp: '2026-12-30T10:03:00.000Z', message: { content } })

describe('readTurns', () => {
  it('keeps what the user typed', () => {
    expect(readTurns([human('Build me a planner')])).toEqual([{ who: 'User', at: '2026-12-30T10:02:11.000Z', text: 'Build me a planner' }])
  })

  it('keeps the assistant text and drops its thinking and tool calls', () => {
    const line = assistant([
      { type: 'thinking', thinking: 'secret thoughts' },
      { type: 'text', text: 'Here is the plan.' },
      { type: 'tool_use', name: 'Bash', input: { command: 'ls' } },
    ])
    expect(readTurns([line])).toEqual([{ who: 'Assistant', at: '2026-12-30T10:03:00.000Z', text: 'Here is the plan.' }])
  })

  it('drops tool results, which are stored as user entries', () => {
    const line = JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', content: 'file list' }] } })
    expect(readTurns([line])).toEqual([])
  })

  it('drops hook output and other notes that the user did not type', () => {
    const line = JSON.stringify({ type: 'user', isMeta: true, message: { content: 'Stop hook feedback: keep going' } })
    expect(readTurns([line])).toEqual([])
  })

  it('drops subagent work', () => {
    const line = JSON.stringify({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'subagent report' }] } })
    expect(readTurns([line])).toEqual([])
  })

  it('cuts system notes out of a user message', () => {
    const turns = readTurns([human('Fix the chart <system-reminder>hidden rules</system-reminder>')])
    expect(turns.map((turn) => turn.text)).toEqual(['Fix the chart'])
  })

  it('keeps a slash command with its arguments', () => {
    const line = JSON.stringify({
      type: 'user',
      message: {
        content: '<command-name>/goal</command-name><command-message>goal</command-message><command-args>Finish the build</command-args>',
      },
    })
    expect(readTurns([line]).map((turn) => turn.text)).toEqual(['/goal Finish the build'])
  })

  it('keeps a repeated message only once', () => {
    expect(readTurns([human('Same words'), human('Same words')])).toHaveLength(1)
  })
})

describe('redact', () => {
  it('shortens a home folder to ~', () => {
    expect(redact('Open /Users/sam/dev/app/README.md')).toBe('Open ~/dev/app/README.md')
  })

  it('hides an email address', () => {
    expect(redact('Mail sam.smith+test@example.co.uk today')).toBe('Mail [email removed] today')
  })

  it('hides the account part of a workers.dev address', () => {
    expect(redact('See https://my-app.sam-smith.workers.dev/c/1 and sam-smith.workers.dev')).toBe(
      'See https://my-app.[subdomain removed].workers.dev/c/1 and [subdomain removed].workers.dev',
    )
  })

  it('hides a Cloudflare account id but leaves a git commit id alone', () => {
    const accountId = '0123456789abcdef0123456789abcdef'
    const commitId = '68dae37c1ea4ec3a4b3beb0c070bc5ff00112233'
    expect(redact(`${accountId} ${commitId}`)).toBe(`[id removed] ${commitId}`)
  })
})

describe('toMarkdown and findProblems', () => {
  it('writes each turn under the name of who said it', () => {
    const markdown = toMarkdown([{ who: 'User', at: '2026-12-30T10:02:11.000Z', text: 'Hello' }])
    expect(markdown.split('\n').slice(-6)).toEqual(['---', '', '**User** · 2026-12-30 10:02 UTC', '', 'Hello', ''])
  })

  it('finds nothing wrong in text that was redacted', () => {
    const markdown = toMarkdown([{ who: 'User', at: '', text: 'I am sam@example.com in /Users/sam' }])
    expect(findProblems(markdown)).toEqual([])
  })

  it('reports each kind of private detail that is left in the text', () => {
    const unsafe = 'sam@example.com <system-reminder> /home/sam 0123456789abcdef0123456789abcdef'
    expect(findProblems(unsafe)).toEqual([
      'Found an email address: sam@example.com',
      'Found a system note: system-reminder',
      'Found a home path: /home/sam',
      'Found a Cloudflare account id: 0123456789abcdef0123456789abcdef',
    ])
  })
})
