import type { UIMessage } from 'ai'
import { describe, expect, it } from 'vitest'
import { latestReply, pressText, replyText } from './replyText'

const text = (value: string): UIMessage['parts'][number] => ({ type: 'text', text: value })
const tool: UIMessage['parts'][number] = {
  type: 'tool-add_steps',
  toolCallId: '1',
  state: 'output-available',
  input: {},
  output: { ok: true },
}

describe('replyText', () => {
  it('joins the text parts', () => {
    expect(replyText([text('One.'), tool, text('Two.')])).toBe('One.\nTwo.')
  })

  it('says the plan was updated when there is only a tool part', () => {
    expect(replyText([tool])).toBe('Updated the plan.')
  })

  it('shows nothing when there is no text and no tool part', () => {
    expect(replyText([])).toBe(null)
  })

  it('hides a tool call written as text', () => {
    expect(replyText([text('{"name":"add_steps","parameters":{}}'), tool])).toBe('Updated the plan.')
    expect(replyText([text('{"name":"add_steps"}')])).toBe('Updated the plan.')
  })

  it('keeps the real words when a later part is a tool call written as text', () => {
    expect(replyText([text('I moved the chicken.'), tool, text('{"name":"move_step","parameters":{}}')])).toBe('I moved the chicken.')
  })

  it('keeps other JSON and broken JSON as it is', () => {
    expect(replyText([text('{"a":1}')])).toBe('{"a":1}')
    expect(replyText([text('{oops')])).toBe('{oops')
  })
})

describe('pressText', () => {
  it('turns a button press into plain words', () => {
    expect(pressText('[Soften leeks](step soup-soften) done at 11:32')).toBe('Soften leeks · done at 11:32')
    expect(pressText('[Boil (big pan)](step a) needs more time at 09:00')).toBe('Boil (big pan) · needs more time at 09:00')
  })

  it('leaves other text alone', () => {
    expect(pressText('Hello [there]')).toBe('Hello [there]')
  })
})

describe('latestReply', () => {
  it('finds the newest assistant message that has something to show', () => {
    const messages: UIMessage[] = [
      { id: 'a', role: 'assistant', parts: [text('Hi')] },
      { id: 'b', role: 'user', parts: [text('Yo')] },
      { id: 'c', role: 'assistant', parts: [] },
    ]
    expect(latestReply(messages)).toEqual({ id: 'a', text: 'Hi' })
    expect(latestReply([])).toBe(null)
  })
})
