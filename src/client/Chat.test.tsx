// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UIMessage } from 'ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_ANSWER } from '../shared/sample'
import { Chat } from './Chat'

afterEach(cleanup)

const message = (id: string, role: 'user' | 'assistant', text: string): UIMessage => ({ id, role, parts: [{ type: 'text', text }] })
const props = { messages: [], now: 680, busy: false, hasError: false, hasPlan: false, onSend: () => {} }
const box = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' })
const shown = () => screen.queryAllByRole('article').map((item) => item.textContent)

describe('Chat', () => {
  it('shows the messages', () => {
    render(<Chat {...props} messages={[message('a', 'assistant', 'Hello\n1. One'), message('b', 'user', 'Hi')]} />)
    expect(shown()).toEqual(['Hello\n1. One', 'Hi'])
  })

  it('shows a button press in plain words', () => {
    render(<Chat {...props} messages={[message('a', 'user', '[Soften leeks](step x) done at 11:32')]} />)
    expect(shown()).toEqual(['Soften leeks · done at 11:32'])
  })

  it('sends the typed text and empties the box', async () => {
    const onSend = vi.fn()
    render(<Chat {...props} onSend={onSend} />)
    await userEvent.type(box(), 'More salt')
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
    expect(onSend.mock.calls).toEqual([['More salt']])
    expect(box().value).toBe('')
  })

  it('sends when Enter is pressed', async () => {
    const onSend = vi.fn()
    render(<Chat {...props} onSend={onSend} />)
    await userEvent.type(box(), 'a{Shift>}{Enter}{/Shift}b{Enter}')
    expect(onSend.mock.calls).toEqual([['a\nb']])
  })

  it('fills the box with the sample recipes', async () => {
    render(<Chat {...props} />)
    await userEvent.click(screen.getByRole('button', { name: 'Use sample recipes' }))
    expect(box().value).toBe(SAMPLE_ANSWER)
  })

  it('hides the sample button once there is a plan', () => {
    render(<Chat {...props} hasPlan />)
    expect(screen.queryByRole('button', { name: 'Use sample recipes' })).toBe(null)
  })

  it('shows the time that will be sent', () => {
    render(<Chat {...props} />)
    expect(screen.getByTitle('Your message is sent with this time').textContent).toBe('11:20')
  })

  it('says it is thinking while a reply is on its way', () => {
    render(<Chat {...props} busy />)
    expect(screen.getByRole('status').textContent).toBe('Thinking…')
  })

  it('shows an error line', () => {
    render(<Chat {...props} hasError />)
    expect(screen.getByRole('alert').textContent).toBe(
      'The model could not answer. The daily allowance or the spend cap may be used up. Try again later.',
    )
  })
})
